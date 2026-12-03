import { NextRequest, NextResponse } from 'next/server';
import { isSafeStagedFileName, mimeForFile, readStagedFile } from '@/lib/tregMediaStaging';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ file: string }> }
) {
  const { file } = await params;
  if (!isSafeStagedFileName(file)) {
    return new NextResponse('Not found', { status: 404 });
  }

  const buffer = await readStagedFile(file);
  if (!buffer) {
    return new NextResponse('Not found', { status: 404 });
  }

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': mimeForFile(file),
      'Content-Length': String(buffer.length),
      'Cache-Control': 'private, max-age=3600'
    }
  });
}
