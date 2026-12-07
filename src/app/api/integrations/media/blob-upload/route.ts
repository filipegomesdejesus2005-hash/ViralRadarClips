import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/integrations/session';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { pruneVercelBlobStorage } = require('@/../services/blobStorageManager') as {
  pruneVercelBlobStorage: () => Promise<unknown>;
};

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Sessão não autenticada.' }, { status: 401 });
  }
  return NextResponse.json({
    enabled: Boolean(process.env.BLOB_READ_WRITE_TOKEN)
  });
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as HandleUploadBody;

  try {
    const jsonResponse = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async () => {
        const user = getAuthenticatedUser(req);
        if (!user) {
          throw new Error('Sessão não autenticada para upload.');
        }
        await pruneVercelBlobStorage();
        return {
          allowedContentTypes: [
            'video/mp4',
            'video/webm',
            'video/quicktime',
            'application/octet-stream'
          ],
          maximumSizeInBytes: 250 * 1024 * 1024, // 250 MB direto para o Vercel Blob
          addRandomSuffix: true,
          tokenPayload: JSON.stringify({ userId: user.userId })
        };
      },
      onUploadCompleted: async () => {
        // O staging/publicação consome a URL pública retornada diretamente ao cliente
      }
    });

    return NextResponse.json(jsonResponse);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Falha ao autorizar upload no Vercel Blob.' },
      { status: 400 }
    );
  }
}
