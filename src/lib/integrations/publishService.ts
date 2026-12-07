import crypto from 'crypto';
import fs from 'fs';
import { head } from '@vercel/blob';
import { waitUntil } from '@vercel/functions';
import {
  cleanupRemoteBlobIfTemporary,
  ensureStagedMediaAvailable
} from './mediaPipeline';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { safePutBlob } = require('../../../services/blobStorageManager') as {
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

function computeOverallJobStatus(targets: PublishJobTarget[]): PublishTargetState {
  if (targets.some((t) => t.status === 'publishing')) return 'publishing';
  if (targets.some((t) => t.status === 'pending')) return 'pending';
  if (targets.every((t) => t.status === 'published')) return 'published';
  if (targets.every((t) => t.status === 'error')) return 'error';
  return 'published';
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

export function startAsyncPublishJob(params: {
  userId: string;
  providers: SocialProvider[];
  media: StagedMediaRecord;
  clipTitle: string;
  metadata: PublishMetadataByProvider;
}): PublishJobRecord {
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

  store.createJob(job);

  // Usa waitUntil do @vercel/functions para manter a Function viva no Fluid Compute até concluir todos os uploads
  const backgroundPromise = (async () => {
    await store.saveJobToPostgres(job);
    await syncJobToRemoteBlob(job);
    await executePublishJob(job.id, params.userId, params.media, params.metadata);
  })();

  waitUntil(backgroundPromise);

  return job;
}

async function executePublishJob(
  jobId: string,
  userId: string,
  media: StagedMediaRecord,
  metadata: PublishMetadataByProvider
): Promise<void> {
  const store = getSocialIntegrationsStore();
  const currentJob = store.getJob(jobId, userId);
  if (!currentJob) return;

  const updateTarget = async (
    provider: SocialProvider,
    patch: Partial<PublishJobTarget>
  ) => {
    const updated = store.updateJob(jobId, (job) => {
      const nextTargets = job.targets.map((t) =>
        t.provider === provider ? { ...t, ...patch, updatedAt: new Date().toISOString() } : t
      );
      return {
        ...job,
        targets: nextTargets,
        status: computeOverallJobStatus(nextTargets)
      };
    });
    if (updated) {
      await store.saveJobToPostgres(updated);
      await syncJobToRemoteBlob(updated);
    }
  };

  try {
    await Promise.all(
      currentJob.targets.map(async (target) => {
        await updateTarget(target.provider, { status: 'publishing', errorMessage: null });
        const adapter = getProviderAdapter(target.provider);
        try {
          const outcome = await withAutoRefresh(
            userId,
            target.provider,
            async ({ account, accessToken }) =>
              adapter.publishVideo({ account, accessToken, media, metadata })
          );
          await updateTarget(target.provider, {
            status: 'published',
            externalPostId: outcome.externalPostId,
            externalUrl: outcome.externalUrl,
            errorMessage: null
          });
        } catch (err) {
          const message =
            err instanceof Error ? err.message : `Falha ao publicar em ${adapter.label}.`;
          await updateTarget(target.provider, {
            status: 'error',
            errorMessage: message
          });
        }
      })
    );
  } finally {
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
