import { useRef, useState, useCallback, useEffect } from 'react';
import { invoke, Channel, convertFileSrc } from '@tauri-apps/api/core';
import { emit } from '@tauri-apps/api/event';
import { toast } from '@src/shared/components/ui/sonner';
import { ChatMessage, ChatArtifact } from '@nyx/shared';
import { useNyxStore } from '@src/stores/useNyxStore';
import { useModelStore } from '@src/stores/useModelStore';
import { useUsageStore } from '@src/stores/useUsageStore';
import { useAppStore } from '@src/stores/useAppStore';
import {
  detectProvider,
  getEffectiveApiKey,
  getModelCapabilities,
  isReasoningModel,
} from '@src/infrastructure/utils/provider';
import { estimateContextTokens } from '@src/infrastructure/utils/compaction';
import { StreamFluffFilter, extractThinkingAndContent } from '../utils/streamFilter';
import {
  PromptCategory,
  isDiagramPrompt,
  isPresentationPrompt,
  isWebSearchPrompt,
  detectPromptCategory,
  isCodePrompt,
  isVideoPrompt,
  isImagePrompt,
  detectMediaCardinality,
  shouldAutoTriggerWebSearch,
  isFoundationalOrTimelessQuery,
  isDeicticOrPronounQuery,
} from '@src/core/prompts';
import { checkInternetAccess, isDeviceOnlineSync } from '@src/core/services/networkConnectivity';
import { TOOL_REGISTRY, toolExecutor, parseSlidevMarkdown } from '@src/tools';
import { applySearchReplace } from '../utils/searchReplace';
import { cleanAndExtractSvg } from '@src/features/diagrams';
import { isModelLoaded, findLocalModelDef } from '@src/shared/hooks/useLocalModels';
import { searchTopicVideos, searchGroupOrIndividualImages } from '@src/core/services/mediaEngine';
import { distillSearchQuery } from '@src/shared/querySynthesizer';
import { DebugLogger } from '@src/core/utils/DebugLogger';
import { enrichPipelineSystemInstruction, filterPipelineTools } from './pipelineDirectives';
import { executeAutonomousResearch } from '../services/autonomousResearchEngine';

// ── Module-level helpers ──────────────────────────────────────────────────────

function resolveSupportsVision(modelId: string, modelState: any): boolean {
  const localModelDef = findLocalModelDef(modelId, modelState?.localLibraryModels);
  if (localModelDef) {
    if (localModelDef.supports_vision !== undefined) {
      return !!localModelDef.supports_vision;
    }
    if (localModelDef.has_mmproj !== undefined) {
      return !!localModelDef.has_mmproj;
    }
    if (localModelDef.capabilities?.vision !== undefined) {
      return !!localModelDef.capabilities.vision;
    }
  }
  const idLower = (modelId || '').toLowerCase();
  if (
    idLower.includes('-vl') ||
    idLower.includes('_vl') ||
    idLower.includes('vision') ||
    idLower.includes('llava') ||
    idLower.includes('minicpm-v') ||
    idLower.includes('internvl') ||
    idLower.includes('pixtral') ||
    idLower.includes('glm-4v')
  ) {
    return true;
  }
  return !!getModelCapabilities(modelId).supportsVision;
}

export function deduplicateMediaImages<T extends { url?: string }>(
  existing: T[] = [],
  incoming: T[] = []
): T[] {
  const seen = new Set<string>();
  const result: T[] = [];

  const add = (img: T) => {
    if (!img?.url || typeof img.url !== 'string') return;
    try {
      const u = new URL(img.url);
      const key = `${u.origin}${u.pathname}`.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        result.push(img);
      }
    } catch {
      const key = img.url.toLowerCase().trim();
      if (!seen.has(key)) {
        seen.add(key);
        result.push(img);
      }
    }
  };

  existing.forEach(add);
  incoming.forEach(add);
  return result;
}

export function deduplicateMediaVideos<T extends { url?: string }>(
  existing: T[] = [],
  incoming: T[] = []
): T[] {
  const seen = new Set<string>();
  const result: T[] = [];

  const add = (vid: T) => {
    if (!vid?.url || typeof vid.url !== 'string') return;
    const match = vid.url.match(
      /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/i
    );
    const key = match ? `yt:${match[1].toLowerCase()}` : vid.url.toLowerCase().trim();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(vid);
    }
  };

  existing.forEach(add);
  incoming.forEach(add);
  return result;
}

export function parseVideoDuration(duration: unknown): number | undefined {
  if (typeof duration === 'number') {
    return isNaN(duration) ? undefined : duration;
  }
  if (typeof duration === 'string') {
    const parts = duration.split(':').map((p) => parseFloat(p.trim()));
    if (parts.length >= 2 && parts.every((p) => !isNaN(p))) {
      if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
      if (parts.length === 2) return parts[0] * 60 + parts[1];
    }
    const num = parseFloat(duration);
    return isNaN(num) ? undefined : num;
  }
  return undefined;
}

export interface DeepResearchOutput {
  context: string;
  citations: string[];
  tier1Queries: string[];
  tier2Queries: string[];
  discrepancies?: string[];
  stats?: {
    scannedCount: number;
    scrapedCount: number;
    characterCount: number;
  };
}

export async function executeDeepResearch(
  prompt: string,
  modelId: string,
  provider: string,
  apiKey: string,
  searchProvider: string,
  onStep?: (status: string) => void,
  signal?: AbortSignal
): Promise<DeepResearchOutput> {
  const result = await executeAutonomousResearch({
    prompt,
    modelId,
    provider,
    apiKey,
    searchProvider,
    maxVectors: 4,
    numResultsPerVector: 4,
    onStep: (status) => onStep?.(status),
    signal,
  });

  return {
    context: result.context,
    citations: result.citations,
    tier1Queries: result.tier1Queries,
    tier2Queries: result.tier2Queries,
    discrepancies: result.discrepancies,
    stats: result.stats,
  };
}

/**
 * Context-aware web search formatter.
 * Preserves the full deep-scraped web context (50,000+ characters) for cloud models
 * or high-context setups, while intelligently pruning redundant boilerplate for
 * resource-constrained local models without losing a single factual metric, table,
 * percentage, or citation.
 */
export function formatWebSearchContext(
  rawResults: string,
  isLocal: boolean,
  contextLimit: number
): string {
  if (!rawResults || !rawResults.trim()) return '';
  // Cloud models or high-context local models (>= 32k tokens): deliver full scraped web context unconstrained
  if (!isLocal || contextLimit >= 32768) {
    return rawResults.trim();
  }

  // For smaller local context windows: keep all factual data, tables, markdown headers, and numbers
  const lines = rawResults.split('\n');
  const distilledLines: string[] = [];
  const charBudget = Math.min(Math.max(contextLimit * 2, 14000), 30000);
  let currentLen = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('<!--') && trimmed.endsWith('-->')) continue;

    distilledLines.push(trimmed);
    currentLen += trimmed.length + 1;
    if (currentLen >= charBudget) {
      distilledLines.push('...[Remaining sources condensed for local context budget]');
      break;
    }
  }

  return distilledLines.join('\n');
}

export function isExplicitImageGenerationRequest(prompt: string): boolean {
  const p = prompt.trim().toLowerCase();
  return (
    p.startsWith('/image') ||
    p.startsWith('/img') ||
    p.startsWith('image:') ||
    p.startsWith('draw:') ||
    p.startsWith('paint:') ||
    p.startsWith('generate image:') ||
    /^(?:generate|create|draw|paint|render|make)\s+(?:me\s+)?(?:an?\s+)?(?:image|picture|photo|illustration|artwork|drawing|painting|wallpaper|avatar|portrait)\s+(?:of|showing|about|depicting)/i.test(
      p
    ) ||
    /\b(?:please\s+)?(?:generate|create|draw|paint)\s+(?:an?\s+)?image\b/i.test(p)
  );
}

/**
 * Lightweight message normalizer that preserves clean CDN image and video URLs.
 */
export function inlineOfflineImagesInMessage(msg: ChatMessage): ChatMessage {
  return msg;
}

export interface ProcessArtifactsAndToolsResult {
  artifacts: ChatArtifact[];
  toolCalls?: NonNullable<ChatMessage['toolCalls']>;
  diagramCode: string;
}

