'use client';

import { useState } from 'react';
import { useChatStore } from '@/store/chat';
import { useChatStream } from '@/hooks/useChatStream';

const TOOL_LABELS: Record<string, string> = {
  get_current_time: '获取当前时间',
  calculator: '数学计算',
  search_knowledge: '知识库检索',
};

export function ChatPanel() {
  const [input, setInput] = useState('');
  const { messages, loading, lastSseMetrics, activeToolCalls, lastToolCalls, lastUsage } =
    useChatStore();
  const { send, error } = useChatStream();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || loading) return;
    setInput('');
    send(text);
  };

  return (
    <div className="flex flex-col h-full rounded-xl border border-[var(--border)] bg-[var(--surface)]">
      <div className="px-4 py-3 border-b border-[var(--border)]">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
          Sky-Chat Agent
        </h2>
        <p className="text-xs text-[var(--muted)] mt-0.5">
          SSE 流式对话 · 工具调用 · 全链路追踪
        </p>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[320px]">
        {messages.length === 0 && (
          <div className="text-sm text-[var(--muted)] text-center py-12 space-y-2">
            <p>发送消息开始对话。Agent 会自动判断是否需要调用工具。</p>
            <p className="text-xs">试试：「现在几点」「计算 123*45+67」「什么是 SSE」</p>
          </div>
        )}

        {messages.map((msg) => (
          <div key={msg.id}>
            {/* 工具调用展示（仅在 assistant 消息前展示当前轮次的工具调用） */}
            {msg.role === 'assistant' && msg.streaming && activeToolCalls.length > 0 && (
              <div className="mb-2 space-y-1.5">
                {activeToolCalls.map((tc) => (
                  <div
                    key={tc.id}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-mono ${
                      tc.status === 'running'
                        ? 'bg-amber-500/10 text-amber-300 border border-amber-500/30'
                        : tc.status === 'success'
                          ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30'
                          : 'bg-red-500/10 text-red-300 border border-red-500/30'
                    }`}
                  >
                    <span className="w-3 text-center">
                      {tc.status === 'running' ? '⏳' : tc.status === 'success' ? '✓' : '✗'}
                    </span>
                    <span className="font-semibold">{TOOL_LABELS[tc.name] ?? tc.name}</span>
                    {tc.status !== 'running' && tc.durationMs != null && (
                      <span className="text-[var(--muted)]">{tc.durationMs}ms</span>
                    )}
                    {tc.status === 'running' && <span className="animate-pulse">调用中…</span>}
                  </div>
                ))}
              </div>
            )}

            <div
              className={`max-w-[85%] px-3 py-2 rounded-lg text-sm leading-relaxed ${
                msg.role === 'user'
                  ? 'ml-auto bg-[var(--accent)] text-white'
                  : 'bg-[#1e293b] text-[var(--text)]'
              }`}
            >
              {msg.content || (msg.streaming ? '' : '')}
              {msg.streaming && <span className="animate-pulse ml-0.5">▋</span>}
            </div>
          </div>
        ))}
      </div>

      {/* Agent 执行指标栏 */}
      {(lastToolCalls || lastUsage) && !loading && (
        <div className="px-4 py-2 border-t border-[var(--border)] bg-[var(--bg)]/50">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            {lastToolCalls && lastToolCalls.length > 0 && (
              <span className="text-[var(--muted)]">
                工具调用：
                {lastToolCalls.map((tc, i) => (
                  <span
                    key={i}
                    className={`ml-1 ${tc.ok ? 'text-emerald-400' : 'text-red-400'}`}
                  >
                    {TOOL_LABELS[tc.name] ?? tc.name}
                    {tc.durationMs != null ? `(${tc.durationMs}ms)` : ''}
                    {i < lastToolCalls.length - 1 ? ' · ' : ''}
                  </span>
                ))}
              </span>
            )}
            {lastUsage && lastUsage.totalTokens != null && (
              <span className="text-[var(--muted)]">
                Token：<span className="text-cyan-400">{lastUsage.totalTokens}</span>
                {lastUsage.promptTokens != null && (
                  <span className="text-[var(--muted)]"> (prompt {lastUsage.promptTokens})</span>
                )}
              </span>
            )}
          </div>
        </div>
      )}

      {/* SSE 性能指标栏 */}
      {lastSseMetrics && (
        <div className="grid grid-cols-4 gap-2 px-4 py-2 border-t border-[var(--border)] text-center">
          {[
            ['TTFB', `${Math.round(lastSseMetrics.ttfb)}ms`],
            ['TTLB', `${Math.round(lastSseMetrics.ttlb)}ms`],
            ['Stall', `${lastSseMetrics.stallCount}x`],
            ['Chunks', String(lastSseMetrics.chunkCount)],
          ].map(([label, value]) => (
            <div key={label} className="bg-[var(--bg)] rounded-lg py-1.5">
              <div className="text-[10px] uppercase text-[var(--muted)]">{label}</div>
              <div className="text-sm font-bold text-[var(--success)]">{value}</div>
            </div>
          ))}
        </div>
      )}

      {error && (
        <div className="px-4 py-2 text-xs text-red-400 border-t border-[var(--border)]">{error}</div>
      )}

      <form onSubmit={handleSubmit} className="flex gap-2 p-4 border-t border-[var(--border)]">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="输入问题，Agent 会自动调用工具…"
          disabled={loading}
          className="flex-1 bg-[var(--bg)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm outline-none focus:border-[var(--accent)] disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="px-4 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-lg text-sm font-medium disabled:opacity-50 transition-colors"
        >
          {loading ? '执行中…' : '发送'}
        </button>
      </form>
    </div>
  );
}
