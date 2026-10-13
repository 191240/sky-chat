import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  getLlmConfig,
  isLlmEnabled,
  createChatCompletion,
  streamChatCompletion,
  mockDecideToolCalls,
  buildMockResponse,
  streamMockText,
  type ChatMessage,
} from '@/lib/llm';
import { initTools, getToolDefinitions } from '@/lib/tools';
import { executeTool } from '@/lib/tools/executor';

// 确保工具已注册（模块级单例）
initTools();

//把对象转成 SSE 格式的字符串（data: {...}\n\n）
function sseLine(data: object): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(data)}\n\n`);
}
//TextEncoder：把 JavaScript 字符串转成 UTF-8 编码的字节数组。

//工具调用记录
interface ToolCallInfo {
  id: string;
  name: string;
  args: Record<string, unknown>; //工具参数  类型：一个对象，key 是字符串，value 可以是任意类型
  durationMs?: number; //耗时
  ok?: boolean;
  output?: string;
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { prompt, conversationId, traceId: clientTraceId } = body as {
    prompt?: string;
    conversationId?: string;
    traceId?: string;
  };

  if (!prompt?.trim()) {
    return new Response(JSON.stringify({ error: 'prompt is required' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  //trim（）去掉前后空格

  const convId = conversationId ?? 'default';
  const traceId = clientTraceId ?? `trace_${Date.now().toString(36)}`; //拼成 trace_xxx
  //traceId 的作用：这次对话的所有操作（AI 决策、工具调用、监控上报）都挂在同一个 id 下，出问题能回溯
  const llm = getLlmConfig();
  const toolDefs = getToolDefinitions();

  // 记录用户消息
  await prisma.chatMessage.create({
    data: { conversationId: convId, role: 'user', content: prompt, traceId },
  });
 
  //实现流式渲染
  //创建一个可读流（ReadableStream）
  //start(controller) —— 水管打开时自动执行的函数，controller 是 "水龙头"，调用 controller.enqueue(数据) 就是往水管里推一帧数据
  const stream = new ReadableStream({
    async start(controller) {
      const toolCalls: ToolCallInfo[] = []; //记录调用了哪些工具
      let totalPromptTokens = 0; //累计花了多少 "输入 token"
      let totalCompletionTokens = 0; //累计花了多少 "输出 token"（AI 生成的量）

      try {
        if (llm) {
          // ===== 真实 LLM 模式：Agent 决策循环 =====
          const messages: ChatMessage[] = [{ role: 'user', content: prompt }];
          const MAX_TOOL_ROUNDS = 5; // 防止无限循环

          for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
            // 1. 模型决策（非流式）AI 看完对话历史，决定是 "直接回答" 还是 "先调个工具"
            const decision = await createChatCompletion(messages, llm, toolDefs);
            //createChatCompletion 返回一个 decision，里面包含：AI 想说的话 AI 想调用的工具列表（可能为空）这次花了多少 token
            if (decision.usage) {
              totalPromptTokens += decision.usage.promptTokens;
              totalCompletionTokens += decision.usage.completionTokens;
            }//累计token消耗

            // 2. 如果模型要求调用工具
            if (decision.toolCalls.length > 0) {
              // 将 assistant 的 tool_calls 消息加入上下文
              messages.push({
                role: 'assistant',
                content: decision.content,
                tool_calls: decision.toolCalls.map((tc) => ({
                  id: tc.id,
                  type: 'function' as const,
                  function: { name: tc.name, arguments: JSON.stringify(tc.arguments) },
                })),
              });

              // 3. 逐个执行工具
              for (const tc of decision.toolCalls) {
                const info: ToolCallInfo = { id: tc.id, name: tc.name, args: tc.arguments };
                controller.enqueue(sseLine({ type: 'tool_start', toolName: tc.name, args: tc.arguments }));
                
                //真正执行工具，把结果填进info
                const result = await executeTool(tc.name, tc.arguments, { traceId, sessionId: convId });
                info.durationMs = result.durationMs;
                info.ok = result.ok;
                info.output = result.ok ? result.content : result.error;
                toolCalls.push(info);

                controller.enqueue(
                  sseLine({
                    type: 'tool_end',
                    toolName: tc.name,
                    ok: result.ok,
                    durationMs: result.durationMs,
                    output: result.ok ? result.content : result.error,
                  }),
                );

                // 4. 工具结果回填到上下文
                messages.push({
                  role: 'tool',
                  tool_call_id: tc.id,
                  content: result.ok ? result.content ?? '' : `Error: ${result.error}`,
                });
              }
              // 继续下一轮决策
              continue;
            }

            // 5. 模型返回最终文本 → 流式输出
            if (decision.content) {
              const textStream = await streamChatCompletion(messages, llm);
              const reader = textStream.getReader();
              let fullResponse = '';
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                const chunk = new TextDecoder().decode(value);
                fullResponse += chunk;
                controller.enqueue(sseLine({ type: 'content', content: chunk }));
              }
              
              //完整回答生成完后，存进数据库
              await prisma.chatMessage.create({
                data: { conversationId: convId, role: 'assistant', content: fullResponse, traceId },
              });
              break;
            }

            // 模型既没调用工具也没返回文本，异常退出
            break;
          }
        } else {
          // ===== Mock 模式：模拟 Agent 决策 =====
          const mockCalls = mockDecideToolCalls(prompt);
          const mockResults: Array<{ name: string; ok: boolean; output?: string; error?: string }> = [];

          for (const tc of mockCalls) {
            const info: ToolCallInfo = { id: tc.id, name: tc.name, args: tc.arguments };
            controller.enqueue(sseLine({ type: 'tool_start', toolName: tc.name, args: tc.arguments }));

            const result = await executeTool(tc.name, tc.arguments, { traceId, sessionId: convId });
            info.durationMs = result.durationMs;
            info.ok = result.ok;
            info.output = result.ok ? result.content : result.error;
            toolCalls.push(info);
            mockResults.push({
              name: tc.name,
              ok: result.ok,
              output: result.ok ? result.content : undefined,
              error: result.ok ? undefined : result.error,
            });

            controller.enqueue(
              sseLine({
                type: 'tool_end',
                toolName: tc.name,
                ok: result.ok,
                durationMs: result.durationMs,
                output: result.ok ? result.content : result.error,
              }),
            );
          }

          // Mock 回复：优先基于工具结果生成，无工具调用时用默认回复
          const mockText = buildMockResponse(prompt, mockResults);
          let fullResponse = '';
          for await (const char of streamMockText(mockText)) {
            fullResponse += char;
            controller.enqueue(sseLine({ type: 'content', content: char }));
          }

          await prisma.chatMessage.create({
            data: { conversationId: convId, role: 'assistant', content: fullResponse, traceId },
          });
        }

        // 上报 Agent 执行汇总事件（token 消耗 + 工具调用统计）
        await reportAgentSummary({
          traceId,
          sessionId: convId,
          toolCount: toolCalls.length,
          toolFailed: toolCalls.filter((t) => t.ok === false).length,
          totalToolDuration: toolCalls.reduce((sum, t) => sum + (t.durationMs ?? 0), 0),
          promptTokens: totalPromptTokens,
          completionTokens: totalCompletionTokens,
        });

        controller.enqueue(
          sseLine({
            type: 'done',
            mode: llm ? 'llm' : 'mock',
            toolCalls: toolCalls.map(({ name, ok, durationMs }) => ({ name, ok, durationMs })),
            usage: totalPromptTokens || totalCompletionTokens
              ? { promptTokens: totalPromptTokens, completionTokens: totalCompletionTokens }
              : undefined,
          }),
        );
        controller.close();
      } catch (err) {
        controller.enqueue(
          sseLine({ type: 'error', error: err instanceof Error ? err.message : String(err) }),
        );
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Trace-Id': traceId,
      'X-Chat-Mode': isLlmEnabled() ? 'llm' : 'mock',
    },
  });
}

/**
 * 上报 Agent 单次执行的汇总指标到监控库。
 * 与 tool_call 事件通过 traceId 关联，可在 Dashboard 聚合展示。
 */
async function reportAgentSummary(data: {
  traceId: string;
  sessionId: string;
  toolCount: number;
  toolFailed: number;
  totalToolDuration: number;
  promptTokens: number;
  completionTokens: number;
}): Promise<void> {
  try {
    await prisma.monitorEvent.create({
      data: {
        appId: 'sky-chat',
        type: 'agent_run',
        sessionId: data.sessionId,
        traceId: data.traceId,
        timestamp: new Date(),
        payload: JSON.stringify({
          toolCount: data.toolCount,
          toolFailed: data.toolFailed,
          totalToolDuration: data.totalToolDuration,
          promptTokens: data.promptTokens,
          completionTokens: data.completionTokens,
          totalTokens: data.promptTokens + data.completionTokens,
        }),
      },
    });
  } catch (err) {
    console.error('[agent-run] report failed', err);
  }
}
