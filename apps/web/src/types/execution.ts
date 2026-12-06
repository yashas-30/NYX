import { ModelProvider } from './models';
import { AIResponse, ComplexityLevel, IntentType, CapabilityKey } from './shared';

export type { ComplexityLevel, IntentType, CapabilityKey };

export interface CodeAnalysis {
  complexity: ComplexityLevel | string;
  intent: IntentType;
  subIntents?: IntentType[];
  requiresTools?: boolean;
  requiredTools?: string[];
  requiredCapabilities?: CapabilityKey[];
  estimatedOutputTokens?: number;
  estimatedTokens?: number;
  detectedLanguage?: string;
  requiresVision?: boolean;
  reasoning?: string;
  confidence?: number;
  safety?: { type: string; severity: string; recommendation: string };
  isMultiIntent?: boolean;
  intentScores?: { intent: IntentType; confidence: number }[];
  languageConfidence?: number;
}

// Canonical PromptAnalysis incorporating fields from all definitions
export interface PromptAnalysis {
  intent: IntentType | string;
  tone?: string;
  complexity: ComplexityLevel | string;
  confidence: number;
  detectedLanguages?: string[];
  detectedLanguage?: string;
  frameworks?: string[];
  requiresContext?: boolean;
  requiresExecution?: boolean;
  requiresWebSearch?: boolean;
  requiresCodebaseContext?: boolean;
  estimatedTokens?: number;
  estimatedTokenCount?: number;
  suggestedModel?: 'fast' | 'balanced' | 'powerful' | 'standard' | 'reasoning';
  suggestedTools?: string[];
  scope?: 'single_file' | 'multi_file' | 'project_wide' | 'external_knowledge';
  hardware?: any;
  level?: ComplexityLevel;
  score?: number;
  subIntents?: IntentType[];
  requiresTools?: boolean;
  requiredTools?: string[];
  requiredCapabilities?: CapabilityKey[];
  estimatedOutputTokens?: number;
  reasoning?: string;
  safety?: { type: string; severity: string; recommendation: string };
  isMultiIntent?: boolean;
  intentScores?: { intent: IntentType; confidence: number }[];
  languageConfidence?: number;
  requiresVision?: boolean;
  domain?: string;
  requiresReasoning?: boolean;
  estimatedComplexity?: number;
  needsToolUse?: boolean;
  urgency?: 'low' | 'medium' | 'high' | 'normal';
  userExpertise?: 'beginner' | 'intermediate' | 'expert';
  contextWindowNeeded?: number;
  suggestedExecutionReasoning?: string;
}

export interface RoutingDecision {
  modelId: string;
  provider: ModelProvider;
  reasoning: string;
  estimatedLatency: number;
  estimatedCost: 'free' | 'low' | 'medium' | 'high';
}

import { AISettings, ChatMessage } from '@nyx/shared';
export type { AISettings, ChatMessage };

export interface PlanPhase {
  status: 'planning' | 'executing' | 'reviewing';
  plan?: string;
  approved?: boolean;
  steps?: string[];
  completedSteps?: string[];
}

export interface ToolCall {
  id: string;
  type: 'function';
  index?: number;
  function: {
    name: string;
    arguments: string;
  };
  status?: 'success' | 'running' | 'error' | 'pending' | 'retrying';
  result?: string;
}

// ── Chat & Execution Types ──────────────────────────────────────────────────
export interface ImageAttachment {
  name: string;
  mimeType: string;
  data: string; // base64
}

export interface Artifact {
  id: string;
  type: 'code' | 'markdown' | 'json' | 'diff' | 'html' | 'svg';
  title: string;
  content: string;
  language?: string;
}

export interface Citation {
  id: string;
  source: string;
  quote: string;
  url?: string;
}

export interface ThinkingStep {
  id: string;
  step: number;
  content: string;
  timestamp: number;
}

export interface StreamMetrics {
  tokensPerSecond: number;
  totalTokens: number;
  latencyMs: number;
  modelName: string;
}

export interface ReasoningStep {
  type: 'thinking' | 'planning' | 'reflection';
  content: string;
  timestamp?: number;
}

export interface ToolResult {
  output?: string;
  content?: string;
  error?: string;
}

export interface StreamEvent {
  type:
    | 'text'
    | 'thinking'
    | 'tool_call'
    | 'tool_result'
    | 'tool_use'
    | 'artifact'
    | 'citation'
    | 'metrics'
    | 'error'
    | 'done'
    | 'complete'
    | 'tool_approval_required';
  content?: string;
  metadata?: any;
  tool?: string;
  input?: Record<string, unknown>;
  result?: ToolResult;
  artifactType?: string;
  title?: string;
  language?: string;
  source?: string;
  quote?: string;
  relevance?: number;
  approvalId?: string;
}

export interface AIServiceToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: object;
  };
}

export interface ExecuteOptions {
  history?: ChatMessage[];
  nodeId?: string;
  gatewayUrls?: Record<string, string>;
  executionMode?: 'chat' | 'default';
  agentMode?: 'chat' | 'default';
  webSearch?: boolean;
  images?: ChatMessage['images'];
  tools?: AIServiceToolDefinition[];
  responseFormat?: 'text' | 'json' | { type: 'json_schema'; schema: object };
  reasoning?: boolean;
  streamEvents?: boolean;
}

export interface EnhancedAIResponse {
  text: string;
  metrics: AIResponse['metrics'];
  reasoning?: ReasoningStep[];
  toolCalls?: ToolCall[];
  finishReason?: 'stop' | 'length' | 'tool_calls' | 'content_filter';
  model: string;
  provider: string;
}
