/**
 * @file apps/web/src/tools/index.ts
 * @description Master Tool Registry and Execution Engine for NYX.
 *              Strictly retains ONLY three core tools:
 *              1. Web Search & Deep Scraping (`web_search`)
 *              2. Diagram Studio (`diagram_design`)
 *              3. Slidev Presentation Studio (`create_presentation`)
 */

import { DebugLogger } from '@src/core/utils/DebugLogger';
import {
  WEB_SEARCH_TOOL_DEF,
  executeWebSearch,
  scrapeWebPage,
  cleanSearchQuery,
  sanitizeScrapedContent,
  distillHtmlToMarkdown,
} from './webSearchScraper';
import {
  DIAGRAM_DESIGN_TOOL_DEF,
  executeDiagramDesign,
  extractDiagramFromMarkdown,
  compileMermaidToEditorialSvg,
  copySvgToClipboard,
  downloadSvgFile,
  exportSvgToPng,
} from './diagramStudio';
import {
  CREATE_PRESENTATION_TOOL_DEF,
  executeCreatePresentation,
  parseSlidevMarkdown,
} from './slidevStudio';

export * from './webSearchScraper';
export * from './diagramStudio';
export * from './slidevStudio';
export * from './components/SlidevPresentationModal';
export * from './components/DiagramCanvasToolbar';

// ============================================================================
// SCHEMA & TOOL TYPES
// ============================================================================

export interface JSONSchemaProperty {
  type: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object' | 'null';
  description?: string;
  enum?: any[];
  items?: JSONSchemaProperty;
  properties?: Record<string, JSONSchemaProperty>;
  required?: string[];
  default?: any;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, JSONSchemaProperty>;
    required: string[];
  };
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, any>;
  rawArguments: string;
}

export interface ToolResult {
  callId: string;
  name: string;
  status: 'success' | 'error' | 'cancelled';
  content: any;
  metadata: {
    durationMs: number;
    timestamp: string;
    retryCount: number;
    truncated?: boolean;
    tokenCount?: number;
  };
  error?: {
    message: string;
    code: string;
    recoverable: boolean;
  };
}

export type ToolStreamChunk =
  | { type: 'thinking'; content: string }
  | { type: 'tool_call_start'; callId: string; name: string }
  | { type: 'tool_call_delta'; callId: string; argumentsChunk: string }
  | { type: 'tool_call_complete'; callId: string; arguments: Record<string, any> }
  | { type: 'tool_result_start'; callId: string }
  | { type: 'tool_result_delta'; callId: string; contentChunk: string }
  | { type: 'tool_result_complete'; callId: string; result: ToolResult }
  | { type: 'error'; callId?: string; message: string; code: string };

export type ToolStreamCallback = (chunk: ToolStreamChunk) => void | Promise<void>;

export interface ToolExecutionConfig {
  signal?: AbortSignal;
  onStream?: ToolStreamCallback;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
  maxResultTokens?: number;
  allowParallel?: boolean;
}

// ============================================================================
// SCHEMA VALIDATOR
// ============================================================================

class SchemaValidator {
  static validate(value: any, schema: JSONSchemaProperty, path = ''): string[] {
    const errors: string[] = [];

    if (schema.enum && !schema.enum.includes(value)) {
      errors.push(`${path}: must be one of [${schema.enum.join(', ')}]`);
    }

    switch (schema.type) {
      case 'string':
        if (typeof value !== 'string') errors.push(`${path}: expected string, got ${typeof value}`);
        break;
      case 'number':
        if (typeof value !== 'number') errors.push(`${path}: expected number, got ${typeof value}`);
        break;
      case 'integer':
        if (!Number.isInteger(value)) errors.push(`${path}: expected integer, got ${value}`);
        break;
      case 'boolean':
        if (typeof value !== 'boolean')
          errors.push(`${path}: expected boolean, got ${typeof value}`);
        break;
      case 'array':
        if (!Array.isArray(value)) {
          errors.push(`${path}: expected array, got ${typeof value}`);
        } else if (schema.items) {
          value.forEach((item, i) => {
            errors.push(...this.validate(item, schema.items!, `${path}[${i}]`));
          });
        }
        break;
      case 'object':
        if (typeof value !== 'object' || value === null || Array.isArray(value)) {
          errors.push(`${path}: expected object, got ${typeof value}`);
        } else if (schema.properties) {
          for (const [key, propSchema] of Object.entries(schema.properties)) {
            if (schema.required?.includes(key) && !(key in value)) {
              errors.push(`${path}.${key}: required property missing`);
            } else if (key in value) {
              errors.push(...this.validate(value[key], propSchema, `${path}.${key}`));
            }
          }
        }
        break;
    }

    return errors;
  }

