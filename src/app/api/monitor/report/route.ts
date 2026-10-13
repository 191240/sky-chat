import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { validateReportBody } from '@/lib/monitor';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    if (!validateReportBody(body)) {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
    }

    const { appId, events } = body;

    if (events.length === 0) {
      return NextResponse.json({ ok: true, count: 0 });
    }

    await prisma.monitorEvent.createMany({
      data: events.map((evt) => ({
        appId,
        type: evt.type,
        sessionId: evt.sessionId,
        traceId: evt.traceId ?? null,
        timestamp: new Date(evt.timestamp),
        payload: JSON.stringify(evt.payload),
      })),
    });

    return NextResponse.json({ ok: true, count: events.length });
  } catch (err) {
    console.error('[monitor/report]', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/** CORS preflight for sendBeacon from other origins (dev) */
export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}
