import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { summarizePayload } from '@/lib/monitor';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const type = searchParams.get('type');
  const limit = Math.min(Number(searchParams.get('limit') ?? 50), 200);

  const events = await prisma.monitorEvent.findMany({
    where: type ? { type } : undefined,
    orderBy: { timestamp: 'desc' },
    take: limit,
  });

  return NextResponse.json({
    events: events.map((e) => ({
      id: e.id,
      appId: e.appId,
      type: e.type,
      sessionId: e.sessionId,
      traceId: e.traceId,
      timestamp: e.timestamp.getTime(),
      payload: JSON.parse(e.payload),
      summary: summarizePayload(e.type, JSON.parse(e.payload)),
      createdAt: e.createdAt.toISOString(),
    })),
  });
}