  static validateToolCall(tool: ToolDefinition, args: Record<string, any>): string[] {
    return this.validate(
      args,
      {
        type: 'object',
        properties: tool.parameters.properties,
        required: tool.parameters.required,
      },
      ''
    );
  }
}

// ============================================================================
// STRICT THREE-TOOL REGISTRY
// ============================================================================

export const TOOL_REGISTRY: ToolDefinition[] = [
  WEB_SEARCH_TOOL_DEF as ToolDefinition,
  DIAGRAM_DESIGN_TOOL_DEF as ToolDefinition,
  CREATE_PRESENTATION_TOOL_DEF as ToolDefinition,
];

export const AVAILABLE_TOOLS = TOOL_REGISTRY;

// ============================================================================
// RESULT PROCESSING
// ============================================================================

class ResultProcessor {
  static readonly DEFAULT_MAX_TOKENS = 32000;

  static estimateTokens(text: string): number {
    return Math.ceil(text.length / 4);
  }

  static truncateIfNeeded(content: any, maxTokens?: number): { content: any; truncated: boolean } {
    const limit = maxTokens ?? this.DEFAULT_MAX_TOKENS;
    const str = typeof content === 'string' ? content : JSON.stringify(content);
    const tokens = this.estimateTokens(str);

    if (tokens <= limit) return { content, truncated: false };

    // Preserve structured diagram and presentation objects to prevent SVG/Slidev syntax breakage
    if (typeof content === 'object' && content !== null && (content.svg || content.diagram || content.slides_content)) {
      return { content, truncated: false };
    }

    const maxChars = limit * 4;
    const truncated = str.substring(0, maxChars) + '\n\n[... Result truncated due to length ...]';
    return { content: truncated, truncated: true };
  }
}

// ============================================================================
// TOOL EXECUTOR
// ============================================================================

export class ToolExecutor {
  private static instance: ToolExecutor;
  private registry: Map<string, ToolDefinition>;

  private constructor() {
    this.registry = new Map(TOOL_REGISTRY.map((t) => [t.name, t]));
  }

  static getInstance(): ToolExecutor {
    if (!ToolExecutor.instance) {
      ToolExecutor.instance = new ToolExecutor();
    }
    return ToolExecutor.instance;
  }

  /** Register or override a tool at runtime */
  registerTool(definition: ToolDefinition): void {
    this.registry.set(definition.name, definition);
  }

  /** Get tool definition by canonical name or supported aliases */
  getTool(name: string): ToolDefinition | undefined {
    const canonical = this.resolveCanonicalName(name);
    return this.registry.get(canonical);
  }

  /** Resolve alias names to the 3 core tools */
  private resolveCanonicalName(name: string): string {
    let n = (name || '')
      .replace(/^default_api:/i, '')
      .replace(/^gemini:/i, '')
      .trim();

    if (
      n === 'google_search' ||
      n === 'search_web' ||
      n === 'searchWeb' ||
      n === 'duckduckgo_search' ||
      n === 'deep_research' ||
      n === 'deepResearch' ||
      n === 'deep_search' ||
      n === 'fetch_page_content' ||
      n === 'read_url_content'
    ) {
      return 'web_search';
    }

    if (n === 'create_diagram' || n === 'diagram') {
      return 'diagram_design';
    }

    if (
      n === 'slidev_presentation' ||
      n === 'generate_presentation' ||
      n === 'create_slides' ||
      n === 'presentation'
    ) {
      return 'create_presentation';
    }

    return n;
  }

