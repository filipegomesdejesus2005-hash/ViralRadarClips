import type { NextRequest } from 'next/server';
import { forwardToExpressApp } from '@/lib/expressBridge';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  return forwardToExpressApp(req);
}

export async function POST(req: NextRequest) {
  return forwardToExpressApp(req);
}

export async function PUT(req: NextRequest) {
  return forwardToExpressApp(req);
}

export async function DELETE(req: NextRequest) {
  return forwardToExpressApp(req);
}

export async function HEAD(req: NextRequest) {
  return forwardToExpressApp(req);
}
