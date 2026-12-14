import crypto from 'crypto';
import fs from 'fs';
import { head } from '@vercel/blob';
import { metric, waitUntil } from '@vercel/functions';
import {
  cleanupRemoteBlobIfTemporary,
  ensureStagedMediaAvailable
} from './mediaPipeline';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { ensurePeriodicFiveMinuteCleanup, safePutBlob } =
  require('../../../services/blobStorageManager') as {
    ensurePeriodicFiveMinuteCleanup: () => void;
    safePutBlob: (
      pathname: string,
      bodyOrFactory: string,
      opts?: { contentType?: string }
    ) => Promise<{ url: string } | null>;
  };
import { getProviderAdapter } from './providers';
import { getSocialIntegrationsStore } from './store';
import { withAutoRefresh } from './tokenManager';
import type {
  ClipValidationResult,
  PublishJobRecord,
  PublishJobTarget,
  PublishMetadataByProvider,
  PublishTargetState,
  SocialProvider,
  StagedMediaRecord
} from './types';

// Mapa em memória para isolar múltiplos uploads simultâneos no mesmo container sem condição de corrida em disco
const inFlightJobs = new Map<string, PublishJobRecord>();

function computeOverallJobStatus(targets: PublishJobTarget[]): PublishTargetState {
  if (targets.some((t) => t.status === 'publishing')) return 'publishing';
  if (targets.some((t) => t.status === 'pending')) return 'pending';
  if (targets.every((t) => t.status === 'published')) return 'published';
  if (targets.every((t) => t.status === 'error')) return 'error';
  return 'published';
}

export function isTransientPublishError(rawMessage: string): boolean {
  const lower = rawMessage.toLowerCase();
  if (
    lower.includes('exceeded the number of videos') ||
    lower.includes('uploadlimitexceeded') ||
    lower.includes('quotaexceeded')
  ) {
    return false;
  }
  return (
    lower.includes('429') ||
    lower.includes('rate_limit') ||
    lower.includes('too many requests') ||
    lower.includes('500') ||
    lower.includes('502') ||
    lower.includes('503') ||
    lower.includes('504') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('fetch failed') ||
    lower.includes('socket hang up') ||
    lower.includes('temporarily unavailable')
  );
}

export function translatePublishError(provider: SocialProvider, rawMessage: string): string {
  const lower = rawMessage.toLowerCase();

  if (
    provider === 'youtube' &&
    (lower.includes('exceeded the number of videos') || lower.includes('uploadlimitexceeded'))
  ) {
    return 'Limite diário de envios do canal atingido no YouTube. Para liberar até 100+ Shorts/dia no seu canal, ative os "Recursos avançados" em YouTube Studio → Configurações → Canal → Qualificação para recursos (enquanto isso, TikTok e Instagram Reels continuam liberados normalmente).';
  }

  if (provider === 'youtube' && lower.includes('quotaexceeded')) {
    return 'Cota diária gratuita da API YouTube Data v3 atingida no Google Cloud (reseta automaticamente à meia-noite PT, ou solicite aumento gratuito de cota no Google Cloud Console).';
  }

  if (
    provider === 'tiktok' &&
    (lower.includes('spam_risk_too_many_posts') ||
      lower.includes('spam_risk_user_banned_from_posting'))
  ) {
    return 'Limite temporário de postagens rápidas da conta atingido no TikTok. Aguarde alguns instantes e clique em Tentar novamente.';
  }

  if (
    lower.includes('429') ||
    lower.includes('rate_limit') ||
    lower.includes('too many requests')
  ) {
    return `A plataforma (${provider}) recebeu muitos envios seguidos em poucos segundos. Aguarde 10s e clique em Tentar novamente.`;
  }

  return rawMessage;
}

async function syncJobToRemoteBlob(job: PublishJobRecord): Promise<void> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return;
  await safePutBlob(`publish-jobs/${job.id}.json`, JSON.stringify(job), {
    contentType: 'application/json'
  });
}

