'use client';

import { useMonitorEvents } from '@/hooks/useMonitorEvents';
import { useChatStore } from '@/store/chat';
import { getMonitor } from '@/lib/monitor-client';
import { useEffect, useState } from 'react';

const TYPE_COLORS: Record<string, string> = {
  sse: 'text-emerald-400',
  error: 'text-red-400',
  session: 'text-blue-400',
  trace: 'text-purple-400',
  performance: 'text-amber-400',
  custom: 'text-cyan-400',
};

export function MonitorPanel() {
  const { events, loading, refresh, triggerTrack } = useMonitorEvents();
  const loadingChat = useChatStore((s) => s.loading);
  const [sessionId, setSessionId] = useState('');

  useEffect(() => {
    try {
      setSessionId(getMonitor().getSessionId());
    } catch {
      /* monitor not ready */
    }
  }, []);

  return (
    <div className="flex flex-col h-full rounded-xl border border-[var(--border)] bg-[var(--surface)]">
      <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
            Monitor Events
          </h2>
          <p className="text-xs text-[var(--muted)] mt-0.5">来自 /api/monitor/report</p>
          {sessionId && (
            <p className="text-[10px] text-[var(--muted)] mt-0.5 font-mono truncate" title={sessionId}>
              session: {sessionId}
            </p>
          )}
        </div>
        <button
          onClick={refresh}
          disabled={loading}
          className="text-xs px-2 py-1 rounded bg-[var(--bg)] border border-[var(--border)] hover:border-[var(--accent)] transition-colors"
        >
          刷新
        </button>
      </div>

      <div className="flex gap-2 p-3 border-b border-[var(--border)]">
        <button
          onClick={triggerTrack}
          className="text-xs px-3 py-1.5 rounded-lg bg-[#334155] hover:bg-[#475569] transition-colors"
        >
          自定义埋点
        </button>
        <button
          onClick={() => {
            // 演示用：触发 Promise 错误，SDK ErrorPlugin 会捕获并上报
            void Promise.reject(new Error('Sky-Chat demo: intentional error'));
          }}
          className="text-xs px-3 py-1.5 rounded-lg bg-[#334155] hover:bg-[#475569] transition-colors"
        >
          触发错误
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 font-mono text-xs min-h-[320px]">
        {loading && events.length === 0 && (
          <p className="text-[var(--muted)] text-center py-8">加载中…</p>
        )}
        {!loading && events.length === 0 && (
          <p className="text-[var(--muted)] text-center py-8">
            暂无事件。{loadingChat ? '等待对话完成…' : '发送一条消息或点击埋点按钮'}
          </p>
        )}
        {events.map((evt) => (
          <div key={evt.id} className="py-1.5 border-b border-[var(--border)] last:border-0">
            <span className="text-[var(--muted)]">
              {new Date(evt.timestamp).toLocaleTimeString()}
            </span>{' '}
            <span className={`font-semibold ${TYPE_COLORS[evt.type] ?? 'text-white'}`}>
              [{evt.type}]
            </span>{' '}
            <span className="text-[var(--text)]">{evt.summary}</span>
            {evt.traceId && (
              <span className="text-[var(--muted)] ml-1">trace:{evt.traceId.slice(-6)}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
