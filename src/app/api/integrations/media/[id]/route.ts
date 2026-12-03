import fs from 'fs';
import { Readable } from 'stream';
import { NextRequest, NextResponse } from 'next/server';
import { getStagedMedia } from '@/lib/integrations/mediaPipeline';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function HEAD(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const media = getStagedMedia(id);
  if (!media) {
    return new NextResponse(null, { status: 404 });
  }
  return new NextResponse(null, {
    status: 200,
    headers: {
      'Content-Type': media.mimeType,
      'Content-Length': String(media.sizeBytes),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=3600'
    }
  });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const media = getStagedMedia(id);
  if (!media) {
    return NextResponse.json({ error: 'Mídia não encontrada ou expirada.' }, { status: 404 });
  }

  const total = media.sizeBytes;
  const rangeHeader = req.headers.get('range');

  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
      if (start <= end && start < total) {
        const chunkSize = end - start + 1;
        const stream = fs.createReadStream(media.filePath, { start, end });
        const webStream = Readable.toWeb(stream) as unknown as ReadableStream;
        return new NextResponse(webStream, {
          status: 206,
          headers: {
            'Content-Type': media.mimeType,
            'Content-Length': String(chunkSize),
            'Content-Range': `bytes ${start}-${end}/${total}`,
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'private, max-age=3600'
          }
        });
      }
    }
  }

  const stream = fs.createReadStream(media.filePath);
  const webStream = Readable.toWeb(stream) as unknown as ReadableStream;
  return new NextResponse(webStream, {
    status: 200,
    headers: {
      'Content-Type': media.mimeType,
      'Content-Length': String(total),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=3600'
    }
  });
}
