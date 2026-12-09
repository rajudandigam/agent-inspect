export interface McpToolDescriptor {
  name: string;
  description?: string;
  inputSchema?: unknown;
}

export interface McpListToolsResult {
  tools: McpToolDescriptor[];
}

export interface McpCallToolParams {
  name: string;
  arguments?: Record<string, unknown>;
}

export interface McpCallToolResult {
  content?: unknown;
  isError?: boolean;
  structuredContent?: unknown;
}

/**
 * Subset of MCP SDK `RequestOptions` forwarded by the wrapper.
 * Compatible with @modelcontextprotocol/sdk without requiring it at runtime.
 */
export interface McpRequestOptions {
  signal?: AbortSignal;
  timeout?: number;
  onprogress?: (...args: unknown[]) => void;
  resetTimeoutOnProgress?: boolean;
  maxTotalTimeout?: number;
  relatedRequestId?: string;
  resumptionToken?: string;
  onresumptiontoken?: (...args: unknown[]) => void;
  /** AgentInspect per-call metadata (optional; never consumes SDK option keys). */
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
}

/**
 * Explicit `callTool` arity selector. Do not infer from `function.length` or
 * package internals.
 *
 * - `params-schema-options` (default): SDK 1.x style
 *   `callTool(params, resultSchema?, requestOptions?)`
 * - `params-options`: client 2.x style `callTool(params, options?)`
 *
 * @experimental Additive option; may evolve in minor releases.
 */
export type McpCallToolSignature =
  | "params-schema-options"
  | "params-options";

/**
 * Minimal MCP client surface for local tracing. Compatible with common SDK
 * client shapes without requiring @modelcontextprotocol/sdk at runtime.
 *
 * Method syntax (not property function types) so real SDK `Client` remains
 * assignable under `strictFunctionTypes` (bivariant method parameters).
 * `callTool` returns `Promise<unknown>` to accept both normal tool results and
 * the SDK compatibility `{ toolResult }` branch.
 *
 * Matches SDK arity: `callTool(params, resultSchema?, requestOptions?)` and
 * `listTools(params?, requestOptions?)`. AgentInspect also accepts a
 * `{ metadata }` bag in place of schema/options when it is not RequestOptions-shaped.
 */
export interface McpClientLike {
  listTools?(
    params?: unknown,
    options?: unknown,
  ): Promise<McpListToolsResult | unknown>;
  callTool(
    params: McpCallToolParams,
    resultSchemaOrOptions?: unknown,
    options?: unknown,
  ): Promise<unknown>;
}

type CallMetadataBag = {
  metadata: Record<string, unknown>;
};

type LegacyCallMetadataOptions<T extends McpClientLike> = CallMetadataBag &
  ("2" extends keyof Parameters<T["callTool"]>
    ? NonNullable<Parameters<T["callTool"]>[2]>
    : unknown);

type V2CallMetadataOptions<T extends McpClientLike> = CallMetadataBag &
  ("1" extends keyof Parameters<T["callTool"]>
    ? NonNullable<Parameters<T["callTool"]>[1]>
    : Record<string, unknown>);

/**
 * Experimental typed view of an instrumented client. Retains the original
 * client (including its overloads/private state) and adds metadata overloads
 * appropriate to the selected `callToolSignature`.
 *
 * @experimental Additive type; may evolve in minor releases.
 */
export type McpTracedClient<
  T extends McpClientLike,
  Signature extends McpCallToolSignature = "params-schema-options",
> = T &
  (Signature extends "params-options"
    ? {
        callTool(
          params: Parameters<T["callTool"]>[0],
          options: CallMetadataBag | V2CallMetadataOptions<T>,
        ): ReturnType<T["callTool"]>;
      }
    : {
        callTool(
          params: Parameters<T["callTool"]>[0],
          options: CallMetadataBag,
        ): ReturnType<T["callTool"]>;
        callTool(
          params: Parameters<T["callTool"]>[0],
          resultSchema: "1" extends keyof Parameters<T["callTool"]>
            ? Parameters<T["callTool"]>[1]
            : undefined,
          options: LegacyCallMetadataOptions<T>,
        ): ReturnType<T["callTool"]>;
      });

export interface McpClientTracerOptions {
  serverName?: string;
  serverUrl?: string;
  sessionId?: string;
  toolCallIdPrefix?: string;
  maxSummaryLength?: number;
  metadata?: Record<string, unknown>;
  /**
   * Explicit native `callTool` arity. Default preserves legacy
   * `params-schema-options`. Select `params-options` for
   * `@modelcontextprotocol/client` 2.x.
   *
   * @experimental
   */
  callToolSignature?: McpCallToolSignature;
}

export interface McpTraceMetadata {
  source: { type: "mcp-client" };
  mcpServerName?: string;
  mcpServerUrlHash?: string;
  sessionId?: string;
  toolName?: string;
  toolCallId?: string;
  mcpToolCallId?: string;
  argumentSummary?: string;
  resultSummary?: string;
  durationMs?: number;
  isError?: boolean;
}
