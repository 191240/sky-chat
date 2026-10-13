import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

interface SsePayload {
  ttfb?: number;
  ttlb?: number;
  stallCount?: number;
  stallDuration?: number;
  url?: string;
}

interface ToolCallPayload {
  toolName?: string;
  status?: 'success' | 'error';
  durationMs?: number;
  output?: string;
  error?: string;
}

interface AgentRunPayload {
  toolCount?: number;
  toolFailed?: number;
  totalToolDuration?: number;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const hours = Math.min(Number(searchParams.get('hours') ?? 24), 168);
  const since = new Date(Date.now() - hours * 3600_000);

  const events = await prisma.monitorEvent.findMany({
    where: { timestamp: { gte: since } },
    orderBy: { timestamp: 'desc' },
  });

  const byType: Record<string, number> = {};
  const sseMetrics: SsePayload[] = [];
  const toolCalls: ToolCallPayload[] = [];
  const agentRuns: AgentRunPayload[] = [];
  const errors: Array<{ id: string; message: string; timestamp: number }> = [];
  const sessions = new Set<string>();

  for (const e of events) {
    byType[e.type] = (byType[e.type] ?? 0) + 1;
    sessions.add(e.sessionId);

    if (e.type === 'sse') {
      try {
        sseMetrics.push(JSON.parse(e.payload) as SsePayload);
      } catch {
        /* ignore */
      }
    }

    if (e.type === 'tool_call') {
      try {
        toolCalls.push(JSON.parse(e.payload) as ToolCallPayload);
      } catch {
        /* ignore */
      }
    }

    if (e.type === 'agent_run') {
      try {
        agentRuns.push(JSON.parse(e.payload) as AgentRunPayload);
      } catch {
        /* ignore */
      }
    }

    if (e.type === 'error') {
      try {
        const p = JSON.parse(e.payload) as { message?: string };
        errors.push({ id: e.id, message: p.message ?? 'unknown', timestamp: e.timestamp.getTime() });
      } catch {
        /* ignore */
      }
    }
  }

  const avg = (arr: number[]) =>
    arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0;

  // ===== SSE 指标 =====
  const validTtfb = sseMetrics.filter((m) => (m.ttfb ?? -1) >= 0).map((m) => m.ttfb!);
  const validTtlb = sseMetrics.map((m) => m.ttlb ?? 0).filter((v) => v > 0);

  // ===== 工具调用指标 =====
  const toolSuccess = toolCalls.filter((t) => t.status === 'success');
  const toolFailed = toolCalls.filter((t) => t.status === 'error');
  const byTool: Record<string, { count: number; success: number; failed: number; avgDuration: number }> = {};
  for (const tc of toolCalls) {
    const name = tc.toolName ?? 'unknown';
    if (!byTool[name]) byTool[name] = { count: 0, success: 0, failed: 0, avgDuration: 0 };
    byTool[name].count++;
    if (tc.status === 'success') byTool[name].success++;
    if (tc.status === 'error') byTool[name].failed++;
  }
  // 计算各工具平均耗时
  const durationByTool: Record<string, number[]> = {};
  for (const tc of toolCalls) {
    const name = tc.toolName ?? 'unknown';
    if (!durationByTool[name]) durationByTool[name] = [];
    if (tc.durationMs != null) durationByTool[name].push(tc.durationMs);
  }
  for (const name of Object.keys(byTool)) {
    byTool[name].avgDuration = avg(durationByTool[name] ?? []);
  }

  // ===== Agent 运行指标 =====
  const totalAgentRuns = agentRuns.length;
  const avgToolCount = avg(agentRuns.map((r) => r.toolCount ?? 0));
  const avgToolDuration = avg(agentRuns.map((r) => r.totalToolDuration ?? 0));
  const totalPromptTokens = agentRuns.reduce((sum, r) => sum + (r.promptTokens ?? 0), 0);
  const totalCompletionTokens = agentRuns.reduce((sum, r) => sum + (r.completionTokens ?? 0), 0);
  const totalTokens = totalPromptTokens + totalCompletionTokens;
  const runsWithTools = agentRuns.filter((r) => (r.toolCount ?? 0) > 0).length;
  const toolUsageRate = totalAgentRuns ? Math.round((runsWithTools / totalAgentRuns) * 100) : 0;

  // 按小时 SSE 趋势
  const hourly: Record<string, { count: number; ttfbSum: number; ttlbSum: number }> = {};
  for (const e of events.filter((x) => x.type === 'sse')) {
    const hour = e.timestamp.toISOString().slice(0, 13);
    if (!hourly[hour]) hourly[hour] = { count: 0, ttfbSum: 0, ttlbSum: 0 };
    hourly[hour].count++;
    try {
      const p = JSON.parse(e.payload) as SsePayload;
      if ((p.ttfb ?? -1) >= 0) hourly[hour].ttfbSum += p.ttfb!;
      if (p.ttlb) hourly[hour].ttlbSum += p.ttlb;
    } catch {
      /* ignore */
    }
  }

  const trend = Object.entries(hourly)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([hour, v]) => ({
      hour,
      count: v.count,
      avgTtfb: v.count ? Math.round(v.ttfbSum / v.count) : 0,
      avgTtlb: v.count ? Math.round(v.ttlbSum / v.count) : 0,
    }));

  return NextResponse.json({
    periodHours: hours,
    totalEvents: events.length,
    uniqueSessions: sessions.size,
    byType,
    sse: {
      count: sseMetrics.length,
      avgTtfb: avg(validTtfb),
      avgTtlb: avg(validTtlb),
      avgStallCount: avg(sseMetrics.map((m) => m.stallCount ?? 0)),
    },
    // ===== 新增：Agent 可观测性指标 =====
    agent: {
      totalRuns: totalAgentRuns,
      runsWithTools,
      toolUsageRate, // 百分比
      avgToolCount,
      avgToolDuration,
      tokenUsage: {
        prompt: totalPromptTokens,
        completion: totalCompletionTokens,
        total: totalTokens,
      },
    },
    tools: {
      total: toolCalls.length,
      success: toolSuccess.length,
      failed: toolFailed.length,
      failureRate: toolCalls.length ? Math.round((toolFailed.length / toolCalls.length) * 100) : 0,
      avgDuration: avg(toolCalls.map((t) => t.durationMs ?? 0)),
      byTool: Object.entries(byTool).map(([name, v]) => ({ name, ...v })),
    },
    errors: errors.slice(0, 20),
    trend,
    recentSse: events
      .filter((e) => e.type === 'sse')
      .slice(0, 15)
      .map((e) => {
        let p: SsePayload = {};
        try {
          p = JSON.parse(e.payload) as SsePayload;
        } catch {
          /* ignore */
        }
        return {
          id: e.id,
          sessionId: e.sessionId,
          traceId: e.traceId,
          timestamp: e.timestamp.getTime(),
          ttfb: p.ttfb,
          ttlb: p.ttlb,
          stallCount: p.stallCount,
          url: p.url,
        };
      }),
    // 最近工具调用记录
    recentToolCalls: events
      .filter((e) => e.type === 'tool_call')
      .slice(0, 20)
      .map((e) => {
        let p: ToolCallPayload = {};
        try {
          p = JSON.parse(e.payload) as ToolCallPayload;
        } catch {
          /* ignore */
        }
        return {
          id: e.id,
          traceId: e.traceId,
          toolName: p.toolName,
          status: p.status,
          durationMs: p.durationMs,
          timestamp: e.timestamp.getTime(),
        };
      }),
  });
}
