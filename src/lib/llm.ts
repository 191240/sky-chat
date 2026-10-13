export interface LlmConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}

/** 通用消息类型，兼容 OpenAI / MCP 工具调用格式 */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  /** 模型返回的工具调用请求 */
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
  /** 工具结果回填时的工具调用 ID */
  tool_call_id?: string;
}

/** 工具定义（OpenAI function calling 格式） */
export interface ToolDef {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

/** 非流式调用结果 */
export interface ChatCompletion {
  content: string | null;
  toolCalls: Array<{ id: string; name: string; arguments: Record<string, unknown> }>;
  usage?: { promptTokens: number; completionTokens: number; totalTokens: number };
  finishReason: string;
}

export function getLlmConfig(): LlmConfig | null {
  const apiKey = process.env.LLM_API_KEY?.trim();
  if (!apiKey) return null;

  return {
    apiKey,
    baseUrl: (process.env.LLM_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, ''),
    model: process.env.LLM_MODEL ?? 'gpt-4o-mini',
  };
}

export function isLlmEnabled(): boolean {
  return getLlmConfig() !== null;
}

const SYSTEM_PROMPT =
  '你是 Sky-Chat Agent，一个可调用工具的 AI 助手。简洁友好地用中文回答。当用户问题需要实时信息、计算或外部知识时，主动调用对应工具。调用工具后根据返回结果给出最终回答。';

/**
 * 非流式 Chat Completion —— 用于 Agent 决策循环（工具调用阶段）。
 * 支持 tools 参数，返回可能包含 tool_calls 的完整响应。
 */
export async function createChatCompletion(
  messages: ChatMessage[],
  config: LlmConfig,
  tools?: ToolDef[],
  signal?: AbortSignal,
): Promise<ChatCompletion> {
  const body: Record<string, unknown> = {
    model: config.model,
    stream: false,
    messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
  };
  if (tools && tools.length > 0) {
    body.tools = tools;
    body.tool_choice = 'auto';
  }

  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`LLM API ${res.status}: ${text.slice(0, 200)}`);
  }

  const json = (await res.json()) as {
    choices?: Array<{
      message?: {
        content?: string | null;
        tool_calls?: Array<{
          id: string;
          type: string;
          function?: { name?: string; arguments?: string };
        }>;
      };
      finish_reason?: string;
    }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  };

  const choice = json.choices?.[0];
  const msg = choice?.message;

  const toolCalls = (msg?.tool_calls ?? [])
    .filter((tc) => tc.function?.name && tc.function?.arguments)
    .map((tc) => {
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(tc.function!.arguments!);
      } catch {
        args = { raw: tc.function!.arguments };
      }
      return { id: tc.id, name: tc.function!.name!, arguments: args };
    });

  return {
    content: msg?.content ?? null,
    toolCalls,
    finishReason: choice?.finish_reason ?? 'unknown',
    usage: json.usage
      ? {
          promptTokens: json.usage.prompt_tokens ?? 0,
          completionTokens: json.usage.completion_tokens ?? 0,
          totalTokens: json.usage.total_tokens ?? 0,
        }
      : undefined,
  };
}

/**
 * 流式 Chat Completion —— 用于 Agent 最终回复阶段。
 * 接收完整 messages 数组，逐字输出文本。
 */
export async function streamChatCompletion(
  messages: ChatMessage[],
  config: LlmConfig,
  signal?: AbortSignal,
): Promise<ReadableStream<Uint8Array>> {
  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      stream: true,
      messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
    }),
    signal,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`LLM API ${res.status}: ${text.slice(0, 200)}`);
  }

  if (!res.body) {
    throw new Error('LLM API returned empty body');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  return new ReadableStream({
    async pull(controller) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          return;
        }

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const data = trimmed.slice(5).trim();
          if (data === '[DONE]') continue;

          try {
            const json = JSON.parse(data) as {
              choices?: Array<{ delta?: { content?: string } }>;
            };
            const content = json.choices?.[0]?.delta?.content;
            if (content) {
              controller.enqueue(new TextEncoder().encode(content));
            }
          } catch {
            // skip malformed chunk
          }
        }
      }
    },
    cancel() {
      reader.cancel();
    },
  });
}

