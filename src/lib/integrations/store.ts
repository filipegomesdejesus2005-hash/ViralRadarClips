import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { NextRequest, NextResponse } from 'next/server';
import type {
  PublicSocialAccount,
  PublishJobRecord,
  PublishJobTarget,
  SocialAccountRecord,
  SocialProvider
} from './types';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { isPostgresConfigured, dbQuery } = require('../../../services/postgresDb') as {
  isPostgresConfigured: () => boolean;
  dbQuery: <R = Record<string, unknown>>(
    text: string,
    params?: unknown[]
  ) => Promise<{ rows: R[] }>;
};

const SOCIAL_ACCOUNTS_COOKIE = 'vr_social_accs';
const DEFAULT_STORE_PATH = process.env.VERCEL
  ? path.join(os.tmpdir(), 'viral-radar-data', 'social-integrations.json')
  : path.join(process.cwd(), '.data', 'social-integrations.json');
const MAX_STORED_JOBS = 200;

interface PersistedData {
  version: 1;
  accounts: Record<string, SocialAccountRecord>;
  jobs: Record<string, PublishJobRecord>;
}

interface DbSocialAccountRow {
  user_id: string;
  provider: SocialProvider;
  id: string;
  provider_account_id: string;
  handle: string;
  display_name: string;
  avatar_url: string | null;
  access_token_enc: string;
  refresh_token_enc: string | null;
  expires_at: string | number | null;
  scopes_json: string[];
  meta_json: SocialAccountRecord['meta'];
  created_at: Date | string;
  updated_at: Date | string;
}

interface DbPublishJobRow {
  id: string;
  user_id: string;
  staged_media_id: string;
  clip_title: string;
  status: PublishJobRecord['status'];
  targets_json: PublishJobTarget[];
  created_at: Date | string;
  updated_at: Date | string;
}

function getEncryptionKey(): Buffer {
  const raw =
    process.env.INTEGRATIONS_ENCRYPTION_KEY ||
    process.env.SESSION_SECRET ||
    process.env.KICK_CLIENT_SECRET ||
    process.env.TWITCH_CLIENT_SECRET ||
    'viral-radar-local-encryption-key';
  return crypto.createHash('sha256').update(raw).digest();
}

