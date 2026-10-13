'use client';

import { useCallback, useState } from 'react';
import { getMonitor } from '@/lib/monitor-client';
import { useChatStore } from '@/store/chat';

export function useChatStream() {
  const {
    conversationId,
    addMessage,
    updateLastAssistant,
    setLoading,
    setSseMetrics,
    addToolCall,
    updateToolCall,
    clearToolCalls,
    setLastToolCalls,
    setLastUsage,
  } = useChatStore();
  const [error, setError] = useState<string | null>(null);

  const send = useCallback(
    async (prompt: string) => {
      if (!prompt.trim()) return;
      setError(null);
      setLoading(true);
      clearToolCalls();
      setLastToolCalls(null);
      setLastUsage(null);

      const monitor = getMonitor();
      const traceId = monitor.newTrace();

      addMessage({ id: `u_${Date.now()}`, role: 'user', content: prompt });
      addMessage({ id: `a_${Date.now()}`, role: 'assistant', content: '', streaming: true });

      monitor.track('message_sent', { conversationId, traceId });

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          body: JSON.stringify({ prompt, conversationId, traceId }),
        });

        if (!res.ok) {
          throw new Error(`Chat API error: ${res.status}`);
        }

        const reader = res.body!.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let fullText = '';
        const toolCallIds = new Map<string, string>(); // toolName -> local id

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            if (!line.startsWith('data: ')) continue;
            const data = JSON.parse(line.slice(6)) as {
              type?: string;
              content?: string;
              toolName?: string;
              args?: Record<string, unknown>;
              ok?: boolean;
              durationMs?: number;
              output?: string;
              done?: boolean;
              error?: string;
              toolCalls?: Array<{ name: string; ok: boolean; durationMs?: number }>;
              usage?: { promptTokens?: number; completionTokens?: number };
            };

            if (data.error) throw new Error(data.error);

            // 工具开始调用
            if (data.type === 'tool_start' && data.toolName) {
              const localId = `tool_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
              toolCallIds.set(data.toolName, localId);
              addToolCall({
                id: localId,
                name: data.toolName,
                args: data.args ?? {},
                status: 'running',
              });
            }
            
            // 工具调用结束
            if (data.type === 'tool_end' && data.toolName) {
              const localId = toolCallIds.get(data.toolName);
              if (localId) {
                updateToolCall(localId, {
                  status: data.ok ? 'success' : 'error',
                  durationMs: data.durationMs,
                  output: data.output,
                });
              }
            }

            // 文本内容
            if (data.type === 'content' && data.content) {
              fullText += data.content;
              updateLastAssistant(fullText, true);
            }

            // 完成
            if (data.type === 'done') {
              updateLastAssistant(fullText, false);
              if (data.toolCalls) setLastToolCalls(data.toolCalls);
              if (data.usage) setLastUsage(data.usage);
            }
          }
        }

        // 轮询 SSE 指标
        pollSseMetrics(setSseMetrics);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        updateLastAssistant(`❌ ${msg}`, false);
      } finally {
        setLoading(false);
      }
    },
    [
      conversationId,
      addMessage,
      updateLastAssistant,
      setLoading,
      setSseMetrics,
      addToolCall,
      updateToolCall,
      clearToolCalls,
      setLastToolCalls,
      setLastUsage,
    ],
  );

  return { send, error };
}

async function pollSseMetrics(
  setSseMetrics: (m: import('@/store/chat').SseMetricsView | null) => void,
) {
  await new Promise((r) => setTimeout(r, 1500));
  try {
    const res = await fetch('/api/monitor/events?type=sse&limit=1');
    const data = await res.json();
    const latest = data.events?.[0]?.payload;
    if (latest) {
      setSseMetrics({
        ttfb: latest.ttfb,
        ttlb: latest.ttlb,
        stallCount: latest.stallCount,
        stallDuration: latest.stallDuration,
        chunkCount: latest.chunkCount,
      });
    }
  } catch {
    // non-critical
  }
}