export async function readJobWithRemoteFallback(
  jobId: string,
  userId: string
): Promise<PublishJobRecord | null> {
  const inMemory = inFlightJobs.get(jobId);
  if (inMemory && inMemory.userId === userId) {
    return inMemory;
  }

  const store = getSocialIntegrationsStore();
  const persisted = await store.getJobPersisted(jobId, userId);
  if (persisted) return persisted;

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return null;
  }

  try {
    const meta = await head(`publish-jobs/${jobId}.json`);
    if (meta?.url) {
      const res = await fetch(`${meta.url}?t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const remote = (await res.json()) as PublishJobRecord;
        if (remote && remote.userId === userId) {
          return remote;
        }
      }
    }
  } catch {
    // fallback to null
  }

  return null;
}

export async function validatePublishRequest(params: {
  userId: string;
  providers: SocialProvider[];
  stagedMediaId: string;
  stagedMediaHint?: Partial<StagedMediaRecord>;
  metadata: PublishMetadataByProvider;
}): Promise<{
  ok: boolean;
  media?: StagedMediaRecord;
  error?: string;
  validationByProvider?: Record<string, ClipValidationResult>;
}> {
  const store = getSocialIntegrationsStore();
  const media = await ensureStagedMediaAvailable(
    params.stagedMediaId,
    params.userId,
    params.stagedMediaHint
  );
  if (!media || media.userId !== params.userId) {
    return {
      ok: false,
      error: 'Mídia preparada não encontrada ou expirada. Reenvie o vídeo para publicar.'
    };
  }

  if (!params.providers.length) {
    return { ok: false, error: 'Selecione ao menos uma conta conectada para publicar.' };
  }

  const validationByProvider: Record<string, ClipValidationResult> = {};
  for (const provider of params.providers) {
    const account = store.getAccount(params.userId, provider);
    if (!account) {
      return { ok: false, error: `Conta ${provider} não está conectada.` };
    }
    const adapter = getProviderAdapter(provider);
    const result = adapter.validateClip({ media, metadata: params.metadata });
    validationByProvider[provider] = result;
    if (!result.valid) {
      return {
        ok: false,
        error: `${adapter.label}: ${result.errors.join(' ')}`,
        validationByProvider
      };
    }
  }

  return { ok: true, media, validationByProvider };
}

export async function startAsyncPublishJob(params: {
  userId: string;
  providers: SocialProvider[];
  media: StagedMediaRecord;
  clipTitle: string;
  metadata: PublishMetadataByProvider;
}): Promise<PublishJobRecord> {
  ensurePeriodicFiveMinuteCleanup();
  const store = getSocialIntegrationsStore();
  const now = new Date().toISOString();

  const targets: PublishJobTarget[] = params.providers.map((provider) => {
    const acc = store.getAccount(params.userId, provider);
    return {
      provider,
      accountId: acc?.id || '',
      handle: acc?.handle || provider,
      status: 'pending',
      externalPostId: null,
      externalUrl: null,
      errorMessage: null,
      updatedAt: now
    };
  });

  const job: PublishJobRecord = {
    id: `job_${crypto.randomBytes(10).toString('hex')}`,
    userId: params.userId,
    stagedMediaId: params.media.id,
    clipTitle: params.clipTitle || 'Clipe Viral',
    status: 'pending',
    targets,
    createdAt: now,
    updatedAt: now
  };

  inFlightJobs.set(job.id, job);
  store.createJob(job);

  // Persiste no Postgres ANTES de devolver 202 para evitar 404 entre instâncias serverless em uploads rápidos seguidos
  await store.saveJobToPostgres(job);

  // Usa waitUntil do @vercel/functions para manter a Function viva no Fluid Compute até concluir todos os uploads
  const backgroundPromise = (async () => {
    await syncJobToRemoteBlob(job);
    await executePublishJob(job.id, params.userId, params.media, params.metadata);
  })();

  waitUntil(backgroundPromise);

  return job;
}

async function publishWithTransientRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!isTransientPublishError(msg)) {
      throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, 2200));
    return await fn();
  }
}

async function executePublishJob(
  jobId: string,
  userId: string,
  media: StagedMediaRecord,
  metadata: PublishMetadataByProvider
): Promise<void> {
  const startedAt = performance.now();
  const store = getSocialIntegrationsStore();
  const currentJob =
    inFlightJobs.get(jobId) ||
    store.getJob(jobId, userId) ||
    (await store.getJobPersisted(jobId, userId));
  if (!currentJob) return;

  inFlightJobs.set(jobId, currentJob);

  const updateTarget = async (
    provider: SocialProvider,
    patch: Partial<PublishJobTarget>
  ) => {
    const baseJob = inFlightJobs.get(jobId) || currentJob;
    const nowIso = new Date().toISOString();
    const nextTargets = baseJob.targets.map((t) =>
      t.provider === provider ? { ...t, ...patch, updatedAt: nowIso } : t
    );
    const nextJob: PublishJobRecord = {
      ...baseJob,
      targets: nextTargets,
      status: computeOverallJobStatus(nextTargets),
      updatedAt: nowIso
    };
    inFlightJobs.set(jobId, nextJob);
    store.updateJob(jobId, () => nextJob);
    await store.saveJobToPostgres(nextJob);
    await syncJobToRemoteBlob(nextJob);
  };

  try {
    await Promise.all(
      currentJob.targets.map(async (target) => {
        await updateTarget(target.provider, { status: 'publishing', errorMessage: null });
        const adapter = getProviderAdapter(target.provider);
        try {
          const outcome = await publishWithTransientRetry(() =>
            withAutoRefresh(
              userId,
              target.provider,
              async ({ account, accessToken }) =>
                adapter.publishVideo({ account, accessToken, media, metadata })
            )
          );
          metric('social.publish_job', 1, {
            provider: target.provider,
            outcome: 'success'
          });
          await updateTarget(target.provider, {
            status: 'published',
            externalPostId: outcome.externalPostId,
            externalUrl: outcome.externalUrl,
            errorMessage: null
          });
        } catch (err) {
          metric('social.publish_job', 1, {
            provider: target.provider,
            outcome: 'error'
          });
          const rawMessage =
            err instanceof Error ? err.message : `Falha ao publicar em ${adapter.label}.`;
          const friendlyMessage = translatePublishError(target.provider, rawMessage);
          await updateTarget(target.provider, {
            status: 'error',
            errorMessage: friendlyMessage
          });
        }
      })
    );
  } finally {
    metric('social.publish_duration_ms', performance.now() - startedAt);
    // Mantém em memória por 30s após finalizar para leituras imediatas e depois libera
    setTimeout(() => {
      inFlightJobs.delete(jobId);
    }, 30_000).unref?.();

    await cleanupRemoteBlobIfTemporary(media.publicUrl);
    if (media.filePath && fs.existsSync(/* turbopackIgnore: true */ media.filePath)) {
      try {
        fs.unlinkSync(/* turbopackIgnore: true */ media.filePath);
      } catch {
        // ignore
      }
    }
  }
}
