package com.skychat.agent.tool;

import com.skychat.agent.dto.ToolDef;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 工具注册表。
 * Spring 启动时把所有 Tool Bean 注入进来，新增工具无需改这里。
 */
@Component
public class ToolRegistry {

    private final Map<String, Tool> tools;

    public ToolRegistry(List<Tool> toolList) {
        this.tools = toolList.stream()
                .collect(Collectors.toUnmodifiableMap(Tool::name, Function.identity()));
    }

    public Optional<Tool> find(String name) {
        return Optional.ofNullable(tools.get(name));
    }

    public List<Tool> all() {
        return List.copyOf(tools.values());
    }

    /** 导出为 OpenAI / MCP 兼容的 tools 数组 */
    public List<ToolDef> definitions() {
        return tools.values().stream()
                .map(tool -> ToolDef.of(tool.name(), tool.description(), tool.parameters()))
                .toList();
    }
}