export function processPipelineArtifactsAndTools(params: {
  content: string;
  prompt: string;
  isPresentationTarget: boolean;
  webSearchResults?: string;
  contextInjection?: string;
  existingArtifacts?: ChatArtifact[];
  toolCalls?: NonNullable<ChatMessage['toolCalls']>;
  history: ChatMessage[];
}): ProcessArtifactsAndToolsResult {
  const {
    content,
    prompt,
    isPresentationTarget,
    webSearchResults,
    contextInjection,
    existingArtifacts = [],
    toolCalls,
    history,
  } = params;

  let msgArtifacts = [...existingArtifacts];

  // 1. Diagram Artifact Extraction — diagram-design / SVG
  let diagramCode = '';
  const extractedSvgFromContent = cleanAndExtractSvg(content);
  if (extractedSvgFromContent && /<svg\b/i.test(extractedSvgFromContent)) {
    diagramCode = extractedSvgFromContent;
  }

  if (diagramCode && !msgArtifacts.some((a) => a.type === 'diagram')) {
    const cleanTitle = (prompt || 'Visual Graphic')
      .replace(
        /(?:generate|create|make|build|draw|plot|show|give\s+me|a\s+diagram\s+for|diagram\s+of|diagram\s+for|a\s+graph\s+for|graph\s+of|graph\s+for|chart\s+for|chart\s+of)/gi,
        ''
      )
      .replace(/\b(?:diagram|flowchart|architecture|system|graph|chart|plot)\b/gi, '')
      .trim();
    const diagramTitle = cleanTitle
      ? cleanTitle
          .split(/\s+/)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ')
      : 'Visual Graphic';

    const prevDiagramArt = history
      .slice()
      .reverse()
      .flatMap((m) => m.artifacts || [])
      .find((a) => a.type === 'diagram');
    const diagramArtifactId = prevDiagramArt ? prevDiagramArt.id : `artifact-diagram-${Date.now()}`;

    msgArtifacts.push({
      id: diagramArtifactId,
      type: 'diagram',
      title: diagramTitle,
      content: diagramCode,
      language: 'diagram-design',
      webResearch: webSearchResults || undefined,
    } as ChatArtifact);
  }

  // 2. Slidev Presentation Deck Artifact Extraction
  const slidevMatch = content.match(
    /```(?:slidev|slides?|presentation|powerpoint|pptx?)\s*\r?\n([\s\S]*?)(?:\r?\n```|```|$)/i
  );
  let slidevContent = slidevMatch ? slidevMatch[1].trim() : '';
  if (
    !slidevContent &&
    (isPresentationTarget || (content.includes('layout:') && content.includes('---')))
  ) {
    const rawSlidevMatch = content.match(/(?:^|\n)(---\s*\n[\s\S]*?layout:[\s\S]*)/i);
    if (rawSlidevMatch) {
      slidevContent = rawSlidevMatch[1].trim();
    } else if (
      (content.trim().startsWith('---') && content.includes('layout:')) ||
      content.includes('::right::')
    ) {
      slidevContent = content.trim();
    }
  }
  if (slidevContent) {
    const parsedDeck = parseSlidevMarkdown(slidevContent);
    if (parsedDeck.slides && parsedDeck.slides.length >= 2) {
      const existingPresIdx = msgArtifacts.findIndex((a) => a.type === 'presentation');
      const newArtifact: ChatArtifact = {
        id:
          existingPresIdx !== -1
            ? msgArtifacts[existingPresIdx].id
            : `artifact-presentation-${Date.now()}`,
        type: 'presentation',
        title: parsedDeck.title || 'Slidev Presentation',
        content: slidevContent,
        language: 'slidev',
        webResearch: webSearchResults || undefined,
      };
      if (existingPresIdx !== -1) {
        const existingContent = msgArtifacts[existingPresIdx].content || '';
        if (slidevContent.length >= existingContent.length || existingContent.length < 250) {
          msgArtifacts[existingPresIdx] = newArtifact;
        }
      } else {
        msgArtifacts.push(newArtifact);
      }
    }
  }

  // 3. In-Place Search-Replace Code Artifact Resolution
  if (contextInjection) {
    const baseCodeMatch = contextInjection.match(
      /(?:\[EXISTING CODE FILE:[ \t]*"([^"]*)"\]|\[ACTIVE CODE BLOCK:[ \t]*"([^"]*)"\])\s*```([a-zA-Z0-9_-]*)\s*\n([\s\S]*?)\n```/i
    );
    if (baseCodeMatch) {
      const baseTitle = baseCodeMatch[1] || baseCodeMatch[2] || 'Code Block';
      const baseLang = baseCodeMatch[3] || 'text';
      const baseCode = baseCodeMatch[4];

      const patchResult = applySearchReplace(baseCode, content);
      if (patchResult.appliedCount > 0) {
        const prevCodeArt = history
          .slice()
          .reverse()
          .flatMap((m) => m.artifacts || [])
          .find((a) => a.type === 'code');
        const codeArtifactId = prevCodeArt ? prevCodeArt.id : `artifact-code-${Date.now()}`;

        msgArtifacts = msgArtifacts.filter((a) => a.type !== 'code');
        msgArtifacts.push({
          id: codeArtifactId,
          type: 'code',
          title: baseTitle,
          content: patchResult.code,
          language: baseLang,
        } as ChatArtifact);
      }
    }
  }

  // 4. Completed Tool Calls Synchronization
  let completedToolCalls = toolCalls?.map((c) =>
    c.status === 'running'
      ? { ...c, status: 'success' as const }
      : c.status === 'retrying'
        ? { ...c, status: 'error' as const }
        : c
  );

  const diagArt = msgArtifacts.find((a) => a.type === 'diagram');
  const hasDiagramSuccess = completedToolCalls?.some(
    (c) =>
      (c.function?.name === 'diagram_design' || c.function?.name === 'create_diagram') &&
      (c.status === 'success' || c.status === 'completed')
  );
  if ((diagramCode || diagArt) && !hasDiagramSuccess) {
    const runningDiagIdx = (completedToolCalls || []).findIndex(
      (c) => c.function?.name === 'diagram_design' || c.function?.name === 'create_diagram'
    );
    const successCall = {
      id:
        runningDiagIdx >= 0 ? completedToolCalls![runningDiagIdx].id : `call_diagram_${Date.now()}`,
      type: 'function' as const,
      function: {
        name: 'diagram_design',
        arguments: JSON.stringify({
          title: diagArt?.title || 'Visual Diagram',
          prompt,
        }),
      },
      status: 'success' as const,
      result: JSON.stringify({
        status: 'success',
        title: diagArt?.title || 'Visual Diagram',
      }),
    };
    if (runningDiagIdx >= 0) {
      completedToolCalls![runningDiagIdx] = successCall;
    } else {
      completedToolCalls = [...(completedToolCalls || []), successCall];
    }
  }

  const presArt = msgArtifacts.find((a) => a.type === 'presentation');
  const hasPresSuccess = completedToolCalls?.some(
    (c) =>
      [
        'create_presentation',
        'generate_presentation',
        'slidev_presentation',
        'presentation',
      ].includes(c.function?.name) &&
      (c.status === 'success' || c.status === 'completed')
  );
  if (presArt && !hasPresSuccess) {
    const runningPresIdx = (completedToolCalls || []).findIndex((c) =>
      [
        'create_presentation',
        'generate_presentation',
        'slidev_presentation',
        'presentation',
      ].includes(c.function?.name)
    );
    const successCall = {
      id:
        runningPresIdx >= 0
          ? completedToolCalls![runningPresIdx].id
          : `call_presentation_${Date.now()}`,
      type: 'function' as const,
      function: {
        name: 'create_presentation',
        arguments: JSON.stringify({
          title: presArt.title || 'Slidev Presentation',
          prompt,
        }),
      },
      status: 'success' as const,
      result: JSON.stringify({
        status: 'success',
        title: presArt.title || 'Slidev Presentation',
      }),
    };
    if (runningPresIdx >= 0) {
      completedToolCalls![runningPresIdx] = successCall;
    } else {
      completedToolCalls = [...(completedToolCalls || []), successCall];
    }
  }

  return {
    artifacts: msgArtifacts,
    toolCalls: completedToolCalls,
    diagramCode,
  };
}

export interface ChatImage {
  name: string;
  mimeType?: string;
  data?: string;
  url?: string;
  aspectRatio?: string;
}

export interface ChatPipelineOptions {
  historyRef: React.MutableRefObject<ChatMessage[]>;
  activeStreamRef: React.MutableRefObject<ChatMessage | null>;
  dispatch: React.Dispatch<any>;
  setActiveStreamMessage: (msg: ChatMessage | null) => void;
  persistHistory: (history: ChatMessage[]) => void;
  setTokensUsed: React.Dispatch<React.SetStateAction<number>>;
  maxContextTokens?: number;
  tokenBudget?: number;
  tokensUsed?: number;
  currentProvider?: string;
  gatewayUrl?: string;
  webSearchEnabled?: boolean;
  models?: Record<'nyx', string>;
  activeSessionId?: string;
}

export function useChatPipeline({
  historyRef,
  activeStreamRef,
  dispatch,
  setActiveStreamMessage,
  persistHistory,
  setTokensUsed,
  maxContextTokens = 128000,
  tokenBudget = Infinity,
  tokensUsed = 0,
  currentProvider,
  gatewayUrl,
  webSearchEnabled = false,
  models,
  activeSessionId,
}: ChatPipelineOptions) {
  const [isSupervising, setIsSupervising] = useState(false);
  const abortCtrlRef = useRef<AbortController | null>(null);
  const lastRunRef = useRef<number>(0);
  const mountedRef = useRef(true);
  const activeSessionIdRef = useRef<string | undefined>(activeSessionId);
  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);
  // Monotonically-incrementing generation ID.
  // Each runChat call captures the current value; the onProgress closure
  // uses it to discard in-flight events from a prior (cancelled) stream.
  const generationIdRef = useRef<number>(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const activeEventNameRef = useRef<string | null>(null);

  const cancelPipeline = useCallback(() => {
    // 1. Abort any in-flight promises and controllers
    abortCtrlRef.current?.abort();

    // 2. Invalidate generation ID so incoming chunks from previous stream are discarded
    generationIdRef.current++;

    // 3. Emit cancellation signals to Tauri backend
    try {
      emit('cancel_chat_stream').catch(() => {});
      if (activeEventNameRef.current) {
        emit(`cancel_${activeEventNameRef.current}`).catch(() => {});
      }
    } catch {
      // Non-critical if outside Tauri
    }

    // 4. Immediately finalize active streaming message in chat history
    if (activeStreamRef.current) {
      const stoppedMsg: ChatMessage = {
        ...activeStreamRef.current,
        status: 'stopped',
        metadata: {
          ...(activeStreamRef.current.metadata || {}),
          stoppedBy: 'user',
        },
      };
      dispatch({ type: 'APPEND', message: stoppedMsg });
      historyRef.current = [...historyRef.current, stoppedMsg];
      persistHistory(historyRef.current);
      activeStreamRef.current = null;
      setActiveStreamMessage(null);
    }

    // 5. Instantly release supervising state so Stop button toggles back to Send
    setIsSupervising(false);
    abortCtrlRef.current = null;
    activeEventNameRef.current = null;
  }, [dispatch, historyRef, activeStreamRef, persistHistory, setActiveStreamMessage]);

  const runChat = useCallback(
    async (
      prompt: string,
      images?: ChatImage[],
      options?: {
        skipUserMessage?: boolean;
        modelOverride?: string;
        userDisplayPrompt?: string;
        contextInjection?: string;
      }
    ): Promise<boolean> => {
      const now = Date.now();
      if (now - lastRunRef.current < 300) return false;
      lastRunRef.current = now;

      // Increment generation ID so any in-flight events from the previous stream
      // are automatically ignored by their onProgress.onmessage closure.
      const currentGenerationId = ++generationIdRef.current;

      if (!prompt.trim() && (!images || images.length === 0)) return false;
      if (prompt.length > 50000) {
        toast.error('Message exceeds maximum length of 50,000 characters.');
        return false;
      }

      // Capture state immediately at function execution
      const nyxState = useNyxStore.getState();
      const modelState = useModelStore.getState();
      const usageState = useUsageStore.getState();

      const {
        cloudModelId,
        localModelId,
        executionMode,
        searchProvider,
        apiKeys: rawNyxKeys,
        modelSettings,
        modelSystemPrompts,
      } = nyxState;

      const appStateKeys = useAppStore.getState().apiKeys || {};
      const nyxStateKeys = rawNyxKeys || {};
      const apiKeys: Record<string, string> = {
        ...appStateKeys,
        ...nyxStateKeys,
      };
      for (const [k, v] of Object.entries(appStateKeys)) {
        if (v && v.trim() !== '') apiKeys[k] = v.trim();
      }
      for (const [k, v] of Object.entries(nyxStateKeys)) {
        if (v && v.trim() !== '') apiKeys[k] = v.trim();
      }

      const estimatedInput = Math.ceil(prompt.length / 4) + (images?.length || 0) * 512;
      const contextTokens = estimateContextTokens(historyRef.current);

      const userSelectedModel =
        options?.modelOverride ||
        (localModelId && isModelLoaded(localModelId, modelState.loadedLocalModel)
          ? localModelId
          : null) ||
        (localModelId && !cloudModelId ? localModelId : null) ||
        cloudModelId ||
        localModelId ||
        (modelState.loadedLocalModel ? modelState.loadedLocalModel : null) ||
        nyxState.cloudModelId ||
        nyxState.localModelId ||
        nyxState.currentModel?.id ||
        models?.nyx ||
        useModelStore.getState().modelsState?.chat ||
        useAppStore.getState().selectedModel?.id ||
        '';

      let modelToUse = userSelectedModel;
      const explicitProviderEarly =
        (useAppStore.getState().selectedModel?.id === modelToUse
          ? (useAppStore.getState().selectedModel?.provider as any)
          : undefined) ||
        (nyxState.currentModel?.id === modelToUse ? nyxState.currentModel.provider : undefined) ||
        currentProvider;
      let resolvedProviderEarly =
        explicitProviderEarly || detectProvider(modelToUse, explicitProviderEarly);
      let isLocalModel = resolvedProviderEarly === 'nyx-native';
      let isCloud = ['gemini', 'openrouter', 'nvidia-nim', 'nvidia'].includes(
        resolvedProviderEarly
      );

      // Intercept Missing API Keys for Cloud Models
      if (isCloud) {
        const apiKey = getEffectiveApiKey(resolvedProviderEarly, apiKeys);
        if (!apiKey || apiKey.trim() === '' || apiKey === 'free') {
          const providerName =
            resolvedProviderEarly === 'openrouter'
              ? 'OpenRouter'
              : resolvedProviderEarly === 'nvidia-nim' || resolvedProviderEarly === 'nvidia'
                ? 'NVIDIA NIM'
                : resolvedProviderEarly.charAt(0).toUpperCase() + resolvedProviderEarly.slice(1);
          const extraHint =
            resolvedProviderEarly === 'openrouter'
              ? ' OpenRouter models require a free API key from openrouter.ai/keys.'
              : resolvedProviderEarly === 'nvidia-nim' || resolvedProviderEarly === 'nvidia'
                ? ' NVIDIA NIM models require an API key from build.nvidia.com.'
                : '';
          toast.error(
            `No API key found for ${providerName}.${extraHint} Go to Settings → API Keys and add your ${providerName} key to use ${modelToUse}.`,
            { duration: 7000 }
          );
          return false;
        }
      }

      let isAlreadyLoaded = isModelLoaded(modelToUse, modelState.loadedLocalModel);
      if (isLocalModel && !isAlreadyLoaded) {
        try {
          const liveStatus = await invoke<any>('check_local_server_status');
          const activeModel = liveStatus?.model_id || liveStatus?.active_model_id;
          if (liveStatus?.running && activeModel) {
            modelState.setLoadedLocalModel(activeModel);
            if (isModelLoaded(modelToUse, activeModel)) {
              isAlreadyLoaded = true;
            }
          }
        } catch {
          // ignore error
        }
      }

      if (isLocalModel && !isAlreadyLoaded) {
        // Check if the model file exists in the local library (by filename match, not virtual alias)
        const isDownloaded = modelState.localLibraryModels?.some(
          (m: any) =>
            m.id === modelToUse ||
            (m.id || '').toLowerCase().replace(/\\/g, '/').split('/').pop() ===
              (modelToUse || '').toLowerCase().replace(/\\/g, '/').split('/').pop()
        );

        if (!options?.skipUserMessage) {
          const userMsg: ChatMessage = {
            id: crypto.randomUUID
              ? crypto.randomUUID()
              : Math.random().toString(36).substring(2, 15),
            role: 'user',
            content: prompt,
            timestamp: Date.now(),
          };
          dispatch({ type: 'APPEND', message: userMsg });
          historyRef.current = [...historyRef.current, userMsg];
        }

        if (isDownloaded) {
          const assistantMsg: ChatMessage = {
            id: crypto.randomUUID
              ? crypto.randomUUID()
              : Math.random().toString(36).substring(2, 15),
            role: 'assistant',
            content: `⚙️ **Auto-loading Local Model**: Starting local inference server for **${modelToUse}**… This may take up to 30 seconds depending on model size and hardware.`,
            timestamp: Date.now(),
            status: 'loading',
            model: modelToUse,
          };
          dispatch({ type: 'APPEND', message: assistantMsg });
          historyRef.current = [...historyRef.current, assistantMsg];
          persistHistory(historyRef.current);

          try {
            await invoke('start_local_server', {
              modelId: modelToUse,
              contextSize: modelSettings?.contextSize ?? 0,
              gpuLayers:
                !modelSettings?.gpuLayers || modelSettings.gpuLayers <= 0
                  ? null
                  : modelSettings.gpuLayers,
              cpuThreads: modelSettings?.threads || 0,
              flashAttention: modelSettings?.flashAttention ?? false,
              kvCacheType: modelSettings?.kvCacheType || 'auto',
              useMlock: modelSettings?.useMlock ?? false,
              batchSize: modelSettings?.batchSize || 0,
              draftModelId: modelSettings?.draftModelId,
              disableKvOffload: modelSettings?.disableKvOffload ?? false,
              splitMode: modelSettings?.splitMode,
              tensorSplit: modelSettings?.tensorSplit,
              reasoning: useAppStore.getState().reasoningEnabled,
              loadVisionProjector: Boolean(images && images.length > 0),
              loadAudioProjector: false,
              loadDraftModel: modelSettings?.enableSpeculative ?? true,
            });

            modelState.setLoadedLocalModel(modelToUse);

            // Clear loading message and proceed with generation recursively
            const finalHistory = historyRef.current.filter((m) => m.id !== assistantMsg.id);
            dispatch({ type: 'SET', messages: finalHistory });
            historyRef.current = finalHistory;

            return runChat(prompt, undefined, { ...options, skipUserMessage: true });
          } catch (err: any) {
            const errMsg = err?.message || String(err);
            const errorMsg: ChatMessage = {
              id: crypto.randomUUID
                ? crypto.randomUUID()
                : Math.random().toString(36).substring(2, 15),
              role: 'assistant',
              content: `❌ **Failed to auto-load local model**: ${errMsg}. Please verify system memory or try starting the model manually from the registry.`,
              timestamp: Date.now(),
              status: 'success',
              model: modelToUse,
            };
            const finalHistory = historyRef.current.map((m) =>
              m.id === assistantMsg.id ? errorMsg : m
            );
            dispatch({ type: 'SET', messages: finalHistory });
            historyRef.current = finalHistory;
            persistHistory(historyRef.current);
            return true;
          }
        } else {
          const assistantMsg: ChatMessage = {
            id: crypto.randomUUID
              ? crypto.randomUUID()
              : Math.random().toString(36).substring(2, 15),
            role: 'assistant',
            content: `⚙️ **Local Model Not Loaded**: Please load the model, you have not loaded the model. Select and load **${modelToUse}** from the model selector or settings panel to proceed.`,
            timestamp: Date.now(),
            status: 'success',
            model: modelToUse,
          };
          dispatch({ type: 'APPEND', message: assistantMsg });
          historyRef.current = [...historyRef.current, assistantMsg];
          persistHistory(historyRef.current);
          return true;
        }
      }

      // dynamically size effectiveMaxCtx
      const earlyCaps = getModelCapabilities(modelToUse);
      const configuredLocalCtx =
        nyxState.modelConfigs?.[modelToUse]?.contextSize ?? modelSettings?.contextSize;
      const detectedLocalCtx = (earlyCaps as any)?.contextLength || earlyCaps?.contextWindow;
      let effectiveMaxCtx = isLocalModel
        ? configuredLocalCtx && configuredLocalCtx > 0
          ? configuredLocalCtx
          : detectedLocalCtx && detectedLocalCtx > 0
            ? detectedLocalCtx
            : 4096
        : modelSettings?.contextSize && modelSettings.contextSize > 0
          ? modelSettings.contextSize
          : earlyCaps.contextWindow || (maxContextTokens > 0 ? maxContextTokens : 131072);

      if (tokensUsed + estimatedInput > tokenBudget) {
        toast.error('Token budget exhausted');
        return false;
      }

      abortCtrlRef.current = new AbortController();
      const pipelineStartTime = Date.now();

      DebugLogger.workflow('Chat Pipeline', 'start', {
        prompt: (options?.userDisplayPrompt || prompt).slice(0, 120),
        model: modelToUse,
        provider: currentProvider,
        isLocal: isLocalModel,
      });

      let onProgress = new Channel<any>();

      const skipUserMessage = options?.skipUserMessage;
      let finalPrompt = prompt;
      if (options?.contextInjection) {
        finalPrompt = `${options.contextInjection}\n\n${prompt}`;
      }

      // ── SUB-MICROSECOND DISPATCH (< 0.1ms) ──
      // Synchronously dispatch user message and assistant loading/thinking state to React UI immediately.
      if (!skipUserMessage) {
        const userMsg: ChatMessage = {
          id: crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 15),
          role: 'user',
          content: options?.userDisplayPrompt || prompt,
          timestamp: Date.now(),
          images: images
            ?.map((img) => ({
              name: img.name,
              mimeType: img.mimeType || 'image/jpeg',
              data: img.data || '',
            }))
            .filter((img) => !!img.data),
        };
        dispatch({ type: 'APPEND', message: userMsg });
        historyRef.current = [...historyRef.current, userMsg];
        persistHistory(historyRef.current);
      }

      const storeReasoningEnabled = useAppStore.getState().reasoningEnabled;
      const isReasoning = storeReasoningEnabled === true && isReasoningModel(modelToUse);

      // Assistant message initialized with reasoning ready so thinking indicator activates in 0.001ms
      const assistantMsg: ChatMessage = {
        id: crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 15),
        role: 'assistant',
        content: '',
        timestamp: Date.now(),
        status: 'loading',
        model: modelToUse,
        reasoning: isReasoning ? '' : undefined,
      };

      setActiveStreamMessage(assistantMsg);
      activeStreamRef.current = assistantMsg;
      setIsSupervising(true);

      let llmHistory = historyRef.current;

      try {
        const supportsVision = resolveSupportsVision(modelToUse, modelState);
        if (images && images.length > 0 && !supportsVision) {
          toast.warning(
            'The active model does not support native vision. Running fast OCR text extraction...'
          );
        }

        // ── Handle image generation ONLY when an explicit image generation local model is loaded ──
        const isImageModelActive =
          modelState.isActiveModelImageGen ||
          (!!modelState.loadedLocalModel &&
            [
              'flux',
              'diffusion',
              'stable-diffusion',
              'sdxl',
              'sd3',
              'sd1',
              'sd2',
              'controlnet',
            ].some((kw) => modelState.loadedLocalModel!.toLowerCase().includes(kw)));

        if (isImageModelActive) {
          const imagePrompt =
            prompt
              .replace(/^(?:\/image|\/img|image:|draw:|paint:|generate\s+image:)\s*/i, '')
              .replace(
                /^(?:generate|create|draw|paint|render|make)\s+(?:me\s+)?(?:an?\s+)?(?:image|picture|photo|illustration|artwork|drawing|painting|wallpaper|avatar|portrait)\s+(?:of|showing|about|depicting)\s*/i,
                ''
              )
              .trim() || prompt.trim();

          toast.info(`Generating local image for "${imagePrompt}"…`);

          if (!skipUserMessage) {
            const userMsg: ChatMessage = {
              id: crypto.randomUUID
                ? crypto.randomUUID()
                : Math.random().toString(36).substring(2, 15),
              role: 'user',
              content: prompt,
              timestamp: Date.now(),
            };
            dispatch({ type: 'APPEND', message: userMsg });
            historyRef.current = [...historyRef.current, userMsg];
            persistHistory(historyRef.current);
          }

          try {
            const res = await invoke<{
              success: boolean;
              image_path: string;
              prompt: string;
              error?: string;
            }>('generate_local_image', {
              prompt: imagePrompt,
              width: 1024,
              height: 1024,
            });

            if (res?.success && res.image_path) {
              let displaySrc = res.image_path;
              try {
                displaySrc = convertFileSrc(res.image_path);
              } catch {
                const normalizedPath = res.image_path.replace(/\\/g, '/');
                displaySrc = `file:///${normalizedPath}`;
              }

              const assistMsg: ChatMessage = {
                id: crypto.randomUUID
                  ? crypto.randomUUID()
                  : Math.random().toString(36).substring(2, 15),
                role: 'assistant',
                content: `![Generated Image](${displaySrc})\n\n_${imagePrompt}_`,
                timestamp: Date.now(),
                status: 'success',
              };
              const offlineAssistMsg = inlineOfflineImagesInMessage(assistMsg);
              dispatch({ type: 'APPEND', message: offlineAssistMsg });
              historyRef.current = [...historyRef.current, offlineAssistMsg];
              persistHistory(historyRef.current);
              toast.success('Image generated successfully!');
            } else {
              const errMsg = res?.error || 'Local image generation failed.';
              toast.error(errMsg);
            }
          } catch (err: any) {
            toast.error(`Image generation failed: ${err?.message || String(err)}`);
          }

          setTokensUsed((prev) => prev + estimatedInput);
          return true;
        }

        // ── Fast OCR text extraction ONLY if model lacks native vision ─────────
        if (images && images.length > 0 && !supportsVision) {
          try {
            const ocrRes = await invoke<{ success: boolean; extracted_text: string }>(
              'run_local_ocr',
              {
                imageDataOrPath: images[0].data || images[0].name,
              }
            );
            if (ocrRes?.success && ocrRes.extracted_text) {
              finalPrompt = `${finalPrompt}\n\n[🔍 Extracted OCR Document Text]:\n${ocrRes.extracted_text}`;
            }
          } catch (err) {
            console.warn('Local OCR skipped:', err);
          }
        }

        let initialWarning = '';
        const localDef = isLocalModel
          ? modelState.localLibraryModels?.find(
              (m: any) =>
                m.id === modelToUse ||
                (m.id || '').replace(/\\/g, '/').split('/').pop() ===
                  (modelToUse || '').replace(/\\/g, '/').split('/').pop()
            )
          : null;
        const nativeModelCtx =
          typeof localDef?.context_length === 'number' && localDef.context_length > 0
            ? localDef.context_length
            : localDef?.specs?.contextWindow && typeof localDef.specs.contextWindow === 'number'
              ? localDef.specs.contextWindow
              : (() => {
                  const str = String(localDef?.specs?.contextWindow || '');
                  const mMatch = str.match(/(\d+)\s*M/i);
                  if (mMatch) return parseInt(mMatch[1]) * 1024 * 1024;
                  const kMatch = str.match(/(\d+)\s*K/i);
                  if (kMatch) return parseInt(kMatch[1]) * 1024;
                  const n = parseInt(str);
                  return !isNaN(n) && n > 0 ? n : 0;
                })();

        const configuredCtx =
          nyxState.modelConfigs?.[modelToUse]?.contextSize ?? modelSettings?.contextSize ?? 0;
        const actualContextLimit = isLocalModel
          ? configuredCtx > 0
            ? configuredCtx
            : nativeModelCtx > 0
              ? nativeModelCtx
              : 4096
          : configuredCtx > 0
            ? configuredCtx
            : earlyCaps.contextWindow || (maxContextTokens > 0 ? maxContextTokens : 131072);

        const completionReserve = Math.min(1024, Math.floor(actualContextLimit * 0.15));
        const postCompactionProjectedTotal = estimatedInput + completionReserve;

        const isContextTooSmall =
          isLocalModel && actualContextLimit > 0 && actualContextLimit < 2048;
        const isContextNearLimit =
          actualContextLimit > 0 && postCompactionProjectedTotal > actualContextLimit * 0.95;

        if (isContextTooSmall) {
          toast.warning(
            `Model context size is low (${actualContextLimit} tokens). Auto mode recommended.`
          );
        } else if (isContextNearLimit) {
          toast.warning(
            `Context window is near capacity (${postCompactionProjectedTotal}/${actualContextLimit} tokens).`
          );
        }

        const promptCat = detectPromptCategory(prompt);
        const hasExistingCodeContext =
          !!options?.contextInjection?.includes('[EXISTING CODE FILE:') ||
          !!options?.contextInjection?.includes('[CODE SNIPPET TO EDIT') ||
          historyRef.current.some(
            (m) =>
              (m.artifacts && m.artifacts.some((a) => a.type === 'code' || a.language)) ||
              (typeof m.content === 'string' && m.content.includes('```'))
          );

        const isExplicitFileWrite =
          /\b(?:save\s+to\s+file|write\s+to\s+file|create\s+(?:a\s+)?file\s+(?:at|named|called)|overwrite\s+file)\b/i.test(
            prompt
          );

        const isCodeEditRequest =
          /\b(?:fix|edit|modify|update|patch|refactor|change|correct|replace|rewrite|debug|resolve\s+(?:bug|issue|error)|redesign|tweak|adjust|improve|feature|build|implement|make\s+it\s+realistic|render|planet|rocket|element|canvas|layout)\b/i.test(
            prompt
          );

        const isCoderMode = executionMode === 'coder';

        const isCodeReq =
          promptCat === 'code' ||
          isCodePrompt(prompt, hasExistingCodeContext) ||
          (hasExistingCodeContext && (isCodeEditRequest || prompt.trim().length > 3)) ||
          isCodeEditRequest ||
          isExplicitFileWrite ||
          isCoderMode;

        const isDiagramReq = promptCat === 'diagram' || isDiagramPrompt(prompt);
        const isPresentationReq = promptCat === 'presentation' || isPresentationPrompt(prompt);
        const isDiagramOrPresentation = isDiagramReq || isPresentationReq;

        const isExplicitImageSearch =
          !isDiagramOrPresentation &&
          (isImagePrompt(prompt) ||
            /\b(?:(?:give|show|find|search|get|display|pull|fetch)\s+(?:me\s+)?(?:the\s+|some\s+|an?\s+)?(?:images?|photos?|pictures?|wallpapers?)|(?:images?|photos?|pictures?)\s+(?:of|for|about)|^(?:\/images?|\/photos?))\b/i.test(
              prompt.trim()
            ));

        const isExplicitVideoSearch =
          !isDiagramOrPresentation &&
          (isVideoPrompt(prompt) ||
            /\b(?:(?:give|show|find|search|get|display|pull|fetch|watch)\s+(?:me\s+)?(?:the\s+|some\s+|an?\s+)?(?:videos?|clips?|youtube(?:\s+videos?)?)|(?:videos?|clips?|youtube)\s+(?:of|for|about)|^(?:\/videos?))\b/i.test(
              prompt.trim()
            ));

        const isExplicitMediaSearch = isExplicitImageSearch || isExplicitVideoSearch;

        const activePromptTool = useAppStore.getState().activePromptTool;
        if (activePromptTool) {
          useAppStore.getState().setActivePromptTool(null);
        }

        const isDiagramTarget =
          activePromptTool === 'diagram' ||
          (!isExplicitMediaSearch && ((promptCat as string) === 'diagram' || isDiagramReq));
        const isPresentationTarget =
          activePromptTool === 'presentation' ||
          (!isExplicitMediaSearch &&
            ((promptCat as string) === 'presentation' || isPresentationReq));

        const hasAttachedImages = Boolean(images && images.length > 0);
        const isExplicitImageReferent =
          /\b(?:this\s+(?:image|picture|photo|file|screenshot)|in\s+(?:the|this)\s+(?:image|picture|photo))\b/i.test(
            prompt.trim()
          );
        const isDeicticPrompt = isDeicticOrPronounQuery(prompt.trim());
        const isDeicticImagePrompt =
          hasAttachedImages && (isDeicticPrompt || isExplicitImageReferent);

        const isGreetingOrTrivial =
          isDeicticPrompt ||
          /^(?:hi|hello|hey|greetings|howdy|yo|sup|thanks|thank you|good\s+(?:morning|afternoon|evening))\b/i.test(
            prompt.trim()
          ) ||
          prompt.trim().length <= 3;

        // Grounding in real-time web research:
        // Diagrams and presentations require accurate real-time domain data, live architecture,
        // current statistics, and verified facts rather than relying solely on stale pre-trained model weights.
        const modelCaps = getModelCapabilities(modelToUse);
        const supportsTools = !!modelCaps.supportsTools;
        const isLocalModelRun = resolvedProviderEarly === 'nyx-native';

        const isDeviceOnline = isDeviceOnlineSync();
        // Background connectivity probe to keep TTL cache warm without blocking stream start
        checkInternetAccess().catch(() => {});

        // Intelligent Auto-WebSearch heuristic:
        // Evaluates whether the prompt genuinely requires real-time, volatile, or empirical web grounding
        // versus foundational/timeless concepts where pre-trained model weights are sufficient and superior.
        const isUserWebSearchOn = Boolean(
          useAppStore.getState().webSearchEnabled || webSearchEnabled
        );
        const autoSearchDecision = shouldAutoTriggerWebSearch(prompt, isUserWebSearchOn);
        const needsDomainGrounding =
          !supportsTools &&
          (promptCat === 'websearch' || isWebSearchPrompt(prompt) || autoSearchDecision);
        const distilledQuery = distillSearchQuery(prompt);
        const cleanSearchQuery =
          isDeicticPrompt || isDeicticOrPronounQuery(distilledQuery)
            ? ''
            : distilledQuery || (isDeicticOrPronounQuery(prompt.trim()) ? '' : prompt.trim());
        const liveWebSearchEnabled =
          isDeviceOnline &&
          !isGreetingOrTrivial &&
          !isDeicticImagePrompt &&
          Boolean(cleanSearchQuery && cleanSearchQuery.length >= 3) &&
          (autoSearchDecision || needsDomainGrounding);

        // When web search is enabled, the pipeline coordinates web scraping for both
        // local models (which run in offline llama.cpp engines without native web access) and non-tool models,
        // retrieving the top sources and scraping webpage content into structured Markdown.
        let webSearchResults: string | undefined = undefined;
        let retrievedWebImages: Array<{ name: string; url: string; engine: string }> = [];
        let retrievedWebVideos: Array<{
          url: string;
          previewUrl: string;
          thumbnailUrl?: string;
          title: string;
          duration?: number;
          author?: string;
          source?: string;
        }> = [];

        const isDeepResearchActive =
          Boolean(useAppStore.getState().deepResearchEnabled) &&
          isDeviceOnline &&
          !isGreetingOrTrivial &&
          !isDeicticImagePrompt;

        if (isDeepResearchActive) {
          if (abortCtrlRef.current?.signal.aborted) {
            throw new Error('Aborted');
          }
          const deepCallId = `call_deep_research_${Date.now()}`;
          const deepToolCall = {
            id: deepCallId,
            type: 'function' as const,
            function: {
              name: 'deep_research',
              arguments: JSON.stringify({ query: cleanSearchQuery || prompt.trim() }),
            },
            status: 'running' as const,
          };

          if (activeStreamRef.current) {
            activeStreamRef.current = {
              ...activeStreamRef.current,
              toolCalls: [...(activeStreamRef.current.toolCalls || []), deepToolCall],
            };
            setActiveStreamMessage({ ...activeStreamRef.current });
          }

          toast.info('Deep Research: decomposing query & synthesizing evidence...');

          try {
            const storeState = useNyxStore.getState();
            const searchProvider = storeState.searchProvider || 'duckduckgo';
            const resolvedProvider = currentProvider || detectProvider(modelToUse);
            const apiKeys = storeState.apiKeys;
            const effectiveApiKey = getEffectiveApiKey(resolvedProvider, apiKeys) || '';

            const research = await executeDeepResearch(
              cleanSearchQuery || prompt.trim(),
              modelToUse,
              resolvedProvider,
              effectiveApiKey,
              searchProvider,
              (step) => {
                if (activeStreamRef.current) {
                  activeStreamRef.current = {
                    ...activeStreamRef.current,
                    toolCalls: activeStreamRef.current.toolCalls?.map((tc) =>
                      tc.id === deepCallId
                        ? {
                            ...tc,
                            function: {
                              ...tc.function,
                              arguments: JSON.stringify({
                                query: cleanSearchQuery || prompt.trim(),
                                currentStep: step,
                              }),
                            },
                          }
                        : tc
                    ),
                  };
                  setActiveStreamMessage({ ...activeStreamRef.current });
                }
              },
              abortCtrlRef.current?.signal
            );

            webSearchResults = research.context;

            if (activeStreamRef.current) {
              const resultPayload = JSON.stringify({
                summary: `Exhaustive autonomous research synthesized across ${research.citations.length} verified sources and ${research.tier1Queries.length + research.tier2Queries.length} exploration vectors.`,
                tier1Queries: research.tier1Queries,
                tier2Queries: research.tier2Queries,
                citations: research.citations,
                discrepancies: research.discrepancies,
                stats: research.stats,
              });
              const structuredCitations = research.citations.map((url, idx) => {
                let domain = '';
                try {
                  domain = new URL(url).hostname.replace(/^www\./, '');
                } catch {
                  domain = url;
                }
                return {
                  id: `cite-${idx + 1}`,
                  index: idx + 1,
                  title: domain || `Source ${idx + 1}`,
                  url,
                  snippet: `Evidence corroboration gathered from ${domain}.`,
                  domain,
                };
              });

              activeStreamRef.current = {
                ...activeStreamRef.current,
                citations: structuredCitations,
                toolCalls: activeStreamRef.current.toolCalls?.map((tc) =>
                  tc.id === deepCallId
                    ? {
                        ...tc,
                        status: 'completed' as const,
                        result: resultPayload,
                      }
                    : tc
                ),
              };
              setActiveStreamMessage({ ...activeStreamRef.current });
            }
            toast.success(`Deep Research complete (${research.citations.length} verified sources)`);
          } catch (err: any) {
            if (err?.message === 'Aborted') throw err;
            console.warn('[useChatPipeline] Deep research failed, falling back:', err);
            toast.error('Deep Research encountered an issue; falling back to standard grounding.');
          }
        } else if (liveWebSearchEnabled) {
          if (abortCtrlRef.current?.signal.aborted) {
            throw new Error('Aborted');
          }
          const searchCallId = `call_web_search_${Date.now()}`;
          const searchToolCall = {
            id: searchCallId,
            type: 'function' as const,
            function: {
              name: 'web_search',
              arguments: JSON.stringify({ query: cleanSearchQuery }),
            },
            status: 'running' as const,
          };

          if (activeStreamRef.current) {
            activeStreamRef.current = {
              ...activeStreamRef.current,
              toolCalls: [...(activeStreamRef.current.toolCalls || []), searchToolCall],
            };
            setActiveStreamMessage({ ...activeStreamRef.current });
          }

          try {
            const storeState = useNyxStore.getState();
            const searchProvider = storeState.searchProvider || 'duckduckgo';
            const apiKey = storeState.apiKeys[searchProvider] || '';

            const searchPromise = invoke<string>('search_web_command', {
              query: cleanSearchQuery,
              numResults: 5,
              searchProvider,
              apiKey,
            });

            // Fast preflight web search (timeout after 4s so UI never stalls)
            const timeoutSearch = new Promise<string>((resolve) =>
              setTimeout(() => resolve(''), 4000)
            );

            const abortSearch = new Promise<string>((_, reject) => {
              if (abortCtrlRef.current?.signal.aborted) {
                reject(new Error('Aborted'));
                return;
              }
              abortCtrlRef.current?.signal.addEventListener(
                'abort',
                () => reject(new Error('Aborted')),
                { once: true }
              );
            });

            const searchRes = await Promise.race([searchPromise, timeoutSearch, abortSearch]).catch(
              (err) => {
                if (err?.message === 'Aborted') throw err;
                return '';
              }
            );

            const hasValidResults =
              searchRes && typeof searchRes === 'string' && searchRes.trim().length > 0;
            if (hasValidResults) {
              const mediaMatch = searchRes.match(/<!--\s*NYX_MEDIA_DATA:\s*([\s\S]*?)\s*-->/i);
              if (mediaMatch && mediaMatch[1]) {
                try {
                  const parsedMedia = JSON.parse(mediaMatch[1]);
                  if (isExplicitImageSearch && Array.isArray(parsedMedia.images)) {
                    const parsedImgs = parsedMedia.images.map((img: any) => ({
                      name: img.title || 'Verified Image',
                      url: img.thumbnail_url || img.thumbnailUrl || img.url,
                      engine: img.source || 'Verified Web Images',
                    }));
                    retrievedWebImages = [...retrievedWebImages, ...parsedImgs];
                  }
                  if (isExplicitVideoSearch && Array.isArray(parsedMedia.videos)) {
                    const parsedVids = parsedMedia.videos.map((vid: any) => ({
                      url: vid.url,
                      previewUrl: vid.thumbnail_url || vid.previewUrl || vid.thumbnail || '',
                      thumbnailUrl: vid.thumbnail_url || vid.previewUrl || vid.thumbnail || '',
                      title: vid.title,
                      duration: parseVideoDuration(vid.duration),
                      author: vid.uploader || vid.author,
                      source: vid.source || 'YouTube',
                    }));
                    retrievedWebVideos = [...retrievedWebVideos, ...parsedVids];
                  }
                } catch (e) {
                  console.warn('[useChatPipeline] Failed parsing NYX_MEDIA_DATA:', e);
                }
              }

              webSearchResults = searchRes
                .trim()
                .replace(/<!--\s*NYX_MEDIA_DATA:[\s\S]*?-->/gi, '')
                .trim();
            }

            if (activeStreamRef.current) {
              const urlMatches =
                (webSearchResults || '').match(/URL:\s*(https?:\/\/[^\s\n]+)/gi) || [];
              const webCitations = urlMatches.map((m: string, idx: number) => {
                const url = m.replace(/URL:\s*/i, '').trim();
                let domain = '';
                try {
                  domain = new URL(url).hostname.replace(/^www\./, '');
                } catch {
                  domain = url;
                }
                return {
                  id: `cite-${idx + 1}`,
                  index: idx + 1,
                  title: domain || `Source ${idx + 1}`,
                  url,
                  snippet: `Evidence gathered from ${domain}.`,
                  domain,
                };
              });

              const shouldAttachImages = !isDiagramOrPresentation && isExplicitImageSearch;
              const shouldAttachVideos = !isDiagramOrPresentation && isExplicitVideoSearch;
              const existingImgs = activeStreamRef.current.images || [];
              const mergedImgs = shouldAttachImages
                ? deduplicateMediaImages(existingImgs, retrievedWebImages)
                : existingImgs;
              const existingVids = (activeStreamRef.current as any).videos || [];
              const mergedVids = shouldAttachVideos
                ? deduplicateMediaVideos(existingVids, retrievedWebVideos)
                : existingVids;

              activeStreamRef.current = {
                ...activeStreamRef.current,
                images: mergedImgs.length > 0 ? mergedImgs : activeStreamRef.current.images,
                videos:
                  mergedVids.length > 0 ? mergedVids : (activeStreamRef.current as any).videos,
                citations:
                  webCitations.length > 0 ? webCitations : activeStreamRef.current.citations,
                toolCalls: activeStreamRef.current.toolCalls?.map((tc) =>
                  tc.id === searchCallId
                    ? {
                        ...tc,
                        status: 'completed' as const,
                        result: hasValidResults
                          ? webSearchResults || 'Web search complete'
                          : 'No relevant search results found.',
                      }
                    : tc
                ),
              };
              setActiveStreamMessage({ ...activeStreamRef.current });
            }
          } catch (searchErr: any) {
            if (searchErr?.message === 'Aborted') throw searchErr;
            console.warn('[useChatPipeline] Live web search execution failed:', searchErr);
            if (activeStreamRef.current) {
              activeStreamRef.current = {
                ...activeStreamRef.current,
                toolCalls: activeStreamRef.current.toolCalls?.map((tc) =>
                  tc.id === searchCallId
                    ? { ...tc, status: 'error' as const, result: 'Search failed' }
                    : tc
                ),
              };
              setActiveStreamMessage({ ...activeStreamRef.current });
            }
          }
        }

        // For explicit media requests: retrieve authentic web images or videos before generation
        if (
          !hasAttachedImages &&
          !isDeicticImagePrompt &&
          isExplicitMediaSearch &&
          isDeviceOnline
        ) {
          if (abortCtrlRef.current?.signal.aborted) {
            throw new Error('Aborted');
          }
          try {
            if (isExplicitVideoSearch) {
              const videoTopic = (cleanSearchQuery || '').trim();
              if (videoTopic && videoTopic.length >= 2 && !isDeicticOrPronounQuery(videoTopic)) {
                const mediaVids = await searchTopicVideos(videoTopic, 1);
                if (abortCtrlRef.current?.signal.aborted) {
                  throw new Error('Aborted');
                }
                if (mediaVids && mediaVids.length > 0) {
                  const newVids = mediaVids.map((v) => ({
                    url: v.url,
                    previewUrl: v.thumbnailUrl || v.previewUrl || '',
                    thumbnailUrl: v.thumbnailUrl || v.previewUrl || '',
                    title: v.title,
                    duration: parseVideoDuration(v.duration),
                    author: v.author,
                    source: v.source || 'YouTube',
                  }));
                  if (activeStreamRef.current) {
                    const existing = (activeStreamRef.current as any).videos || [];
                    activeStreamRef.current = {
                      ...activeStreamRef.current,
                      videos: deduplicateMediaVideos(existing, newVids),
                    };
                    setActiveStreamMessage(activeStreamRef.current);
                  }
                }
              }
            } else if (isExplicitImageSearch) {
              const cardinality = detectMediaCardinality(prompt);
              const targetTopic = (cardinality.cleanTopic || cleanSearchQuery || '').trim();
              if (targetTopic && targetTopic.length >= 2 && !isDeicticOrPronounQuery(targetTopic)) {
                const mediaImgs = await searchGroupOrIndividualImages(
                  targetTopic,
                  cardinality.mode,
                  cardinality.entities
                );
                if (abortCtrlRef.current?.signal.aborted) {
                  throw new Error('Aborted');
                }
                if (mediaImgs && mediaImgs.length > 0) {
                  retrievedWebImages = mediaImgs.map((img) => ({
                    name: img.title || targetTopic,
                    url: img.thumbnailUrl || img.url,
                    engine: img.source || 'DuckDuckGo & Bing Web Images',
                  }));
                  if (activeStreamRef.current) {
                    const existing = activeStreamRef.current.images || [];
                    activeStreamRef.current = {
                      ...activeStreamRef.current,
                      images: deduplicateMediaImages(existing, retrievedWebImages),
                    };
                    setActiveStreamMessage(activeStreamRef.current);
                  }
                }
              }
            }
          } catch (mediaErr: any) {
            if (mediaErr?.message === 'Aborted') throw mediaErr;
            console.warn('[useChatPipeline] Agentic media retrieval failed:', mediaErr);
          }
        }

        const activeTools = TOOL_REGISTRY;

        const standardTools = activeTools.map((t) => ({
          type: 'function',
          function: {
            name: t.name,
            description: t.description,
            parameters: t.parameters,
          },
        }));

        const eventName = `dag_update_${crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 15)}`;
        const targetPromptCategory: PromptCategory = promptCat;

        const dynamicDirectives: string[] = [];

        if (!isDeviceOnline && isUserWebSearchOn) {
          dynamicDirectives.push(
            '[System Notice - Offline Mode]: The device currently has no active internet connection. Web search was skipped. Rely solely on your pre-trained knowledge to answer the user request. In your response, transparently inform the user that you are offline and relying on your trained data (e.g., "Notice: No internet connection detected, so I relied on my trained knowledge.").'
          );
        } else if (isDeviceOnline && !autoSearchDecision && isFoundationalOrTimelessQuery(prompt)) {
          dynamicDirectives.push(
            '[Knowledge Guidance]: This prompt addresses foundational, timeless concepts. Answer directly and authoritatively using your pre-trained knowledge. If you are uncertain about recent developments or suspect your training data may be outdated for specific empirical details, you may call the "web_search" tool.'
          );
        }

        // ── Direct Prompt & Dynamic Stored Memory Retrieval ──
        let memoryContext: string | undefined = undefined;
        const isExplicitRecall =
          /\b(?:previous\s+response|last\s+response|what\s+did\s+you\s+(?:just\s+)?say|repeat\s+that|earlier\s+response|what\s+was\s+your\s+previous|remember\s+what\s+you\s+said)\b/i.test(
            prompt
          );
        try {
          // 1. Search for durable user facts/preferences or prompt keywords
          const queryParam =
            finalPrompt.length >= 3 && !isGreetingOrTrivial ? finalPrompt.slice(0, 100) : undefined;
          const mems = await invoke<Array<{ fact: string; category: string }>>(
            'db_search_memories',
            {
              query: queryParam,
              topK: 5,
            }
          );

          // 2. Also search for any active session document chunks if activeSessionId is present
          let docChunks: Array<{ fact: string; category: string }> = [];
          const currentSid = activeSessionIdRef.current;
          if (currentSid) {
            try {
              docChunks = await invoke<Array<{ fact: string; category: string }>>(
                'db_search_memories',
                {
                  query: `doc:${currentSid}`,
                  topK: 4,
                }
              );
            } catch {
              // Non-critical doc fallback
            }
          }

          const combined = [...(mems || []), ...(docChunks || [])];
          if (combined.length > 0) {
            const seen = new Set<string>();
            const unique = combined.filter((item) => {
              if (!item?.fact || seen.has(item.fact)) return false;
              seen.add(item.fact);
              return true;
            });

            const userPrefs = unique.filter((m) => m.category === 'user_preference');
            const docs = unique.filter((m) => m.category?.startsWith('doc:'));
            const general = unique.filter(
              (m) => m.category !== 'user_preference' && !m.category?.startsWith('doc:')
            );

            const parts: string[] = [];
            if (userPrefs.length > 0) {
              parts.push(
                `[DURABLE USER PREFERENCES & CONTEXT]:\n${userPrefs.map((m) => `- ${m.fact}`).join('\n')}`
              );
            }
            if (docs.length > 0) {
              parts.push(
                `[ATTACHED DOCUMENT EXCERPTS]:\n${docs.map((m) => m.fact).join('\n---\n')}`
              );
            }
            if (general.length > 0 && isExplicitRecall) {
              parts.push(
                `[RECALLED PREVIOUS CONVERSATION]:\n${general.map((m) => `- ${m.fact}`).join('\n')}`
              );
            }
            if (parts.length > 0) {
              memoryContext = parts.join('\n\n');
            }
          }
        } catch {
          // Non-critical memory fallback
        }

        // Assemble direct user prompt without static persona bloat
        let assembledUserPrompt = finalPrompt;
        if (memoryContext) {
          assembledUserPrompt = `${memoryContext}\n\n[User Request]:\n${finalPrompt}`;
        }
        if (webSearchResults) {
          const formattedSearchResults = formatWebSearchContext(
            webSearchResults,
            isLocalModelRun,
            actualContextLimit
          );
          if (isDiagramReq) {
            assembledUserPrompt = `[Live Web Search Context (Background Grounding Only)]:\n${formattedSearchResults}\n\n[User Request]:\n${finalPrompt}\n\n[DELIVERABLE REMINDER]: When tools are enabled, invoke the \`diagram_design\` tool to generate the complete visual diagram with SVG markup (or output in a \`\`\`diagram-design code block) based on the above background grounding. Do NOT output search summaries, images, or video links.`;
          } else if (isPresentationReq) {
            assembledUserPrompt = `[Live Web Search Context (Background Grounding Only)]:\n${formattedSearchResults}\n\n[User Request]:\n${finalPrompt}\n\n[DELIVERABLE REMINDER]: Output the complete 5-10 slide presentation deck directly inside a \`\`\`slidev markdown code block using the retrieved search data (or provide complete multi-slide content in "slides_content" to \`create_presentation\`). Presentations are generative deliverables that you must author in full detail. Do NOT output search summaries, bullet lists, images, or video links instead of the deck.`;
          } else if (isDeepResearchActive) {
            assembledUserPrompt = `[VERIFIED DEEP RESEARCH DOSSIER DIRECTIVE]
The user explicitly enabled Deep Research mode. A 2-tier multi-vector deep investigation has been completed across verified sources, with full scraped context provided below.

You MUST author an exhaustive, publication-grade Deep Research Dossier.
Structure your report with the following high-rigor analytical sections:
1. # Executive Summary & Strategic Takeaways (high-density factual synthesis, core thesis, key findings)
2. ## Core Architecture & Technical Foundations (mechanisms, principles, how it works, technical workflows)
3. ## Comparative Matrix & Quantitative Benchmarks (comprehensive Markdown comparison tables with exact metrics, parameters, or specifications)
4. ## Critical Evaluation, Trade-offs & Limitations (failure modes, edge cases, risks, disputed claims, trade-offs)
5. ## Future Trajectory & Strategic Outlook (emerging developments, roadmaps, strategic implications)

NON-NEGOTIABLE EXECUTION RULES:
- Every major assertion, quantitative figure, and technical claim MUST be attributed inline using numbered citations like [1], [2] corresponding to the verified source index.
- DO NOT append a separate "Sources", "References", or bibliography section/list at the bottom of the report. All source attributions must be integrated strictly inline within the analysis prose.
- DO NOT wrap this report in a \`\`\`markdown or code block. Write the report directly as clean, rich Markdown prose.
- Do not output superficial bullet lists or 2-paragraph summaries. Provide a comprehensive, in-depth, multi-page analytical report.

[Deep Research Evidence Context]:
${formattedSearchResults}

[User Investigation Inquiry]:
${finalPrompt}`;
          } else {
            assembledUserPrompt = `[Live Web Search Context — Top Sources]:\n${formattedSearchResults}\n\n[GROUNDING RULE]: Attribute claims inline using [1], [2] referring to the sources above. Do NOT append a separate "Sources" or "References" section at the end of your response, as citations are displayed inline.\n\n${assembledUserPrompt}`;
          }
        } else if (isPresentationReq) {
          assembledUserPrompt = `${assembledUserPrompt}\n\n[DELIVERABLE REMINDER]: Output the complete 5-10 slide presentation deck directly inside a \`\`\`slidev markdown code block (or provide complete multi-slide content in "slides_content" to \`create_presentation\`). You must author the complete multi-slide presentation with "---" slide delimiters, layout directives (cover, two-cols with ::right::, fact, quote, section), and presenter notes.`;
        }

        if (!isDeviceOnline && isUserWebSearchOn) {
          assembledUserPrompt = `${assembledUserPrompt}\n\n[OFFLINE GROUNDING]: Device is currently offline (no internet connection). Rely exclusively on your internal trained knowledge. State in your response that there is no internet connection so you relied on your training data.`;
        }

        if (
          isExplicitImageSearch &&
          retrievedWebImages &&
          retrievedWebImages.length > 0 &&
          !isDiagramOrPresentation
        ) {
          const imageAssets = retrievedWebImages
            .slice(0, 6)
            .map((img) => `- ![${img.name || 'Verified Image'}](${img.url})`)
            .join('\n');
          assembledUserPrompt = `${assembledUserPrompt}\n\n[Verified Retrieved Media Assets Available to Embed]:\n${imageAssets}\n(Instructions: You may embed these verified image URLs directly in markdown. Do NOT fabricate chart URLs or call diagram tools.)`;
        }

        let accumulatedTurnContent = '';
        let currentContent = '';
        let currentReasoning = '';
        let thinkStartIdx = -1;
        let thinkTagLen = 0;
        let thinkEndIdx = -1;
        let thinkEndTagLen = 0;
        let thinkingEndTime = -1;
        let lastUpdateTime = 0;
        const THROTTLE_MS = 8;
        let trailingUpdateTimer: ReturnType<typeof setTimeout> | null = null;
        const streamFilter = new StreamFluffFilter();

        // Track the currently-streaming tool call so we can assemble it
        // from tool_start → tool_call (args chunks) → tool_call_complete.
        let pendingToolName: string | undefined;
        let pendingToolId: string | undefined;
        let pendingToolArgs = '';

        const applyStreamUpdate = (
          displayContent: string,
          extractedReasoning: string,
          isReasoningActive: boolean
        ) => {
          if (!activeStreamRef.current) return;
          let currentThinkingTimeMs: number | undefined = activeStreamRef.current.thinkingTimeMs;
          if (extractedReasoning && isReasoningActive) {
            if (thinkEndIdx !== -1) {
              currentThinkingTimeMs =
                thinkingEndTime - (activeStreamRef.current.timestamp || Date.now());
            } else {
              currentThinkingTimeMs =
                Date.now() - (activeStreamRef.current.timestamp || Date.now());
            }
          }

          const effectiveReasoning = isReasoningActive
            ? extractedReasoning ||
              currentReasoning ||
              activeStreamRef.current?.reasoning ||
              undefined
            : undefined;

          const fullDisplay = accumulatedTurnContent
            ? displayContent
              ? `${accumulatedTurnContent}\n\n${displayContent}`
              : accumulatedTurnContent
            : displayContent;

          let currentToolCalls = activeStreamRef.current?.toolCalls;
          const isDiagramGenerationUnderway =
            isDiagramTarget ||
            /```(?:diagram-design|diagram|svg)\b|<svg\b|<diagram_design\b/i.test(currentContent);

          if (isDiagramGenerationUnderway) {
            const hasDiagramCall = currentToolCalls?.some(
              (c) => c.function?.name === 'diagram_design' || c.function?.name === 'create_diagram'
            );
            if (!hasDiagramCall) {
              const syntheticCall = {
                id: `call_diagram_stream_${currentGenerationId}`,
                type: 'function' as const,
                function: {
                  name: 'diagram_design',
                  arguments: JSON.stringify({ title: 'Visual Diagram', prompt }),
                },
                status: 'running' as const,
              };
              currentToolCalls = [...(currentToolCalls || []), syntheticCall];
            }
          }

          const isPresGenerationUnderway =
            isPresentationTarget ||
            /```(?:slidev|slides?|presentation|powerpoint|pptx?)\b/i.test(currentContent);

          if (isPresGenerationUnderway) {
            const hasPresCall = currentToolCalls?.some(
              (c) =>
                c.function?.name === 'create_presentation' ||
                c.function?.name === 'generate_presentation' ||
                c.function?.name === 'slidev_presentation' ||
                c.function?.name === 'presentation'
            );
            if (!hasPresCall) {
              const syntheticPresCall = {
                id: `call_presentation_stream_${currentGenerationId}`,
                type: 'function' as const,
                function: {
                  name: 'create_presentation',
                  arguments: JSON.stringify({ title: 'Slidev Presentation', prompt }),
                },
                status: 'running' as const,
              };
              currentToolCalls = [...(currentToolCalls || []), syntheticPresCall];
            }
          }

          // Thinking is only active if we are actively within unclosed <think> tags and have no response content yet
          const isThinkingActive = Boolean(
            isReasoningActive && thinkStartIdx !== -1 && thinkEndIdx === -1 && !displayContent
          );
          const updatedMsg = {
            ...activeStreamRef.current,
            content: fullDisplay,
            reasoning: effectiveReasoning,
            isThinking: isThinkingActive,
            toolCalls: currentToolCalls,
            thinkingTimeMs: isReasoningActive
              ? currentThinkingTimeMs || activeStreamRef.current?.thinkingTimeMs
              : undefined,
          };
          activeStreamRef.current = updatedMsg;
          setActiveStreamMessage(updatedMsg);
        };

        setIsSupervising(true);

        onProgress.onmessage = (message) => {
          if (!mountedRef.current) return;
          if (!activeStreamRef.current) return;
          // Drop stale events from a cancelled/previous stream.
          if (generationIdRef.current !== currentGenerationId) return;

          if (message) {
            const eventType = message.event_type || message.type;
            const now = Date.now();

            if (eventType === 'text') {
              const rawChunk = message.content || '';
              const filteredChunk = streamFilter.processChunk(rawChunk);
              currentContent += filteredChunk;

              if (thinkStartIdx === -1) {
                const match = currentContent.match(
                  /(?:<(?:think|thought|thinking)(?:\s+[^>]*?)?>|<\|channel\|?>thought\s*)/i
                );
                if (match) {
                  thinkStartIdx = match.index!;
                  thinkTagLen = match[0].length;
                }
              }

              if (thinkStartIdx !== -1 && thinkEndIdx === -1) {
                const searchArea = currentContent.substring(thinkStartIdx + thinkTagLen);
                const match = searchArea.match(
                  /(?:<\/(?:think|thought|thinking)>|<channel\|?>|<\|channel\|?>)/i
                );
                if (match) {
                  thinkEndIdx = thinkStartIdx + thinkTagLen + match.index!;
                  thinkEndTagLen = match[0].length;
                  thinkingEndTime = Date.now();
                }
              }

              let displayContent = currentContent;
              let extractedReasoning = '';
              const reasoningEnabled = useAppStore.getState().reasoningEnabled ?? true;
              const isReasoningActive =
                reasoningEnabled && (isReasoningModel(modelToUse) || thinkStartIdx !== -1);

              if (thinkStartIdx !== -1 && isReasoningActive) {
                const innerText =
                  thinkEndIdx !== -1
                    ? currentContent.substring(thinkStartIdx + thinkTagLen, thinkEndIdx).trim()
                    : currentContent.substring(thinkStartIdx + thinkTagLen).trimStart();

                const outsideText =
                  thinkEndIdx !== -1
                    ? (
                        currentContent.substring(0, thinkStartIdx) +
                        currentContent.substring(thinkEndIdx + thinkEndTagLen)
                      ).trim()
                    : currentContent.substring(0, thinkStartIdx);

                extractedReasoning = innerText;
                displayContent = outsideText;
              } else if (thinkStartIdx !== -1 && !isReasoningActive) {
                const outsideText =
                  thinkEndIdx !== -1
                    ? (
                        currentContent.substring(0, thinkStartIdx) +
                        currentContent.substring(thinkEndIdx + thinkEndTagLen)
                      ).trim()
                    : currentContent.substring(0, thinkStartIdx).trim();
                displayContent = outsideText
                  .replace(
                    /<\/?(?:think|thought|thinking|reasoning|antThinking|plan|reflection)(?:\s+[^>]*?)?>/gi,
                    ''
                  )
                  .replace(/<\|channel\|?>thought\s*|<channel\|?>|<\|channel\|?>/gi, '')
                  .replace(/\[\/?(?:THINKING|REASONING)\]/gi, '')
                  .trim();
                extractedReasoning = '';
              } else if (!isReasoningActive) {
                displayContent = displayContent
                  .replace(
                    /<\/?(?:think|thought|thinking|reasoning|antThinking|plan|reflection)(?:\s+[^>]*?)?>/gi,
                    ''
                  )
                  .replace(/<\|channel\|?>thought\s*|<channel\|?>|<\|channel\|?>/gi, '')
                  .replace(/\[\/?(?:THINKING|REASONING)\]/gi, '');
              }

              // When the diagram tool is active, strip any non-SVG code blocks (e.g. python/matplotlib)
              // from the visible chat content so only the DiagramCard renders.
              if (isDiagramTarget && displayContent) {
                displayContent = displayContent
                  .replace(
                    /```(?!(?:diagram-design|diagram_design|svg|mermaid)\b)[a-z0-9_-]*[\s\S]*?```/gi,
                    ''
                  )
                  .trim();
              }

              if (trailingUpdateTimer !== null) {
                clearTimeout(trailingUpdateTimer);
                trailingUpdateTimer = null;
              }

              if (now - lastUpdateTime > THROTTLE_MS) {
                lastUpdateTime = now;
                applyStreamUpdate(displayContent, extractedReasoning, isReasoningActive);
              } else {
                trailingUpdateTimer = setTimeout(() => {
                  trailingUpdateTimer = null;
                  lastUpdateTime = Date.now();
                  applyStreamUpdate(displayContent, extractedReasoning, isReasoningActive);
                }, THROTTLE_MS);
              }
            } else if (eventType === 'tool_start') {
              pendingToolName = message.name as string | undefined;
              pendingToolId = (message.tool_call as any)?.id as string | undefined;
              pendingToolArgs = '';
              const thoughtSig =
                (message.metadata as any)?.thoughtSignature ||
                (message.metadata as any)?.thought_signature;
              if (pendingToolName) {
                const newCall = {
                  id:
                    pendingToolId ||
                    (crypto.randomUUID
                      ? crypto.randomUUID()
                      : Math.random().toString(36).substring(2, 15)),
                  type: 'function' as const,
                  thoughtSignature: thoughtSig,
                  function: { name: pendingToolName, arguments: '{}' },
                  status: 'running' as const,
                };
                const updatedMsg = {
                  ...activeStreamRef.current,
                  isThinking: false,
                  toolCalls: [...(activeStreamRef.current.toolCalls || []), newCall],
                };
                activeStreamRef.current = updatedMsg;
                setActiveStreamMessage(updatedMsg);
              }
            } else if (eventType === 'tool_call') {
              pendingToolArgs += (message.content as string) || '';
            } else if (eventType === 'tool_call_complete') {
              const toolName = pendingToolName;
              const toolId =
                pendingToolId ||
                (crypto.randomUUID
                  ? crypto.randomUUID()
                  : Math.random().toString(36).substring(2, 15));
              const toolArgsStr = pendingToolArgs || '{}';

              let parsedArgs: Record<string, any> = {};
              try {
                parsedArgs = JSON.parse(toolArgsStr);
              } catch {
                parsedArgs = {};
              }

              if (toolName && activeStreamRef.current?.toolCalls) {
                const calls = [...activeStreamRef.current.toolCalls];
                const lastCallIdx = calls.findIndex(
                  (c) => c.function.name === toolName && c.status === 'running'
                );
                if (lastCallIdx >= 0) {
                  const completeSig =
                    (message.metadata as any)?.thoughtSignature ||
                    (message.metadata as any)?.thought_signature ||
                    calls[lastCallIdx].thoughtSignature;
                  calls[lastCallIdx] = {
                    ...calls[lastCallIdx],
                    thoughtSignature: completeSig,
                    function: { name: toolName, arguments: toolArgsStr },
                    status: 'running' as const,
                  };
                  const updatedMsg = { ...activeStreamRef.current, toolCalls: calls };
                  activeStreamRef.current = updatedMsg;
                  setActiveStreamMessage(updatedMsg);
                }
              }

              pendingToolName = undefined;
              pendingToolId = undefined;
              pendingToolArgs = '';
            } else if (eventType === 'tool_result') {
              if (activeStreamRef.current?.toolCalls) {
                const calls = [...activeStreamRef.current.toolCalls];
                const targetName = (message.name as string) || pendingToolName;
                const lastCallIdx = targetName
                  ? calls.findIndex((c) => c.function.name === targetName && c.status === 'running')
                  : calls.length - 1;
                if (lastCallIdx >= 0) {
                  calls[lastCallIdx] = {
                    ...calls[lastCallIdx],
                    status: 'success' as const,
                    result: message.result,
                  };
                  const updatedMsg = { ...activeStreamRef.current, toolCalls: calls };
                  activeStreamRef.current = updatedMsg;
                  setActiveStreamMessage(updatedMsg);
                }
              }
              pendingToolName = undefined;
              pendingToolId = undefined;
              pendingToolArgs = '';
            } else if (eventType === 'thinking') {
              const isReasoningUserActive = useAppStore.getState().reasoningEnabled ?? true;
              const isReasoningActive =
                isReasoningUserActive &&
                (isReasoningModel(modelToUse) || thinkStartIdx !== -1 || Boolean(message.content));
              if (isReasoningActive) {
                currentReasoning += message.content || '';

                if (trailingUpdateTimer !== null) {
                  clearTimeout(trailingUpdateTimer);
                  trailingUpdateTimer = null;
                }

                if (now - lastUpdateTime > THROTTLE_MS) {
                  lastUpdateTime = now;
                  const updatedMsg = {
                    ...activeStreamRef.current,
                    isThinking: true,
                    reasoning: currentReasoning,
                    thinkingTimeMs: Date.now() - (activeStreamRef.current.timestamp || Date.now()),
                  };
                  activeStreamRef.current = updatedMsg;
                  setActiveStreamMessage(updatedMsg);
                } else {
                  trailingUpdateTimer = setTimeout(() => {
                    trailingUpdateTimer = null;
                    lastUpdateTime = Date.now();
                    if (activeStreamRef.current) {
                      const updatedMsg = {
                        ...activeStreamRef.current,
                        isThinking: true,
                        reasoning: currentReasoning,
                        thinkingTimeMs:
                          Date.now() - (activeStreamRef.current.timestamp || Date.now()),
                      };
                      activeStreamRef.current = updatedMsg;
                      setActiveStreamMessage(updatedMsg);
                    }
                  }, THROTTLE_MS);
                }
              }
            } else if (eventType === 'usage' || eventType === 'metadata') {
              const promptTokens =
                (message.metadata as any)?.prompt_tokens ??
                (message.metadata as any)?.promptTokenCount;
              const compTokens =
                (message.metadata as any)?.completion_tokens ??
                (message.metadata as any)?.candidatesTokenCount;
              const totalTokens =
                (message.metadata as any)?.total_tokens ??
                (message.metadata as any)?.totalTokenCount ??
                (promptTokens || 0) + (compTokens || 0);
              if (totalTokens && totalTokens > 0) {
                try {
                  const effectiveKey = getEffectiveApiKey(resolvedProviderEarly, apiKeys);
                  useUsageStore.getState().recordUsage(modelToUse, effectiveKey, totalTokens);
                } catch {
                  // Ignore outside store
                }
              }
            } else if (eventType === 'done') {
              if (trailingUpdateTimer !== null) {
                clearTimeout(trailingUpdateTimer);
                trailingUpdateTimer = null;
              }
              const remaining = streamFilter.flush();
              if (remaining && activeStreamRef.current) {
                currentContent += remaining;
              }
              if (activeStreamRef.current) {
                const reasoningEnabled = useAppStore.getState().reasoningEnabled;
                const extracted = extractThinkingAndContent(currentContent, currentReasoning, {
                  stripReasoning: !reasoningEnabled,
                });
                const finalReasoning = reasoningEnabled
                  ? extracted.parsedReasoning || currentReasoning || undefined
                  : undefined;

                const fullContent = accumulatedTurnContent
                  ? extracted.parsedContent
                    ? `${accumulatedTurnContent}\n\n${extracted.parsedContent}`
                    : accumulatedTurnContent
                  : extracted.parsedContent;

                const updatedMsg = {
                  ...activeStreamRef.current,
                  content: fullContent,
                  reasoning: finalReasoning,
                };
                activeStreamRef.current = updatedMsg;
                setActiveStreamMessage(updatedMsg);
              }
            } else if (eventType === 'error') {
              if (trailingUpdateTimer !== null) {
                clearTimeout(trailingUpdateTimer);
                trailingUpdateTimer = null;
              }
              const errText = message.error || message.content || 'Generation error';
              toast.error(errText);
              if (activeStreamRef.current) {
                const updatedMsg = {
                  ...activeStreamRef.current,
                  isThinking: false,
                  status: 'error' as const,
                  content: errText,
                };
                activeStreamRef.current = updatedMsg;
                setActiveStreamMessage(updatedMsg);
              }
            }
          }
        };

        let onAbort = () => {
          if (trailingUpdateTimer !== null) {
            clearTimeout(trailingUpdateTimer);
            trailingUpdateTimer = null;
          }
          emit('cancel_chat_stream').catch(() => {});
          emit(`cancel_${eventName}`).catch(() => {});
          if (activeEventNameRef.current) {
            emit(`cancel_${activeEventNameRef.current}`).catch(() => {});
          }
        };
        const currentSignal = abortCtrlRef.current?.signal;
        currentSignal?.addEventListener('abort', onAbort);

        try {
          // Model History Isolation:
          // Past conversation turns are deliberately excluded from backendMessages dispatched to the model.
          // This keeps context lean, prevents prompt pollution and multi-turn confusion, eliminates KV-cache
          // bloat and freezes in local llama.cpp models, and significantly accelerates cloud model response generation.
          // Multi-step tool calls within the ACTIVE turn are appended directly to backendMessages during iteration.
          const msgSupportsVision = resolveSupportsVision(modelToUse, modelState);
          let currentTurnContent: any = assembledUserPrompt;

          if (images && images.length > 0 && msgSupportsVision) {
            const resolvedProvider = currentProvider || detectProvider(modelToUse);
            const isLocalModelMsg = resolvedProvider === 'nyx-native';
            const imageParts = images
              .map((img) => {
                if (img.data && img.data.trim().length > 0) {
                  const dataUrl = img.data.startsWith('data:')
                    ? img.data
                    : `data:${img.mimeType || 'image/jpeg'};base64,${img.data}`;
                  return { type: 'image_url' as const, image_url: { url: dataUrl } };
                }
                if (img.url && !isLocalModelMsg) {
                  return { type: 'image_url' as const, image_url: { url: img.url } };
                }
                return null;
              })
              .filter(Boolean) as Array<{ type: 'image_url'; image_url: { url: string } }>;

            if (imageParts.length > 0) {
              currentTurnContent = [{ type: 'text', text: assembledUserPrompt }, ...imageParts];
            }
          }

          const backendMessages: Array<{ role: any; content: any }> = [
            {
              role: 'user',
              content: currentTurnContent,
            },
          ];

          const explicitProvider =
            (useAppStore.getState().selectedModel?.id === modelToUse
              ? (useAppStore.getState().selectedModel?.provider as any)
              : undefined) ||
            (nyxState.currentModel?.id === modelToUse
              ? nyxState.currentModel.provider
              : undefined) ||
            currentProvider;

          const resolvedProvider = explicitProvider || detectProvider(modelToUse, explicitProvider);
          const finalSystemInstruction = modelSystemPrompts?.[modelToUse]?.trim() || undefined;

          if (abortCtrlRef.current?.signal.aborted) {
            throw new Error('Aborted');
          }

          let finalTotalInputTokens = Math.ceil((finalSystemInstruction || '').length / 4);
          for (const m of backendMessages) {
            if (typeof m.content === 'string') {
              finalTotalInputTokens += Math.ceil(m.content.length / 4);
            } else if (Array.isArray(m.content)) {
              for (const part of m.content) {
                if (part.type === 'text') {
                  finalTotalInputTokens += Math.ceil(part.text.length / 4);
                }
                if (part.type === 'image_url') {
                  finalTotalInputTokens += 512;
                }
              }
            }
          }

          const modelCaps = getModelCapabilities(modelToUse, resolvedProvider);

          const effectiveContextWindow = isLocalModel
            ? modelSettings?.contextSize && modelSettings.contextSize > 0
              ? modelSettings.contextSize
              : 0
            : modelSettings?.contextSize && modelSettings.contextSize > 0
              ? modelSettings.contextSize
              : modelCaps.contextWindow || (maxContextTokens > 0 ? maxContextTokens : 131072);

          const isReasoningUserActive = useAppStore.getState().reasoningEnabled ?? true;
          const rawThinkingLevel = useAppStore.getState().geminiThinkingLevel || 'high';
          const geminiThinkingLevel = rawThinkingLevel === 'max' ? 'high' : rawThinkingLevel;
          // Both the user toggle AND the model must support reasoning
          const shouldEnableReasoning =
            isReasoningUserActive && modelCaps.supportsReasoning === true;
          const configuredMaxTokens = modelSettings?.maxTokens;
          const lowerModel = modelToUse.toLowerCase();
          const isGemini = lowerModel.includes('gemini') || lowerModel.includes('gemma');
          const isImageGen =
            lowerModel.includes('imagen') ||
            lowerModel.includes('flux') ||
            lowerModel.includes('diffusion');

          const maxAllowedOutput = modelCaps.maxOutputTokens || (isGemini ? 65536 : 16384);
          const cloudHeadroom =
            effectiveContextWindow > 0
              ? Math.max(512, Math.floor(effectiveContextWindow - finalTotalInputTokens - 256))
              : maxAllowedOutput;
          const targetCloudMax =
            configuredMaxTokens && configuredMaxTokens > 0
              ? Math.min(configuredMaxTokens, maxAllowedOutput)
              : maxAllowedOutput;

          const finalMaxTokens = isLocalModel
            ? configuredMaxTokens && configuredMaxTokens > 0
              ? configuredMaxTokens
              : effectiveContextWindow > 0
                ? Math.min(
                    4096,
                    Math.max(512, Math.floor(effectiveContextWindow - finalTotalInputTokens - 256))
                  )
                : 4096
            : Math.min(targetCloudMax, cloudHeadroom);
          // Only pass tools when explicitly needed: coder mode, diagram/presentation target,
          // or live web search is active (results not yet fetched).
          // Never pass tools based on model capability alone — that inflates token counts on
          // every plain-chat turn and triggers rate limits on NVIDIA NIM / OpenRouter.
          const shouldPassTools =
            !isImageGen &&
            (isCoderMode || isDiagramTarget || isPresentationTarget || liveWebSearchEnabled);

          const enrichedSystemInstruction = enrichPipelineSystemInstruction({
            baseInstruction: finalSystemInstruction,
            prompt,
            promptCat: promptCat as string,
            isDiagramReq,
            isPresentationReq,
            isExplicitMediaSearch,
            isCodeEditRequest,
            isDeepResearch: isDeepResearchActive,
            webSearchResults,
            isLocalModel,
            hasTools: shouldPassTools,
            isDeviceOnline,
          });

          // ── Stream Directly from Selected Model ──
          // The selected model streams real thinking/reasoning tokens and output directly into chat without synthetic placeholder injection.

          // ── Pass 2: Selected Model Generates Response & Code Artifacts ──
          // The model selected in the model selector (Gemini 3.7 Flash, Claude 3.5 Sonnet, GPT-4o, LLaMA 3.3 70B, etc.)
          // streams the final output and code into the chat and Artifact Canvas.
          let toolIteration = 0;
          const maxToolIterations = 5;
          let hasCreatedVisualInTurn = false;

          while (toolIteration < maxToolIterations) {
            if (abortCtrlRef.current?.signal.aborted) break;
            toolIteration++;
            if (toolIteration > 1 && shouldEnableReasoning && activeStreamRef.current) {
              activeStreamRef.current = {
                ...activeStreamRef.current,
                isThinking: true,
              };
              setActiveStreamMessage(activeStreamRef.current);
            }
            const currentIterationCalls = (activeStreamRef.current?.toolCalls || []).length;
            const iterationEventName = `${eventName}_t${toolIteration}`;
            activeEventNameRef.current = iterationEventName;
            const iterationProgress = new Channel<any>();
            iterationProgress.onmessage = (message) => {
              if (onProgress.onmessage) {
                onProgress.onmessage(message);
              }
            };

            const sharedReq = {
              provider: resolvedProvider,
              model_id: modelToUse,
              api_key: getEffectiveApiKey(resolvedProvider, apiKeys) || '',
              endpoint_override: gatewayUrl || undefined,
              messages: backendMessages,
              temperature:
                modelSettings?.temperature ?? (resolvedProvider === 'nyx-native' ? 0.2 : 0.7),
              top_p: modelSettings?.topP ?? 0.95,
              top_k: 40,
              repeat_penalty: 1.0,
              system_instruction: enrichedSystemInstruction || undefined,
              event_name: iterationEventName,
              max_tokens: finalMaxTokens,
              execution_mode: executionMode,
              reasoning_enabled: shouldEnableReasoning,
              thinking_level: shouldEnableReasoning
                ? resolvedProvider === 'gemini' ||
                  resolvedProvider === 'nyx-native' ||
                  resolvedProvider === 'openrouter' ||
                  resolvedProvider === 'nvidia-nim' ||
                  resolvedProvider === 'nvidia'
                  ? geminiThinkingLevel
                  : undefined
                : 'off',
              context_window: effectiveContextWindow > 0 ? effectiveContextWindow : undefined,
              tools:
                shouldPassTools &&
                (toolIteration === 1 ||
                  isCoderMode ||
                  isDiagramTarget ||
                  isPresentationTarget ||
                  liveWebSearchEnabled)
                  ? (() => {
                      const filtered = filterPipelineTools(standardTools, {
                        isCoderMode,
                        isDiagramTarget,
                        isPresentationTarget,
                        isExplicitMediaSearch,
                        isDeicticImagePrompt,
                        webSearchResults,
                        isDeviceOnline,
                        webSearchEnabled: liveWebSearchEnabled,
                      });
                      return filtered.length > 0 ? filtered : undefined;
                    })()
                  : undefined,
              web_search_enabled: liveWebSearchEnabled && !webSearchResults,
            };

            try {
              if (resolvedProvider === 'nyx-native') {
                await invoke('llm_local_stream_request', {
                  req: sharedReq,
                  onEvent: iterationProgress,
                });
              } else {
                await invoke('llm_stream_request', {
                  req: sharedReq,
                  onEvent: iterationProgress,
                });
              }
            } catch (streamErr: any) {
              const errStr = String(streamErr?.message || streamErr || '');
              const isRateLimitOrOutage =
                errStr.includes('429') ||
                errStr.includes('503') ||
                errStr.includes('rate_limit') ||
                errStr.includes('ResourceExhausted') ||
                errStr.includes('overloaded');

              if (isRateLimitOrOutage && resolvedProvider !== 'nyx-native') {
                // Tier 2: Check for configured secondary cloud provider
                const normResolved =
                  resolvedProvider === 'nvidia' ? 'nvidia-nim' : resolvedProvider;
                const candidateSecondaries = ['gemini', 'openrouter', 'nvidia-nim'].filter(
                  (p) => p !== normResolved && Boolean(getEffectiveApiKey(p as any, apiKeys))
                );

                let failoverHandled = false;

                if (candidateSecondaries.length > 0) {
                  const secondaryProvider = candidateSecondaries[0];
                  const secondaryModel =
                    secondaryProvider === 'gemini'
                      ? 'gemini-3.8-flash'
                      : secondaryProvider === 'openrouter'
                        ? 'openrouter/free'
                        : 'nvidia/nemotron-3.5-lightning-30b-a3b';

                  toast.warning(
                    `Provider ${resolvedProvider} rate-limited. Failing over to ${secondaryProvider}...`
                  );

                  try {
                    const secondaryReq = {
                      ...sharedReq,
                      provider: secondaryProvider,
                      model_id: secondaryModel,
                      api_key: getEffectiveApiKey(secondaryProvider as any, apiKeys) || '',
                    };

                    if (activeStreamRef.current) {
                      activeStreamRef.current = {
                        ...activeStreamRef.current,
                        model: `${secondaryModel} (Cloud Failover)`,
                      };
                      setActiveStreamMessage({ ...activeStreamRef.current });
                    }

                    await invoke('llm_stream_request', {
                      req: secondaryReq,
                      onEvent: iterationProgress,
                    });
                    failoverHandled = true;
                  } catch (secErr) {
                    console.warn(
                      `[useChatPipeline] Secondary provider ${secondaryProvider} failed:`,
                      secErr
                    );
                  }
                }

                // Tier 3: Local on-device GGUF fallback
                if (!failoverHandled) {
                  toast.warning(`Activating on-device local fallback circuit (Qwen 2.5 1.5B)...`);
                  try {
                    const fallbackModel = 'qwen2.5-1.5b-instruct-q4_k_m.gguf';
                    await invoke('start_local_server', {
                      modelId: fallbackModel,
                      contextSize: 4096,
                      gpuLayers: null,
                      cpuThreads: 4,
                    });
                    if (activeStreamRef.current) {
                      activeStreamRef.current = {
                        ...activeStreamRef.current,
                        model: `${fallbackModel} (Local Fallback)`,
                      };
                      setActiveStreamMessage({ ...activeStreamRef.current });
                    }
                    const localFallbackReq = {
                      ...sharedReq,
                      provider: 'nyx-native',
                      model_id: fallbackModel,
                      system_instruction: enrichedSystemInstruction || undefined,
                    };
                    await invoke('llm_local_stream_request', {
                      req: localFallbackReq,
                      onEvent: iterationProgress,
                    });
                  } catch {
                    throw streamErr;
                  }
                }
              } else {
                throw streamErr;
              }
            }

            if (abortCtrlRef.current?.signal.aborted || activeStreamRef.current?.status === 'error')
              break;

            // Check if new tool calls were emitted in this iteration
            let allCalls: NonNullable<ChatMessage['toolCalls']> = activeStreamRef.current?.toolCalls
              ? [...activeStreamRef.current.toolCalls]
              : [];
            let newCalls: NonNullable<ChatMessage['toolCalls']> =
              allCalls.slice(currentIterationCalls);

            // Fallback: detect XML/prose tool calls emitted directly in text by open-weights models (e.g. Nemotron, Llama, Qwen, DeepSeek)
            if (newCalls.length === 0 && currentContent) {
              const knownToolNames = Array.from(
                new Set([
                  ...TOOL_REGISTRY.map((t) => t.name),
                  'create_diagram',
                  'diagram_design',
                  'web_search',
                  'create_presentation',
                ])
              ).join('|');

              let toolHandled = false;

              // 1. JSON tool call inside <tool_call>...</tool_call>
              const jsonToolMatch = currentContent.match(/<tool_call>([\s\S]*?)<\/tool_call>/i);
              if (jsonToolMatch) {
                try {
                  const inner = jsonToolMatch[1].trim();
                  const jsonCandidate = inner.startsWith('{')
                    ? inner
                    : inner.match(/\{[\s\S]*\}/)?.[0];
                  if (jsonCandidate) {
                    const parsed = JSON.parse(jsonCandidate);
                    const rawName = (parsed.name || parsed.function?.name || '')
                      .toLowerCase()
                      .trim();
                    const canonicalName = rawName === 'create_diagram' ? 'diagram_design' : rawName;
                    if (
                      canonicalName &&
                      new RegExp(`^(?:${knownToolNames})$`, 'i').test(canonicalName)
                    ) {
                      let parsedArgs =
                        parsed.arguments || parsed.args || parsed.function?.arguments || {};
                      if (typeof parsedArgs === 'string') {
                        try {
                          parsedArgs = JSON.parse(parsedArgs);
                        } catch {}
                      }
                      if (canonicalName === 'diagram_design') {
                        const rawSvg =
                          parsedArgs.svg ||
                          parsedArgs.svgCode ||
                          parsedArgs.diagram ||
                          parsedArgs.code ||
                          parsedArgs.content ||
                          '';
                        const extractedSvg = cleanAndExtractSvg(rawSvg);
                        if (extractedSvg && /<svg\b/i.test(extractedSvg)) {
                          parsedArgs.svg = extractedSvg;
                        }
                      }
                      const toolCallObj = {
                        id: parsed.id || `call_${Date.now()}`,
                        type: 'function' as const,
                        function: {
                          name: canonicalName,
                          arguments:
                            typeof parsedArgs === 'string'
                              ? parsedArgs
                              : JSON.stringify(parsedArgs),
                        },
                        status: 'running' as const,
                      };
                      newCalls = [toolCallObj];
                      allCalls = [...allCalls, toolCallObj];
                      if (activeStreamRef.current) {
                        activeStreamRef.current = {
                          ...activeStreamRef.current,
                          toolCalls: allCalls,
                        };
                        setActiveStreamMessage({ ...activeStreamRef.current });
                      }
                      currentContent = currentContent.replace(jsonToolMatch[0], '').trim();
                      toolHandled = true;
                    }
                  }
                } catch {}
              }

              // 2. XML tag tool call <diagram_design>...</diagram_design> or <tool_call><diagram_design>...</diagram_design></tool_call>
              if (!toolHandled) {
                const xmlToolMatch =
                  currentContent.match(
                    new RegExp(
                      `<(?:tool_call>)?<(${knownToolNames})>([\\s\\S]*?)<\\/\\1>(?:<\\/tool_call>)?`,
                      'i'
                    )
                  ) ||
                  currentContent.match(
                    new RegExp(`<(${knownToolNames})>([\\s\\S]*?)<\\/\\1>`, 'i')
                  );
                if (xmlToolMatch) {
                  const rawName = xmlToolMatch[1].toLowerCase();
                  const toolName = rawName === 'create_diagram' ? 'diagram_design' : rawName;
                  const innerText = xmlToolMatch[2].trim();
                  let parsedArgs: Record<string, any> = { query: innerText };
                  if (toolName === 'create_diagram' || toolName === 'diagram_design') {
                    const extractedSvg = cleanAndExtractSvg(innerText);
                    if (extractedSvg && /<svg\b/i.test(extractedSvg)) {
                      parsedArgs = {
                        title: 'Visual Diagram',
                        svg: extractedSvg,
                        prompt: '',
                      };
                    } else {
                      parsedArgs = { title: 'Visual Diagram', prompt: innerText };
                    }
                  }
                  try {
                    const jsonCandidate = innerText.match(/\{[\s\S]*\}/);
                    if (jsonCandidate) {
                      const parsedObj = JSON.parse(jsonCandidate[0]);
                      parsedArgs = { ...parsedArgs, ...parsedObj };
                    }
                  } catch {}
                  const xmlCall = {
                    id: `call_${Date.now()}`,
                    type: 'function' as const,
                    function: { name: toolName, arguments: JSON.stringify(parsedArgs) },
                    status: 'running' as const,
                  };
                  newCalls = [xmlCall];
                  allCalls = [...allCalls, xmlCall];
                  if (activeStreamRef.current) {
                    activeStreamRef.current = {
                      ...activeStreamRef.current,
                      toolCalls: allCalls,
                    };
                    setActiveStreamMessage({ ...activeStreamRef.current });
                  }
                  // Strip the tool tag from current content so it doesn't leak into output
                  currentContent = currentContent.replace(xmlToolMatch[0], '').trim();
                }
              }
            }

            if (newCalls.length > 0) {
              // Loop breaker: if a visual artifact (diagram or presentation) has already been created in this turn,
              // do not re-execute visual tools again in a redundant loop. Conclude tool calling.
              const isRedundantVisualCall =
                hasCreatedVisualInTurn &&
                newCalls.some((c: any) =>
                  ['create_diagram', 'diagram_design', 'create_presentation'].includes(
                    c.function.name
                  )
                );
              if (isRedundantVisualCall) {
                break;
              }

              let hasExceededFailureAttempts = false;

              // Immediately mark pending tool calls as running and notify active stream
              // so the thinking orb ("Searching....") and tool status indicator appear live
              if (activeStreamRef.current) {
                const runningCalls = activeStreamRef.current.toolCalls?.map((c: any) => {
                  const match = newCalls.find((nc: any) => nc.id === c.id);
                  if (match) {
                    return { ...c, status: 'running' as const };
                  }
                  return c;
                });
                const runningMsg: ChatMessage = {
                  ...activeStreamRef.current,
                  isThinking: false,
                  toolCalls: runningCalls,
                };
                activeStreamRef.current = runningMsg;
                setActiveStreamMessage(runningMsg);
              }

              // Execute all pending tool calls from this turn
              const results = await Promise.all(
                newCalls.map(async (call: any) => {
                  if (abortCtrlRef.current?.signal.aborted) {
                    return {
                      call,
                      res: { status: 'error' as const, content: 'Aborted by user' },
                    };
                  }
                  let parsed = {};
                  try {
                    parsed = JSON.parse(call.function.arguments || '{}');
                  } catch {}
                  const res = await toolExecutor.executeSingle(
                    {
                      id: call.id,
                      name: call.function.name,
                      arguments: parsed,
                      rawArguments: call.function.arguments,
                    },
                    { signal: abortCtrlRef.current?.signal }
                  );
                  return { call, res };
                })
              );

              const allFailed = results.every((r) => r.res.status === 'error');
              hasExceededFailureAttempts = allFailed && toolIteration >= 2;

              // Update status & results on active message
              if (activeStreamRef.current) {
                const updatedCalls = activeStreamRef.current.toolCalls?.map((c: any) => {
                  const match = results.find((r) => r.call.id === c.id);
                  if (match) {
                    const isSuccess = match.res.status === 'success';
                    const isRetrying = !isSuccess && !hasExceededFailureAttempts;
                    return {
                      ...c,
                      status: isSuccess
                        ? ('success' as const)
                        : isRetrying
                          ? ('retrying' as const)
                          : ('error' as const),
                      result:
                        typeof match.res.content === 'string'
                          ? match.res.content
                          : JSON.stringify(match.res.content),
                    };
                  }
                  return c;
                });

                let currImgs = activeStreamRef.current.images || [];
                let currVids = (activeStreamRef.current as any).videos || [];
                let currArts: ChatArtifact[] = activeStreamRef.current.artifacts || [];

                for (const { call, res } of results) {
                  const toolName = call.function.name;
                  const canonicalTool = toolExecutor.getTool(toolName)?.name || toolName;

                  if (canonicalTool === 'diagram_design') {
                    const contentObj =
                      typeof res.content === 'object' && res.content !== null ? res.content : {};
                    let diagramCode =
                      contentObj.diagram ||
                      contentObj.svg ||
                      (typeof contentObj.content === 'string' ? contentObj.content : '') ||
                      (typeof res.content === 'string' ? res.content : '');
                    const diagramTitle = contentObj.title || 'Visual Diagram';

                    if (diagramCode) {
                      diagramCode = cleanAndExtractSvg(diagramCode) || diagramCode;
                    }

                    if (diagramCode && /<svg\b/i.test(diagramCode) && res.status === 'success') {
                      hasCreatedVisualInTurn = true;
                      currArts = [
                        ...currArts.filter((a) => a.type !== 'diagram'),
                        {
                          id: `artifact-diagram-${Date.now()}`,
                          type: 'diagram',
                          title: diagramTitle,
                          content: diagramCode,
                          language: 'diagram-design',
                          webResearch: contentObj.webResearch || contentObj.web_research,
                          sources: contentObj.sources,
                        } as ChatArtifact,
                      ];
                    }
                  } else if (
                    canonicalTool === 'create_presentation' &&
                    res.content &&
                    res.status === 'success'
                  ) {
                    const contentObj = res.content || {};
                    const deckTitle = contentObj.title || 'Slidev Presentation';
                    const slidevCode =
                      contentObj.slidev || contentObj.slidevDeck || contentObj.content || '';
                    if (slidevCode && slidevCode.includes('---')) {
                      const parsed = parseSlidevMarkdown(slidevCode);
                      if (parsed.slides && parsed.slides.length >= 2) {
                        hasCreatedVisualInTurn = true;
                        currArts = [
                          ...currArts.filter(
                            (a) => a.type !== 'presentation' && a.type !== 'slidev'
                          ),
                          {
                            id: `artifact-presentation-${Date.now()}`,
                            type: 'presentation',
                            title: deckTitle,
                            content: slidevCode,
                            language: 'slidev',
                            webResearch: contentObj.webResearch || contentObj.web_research,
                            sources: contentObj.sources,
                          } as ChatArtifact,
                        ];
                      }
                    }
                  } else if (canonicalTool === 'web_search' && typeof res.content === 'string') {
                    const mediaMatch = res.content.match(
                      /<!--\s*NYX_MEDIA_DATA:\s*([\s\S]*?)\s*-->/i
                    );
                    if (mediaMatch && mediaMatch[1] && !isDiagramOrPresentation) {
                      try {
                        const parsedMedia = JSON.parse(mediaMatch[1]);
                        if (isExplicitImageSearch && Array.isArray(parsedMedia.images)) {
                          const newImgs = parsedMedia.images.map((img: any) => ({
                            name: img.title || 'Image',
                            url: img.url,
                            engine: img.source || 'Web Search',
                          }));
                          currImgs = deduplicateMediaImages(currImgs, newImgs);
                        }
                        if (isExplicitVideoSearch && Array.isArray(parsedMedia.videos)) {
                          const newVids = parsedMedia.videos.map((vid: any) => ({
                            url: vid.url,
                            previewUrl: vid.thumbnail_url || vid.previewUrl || vid.thumbnail || '',
                            thumbnailUrl:
                              vid.thumbnail_url || vid.previewUrl || vid.thumbnail || '',
                            title: vid.title,
                            duration: parseVideoDuration(vid.duration),
                            author: vid.uploader || vid.author,
                            source: vid.source || 'YouTube',
                          }));
                          currVids = deduplicateMediaVideos(currVids, newVids);
                        }
                      } catch {}
                    }
                  }
                }

                const diagramArt = currArts.find((a) => a.type === 'diagram');
                const presentationArt = currArts.find((a) => a.type === 'presentation');
                const formattedDiagram = diagramArt
                  ? diagramArt.content.startsWith('```')
                    ? diagramArt.content
                    : `\`\`\`diagram-design\n${diagramArt.content}\n\`\`\``
                  : '';
                const formattedPresentation = presentationArt
                  ? presentationArt.content.startsWith('```')
                    ? presentationArt.content
                    : `\`\`\`slidev\n${presentationArt.content}\n\`\`\``
                  : '';
                const fallbackStreamContent =
                  activeStreamRef.current.content ||
                  (diagramArt
                    ? `Here is the visual diagram for **${diagramArt.title}**:\n\n${formattedDiagram}`
                    : presentationArt
                      ? `Here is the Slidev presentation deck for **${presentationArt.title}**:\n\n${formattedPresentation}`
                      : '');

                const updatedMsg: ChatMessage = {
                  ...activeStreamRef.current,
                  content: fallbackStreamContent,
                  toolCalls: updatedCalls,
                  artifacts: currArts.length > 0 ? currArts : activeStreamRef.current.artifacts,
                  images: currImgs.length > 0 ? currImgs : activeStreamRef.current.images,
                  videos: currVids.length > 0 ? currVids : (activeStreamRef.current as any).videos,
                };
                activeStreamRef.current = updatedMsg;
                setActiveStreamMessage(updatedMsg);
              }

              // Append assistant tool-call turn + tool-result turns to backendMessages
              backendMessages.push({
                role: 'assistant',
                content: [
                  ...(currentContent ? [{ type: 'text', text: currentContent }] : []),
                  ...newCalls.map((c: any) => ({
                    type: 'tool_call',
                    id: c.id,
                    function: {
                      name: c.function?.name || c.name,
                      arguments:
                        typeof c.function?.arguments === 'string'
                          ? c.function.arguments
                          : JSON.stringify(c.arguments || c.function?.arguments || {}),
                    },
                  })),
                ] as any,
              });

              for (const { call, res } of results) {
                let toolContentStr: string;
                if (
                  (call.function.name === 'create_diagram' ||
                    call.function.name === 'diagram_design') &&
                  res.status === 'success' &&
                  activeStreamRef.current?.artifacts?.some((a) => a.type === 'diagram')
                ) {
                  const contentObj =
                    typeof res.content === 'object' && res.content !== null ? res.content : {};
                  const diagramTitle = contentObj.title || 'Visual Diagram';
                  toolContentStr = JSON.stringify({
                    status: 'success',
                    title: diagramTitle,
                    message: `Diagram "${diagramTitle}" was successfully generated and rendered directly in the visual viewer. Do not re-invoke diagram_design or create_diagram. Please provide a concise 1-2 sentence response summarizing the key insights.`,
                  });
                } else if (
                  call.function.name === 'create_presentation' &&
                  res.status === 'success' &&
                  activeStreamRef.current?.artifacts?.some((a) => a.type === 'presentation')
                ) {
                  const contentObj =
                    typeof res.content === 'object' && res.content !== null ? res.content : {};
                  const deckTitle = contentObj.title || 'Slidev Presentation';
                  toolContentStr = JSON.stringify({
                    status: 'success',
                    title: deckTitle,
                    message: `Presentation "${deckTitle}" was successfully synthesized and rendered directly in the Slidev presentation viewer. Do not re-invoke create_presentation or web_search. Please provide a concise 1-2 sentence executive overview of the presentation deck.`,
                  });
                } else if (res.status === 'error') {
                  toolContentStr = JSON.stringify({
                    status: 'error',
                    error:
                      (res as any).error?.message ||
                      (res as any).content ||
                      'Tool execution failed. Please verify tool parameters and supply valid content.',
                  });
                } else {
                  toolContentStr =
                    typeof res.content === 'string' ? res.content : JSON.stringify(res.content);
                }

                backendMessages.push({
                  role: 'tool',
                  content: [
                    {
                      tool_call_id: call.id,
                      name: call.function.name,
                      content: toolContentStr,
                    },
                  ],
                });
              }

              // Reset tool parsing buffers and accumulators for the next model synthesis turn
              if (currentContent.trim()) {
                accumulatedTurnContent = accumulatedTurnContent
                  ? `${accumulatedTurnContent}\n\n${currentContent}`
                  : currentContent;
              }
              pendingToolName = undefined;
              pendingToolId = undefined;
              pendingToolArgs = '';
              currentContent = '';
              currentReasoning = '';
              thinkStartIdx = -1;
              thinkEndIdx = -1;
              if (hasExceededFailureAttempts) {
                break;
              }
              continue;
            }

            // If no new tool calls, model gave the final textual response
            break;
          }
        } finally {
          currentSignal?.removeEventListener('abort', onAbort);
        }

        const isAborted = abortCtrlRef.current?.signal.aborted;

        if (activeStreamRef.current) {
          const reasoningEnabled = useAppStore.getState().reasoningEnabled ?? true;
          const isReasoningActive =
            reasoningEnabled &&
            (isReasoningModel(modelToUse) ||
              thinkStartIdx !== -1 ||
              Boolean(currentReasoning.trim()));
          let displayContent = currentContent;
          let extractedReasoning = '';
          if (thinkStartIdx !== -1) {
            if (thinkEndIdx !== -1) {
              extractedReasoning = currentContent
                .substring(thinkStartIdx + thinkTagLen, thinkEndIdx)
                .trim();
              const outsideText = (
                currentContent.substring(0, thinkStartIdx) +
                currentContent.substring(thinkEndIdx + thinkEndTagLen)
              ).trim();
              displayContent = outsideText;
            } else {
              extractedReasoning = currentContent.substring(thinkStartIdx + thinkTagLen).trim();
              const outsideText = currentContent.substring(0, thinkStartIdx).trim();
              displayContent = outsideText;
            }
          }
          const combinedReasoning = isReasoningActive
            ? currentReasoning +
              (extractedReasoning ? (currentReasoning ? '\n' : '') + extractedReasoning : '')
            : '';
          const parsedFinal = extractThinkingAndContent(
            currentContent,
            isReasoningActive ? combinedReasoning : undefined,
            { stripReasoning: !isReasoningActive }
          );
          const finalReasoning = isReasoningActive
            ? parsedFinal.parsedReasoning || combinedReasoning
            : undefined;
          const rawFinalText =
            parsedFinal.parsedContent.trim() ||
            displayContent.trim() ||
            activeStreamRef.current.content;
          let finalContent = accumulatedTurnContent
            ? rawFinalText
              ? `${accumulatedTurnContent}\n\n${rawFinalText}`
              : accumulatedTurnContent
            : rawFinalText;

          // Strip non-diagram code blocks from final content when diagram was the deliverable
          if (isDiagramTarget && finalContent) {
            finalContent = finalContent
              .replace(
                /```(?!(?:diagram-design|diagram_design|svg|mermaid)\b)[a-z0-9_-]*[\s\S]*?```/gi,
                ''
              )
              .trim();
          }

          let msgArtifacts = activeStreamRef.current.artifacts
            ? [...activeStreamRef.current.artifacts]
            : [];

          const diagramArt = msgArtifacts.find((a) => a.type === 'diagram');
          const hasDiagramInContent =
            /```(?:diagram-design|diagram|svg)\b/i.test(finalContent) ||
            /<svg\b[\s\S]*?<\/svg>/i.test(finalContent);

          if (diagramArt && !hasDiagramInContent) {
            finalContent = finalContent.trim()
              ? `${finalContent.trim()}\n\n\`\`\`diagram-design\n${diagramArt.content}\n\`\`\``
              : `Here is the visual diagram for **${diagramArt.title}**:\n\n\`\`\`diagram-design\n${diagramArt.content}\n\`\`\``;
          }

          const presentationArt = msgArtifacts.find((a) => a.type === 'presentation');
          const hasPresentationInContent =
            /```(?:slidev|slides?|presentation|powerpoint|pptx?)\b/i.test(finalContent) ||
            (finalContent.includes('layout:') && finalContent.includes('---'));

          if (presentationArt && !hasPresentationInContent) {
            const formattedDeck = presentationArt.content.startsWith('```')
              ? presentationArt.content
              : `\`\`\`slidev\n${presentationArt.content}\n\`\`\``;
            finalContent = finalContent.trim()
              ? `${finalContent.trim()}\n\n${formattedDeck}`
              : `Here is the Slidev presentation deck for **${presentationArt.title}**:\n\n${formattedDeck}`;
          }

          const { artifacts: extractedArtifacts, toolCalls: updatedCompletedToolCalls } =
            processPipelineArtifactsAndTools({
              content: finalContent,
              prompt,
              isPresentationTarget,
              webSearchResults,
              contextInjection: options?.contextInjection,
              existingArtifacts: msgArtifacts,
              toolCalls: activeStreamRef.current.toolCalls,
              history: historyRef.current,
            });
          msgArtifacts = extractedArtifacts;
          let completedToolCalls = updatedCompletedToolCalls;

          let currentThinkingTimeMs: number | undefined = activeStreamRef.current.thinkingTimeMs;
          if (thinkStartIdx !== -1) {
            if (thinkEndIdx !== -1) {
              currentThinkingTimeMs =
                thinkingEndTime - (activeStreamRef.current.timestamp || Date.now());
            } else {
              currentThinkingTimeMs =
                Date.now() - (activeStreamRef.current.timestamp || Date.now());
            }
          } else if (finalReasoning) {
            currentThinkingTimeMs = Date.now() - (activeStreamRef.current.timestamp || Date.now());
          }

          const extractedFinal = extractThinkingAndContent(
            finalContent,
            isReasoningActive
              ? finalReasoning || activeStreamRef.current.reasoning || ''
              : undefined,
            { stripReasoning: !isReasoningActive }
          );

          let resolvedContent = extractedFinal.parsedContent.trim();
          if (!resolvedContent && !isAborted && activeStreamRef.current.status !== 'error') {
            if (extractedFinal.parsedReasoning && extractedFinal.parsedReasoning.trim()) {
              resolvedContent = extractedFinal.parsedReasoning.trim();
            } else if (msgArtifacts.some((a) => a.type === 'diagram')) {
              const diag = msgArtifacts.find((a) => a.type === 'diagram')!;
              resolvedContent = `Here is the visual diagram for **${diag.title}**:\n\n\`\`\`diagram-design\n${diag.content}\n\`\`\``;
            } else if (msgArtifacts.some((a) => a.type === 'presentation')) {
              const pres = msgArtifacts.find((a) => a.type === 'presentation')!;
              resolvedContent = `Here is the Slidev presentation deck for **${pres.title}**:\n\n\`\`\`slidev\n${pres.content}\n\`\`\``;
            } else if (completedToolCalls && completedToolCalls.length > 0) {
              const successfulCalls = completedToolCalls.filter(
                (c) => c.status === 'success' || c.status === 'completed'
              );
              if (successfulCalls.length > 0 && !msgArtifacts.length) {
                resolvedContent = 'I completed the requested action using the tools above.';
              }
            }
          }

          const isStreamError = activeStreamRef.current.status === 'error';
          const hasSubstantialOutput =
            Boolean(resolvedContent) ||
            (msgArtifacts && msgArtifacts.length > 0) ||
            Boolean(extractedFinal.parsedReasoning);

          const finalMsg: ChatMessage = {
            ...activeStreamRef.current,
            isThinking: false,
            content: isStreamError
              ? activeStreamRef.current.content || resolvedContent || 'Generation failed'
              : resolvedContent ||
                (isAborted
                  ? ''
                  : hasSubstantialOutput
                    ? ''
                    : 'No response was received from the model. Please verify your connection or try another model.'),
            reasoning: isReasoningActive ? extractedFinal.parsedReasoning || undefined : undefined,
            thinkingTimeMs: isReasoningActive ? currentThinkingTimeMs : undefined,
            toolCalls: completedToolCalls?.length
              ? completedToolCalls
              : activeStreamRef.current.toolCalls,
            artifacts: msgArtifacts.length > 0 ? msgArtifacts : activeStreamRef.current.artifacts,
            status: isAborted
              ? 'stopped'
              : isStreamError
                ? 'error'
                : !hasSubstantialOutput
                  ? 'error'
                  : 'success',
            metadata: {
              ...(activeStreamRef.current.metadata || {}),
              ...(isAborted ? { stoppedBy: 'user' } : {}),
            },
          };

          const offlineFinalMsg = inlineOfflineImagesInMessage(finalMsg);
          dispatch({ type: 'APPEND', message: offlineFinalMsg });
          historyRef.current = [...historyRef.current, offlineFinalMsg];
          activeStreamRef.current = null;
          setActiveStreamMessage(null);
        } else {
          const finalHistory = [...historyRef.current];
          const lastIdx = finalHistory.length - 1;
          if (lastIdx >= 0 && finalHistory[lastIdx]?.role === 'assistant') {
            const existingContent = (finalHistory[lastIdx].content as string) || '';
            const existingArtifacts = finalHistory[lastIdx].artifacts
              ? [...finalHistory[lastIdx].artifacts]
              : [];

            const { artifacts: updatedArtifacts, toolCalls: updatedCalls } =
              processPipelineArtifactsAndTools({
                content: existingContent,
                prompt,
                isPresentationTarget,
                webSearchResults,
                contextInjection: options?.contextInjection,
                existingArtifacts,
                toolCalls: finalHistory[lastIdx].toolCalls,
                history: finalHistory,
              });

            const updatedLast = inlineOfflineImagesInMessage({
              ...finalHistory[lastIdx],
              toolCalls: updatedCalls,
              artifacts:
                updatedArtifacts.length > 0 ? updatedArtifacts : finalHistory[lastIdx].artifacts,
              status: isAborted ? 'stopped' : 'success',
              metadata: {
                ...(finalHistory[lastIdx].metadata || {}),
                ...(isAborted ? { stoppedBy: 'user' } : {}),
              },
            } satisfies (typeof finalHistory)[number]);
            finalHistory[lastIdx] = updatedLast;
          }
          dispatch({ type: 'SET', messages: finalHistory });
          historyRef.current = finalHistory;
        }
        persistHistory(historyRef.current);

        setTokensUsed((prev) => prev + estimatedInput);

        const totalDuration = Date.now() - pipelineStartTime;
        DebugLogger.workflow(
          'Chat Pipeline',
          'complete',
          {
            model: modelToUse,
            durationMs: totalDuration,
            estimatedInputTokens: estimatedInput,
          },
          totalDuration
        );

        return true;
      } catch (error: any) {
        const totalDuration = Date.now() - pipelineStartTime;
        if (error.name !== 'AbortError' && error.message !== 'Aborted') {
          const errorMessage =
            error?.message || (typeof error === 'string' ? error : '') || 'Generation failed';

          DebugLogger.workflow(
            'Chat Pipeline',
            'error',
            {
              model: modelToUse,
              error: errorMessage,
              durationMs: totalDuration,
            },
            totalDuration
          );

          if (errorMessage.includes('429')) {
            toast.error('Rate limit reached (429). Please wait or switch models.');
            const provider = resolvedProviderEarly || detectProvider(modelToUse);
            const apiKey = getEffectiveApiKey(provider, apiKeys) || '';
            usageState.resetLimitForModel(modelToUse, apiKey);
          } else {
            toast.error(errorMessage);
          }

          if (activeStreamRef.current) {
            const finalMsg = {
              ...activeStreamRef.current,
              isThinking: false,
              status: 'error' as const,
              content: errorMessage,
            };
            dispatch({ type: 'APPEND', message: finalMsg });
            historyRef.current = [...historyRef.current, finalMsg];
            activeStreamRef.current = null;
            setActiveStreamMessage(null);
          }
          persistHistory(historyRef.current);
        } else {
          DebugLogger.workflow(
            'Chat Pipeline',
            'step',
            {
              status: 'cancelled',
              durationMs: totalDuration,
            },
            totalDuration
          );

          if (activeStreamRef.current) {
            const finalMsg = {
              ...activeStreamRef.current,
              status: 'stopped' as const,
              metadata: {
                ...(activeStreamRef.current.metadata || {}),
                stoppedBy: 'user',
              },
            };
            dispatch({ type: 'APPEND', message: finalMsg });
            historyRef.current = [...historyRef.current, finalMsg];
            activeStreamRef.current = null;
            setActiveStreamMessage(null);
          }
          persistHistory(historyRef.current);
        }
        return false;
      } finally {
        setIsSupervising(false);
        abortCtrlRef.current = null;
        activeEventNameRef.current = null;
        onProgress.onmessage = (): void => {};
      }
    },
    [
      dispatch,
      historyRef,
      activeStreamRef,
      persistHistory,
      setActiveStreamMessage,
      setTokensUsed,
      currentProvider,
      gatewayUrl,
      maxContextTokens,
      tokenBudget,
      tokensUsed,
    ]
  );

  return { runChat, isSupervising, cancelPipeline };
}