// ============ Mock 模式 ============

/**
 * Mock 模式下的工具调用决策。
 * 简单规则匹配：检测用户输入关键词，模拟模型决定调用工具。
 */
export function mockDecideToolCalls(prompt: string): Array<{
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}> {
  const lower = prompt.toLowerCase();
  const calls: Array<{ id: string; name: string; arguments: Record<string, unknown> }> = [];

  if (lower.includes('时间') || lower.includes('几点') || lower.includes('星期') || lower.includes('日期')) {
    calls.push({ id: 'mock_call_1', name: 'get_current_time', arguments: {} });
  }
  if (/[\d+\-*/()]/.test(prompt) && (lower.includes('计算') || lower.includes('等于') || lower.includes('多少') || /\d\s*[+\-*/]\s*\d/.test(prompt))) {
    const match = prompt.match(/[\d+\-*/().\s]+/);
    if (match) {
      calls.push({ id: 'mock_call_2', name: 'calculator', arguments: { expression: match[0].trim() } });
    }
  }
  if (lower.includes('什么是') || lower.includes('解释') || lower.includes('概念') || lower.includes('sse') || lower.includes('ttfb') || lower.includes('mcp') || lower.includes('prisma') || lower.includes('zustand')) {
    const keyword = prompt.replace(/什么是|解释|介绍|概念|一下|请问|，|。|\?|？/g, '').trim().slice(0, 20);
    calls.push({ id: 'mock_call_3', name: 'search_knowledge', arguments: { query: keyword || 'sse' } });
  }

  return calls;
}

export function getMockResponse(prompt: string): string {
  const lower = prompt.toLowerCase();
  if (lower.includes('ttfb') || lower.includes('sse') || lower.includes('流式')) {
    return 'SSE 监控扩展了 TTFB（首字节时间）、TTLB（末字节时间）和 Stall（chunk 间隔超过 500ms 的卡顿检测）。在 Agent 场景下，这些指标还能反映工具调用对整体响应延迟的影响。';
  }
  if (lower.includes('插件') || lower.includes('架构')) {
    return 'SDK 采用插件化设计：Error、Performance、SSE、Session、Trace、Replay 等插件按需注册。Agent 模式下新增 tool_call 事件类型，实现工具调用全链路追踪。';
  }
  return `我是 Sky-Chat Agent，可以调用工具帮你解决问题。试试问我"现在几点"、"计算 123*45" 或"什么是 SSE"。\n\n（关于「${prompt.slice(0, 40)}」— 当前为 Mock 模式，配置 LLM_API_KEY 后可接入真实大模型）`;
}

export async function* streamMockText(text: string): AsyncGenerator<string> {
  for (const char of text) {
    yield char;
    await new Promise((r) => setTimeout(r, 20 + Math.random() * 40));
  }
}

/**
 * Mock 模式下基于工具调用结果生成最终回复。
 * 有成功工具调用时，整理工具结果为自然语言；
 * 无工具调用时回退到默认回复。
 */
export function buildMockResponse(
  prompt: string,
  toolResults: Array<{ name: string; ok: boolean; output?: string; error?: string }>,
): string {
  const successResults = toolResults.filter((r) => r.ok && r.output);
  const failedResults = toolResults.filter((r) => !r.ok);

  if (successResults.length === 0 && failedResults.length === 0) {
    return getMockResponse(prompt);
  }

  const parts: string[] = [];

  if (successResults.length > 0) {
    for (const r of successResults) {
      if (r.name === 'get_current_time') {
        parts.push(r.output!);
      } else if (r.name === 'calculator') {
        parts.push(`计算结果：${r.output}`);
      } else if (r.name === 'search_knowledge') {
        parts.push(r.output!);
      } else {
        parts.push(`【${r.name}】${r.output}`);
      }
    }
  }

  if (failedResults.length > 0) {
    for (const r of failedResults) {
      parts.push(`⚠️ 工具「${r.name}」调用失败：${r.error ?? '未知错误'}`);
    }
  }

  parts.push('\n（当前为 Mock 模式，配置 LLM_API_KEY 后可接入真实大模型获得更自然的回复）');

  return parts.join('\n\n');
}
