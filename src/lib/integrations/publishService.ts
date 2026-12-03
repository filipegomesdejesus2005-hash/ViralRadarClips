import crypto from 'crypto';
import { getStagedMedia } from './mediaPipeline';
import { getProviderAdapter } from './providers';
import { getSocialIntegrationsStore } from './store';
import { withAutoRefresh } from './tokenManager';
import type {
  ClipValidationResult,
  PublishJobRecord,
  PublishJobTarget,
  PublishMetadataByProvider,
  PublishTargetState,
  SocialProvider
} from './types';

function computeOverallJobStatus(targets: PublishJobTarget[]): PublishTargetState {
  if (targets.some((t) => t.status === 'publishing')) return 'publishing';
  if (targets.some((t) => t.status === 'pending')) return 'pending';
  if (targets.every((t) => t.status === 'published')) return 'published';
  if (targets.every((t) => t.status === 'error')) return 'error';
  return 'published';
}

export function validatePublishRequest(params: {
  userId: string;
  providers: SocialProvider[];
  stagedMediaId: string;
  metadata: PublishMetadataByProvider;
}): {
  ok: boolean;
  error?: string;
  validationByProvider?: Record<string, ClipValidationResult>;
} {
  const store = getSocialIntegrationsStore();
  const media = getStagedMedia(params.stagedMediaId);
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

  return { ok: true, validationByProvider };
}

export function startAsyncPublishJob(params: {
  userId: string;
  providers: SocialProvider[];
  stagedMediaId: string;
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
    stagedMediaId: params.stagedMediaId,
    clipTitle: params.clipTitle || 'Clipe Viral',
    status: 'pending',
    targets,
    createdAt: now,
    updatedAt: now
  };

  store.createJob(job);

  // Dispara execução assíncrona em background sem bloquear a resposta HTTP
  queueMicrotask(() => {
    void executePublishJob(job.id, params.userId, params.stagedMediaId, params.metadata);
  });

  return job;
}

async function executePublishJob(
  jobId: string,
  userId: string,
  stagedMediaId: string,
  metadata: PublishMetadataByProvider
): Promise<void> {
  const store = getSocialIntegrationsStore();
  const media = getStagedMedia(stagedMediaId);
  const currentJob = store.getJob(jobId, userId);
  if (!currentJob) return;

  if (!media) {
    store.updateJob(jobId, (job) => ({
      ...job,
      status: 'error',
      targets: job.targets.map((t) => ({
        ...t,
        status: 'error',
        errorMessage: 'Arquivo de vídeo expirou antes da publicação.',
        updatedAt: new Date().toISOString()
      }))
    }));
    return;
  }

  const updateTarget = (
    provider: SocialProvider,
    patch: Partial<PublishJobTarget>
  ) => {
    store.updateJob(jobId, (job) => {
      const nextTargets = job.targets.map((t) =>
        t.provider === provider ? { ...t, ...patch, updatedAt: new Date().toISOString() } : t
      );
      return {
        ...job,
        targets: nextTargets,
        status: computeOverallJobStatus(nextTargets)
      };
    });
  };

  await Promise.all(
    currentJob.targets.map(async (target) => {
      updateTarget(target.provider, { status: 'publishing', errorMessage: null });
      const adapter = getProviderAdapter(target.provider);
      try {
        const outcome = await withAutoRefresh(
          userId,
          target.provider,
          async ({ account, accessToken }) =>
            adapter.publishVideo({ account, accessToken, media, metadata })
        );
        updateTarget(target.provider, {
          status: 'published',
          externalPostId: outcome.externalPostId,
          externalUrl: outcome.externalUrl,
          errorMessage: null
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : `Falha ao publicar em ${adapter.label}.`;
        updateTarget(target.provider, {
          status: 'error',
          errorMessage: message
        });
      }
    })
  );
}
