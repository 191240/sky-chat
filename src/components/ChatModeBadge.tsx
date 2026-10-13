'use client';

import { useEffect, useState } from 'react';

export function ChatModeBadge() {
  const [mode, setMode] = useState<'llm' | 'mock' | 'loading'>('loading');

  useEffect(() => {
    fetch('/api/chat/mode')
      .then((r) => r.json())
      .then((d) => setMode(d.mode))
      .catch(() => setMode('mock'));
  }, []);

  const label = mode === 'llm' ? 'LLM 模式' : mode === 'mock' ? 'Mock 模式' : '…';
  const color =
    mode === 'llm'
      ? 'text-emerald-400 border-emerald-800'
      : 'text-amber-400 border-amber-800';

  return (
    <span className={`text-xs px-2 py-0.5 rounded border ${color}`} title="配置 LLM_API_KEY 启用真实 AI">
      {label}
    </span>
  );
}
