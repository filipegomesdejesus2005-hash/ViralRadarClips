import { NextResponse } from 'next/server';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { isPostgresConfigured, dbQuery } = require('@/../services/postgresDb') as {
  isPostgresConfigured: () => boolean;
  dbQuery: (text: string) => Promise<{ rows: unknown[] }>;
};

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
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

  return NextResponse.json({
    ok: true,
    postgresConfigured,
    postgresConnected,
    blobConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN)
  });
}
