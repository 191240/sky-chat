import type { MonitorEvent } from '@demo/sky-monitor-sdk';

export interface ReportBody {
  appId: string;
  events: MonitorEvent[];
}

export function validateReportBody(body: unknown): body is ReportBody {
  if (!body || typeof body !== 'object') return false;
  const b = body as Record<string, unknown>;
  return typeof b.appId === 'string' && Array.isArray(b.events);
}

export function summarizePayload(type: string, payload: unknown): string {
  if (type === 'sse' && payload && typeof payload === 'object') {
    const p = payload as Record<string, unknown>;
    return `TTFB=${p.ttfb}ms TTLB=${p.ttlb}ms stall=${p.stallCount}`;
  }
  if (type === 'error' && payload && typeof payload === 'object') {
    return String((payload as Record<string, unknown>).message ?? 'error');
  }
  if (type === 'tool_call' && payload && typeof payload === 'object') {
    const p = payload as Record<string, unknown>;
    const status = p.status === 'success' ? 'OK' : 'FAIL';
    return `${p.toolName} [${status}] ${p.durationMs}ms`;
  }
  if (type === 'agent_run' && payload && typeof payload === 'object') {
    const p = payload as Record<string, unknown>;
    return `tools=${p.toolCount} failed=${p.toolFailed} tokens=${p.totalTokens}`;
  }
  const raw = JSON.stringify(payload);
  return raw.length > 120 ? raw.slice(0, 120) + '…' : raw;
}