  /** Validate and parse raw tool calls from model stream */
  parseToolCalls(rawCalls: Array<{ id: string; name: string; arguments: string }>): ToolCall[] {
    return rawCalls.map((raw) => {
      const canonicalName = this.resolveCanonicalName(raw.name);
      const tool = this.registry.get(canonicalName);
      if (!tool) {
        throw new Error(`Unknown tool: ${raw.name}`);
      }

      let parsed: Record<string, any>;
      try {
        parsed = JSON.parse(raw.arguments);
      } catch (e: any) {
        throw new Error(`Invalid JSON arguments for tool ${raw.name}: ${e}`);
      }

      const validationErrors = SchemaValidator.validateToolCall(tool, parsed);
      if (validationErrors.length > 0) {
        throw new Error(`Validation failed for ${raw.name}: ${validationErrors.join('; ')}`);
      }

      return {
        id: raw.id,
        name: canonicalName,
        arguments: parsed,
        rawArguments: raw.arguments,
      };
    });
  }

  /** Execute a single tool call with streaming, retry backoff, and telemetry */
  async executeSingle(call: ToolCall, config: ToolExecutionConfig = {}): Promise<ToolResult> {
    const startTime = Date.now();
    const maxRetries = config.maxRetries ?? 2;
    let retryCount = 0;
    let lastError: Error | undefined;

    DebugLogger.tool(call.name, 'call', { callId: call.id, arguments: call.arguments });
    await config.onStream?.({ type: 'tool_call_start', callId: call.id, name: call.name });

    while (retryCount <= maxRetries) {
      try {
        const result = await this.executeToolInternal(call, config);

        if (result && result.status === 'error') {
          const duration = Date.now() - startTime;
          const errorResult: ToolResult = {
            callId: call.id,
            name: call.name,
            status: 'error',
            content: result,
            metadata: {
              durationMs: duration,
              timestamp: new Date().toISOString(),
              retryCount,
            },
            error: {
              message: result.error || result.message || 'Tool execution returned an error',
              code: 'EXECUTION_ERROR',
              recoverable: false,
            },
          };
          DebugLogger.tool(
            call.name,
            'error',
            {
              callId: call.id,
              durationMs: duration,
              error: errorResult.error?.message,
            },
            duration
          );
          await config.onStream?.({
            type: 'tool_result_complete',
            callId: call.id,
            result: errorResult,
          });
          return errorResult;
        }

        const processed = ResultProcessor.truncateIfNeeded(result, config.maxResultTokens);
        const duration = Date.now() - startTime;

        const toolResult: ToolResult = {
          callId: call.id,
          name: call.name,
          status: 'success',
          content: processed.content,
          metadata: {
            durationMs: duration,
            timestamp: new Date().toISOString(),
            retryCount,
            truncated: processed.truncated,
            tokenCount: ResultProcessor.estimateTokens(
              typeof processed.content === 'string'
                ? processed.content
                : JSON.stringify(processed.content)
            ),
          },
        };

        DebugLogger.tool(
          call.name,
          'success',
          {
            callId: call.id,
            durationMs: duration,
            summary:
              typeof processed.content === 'string'
                ? processed.content.slice(0, 150)
                : '[Result Object]',
          },
          duration
        );

        await config.onStream?.({
          type: 'tool_result_complete',
          callId: call.id,
          result: toolResult,
        });
        return toolResult;
      } catch (error: any) {
        lastError = error as Error;
        retryCount++;

        if (config.signal?.aborted) break;

        const recoverable = this.isRecoverableError(error as Error);
        if (!recoverable || retryCount > maxRetries) break;

        const delay = (config.retryDelayMs ?? 1000) * Math.pow(2, retryCount - 1);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }

    const duration = Date.now() - startTime;
    const errorResult: ToolResult = {
      callId: call.id,
      name: call.name,
      status: 'error',
      content: null,
      metadata: {
        durationMs: duration,
        timestamp: new Date().toISOString(),
        retryCount,
      },
      error: {
        message: lastError?.message ?? 'Unknown error',
        code: 'EXECUTION_ERROR',
        recoverable: false,
      },
    };

    DebugLogger.tool(
      call.name,
      'error',
      {
        callId: call.id,
        durationMs: duration,
        error: errorResult.error?.message,
      },
      duration
    );

    await config.onStream?.({ type: 'tool_result_complete', callId: call.id, result: errorResult });
    return errorResult;
  }

  /** Execute multiple tools in parallel or sequentially */
  async executeParallel(
    calls: ToolCall[],
    config: ToolExecutionConfig = {}
  ): Promise<ToolResult[]> {
    if (!config.allowParallel) {
      const results: ToolResult[] = [];
      for (const call of calls) {
        if (config.signal?.aborted) {
          results.push(this.createCancelledResult(call));
          continue;
        }
        results.push(await this.executeSingle(call, config));
      }
      return results;
    }

    const promises = calls.map(async (call) => {
      if (config.signal?.aborted) return this.createCancelledResult(call);
      return this.executeSingle(call, config);
    });

    return Promise.all(promises);
  }

  async execute(calls: ToolCall[], config: ToolExecutionConfig = {}): Promise<ToolResult[]> {
    return this.executeParallel(calls, config);
  }

  static async execute(
    toolName: string,
    params: Record<string, any>,
    signal?: AbortSignal
  ): Promise<any> {
    const executor = ToolExecutor.getInstance();
    const call: ToolCall = {
      id: `call_${Date.now()}`,
      name: toolName,
      arguments: params,
      rawArguments: JSON.stringify(params),
    };
    const result = await executor.executeSingle(call, { signal });
    if (result.status === 'error') throw new Error(result.error?.message);
    return result.content;
  }

  // ==========================================================================
  // DISPATCHER TO THE 3 SEPARATE TOOL ENGINES
  // ==========================================================================

  private async executeToolInternal(
    call: ToolCall,
    config: ToolExecutionConfig
  ): Promise<any> {
    const canonical = this.resolveCanonicalName(call.name);
    const params = call.arguments || {};

    switch (canonical) {
      case 'web_search': {
        const isDeep =
          call.name === 'deep_research' ||
          call.name === 'deepResearch' ||
          call.name === 'deep_search' ||
          params.search_depth === 'advanced';
        return await executeWebSearch(
          { ...params, search_depth: isDeep ? 'advanced' : params.search_depth },
          { signal: config.signal }
        );
      }

      case 'diagram_design': {
        if (params.search_query && !params.web_research) {
          try {
            const searchOut = await executeWebSearch(
              { query: params.search_query },
              { signal: config.signal }
            );
            params.web_research =
              typeof searchOut === 'string' ? searchOut : searchOut.markdown;
          } catch {
            // Non-fatal fallback
          }
        }
        return await executeDiagramDesign(params);
      }

      case 'create_presentation': {
        if (params.search_query && !params.web_research) {
          try {
            const searchOut = await executeWebSearch(
              { query: params.search_query },
              { signal: config.signal }
            );
            params.web_research =
              typeof searchOut === 'string' ? searchOut : searchOut.markdown;
          } catch {
            // Non-fatal fallback
          }
        }
        return await executeCreatePresentation(params);
      }

      default:
        throw new Error(
          `Tool '${call.name}' is not recognized. NYX only supports 'web_search', 'diagram_design', and 'create_presentation'.`
        );
    }
  }

  private createCancelledResult(call: ToolCall): ToolResult {
    return {
      callId: call.id,
      name: call.name,
      status: 'cancelled',
      content: null,
      metadata: {
        durationMs: 0,
        timestamp: new Date().toISOString(),
        retryCount: 0,
      },
      error: {
        message: 'Execution cancelled by user',
        code: 'CANCELLED',
        recoverable: false,
      },
    };
  }

  private isRecoverableError(error: Error): boolean {
    const msg = error.message.toLowerCase();
    return msg.includes('timeout') || msg.includes('network') || msg.includes('econreset');
  }
}

// ============================================================================
// CONVENIENCE EXPORTS
// ============================================================================

export async function executeTool(
  toolName: string,
  params: Record<string, any>,
  signal?: AbortSignal
): Promise<any> {
  return ToolExecutor.execute(toolName, params, signal);
}

export const toolExecutor = ToolExecutor.getInstance();
