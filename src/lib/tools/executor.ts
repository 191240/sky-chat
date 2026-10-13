import { prisma } from '@/lib/prisma';
import { getTool } from './registry';
import type { ToolContext, ToolResult } from './types';

export interface ToolCallRecord {
  toolName: string;
  traceId: string;
  sessionId?: string;
  args: Record<string, unknown>;
  result: ToolResult;
  startedAt: Date;
  endedAt: Date;
}

/**
 * 工具执行器 —— 统一入口，负责：
 * 1. 查找并执行工具
 * 2. 全链路 traceId 透传
 * 3. 上报工具调用事件到监控库（成功/失败/耗时/入参/出参）
 */
export async function executeTool(
  toolName: string,
  args: Record<string, unknown>,
  ctx: ToolContext,
): Promise<ToolResult> {
  const tool = getTool(toolName);
  const startedAt = new Date();

  if (!tool) {
    const result: ToolResult = {
      ok: false,
      error: `工具 "${toolName}" 不存在`,
      durationMs: 0,
    };
    await reportToolCall({
      toolName,
      traceId: ctx.traceId,
      sessionId: ctx.sessionId,
      args,
      result,
      startedAt,
      endedAt: new Date(),
    });
    return result;
  }

  let result: ToolResult;
  try {
    result = await tool.execute(args, ctx);
  } catch (err) {
    result = {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      durationMs: Date.now() - startedAt.getTime(),
    };
  }

  await reportToolCall({
    toolName,
    traceId: ctx.traceId,
    sessionId: ctx.sessionId,
    args,
    result,
    startedAt,
    endedAt: new Date(),
  });

  return result;
}

/**
 * 将工具调用事件写入监控库。
 * type = "tool_call"，payload 包含完整执行信息，
 * 可通过 traceId 回溯到触发该工具调用的模型决策。
 */
async function reportToolCall(record: ToolCallRecord): Promise<void> {
  try {
    await prisma.monitorEvent.create({
      data: {
        appId: 'sky-chat',
        type: 'tool_call',
        sessionId: record.sessionId ?? 'server',
        traceId: record.traceId,
        timestamp: record.startedAt,
        payload: JSON.stringify({
          toolName: record.toolName,
          args: record.args,
          status: record.result.ok ? 'success' : 'error',
          durationMs: record.result.durationMs,
          output: record.result.ok ? record.result.content : record.result.error,
          error: record.result.ok ? undefined : record.result.error,
        }),
      },
    });
  } catch (err) {
    console.error('[tool-call] report failed', err);
  }
}
