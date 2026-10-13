'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

interface Stats {
  totalEvents: number;
  uniqueSessions: number;
  byType: Record<string, number>;
  sse: { count: number; avgTtfb: number; avgTtlb: number; avgStallCount: number };
  agent: {
    totalRuns: number;
    runsWithTools: number;
    toolUsageRate: number;
    avgToolCount: number;
    avgToolDuration: number;
    tokenUsage: { prompt: number; completion: number; total: number };
  };
  tools: {
    total: number;
    success: number;
    failed: number;
    failureRate: number;
    avgDuration: number;
    byTool: Array<{ name: string; count: number; success: number; failed: number; avgDuration: number }>;
  };
  errors: Array<{ id: string; message: string; timestamp: number }>;
  trend: Array<{ hour: string; count: number; avgTtfb: number; avgTtlb: number }>;
  recentSse: Array<{
    id: string;
    sessionId: string;
    traceId: string | null;
    timestamp: number;
    ttfb: number;
    ttlb: number;
    stallCount: number;
  }>;
  recentToolCalls: Array<{
    id: string;
    traceId: string | null;
    toolName: string;
    status: string;
    durationMs: number;
    timestamp: number;
  }>;
}

interface SessionDetail {
  sessionId: string;
  events: Array<{ type: string; summary: string; timestamp: number; traceId: string | null }>;
  messages: Array<{ role: string; content: string; traceId: string | null }>;
}

const TOOL_LABELS: Record<string, string> = {
  get_current_time: '获取时间',
  calculator: '计算器',
  search_knowledge: '知识库',
};

function MetricCard({
  label,
  value,
  unit = '',
  accent = 'text-[var(--success)]',
}: {
  label: string;
  value: string | number;
  unit?: string;
  accent?: string;
}) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="text-xs uppercase tracking-wide text-[var(--muted)]">{label}</div>
      <div className={`text-2xl font-bold mt-1 ${accent}`}>
        {value}
        {unit && <span className="text-sm font-normal text-[var(--muted)] ml-1">{unit}</span>}
      </div>
    </div>
  );
}

function MiniBar({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-16 text-[var(--muted)] shrink-0 truncate">{label}</span>
      <div className="flex-1 h-2 bg-[var(--bg)] rounded-full overflow-hidden">
        <div className="h-full bg-[var(--accent)] rounded-full" style={{ width: `${pct}%` }} />
      </div>
      <span className="w-8 text-right">{value}</span>
    </div>
  );
}

