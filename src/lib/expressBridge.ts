import http from 'http';
import type { AddressInfo } from 'net';
import type { NextRequest } from 'next/server';

// Carrega a aplicação Express existente (server.js) em modo serverless
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createApp } = require('../../server') as {
  createApp: (deps?: { serverlessMode?: boolean }) => http.RequestListener;
};

let internalBaseUrlPromise: Promise<string> | null = null;

function getInternalBaseUrl(): Promise<string> {
  if (!internalBaseUrlPromise) {
    internalBaseUrlPromise = new Promise<string>((resolve, reject) => {
      const app = createApp({ serverlessMode: true });
      const server = http.createServer(app);
      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => {
        server.unref();
        const addr = server.address() as AddressInfo;
        resolve(`http://127.0.0.1:${addr.port}`);
      });
    });
  }
  return internalBaseUrlPromise;
}

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
  'content-length'
]);

export async function forwardToExpressApp(req: NextRequest): Promise<Response> {
  const baseUrl = await getInternalBaseUrl();
  const targetUrl = `${baseUrl}${req.nextUrl.pathname}${req.nextUrl.search}`;

  const forwardHeaders = new Headers();
  req.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lower) || lower === 'host') return;
    forwardHeaders.set(key, value);
  });

  const originalHost = req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
  const originalProto =
    req.headers.get('x-forwarded-proto') ||
    req.nextUrl.protocol.replace(':', '') ||
    'https';

  if (originalHost) {
    forwardHeaders.set('x-forwarded-host', originalHost);
  }
  forwardHeaders.set('x-forwarded-proto', originalProto);

  const method = req.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const bodyBuffer = hasBody ? await req.arrayBuffer() : undefined;

  const upstream = await fetch(targetUrl, {
    method,
    headers: forwardHeaders,
    body: bodyBuffer && bodyBuffer.byteLength > 0 ? bodyBuffer : undefined,
    redirect: 'manual'
  });

  const responseHeaders = new Headers();
  upstream.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (lower === 'set-cookie' || HOP_BY_HOP_HEADERS.has(lower)) return;
    responseHeaders.set(key, value);
  });

  const setCookies =
    typeof upstream.headers.getSetCookie === 'function'
      ? upstream.headers.getSetCookie()
      : [];
  for (const cookie of setCookies) {
    responseHeaders.append('set-cookie', cookie);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: responseHeaders
  });
}
