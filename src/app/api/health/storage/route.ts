import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/integrations/session';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { isPostgresConfigured, dbQuery } = require('@/../services/postgresDb') as {
  isPostgresConfigured: () => boolean;
  dbQuery: (text: string) => Promise<{ rows: unknown[] }>;
};

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { pruneVercelBlobStorage } = require('@/../services/blobStorageManager') as {
  pruneVercelBlobStorage: (opts?: { forceAllCache?: boolean }) => Promise<{
    deletedCount: number;
    remainingCount: number;
    remainingBytes: number;
  }>;
};

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const postgresConfigured = isPostgresConfigured();
  let postgresConnected = false;

  if (postgresConfigured) {
    try {
      await dbQuery('SELECT 1');
      postgresConnected = true;
    } catch {
      postgresConnected = false;
    }
  }

  const requestedPurge = req.nextUrl.searchParams.get('purge') === '1';
  const isAuthenticated = Boolean(getAuthenticatedUser(req));
  const forcePurge = requestedPurge && isAuthenticated;
  const blobConfigured = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
  const blobStats = blobConfigured
    ? await pruneVercelBlobStorage({ forceAllCache: forcePurge })
    : { deletedCount: 0, remainingCount: 0, remainingBytes: 0 };

  return NextResponse.json({
    ok: true,
    postgresConfigured,
    postgresConnected,
    blobConfigured,
    blobDeletedCount: blobStats.deletedCount,
    blobRemainingCount: blobStats.remainingCount,
    blobRemainingMB: Math.round((blobStats.remainingBytes / (1024 * 1024)) * 100) / 100
  });
}
