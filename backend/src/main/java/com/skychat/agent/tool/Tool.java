package com.skychat.agent.tool;

import java.util.Map;

/**
 * 可被 Agent 调用的工具。
 * 新增工具只需实现该接口并标注 @Component，Spring 会自动注入到 ToolRegistry。
 */
public interface Tool {

    /** 工具名，模型据此选择调用 */
    String name();

    /** 工具描述，指导模型何时调用 */
    String description();

    /** JSON Schema 格式的入参定义 */
    Map<String, Object> parameters();

    /** 真正执行工具 */
    ToolResult execute(Map<String, Object> arguments);
}
