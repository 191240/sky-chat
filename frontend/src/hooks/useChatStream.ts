import { useCallback, useRef, useState } from 'react';
import { useChatStore } from '../store/chat';

interface SsePayload {
  type?: string;
  content?: string;
  toolName?: string;
  args?: Record<string, unknown>;
  ok?: boolean;
  durationMs?: number;
  output?: string;
  error?: string;
  cancelled?: boolean;
  toolCalls?: Array<{ name: string; ok: boolean; durationMs?: number }>;
  usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
  traceId?: string;
}

export function useChatStream() {
  const {
    conversationId,
    addMessage,
    updateLastAssistant,
    setLoading,
    addToolCall,
    updateToolCall,
    clearToolCalls,
    setLastToolCalls,
    setLastUsage,
    setLastTraceId,
    loadConversations,
    markLastAssistantStopped,
    prepareRegenerate,
  } = useChatStore();
  const [error, setError] = useState<string | null>(null);

  // 当前请求的控制器：用户点「停止生成」时 abort 掉连接
  const abortRef = useRef<AbortController | null>(null);
  // 已收到的部分回答，abort 时用它定稿，保证已经看到的内容不丢
  const partialRef = useRef('');

  const runStream = useCallback(
    async (payload: { prompt?: string; regenerate?: boolean }) => {
      const isRegenerate = payload.regenerate === true;

      if (isRegenerate) {
        if (!prepareRegenerate()) {
          return;
        }
      } else {
        const text = (payload.prompt ?? '').trim();
        if (!text) {
          return;
        }
        addMessage({ id: `u_${Date.now()}`, role: 'user', content: text });
        addMessage({ id: `a_${Date.now()}`, role: 'assistant', content: '', streaming: true });
      }

      setError(null);
      setLoading(true);
      clearToolCalls();
      setLastToolCalls(null);
      setLastUsage(null);
      setLastTraceId(null);
      partialRef.current = '';

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          body: isRegenerate
            ? JSON.stringify({ regenerate: true, conversationId })
            : JSON.stringify({ prompt: payload.prompt, conversationId }),
          signal: controller.signal,
        });

        if (!res.ok) {
          throw new Error(`Chat API error: ${res.status}`);
        }
        // 后端在响应头回传本次链路的 traceId；同名字段重复时取第一个
        const headerTraceId = res.headers.get('X-Trace-Id');
        if (headerTraceId) {
          setLastTraceId(headerTraceId.split(',')[0].trim());
        }
        if (!res.body) {
          throw new Error('响应没有可读流');
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let fullText = '';
        // toolName -> 本地卡片 id
        const toolCallIds = new Map<string, string>();

        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            break;
          }

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            // Spring SseEmitter 输出 data:{...}，也兼容 data: {...}
            if (!line.startsWith('data:')) {
              continue;
            }
            const raw = line.slice(5).trim();
            if (!raw) {
              continue;
            }

            let event: SsePayload;
            try {
              event = JSON.parse(raw) as SsePayload;
            } catch {
              continue;
            }

            if (event.type === 'error') {
              throw new Error(event.error ?? 'Agent 执行失败');
            }

            if (event.type === 'tool_start' && event.toolName) {
              const localId = `tool_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
              toolCallIds.set(event.toolName, localId);
              addToolCall({
                id: localId,
                name: event.toolName,
                args: event.args ?? {},
                status: 'running',
              });
            }

            if (event.type === 'tool_end' && event.toolName) {
              const localId = toolCallIds.get(event.toolName);
              if (localId) {
                updateToolCall(localId, {
                  status: event.ok ? 'success' : 'error',
                  durationMs: event.durationMs,
                  output: event.output,
                });
              }
            }

            if (event.type === 'content' && event.content) {
              fullText += event.content;
              partialRef.current = fullText;
              updateLastAssistant(fullText, true);
            }

            if (event.type === 'done') {
              updateLastAssistant(fullText, false);
              if (event.toolCalls) {
                setLastToolCalls(event.toolCalls);
              }
              if (event.usage) {
                setLastUsage(event.usage);
              }
              if (event.traceId) {
                setLastTraceId(event.traceId);
              }
            }
          }
        }
      } catch (err) {
        const aborted = err instanceof Error && err.name === 'AbortError';
        if (aborted) {
          // 用户主动停止：保留已收到的部分，标记为中断
          markLastAssistantStopped();
        } else {
          const message = err instanceof Error ? err.message : String(err);
          setError(message);
          updateLastAssistant(`错误：${message}`, false);
        }
      } finally {
        abortRef.current = null;
        setLoading(false);
        // 本轮结束后刷新左侧列表；停止生成时后端还要落库已产出的部分，稍等一下再刷
        window.setTimeout(() => {
          void loadConversations();
        }, 600);
      }
    },
    [
      conversationId,
      addMessage,
      updateLastAssistant,
      setLoading,
      addToolCall,
      updateToolCall,
      clearToolCalls,
      setLastToolCalls,
      setLastUsage,
      setLastTraceId,
      loadConversations,
      markLastAssistantStopped,
      prepareRegenerate,
    ],
  );

  const send = useCallback(
    (prompt: string) => {
      void runStream({ prompt });
    },
    [runStream],
  );

  const regenerate = useCallback(() => {
    void runStream({ regenerate: true });
  }, [runStream]);

  const stop = useCallback(() => {
    // 先显式通知后端：只断开连接时 Tomcat 写缓冲可能继续吞数据，感知不到取消。
    // 停止时 done 事件还没到，traceId 可能为空，所以主要靠 conversationId 定位。
    const state = useChatStore.getState();
    const params = new URLSearchParams();
    if (state.lastTraceId) {
      params.set('traceId', state.lastTraceId);
    }
    if (state.conversationId) {
      params.set('conversationId', state.conversationId);
    }
    void fetch(`/api/chat/stop?${params.toString()}`, { method: 'POST' });
    if (abortRef.current) {
      abortRef.current.abort();
    }
  }, []);

  return { send, regenerate, stop, error };
}