export default function MonitorDashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [sessionId, setSessionId] = useState('');
  const [sessionDetail, setSessionDetail] = useState<SessionDetail | null>(null);
  const [loading, setLoading] = useState(true);

  const loadStats = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/monitor/stats?hours=24');
      setStats(await res.json());
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSession = useCallback(async (sid: string) => {
    if (!sid.trim()) return;
    const res = await fetch(`/api/monitor/sessions?sessionId=${encodeURIComponent(sid)}`);
    setSessionDetail(await res.json());
  }, []);

  useEffect(() => {
    loadStats();
    const t = setInterval(loadStats, 15000);
    return () => clearInterval(t);
  }, [loadStats]);

  const maxTrend = Math.max(...(stats?.trend.map((t) => t.count) ?? [1]), 1);
  const maxToolCount = Math.max(...(stats?.tools.byTool.map((t) => t.count) ?? [1]), 1);

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-[var(--border)] px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/" className="text-[var(--muted)] hover:text-white text-sm">
            ← 返回聊天
          </Link>
          <h1 className="text-lg font-bold">Agent 可观测性 Dashboard</h1>
        </div>
        <button
          onClick={loadStats}
          className="text-xs px-3 py-1.5 rounded-lg border border-[var(--border)] hover:border-[var(--accent)]"
        >
          刷新
        </button>
      </header>

      <main className="flex-1 p-4 max-w-6xl mx-auto w-full space-y-6">
        {loading && !stats && <p className="text-[var(--muted)] text-center py-12">加载中…</p>}

        {stats && (
          <>
            {/* ===== Agent 核心指标 ===== */}
            <section>
              <h2 className="text-sm font-semibold text-[var(--muted)] uppercase mb-3 flex items-center gap-2">
                <span className="w-1 h-4 bg-cyan-400 rounded-full" />
                Agent 运行指标
              </h2>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <MetricCard label="Agent 执行次数" value={stats.agent.totalRuns} accent="text-cyan-400" />
                <MetricCard label="工具调用率" value={stats.agent.toolUsageRate} unit="%" accent="text-cyan-400" />
                <MetricCard label="平均工具数/轮" value={stats.agent.avgToolCount} accent="text-cyan-400" />
                <MetricCard
                  label="Token 总消耗"
                  value={stats.agent.tokenUsage.total.toLocaleString()}
                  accent="text-cyan-400"
                />
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-3">
                <MetricCard label="工具调用总数" value={stats.tools.total} accent="text-emerald-400" />
                <MetricCard label="工具成功率" value={stats.tools.total ? 100 - stats.tools.failureRate : 0} unit="%" accent="text-emerald-400" />
                <MetricCard label="工具平均耗时" value={stats.tools.avgDuration} unit="ms" accent="text-emerald-400" />
                <MetricCard
                  label="平均工具耗时/轮"
                  value={stats.agent.avgToolDuration}
                  unit="ms"
                  accent="text-emerald-400"
                />
              </div>
            </section>

            {/* ===== 工具调用分布 + SSE 趋势 ===== */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <h2 className="text-sm font-semibold text-[var(--muted)] uppercase mb-3">
                  工具调用分布
                </h2>
                {stats.tools.byTool.length === 0 ? (
                  <p className="text-sm text-[var(--muted)]">暂无工具调用数据</p>
                ) : (
                  <div className="space-y-3">
                    {stats.tools.byTool.map((t) => (
                      <div key={t.name}>
                        <MiniBar
                          label={TOOL_LABELS[t.name] ?? t.name}
                          value={t.count}
                          max={maxToolCount}
                        />
                        <div className="flex gap-3 mt-1 text-[10px] text-[var(--muted)]">
                          <span className="text-emerald-400">成功 {t.success}</span>
                          <span className="text-red-400">失败 {t.failed}</span>
                          <span>平均 {t.avgDuration}ms</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <h2 className="text-sm font-semibold text-[var(--muted)] uppercase mb-3">
                  SSE 请求趋势（按小时）
                </h2>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {stats.trend.length === 0 && (
                    <p className="text-sm text-[var(--muted)]">暂无 SSE 数据</p>
                  )}
                  {stats.trend.map((t) => (
                    <div key={t.hour} className="text-xs border-b border-[var(--border)] pb-2">
                      <MiniBar label={t.hour.slice(11)} value={t.count} max={maxTrend} />
                      <div className="flex gap-4 mt-1 text-[var(--muted)]">
                        <span>TTFB {t.avgTtfb}ms</span>
                        <span>TTLB {t.avgTtlb}ms</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* ===== 最近工具调用 + 事件类型分布 ===== */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <h2 className="text-sm font-semibold text-[var(--muted)] uppercase mb-3">
                  最近工具调用
                </h2>
                {stats.recentToolCalls.length === 0 ? (
                  <p className="text-sm text-[var(--muted)]">暂无工具调用记录</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-[var(--muted)] text-left">
                          <th className="pb-2">时间</th>
                          <th>工具</th>
                          <th>状态</th>
                          <th>耗时</th>
                          <th>traceId</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stats.recentToolCalls.map((r) => (
                          <tr key={r.id} className="border-t border-[var(--border)]">
                            <td className="py-1.5">{new Date(r.timestamp).toLocaleTimeString()}</td>
                            <td>{TOOL_LABELS[r.toolName] ?? r.toolName}</td>
                            <td>
                              <span
                                className={r.status === 'success' ? 'text-emerald-400' : 'text-red-400'}
                              >
                                {r.status === 'success' ? '成功' : '失败'}
                              </span>
                            </td>
                            <td>{r.durationMs ?? 0}ms</td>
                            <td className="font-mono text-[var(--muted)]">
                              {r.traceId?.slice(-6) ?? '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <h2 className="text-sm font-semibold text-[var(--muted)] uppercase mb-3">
                  事件类型分布
                </h2>
                <div className="space-y-2">
                  {Object.entries(stats.byType)
                    .sort(([, a], [, b]) => b - a)
                    .map(([type, count]) => (
                      <MiniBar key={type} label={type} value={count} max={stats.totalEvents} />
                    ))}
                </div>
                <div className="mt-4 pt-3 border-t border-[var(--border)] text-xs text-[var(--muted)]">
                  <div className="flex justify-between">
                    <span>Prompt Token</span>
                    <span className="text-cyan-400">{stats.agent.tokenUsage.prompt.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between mt-1">
                    <span>Completion Token</span>
                    <span className="text-cyan-400">{stats.agent.tokenUsage.completion.toLocaleString()}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* ===== 最近错误 + 最近 SSE ===== */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <h2 className="text-sm font-semibold text-[var(--muted)] uppercase mb-3">最近错误</h2>
                {stats.errors.length === 0 ? (
                  <p className="text-sm text-[var(--muted)]">无错误</p>
                ) : (
                  <ul className="space-y-2 text-xs font-mono">
                    {stats.errors.map((e) => (
                      <li key={e.id} className="text-red-400 border-b border-[var(--border)] pb-1">
                        {new Date(e.timestamp).toLocaleTimeString()} — {e.message}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <h2 className="text-sm font-semibold text-[var(--muted)] uppercase mb-3">最近 SSE 请求</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-[var(--muted)] text-left">
                        <th className="pb-2">时间</th>
                        <th>TTFB</th>
                        <th>TTLB</th>
                        <th>Stall</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.recentSse.map((r) => (
                        <tr key={r.id} className="border-t border-[var(--border)]">
                          <td className="py-1.5">{new Date(r.timestamp).toLocaleTimeString()}</td>
                          <td>{Math.round(r.ttfb ?? 0)}ms</td>
                          <td>{Math.round(r.ttlb ?? 0)}ms</td>
                          <td>{r.stallCount ?? 0}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* ===== 会话追踪 ===== */}
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <h2 className="text-sm font-semibold text-[var(--muted)] uppercase mb-3">
                会话追踪（traceId 全链路回溯）
              </h2>
              <div className="flex gap-2 mb-4">
                <input
                  value={sessionId}
                  onChange={(e) => setSessionId(e.target.value)}
                  placeholder="输入 sessionId 或 traceId，回溯 Agent 执行全链路"
                  className="flex-1 bg-[var(--bg)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm"
                />
                <button
                  onClick={() => loadSession(sessionId)}
                  className="px-4 py-2 bg-[var(--accent)] rounded-lg text-sm"
                >
                  查询
                </button>
              </div>
              {sessionDetail && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs font-mono">
                  <div>
                    <h3 className="text-[var(--muted)] mb-2">事件时间线</h3>
                    {sessionDetail.events.map((e, i) => (
                      <div key={i} className="py-1 border-b border-[var(--border)]">
                        <span className="text-[var(--muted)]">
                          {new Date(e.timestamp).toLocaleTimeString()}
                        </span>{' '}
                        <span className="text-emerald-400">[{e.type}]</span> {e.summary}
                        {e.traceId && (
                          <span className="text-[var(--muted)] ml-1">trace:{e.traceId.slice(-6)}</span>
                        )}
                      </div>
                    ))}
                  </div>
                  <div>
                    <h3 className="text-[var(--muted)] mb-2">关联消息</h3>
                    {sessionDetail.messages.length === 0 ? (
                      <p className="text-[var(--muted)]">无关联聊天记录</p>
                    ) : (
                      sessionDetail.messages.map((m, i) => (
                        <div key={i} className="py-1 border-b border-[var(--border)]">
                          <span className="text-blue-400">[{m.role}]</span> {m.content.slice(0, 100)}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
