import { create } from 'zustand';

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  streaming?: boolean;
}

/** 工具调用状态 */
export interface ToolCallState {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status: 'running' | 'success' | 'error';
  durationMs?: number;
  output?: string;
}

export interface SseMetricsView {
  ttfb: number;
  ttlb: number;
  stallCount: number;
  stallDuration: number;
  chunkCount: number;
}

interface ChatState {
  conversationId: string;
  messages: Message[];
  loading: boolean;
  lastSseMetrics: SseMetricsView | null;
  /** 当前轮次的工具调用列表 */
  activeToolCalls: ToolCallState[];
  /** 上一轮完成的工具调用摘要 */
  lastToolCalls: Array<{ name: string; ok: boolean; durationMs?: number }> | null;
  /** token 消耗 */
  lastUsage: { promptTokens?: number; completionTokens?: number; totalTokens?: number } | null;
  addMessage: (msg: Message) => void;
  updateLastAssistant: (content: string, streaming?: boolean) => void;
  setLoading: (loading: boolean) => void;
  setSseMetrics: (metrics: SseMetricsView | null) => void;
  addToolCall: (tc: ToolCallState) => void;
  updateToolCall: (id: string, patch: Partial<ToolCallState>) => void;
  clearToolCalls: () => void;
  setLastToolCalls: (calls: Array<{ name: string; ok: boolean; durationMs?: number }> | null) => void;
  setLastUsage: (usage: { promptTokens?: number; completionTokens?: number; totalTokens?: number } | null) => void;
}

export const useChatStore = create<ChatState>((set) => ({
  conversationId: `conv_${Date.now().toString(36)}`,
  messages: [],
  loading: false,
  lastSseMetrics: null,
  activeToolCalls: [],
  lastToolCalls: null,
  lastUsage: null,

  addMessage: (msg) => set((s) => ({ messages: [...s.messages, msg] })),

  updateLastAssistant: (content, streaming = false) =>
    set((s) => {
      const msgs = [...s.messages];
      const last = msgs[msgs.length - 1];
      if (last?.role === 'assistant') {
        msgs[msgs.length - 1] = { ...last, content, streaming };
      }
      return { messages: msgs };
    }),

  setLoading: (loading) => set({ loading }),
  setSseMetrics: (lastSseMetrics) => set({ lastSseMetrics }),

  addToolCall: (tc) => set((s) => ({ activeToolCalls: [...s.activeToolCalls, tc] })),
  updateToolCall: (id, patch) =>
    set((s) => ({
      activeToolCalls: s.activeToolCalls.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    })),
  clearToolCalls: () => set({ activeToolCalls: [] }),
  setLastToolCalls: (calls) => set({ lastToolCalls: calls }),
  setLastUsage: (usage) => set({ lastUsage: usage }),
}));