function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function decryptSecret(stored: string): string {
  if (!stored.startsWith('enc:v1:')) return stored;
  const parts = stored.slice('enc:v1:'.length).split('.');
  if (parts.length !== 3) return '';
  try {
    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const ciphertext = Buffer.from(parts[2], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

function accountKey(userId: string, provider: SocialProvider): string {
  return `${userId}::${provider}`;
}

function toIsoString(val: Date | string): string {
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

export function toPublicSocialAccount(account: SocialAccountRecord): PublicSocialAccount {
  return {
    id: account.id,
    provider: account.provider,
    providerAccountId: account.providerAccountId,
    handle: account.handle,
    displayName: account.displayName,
    avatarUrl: account.avatarUrl,
    expiresAt: account.expiresAt,
    scopes: account.scopes,
    connectedAt: account.createdAt,
    updatedAt: account.updatedAt
  };
}

export class SocialIntegrationsStore {
  private readonly storePath: string;

  constructor(storePath = DEFAULT_STORE_PATH) {
    this.storePath = storePath;
  }

  private readDisk(): PersistedData {
    try {
      if (!fs.existsSync(this.storePath)) {
        return { version: 1, accounts: {}, jobs: {} };
      }
      const raw = JSON.parse(fs.readFileSync(this.storePath, 'utf8')) as Partial<PersistedData>;
      return {
        version: 1,
        accounts: raw.accounts && typeof raw.accounts === 'object' ? raw.accounts : {},
        jobs: raw.jobs && typeof raw.jobs === 'object' ? raw.jobs : {}
      };
    } catch {
      return { version: 1, accounts: {}, jobs: {} };
    }
  }

  private writeDisk(data: PersistedData): void {
    fs.mkdirSync(path.dirname(this.storePath), { recursive: true });
    const tmpPath = `${this.storePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, this.storePath);
  }

  private hydrateAccount(raw: SocialAccountRecord): SocialAccountRecord {
    return {
      ...raw,
      accessToken: decryptSecret(raw.accessToken),
      refreshToken: raw.refreshToken ? decryptSecret(raw.refreshToken) : null
    };
  }

  private dehydrateAccount(account: SocialAccountRecord): SocialAccountRecord {
    return {
      ...account,
      accessToken: encryptSecret(account.accessToken),
      refreshToken: account.refreshToken ? encryptSecret(account.refreshToken) : null
    };
  }

  private mapDbRowToAccount(row: DbSocialAccountRow): SocialAccountRecord {
    return {
      id: row.id,
      userId: row.user_id,
      provider: row.provider,
      providerAccountId: row.provider_account_id,
      handle: row.handle,
      displayName: row.display_name,
      avatarUrl: row.avatar_url,
      accessToken: decryptSecret(row.access_token_enc),
      refreshToken: row.refresh_token_enc ? decryptSecret(row.refresh_token_enc) : null,
      expiresAt: row.expires_at != null ? Number(row.expires_at) : null,
      scopes: Array.isArray(row.scopes_json) ? row.scopes_json : [],
      meta: row.meta_json || undefined,
      createdAt: toIsoString(row.created_at),
      updatedAt: toIsoString(row.updated_at)
    };
  }

  private mapDbRowToJob(row: DbPublishJobRow): PublishJobRecord {
    return {
      id: row.id,
      userId: row.user_id,
      stagedMediaId: row.staged_media_id,
      clipTitle: row.clip_title,
      status: row.status,
      targets: Array.isArray(row.targets_json) ? row.targets_json : [],
      createdAt: toIsoString(row.created_at),
      updatedAt: toIsoString(row.updated_at)
    };
  }

  /**
   * Carrega contas do usuário a partir do PostgreSQL (quando configurado) ou cookie HttpOnly,
   * mantendo o cache local sincronizado para leituras subsequentes na mesma requisição.
   */
  async hydrateUser(req: NextRequest | null, userId: string): Promise<void> {
    if (isPostgresConfigured()) {
      try {
        const { rows } = await dbQuery<DbSocialAccountRow>(
          'SELECT * FROM social_accounts WHERE user_id = $1',
          [userId]
        );
        const data = this.readDisk();
        for (const key of Object.keys(data.accounts)) {
          if (key.startsWith(`${userId}::`)) {
            delete data.accounts[key];
          }
        }
        for (const row of rows) {
          const acc = this.mapDbRowToAccount(row);
          data.accounts[accountKey(userId, acc.provider)] = this.dehydrateAccount(acc);
        }
        this.writeDisk(data);

        // Migração automática única: se o banco estava vazio mas havia cookie HttpOnly, salva no Postgres
        if (rows.length === 0 && req) {
          this.hydrateFromRequestCookie(req, userId);
          const migrated = this.listUserAccounts(userId);
          for (const acc of migrated) {
            await this.persistAccountToPostgres(acc);
          }
        }
        return;
      } catch (err) {
        console.error('Erro ao hidratar contas sociais do PostgreSQL:', err);
      }
    }

    if (req) {
      this.hydrateFromRequestCookie(req, userId);
    }
  }

  private async persistAccountToPostgres(record: SocialAccountRecord): Promise<void> {
    if (!isPostgresConfigured()) return;
    const encAccess = encryptSecret(record.accessToken);
    const encRefresh = record.refreshToken ? encryptSecret(record.refreshToken) : null;
    await dbQuery(
      `INSERT INTO social_accounts (
        user_id, provider, id, provider_account_id, handle, display_name, avatar_url,
        access_token_enc, refresh_token_enc, expires_at, scopes_json, meta_json, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13::timestamptz,$14::timestamptz)
      ON CONFLICT (user_id, provider) DO UPDATE SET
        provider_account_id = EXCLUDED.provider_account_id,
        handle = EXCLUDED.handle,
        display_name = EXCLUDED.display_name,
        avatar_url = EXCLUDED.avatar_url,
        access_token_enc = EXCLUDED.access_token_enc,
        refresh_token_enc = EXCLUDED.refresh_token_enc,
        expires_at = EXCLUDED.expires_at,
        scopes_json = EXCLUDED.scopes_json,
        meta_json = EXCLUDED.meta_json,
        updated_at = EXCLUDED.updated_at`,
      [
        record.userId,
        record.provider,
        record.id,
        record.providerAccountId,
        record.handle,
        record.displayName,
        record.avatarUrl,
        encAccess,
        encRefresh,
        record.expiresAt,
        JSON.stringify(record.scopes || []),
        JSON.stringify(record.meta || {}),
        record.createdAt,
        record.updatedAt
      ]
    );
  }

  getAccount(userId: string, provider: SocialProvider): SocialAccountRecord | null {
    const data = this.readDisk();
    const raw = data.accounts[accountKey(userId, provider)];
    return raw ? this.hydrateAccount(raw) : null;
  }

  listUserAccounts(userId: string): SocialAccountRecord[] {
    const data = this.readDisk();
    return Object.values(data.accounts)
      .filter((acc) => acc.userId === userId)
      .map((acc) => this.hydrateAccount(acc));
  }

  upsertAccount(
    input: Omit<SocialAccountRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): SocialAccountRecord {
    const data = this.readDisk();
    const key = accountKey(input.userId, input.provider);
    const existing = data.accounts[key];
    const now = new Date().toISOString();
    const record: SocialAccountRecord = {
      ...input,
      id: input.id || existing?.id || `acc_${crypto.randomBytes(8).toString('hex')}`,
      createdAt: existing?.createdAt || now,
      updatedAt: now
    };
    data.accounts[key] = this.dehydrateAccount(record);
    this.writeDisk(data);
    return record;
  }

  async upsertAccountPersisted(
    input: Omit<SocialAccountRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<SocialAccountRecord> {
    const record = this.upsertAccount(input);
    if (isPostgresConfigured()) {
      await this.persistAccountToPostgres(record).catch((err) => {
        console.error('Erro ao salvar conta social no PostgreSQL:', err);
      });
    }
    return record;
  }

  async updateAccountTokensPersisted(
    userId: string,
    provider: SocialProvider,
    tokens: { accessToken: string; refreshToken?: string | null; expiresAt: number | null; scopes?: string[] }
  ): Promise<SocialAccountRecord | null> {
    const existing = this.getAccount(userId, provider);
    if (!existing) return null;
    return this.upsertAccountPersisted({
      ...existing,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken !== undefined ? tokens.refreshToken : existing.refreshToken,
      expiresAt: tokens.expiresAt,
      scopes: tokens.scopes && tokens.scopes.length > 0 ? tokens.scopes : existing.scopes
    });
  }

  deleteAccount(userId: string, provider: SocialProvider): boolean {
    const data = this.readDisk();
    const key = accountKey(userId, provider);
    if (!data.accounts[key]) return false;
    delete data.accounts[key];
    this.writeDisk(data);
    return true;
  }

  async deleteAccountPersisted(userId: string, provider: SocialProvider): Promise<boolean> {
    const removed = this.deleteAccount(userId, provider);
    if (isPostgresConfigured()) {
      await dbQuery('DELETE FROM social_accounts WHERE user_id = $1 AND provider = $2', [
        userId,
        provider
      ]).catch((err) => {
        console.error('Erro ao remover conta social do PostgreSQL:', err);
      });
    }
    return removed;
  }

  createJob(job: PublishJobRecord): PublishJobRecord {
    const data = this.readDisk();
    data.jobs[job.id] = job;
    const jobIds = Object.values(data.jobs)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((j) => j.id);
    for (const staleId of jobIds.slice(MAX_STORED_JOBS)) {
      delete data.jobs[staleId];
    }
    this.writeDisk(data);
    return job;
  }

  async saveJobToPostgres(job: PublishJobRecord): Promise<void> {
    if (!isPostgresConfigured()) return;
    await dbQuery(
      `INSERT INTO publish_jobs (id, user_id, staged_media_id, clip_title, status, targets_json, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::timestamptz,$8::timestamptz)
       ON CONFLICT (id) DO UPDATE SET
         status = EXCLUDED.status,
         targets_json = EXCLUDED.targets_json,
         updated_at = EXCLUDED.updated_at`,
      [
        job.id,
        job.userId,
        job.stagedMediaId,
        job.clipTitle,
        job.status,
        JSON.stringify(job.targets || []),
        job.createdAt,
        job.updatedAt
      ]
    ).catch((err) => {
      console.error('Erro ao salvar publish_job no PostgreSQL:', err);
    });
  }

  getJob(jobId: string, userId?: string): PublishJobRecord | null {
    const data = this.readDisk();
    const job = data.jobs[jobId] || null;
    if (!job) return null;
    if (userId && job.userId !== userId) return null;
    return job;
  }

  async getJobPersisted(jobId: string, userId: string): Promise<PublishJobRecord | null> {
    if (isPostgresConfigured()) {
      try {
        const { rows } = await dbQuery<DbPublishJobRow>(
          'SELECT * FROM publish_jobs WHERE id = $1 AND user_id = $2 LIMIT 1',
          [jobId, userId]
        );
        if (rows[0]) {
          return this.mapDbRowToJob(rows[0]);
        }
      } catch (err) {
        console.error('Erro ao consultar publish_job no PostgreSQL:', err);
      }
    }
    return this.getJob(jobId, userId);
  }

  updateJob(jobId: string, updater: (job: PublishJobRecord) => PublishJobRecord): PublishJobRecord | null {
    const data = this.readDisk();
    const current = data.jobs[jobId];
    if (!current) return null;
    const next = updater({ ...current, updatedAt: new Date().toISOString() });
    data.jobs[jobId] = next;
    this.writeDisk(data);
    return next;
  }

  listUserJobs(userId: string, limit = 20): PublishJobRecord[] {
    const data = this.readDisk();
    return Object.values(data.jobs)
      .filter((job) => job.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  async listUserJobsPersisted(userId: string, limit = 20): Promise<PublishJobRecord[]> {
    if (isPostgresConfigured()) {
      try {
        const { rows } = await dbQuery<DbPublishJobRow>(
          'SELECT * FROM publish_jobs WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2',
          [userId, limit]
        );
        return rows.map((r) => this.mapDbRowToJob(r));
      } catch (err) {
        console.error('Erro ao listar publish_jobs no PostgreSQL:', err);
      }
    }
    return this.listUserJobs(userId, limit);
  }

  hydrateFromRequestCookie(req: NextRequest, userId: string): void {
    const rawCookie = req.cookies.get(SOCIAL_ACCOUNTS_COOKIE)?.value;
    if (!rawCookie) return;
    const decrypted = decryptSecret(rawCookie);
    if (!decrypted) return;

    try {
      const list = JSON.parse(decrypted) as SocialAccountRecord[];
      if (!Array.isArray(list) || list.length === 0) return;

      const data = this.readDisk();
      let changed = false;
      for (const acc of list) {
        if (!acc || acc.userId !== userId || !acc.provider || !acc.accessToken) continue;
        const key = accountKey(userId, acc.provider);
        if (!data.accounts[key]) {
          data.accounts[key] = this.dehydrateAccount(acc);
          changed = true;
        }
      }
      if (changed) {
        this.writeDisk(data);
      }
    } catch {
      // ignore invalid cookie
    }
  }

  syncAccountsToResponseCookie(res: NextResponse, userId: string): void {
    const accounts = this.listUserAccounts(userId);
    const isSecure =
      process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';

    if (accounts.length === 0) {
      res.cookies.set({
        name: SOCIAL_ACCOUNTS_COOKIE,
        value: '',
        httpOnly: true,
        sameSite: 'lax',
        secure: isSecure,
        path: '/',
        maxAge: 0
      });
      return;
    }

    const encrypted = encryptSecret(JSON.stringify(accounts));
    if (encrypted.length > 3800) return;

    res.cookies.set({
      name: SOCIAL_ACCOUNTS_COOKIE,
      value: encrypted,
      httpOnly: true,
      sameSite: 'lax',
      secure: isSecure,
      path: '/',
      maxAge: 90 * 24 * 60 * 60
    });
  }
}

let singletonStore: SocialIntegrationsStore | null = null;

export function getSocialIntegrationsStore(): SocialIntegrationsStore {
  if (!singletonStore) {
    singletonStore = new SocialIntegrationsStore();
  }
  return singletonStore;
}
