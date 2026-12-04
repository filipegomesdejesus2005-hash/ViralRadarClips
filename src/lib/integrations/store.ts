import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { NextRequest, NextResponse } from 'next/server';
import type {
  PublicSocialAccount,
  PublishJobRecord,
  SocialAccountRecord,
  SocialProvider
} from './types';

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

  updateAccountTokens(
    userId: string,
    provider: SocialProvider,
    tokens: { accessToken: string; refreshToken?: string | null; expiresAt: number | null; scopes?: string[] }
  ): SocialAccountRecord | null {
    const existing = this.getAccount(userId, provider);
    if (!existing) return null;
    return this.upsertAccount({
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

  getJob(jobId: string, userId?: string): PublishJobRecord | null {
    const data = this.readDisk();
    const job = data.jobs[jobId] || null;
    if (!job) return null;
    if (userId && job.userId !== userId) return null;
    return job;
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

  /**
   * Hidrata contas conectadas a partir de cookie HttpOnly criptografado (AES-256-GCM)
   * quando uma nova instância serverless da Vercel sobe com /tmp vazio.
   */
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

  /**
   * Sincroniza as contas conectadas do usuário em cookie HttpOnly criptografado (AES-256-GCM)
   * para persistir entre cold starts serverless sem expor tokens ao cliente.
   */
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
