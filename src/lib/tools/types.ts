/**
 * MCP-compatible tool definition schema.
 * 与 Model Context Protocol / OpenAI function calling 通用的工具描述格式。
 */
export interface ToolDefinition {
  /** 工具名称，模型据此选择调用 */
  name: string;
  /** 工具功能描述，指导模型何时调用 */
  description: string;
  /** JSON Schema 格式的入参定义 */
  parameters: {
    type: 'object';
    properties: Record<string, ToolParamSchema>;
    required?: string[];
  };
}

export interface ToolParamSchema {
  type: 'string' | 'number' | 'integer' | 'boolean';
  description?: string;
  enum?: string[];
}

/** 工具执行结果 */
export interface ToolResult {
  /** 是否执行成功 */
  ok: boolean;
  /** 成功时的结果文本（回填给模型） */
  content?: string;
  /** 失败时的错误信息 */
  error?: string;
  /** 执行耗时 ms */
  durationMs: number;
}

/** 工具执行上下文，携带 traceId 用于全链路追踪 */
export interface ToolContext {
  traceId: string;
  sessionId?: string;
}

/** 可执行工具：定义 + 执行函数 */
export interface Tool extends ToolDefinition {
  execute(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult>;
}
