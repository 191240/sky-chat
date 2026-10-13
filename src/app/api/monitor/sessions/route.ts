import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { summarizePayload } from '@/lib/monitor';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get('sessionId');

  if (!sessionId) {
    const sessions = await prisma.monitorEvent.groupBy({
      by: ['sessionId'],
      _count: { id: true },
      _max: { timestamp: true },
      orderBy: { _max: { timestamp: 'desc' } },
      take: 50,
    });

    return NextResponse.json({
      sessions: sessions.map((s) => ({
        sessionId: s.sessionId,
        eventCount: s._count.id,
        lastSeen: s._max.timestamp?.getTime(),
      })),
    });
  }

  const events = await prisma.monitorEvent.findMany({
    where: { sessionId },
    orderBy: { timestamp: 'asc' },
    take: 200,
  });

  const messages = await prisma.chatMessage.findMany({
    where: { traceId: { in: events.map((e) => e.traceId).filter(Boolean) as string[] } },
    orderBy: { createdAt: 'asc' },
  });

  return NextResponse.json({
    sessionId,
    events: events.map((e) => ({
      id: e.id,
      type: e.type,
      traceId: e.traceId,
      timestamp: e.timestamp.getTime(),
      summary: summarizePayload(e.type, JSON.parse(e.payload)),
      payload: JSON.parse(e.payload),
    })),
    messages: messages.map((m) => ({
      role: m.role,
      content: m.content.slice(0, 200),
      traceId: m.traceId,
      createdAt: m.createdAt.toISOString(),
    })),
  });
}
