package com.skychat.agent.tool;

import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;

/**
 * 工具：技术知识库检索（内置 Mock）。
 * 演示模拟外部检索类工具，实际项目可替换为向量数据库 / RAG 检索。
 */
@Component
public class KnowledgeTool implements Tool {

    private static final Map<String, String> KNOWLEDGE_BASE = Map.of(
            "sse", "SSE（Server-Sent Events）是一种基于 HTTP 的服务器推送技术，允许服务器向客户端单向推送数据流。与 WebSocket 不同，SSE 基于标准 HTTP 协议，自动支持重连，适合文本流推送场景。",
            "ttfb", "TTFB（Time To First Byte）首字节时间，指从请求发出到接收到第一个数据字节的耗时。在流式对话中，TTFB 反映模型响应速度。",
            "mcp", "MCP（Model Context Protocol）是 Anthropic 提出的开放协议，用于标准化 AI 模型与外部工具、数据源之间的连接，使模型能统一调用不同提供商的工具。",
            "spring", "Spring Boot 是基于 Spring 框架的快速开发脚手架，通过自动配置和内嵌容器简化 Java 后端开发，广泛用于企业级 REST API 与微服务。",
            "jpa", "Spring Data JPA 是 Spring 对 JPA 的封装，通过接口方法名自动生成查询，配合 Hibernate 完成对象关系映射。"
    );

    @Override
    public String name() {
        return "search_knowledge";
    }

    @Override
    public String description() {
        return "在技术知识库中检索相关概念解释。当用户询问 SSE、TTFB、MCP、Spring、JPA 等技术概念，或需要技术背景知识时使用。";
    }

    @Override
    public Map<String, Object> parameters() {
        return Map.<String, Object>of(
                "type", "object",
                "properties", Map.<String, Object>of(
                        "query", Map.<String, Object>of(
                                "type", "string",
                                "description", "检索关键词，例如 \"SSE\"、\"TTFB\"、\"MCP 协议\""
                        )
                ),
                "required", java.util.List.of("query")
        );
    }

    @Override
    public ToolResult execute(Map<String, Object> arguments) {
        long start = System.currentTimeMillis();
        try {
            Object raw = arguments.get("query");
            String query = raw == null ? "" : String.valueOf(raw).trim();
            if (query.isEmpty()) {
                return ToolResult.error("query 不能为空", System.currentTimeMillis() - start);
            }

            String lower = query.toLowerCase();
            String hit = null;
            for (Map.Entry<String, String> entry : KNOWLEDGE_BASE.entrySet()) {
                if (lower.contains(entry.getKey()) || entry.getKey().contains(lower)) {
                    hit = entry.getValue();
                    break;
                }
            }

            // 模拟真实检索的耗时
            Thread.sleep(50 + ThreadLocalRandom.current().nextInt(100));

            if (hit != null) {
                return ToolResult.ok(hit, System.currentTimeMillis() - start);
            }
            return ToolResult.ok(
                    "未在知识库中找到与「" + query + "」直接匹配的条目。建议尝试更具体的技术关键词。",
                    System.currentTimeMillis() - start
            );
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return ToolResult.error("检索被中断", System.currentTimeMillis() - start);
        } catch (Exception e) {
            String message = e.getMessage() == null ? "检索失败" : e.getMessage();
            return ToolResult.error(message, System.currentTimeMillis() - start);
        }
    }
}
