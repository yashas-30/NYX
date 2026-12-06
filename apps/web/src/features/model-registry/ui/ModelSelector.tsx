// fallow-ignore-file code-duplication
import React, { useMemo, useEffect, useRef } from 'react';
import {
  SearchIcon as Search,
  CheckIcon as Check,
  InfoIcon as Info,
  XIcon as X,
  SparklesIcon as Sparkles,
  ZapIcon as Zap,
} from '@animateicons/react/lucide';
import { Bot, RefreshCw, HardDrive, Cpu, AlertCircle, Image as ImageIcon } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useVirtualizer } from '@tanstack/react-virtual';
import { AVAILABLE_MODELS } from '@shared/config/models';
import { ModelOption } from '@src/types';
import { ProviderIcon, getProviderLabel } from '@src/shared/components/ui/ProviderIcon';

import { useNyxStore, DEFAULT_SETTINGS } from '@src/stores/useNyxStore';
import { ModelStatusBadge } from '@src/features/model-registry/ModelStatusBadge';
import { useModelStore } from '@src/stores/useModelStore';
import { useAppStore } from '@src/stores/useAppStore';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { toast } from '@src/shared/components/ui/sonner';
import {
  formatContextWindow,
  useLocalServerStatus,
  isModelLoaded,
  isCompanionSupportFile,
} from '@shared/hooks/useLocalModels';

interface Props {
  currentModelId?: string;
  allModels: ModelOption[];
  selectedProvider: string;
  searchTerm: string;
  onProviderChange: (p: string) => void;
  onSearchChange: (s: string) => void;
  onSelect: (modelId: string, provider?: string) => void;
  onClose?: () => void;
  providerStatuses?: Record<string, 'online' | 'offline' | 'no-key'>;
  isCoder?: boolean;
  onResetContext?: (modelId: string) => void;
  gatewayUrls?: Record<string, string>;
  dropdown?: boolean;
  alignDropdown?: 'top' | 'bottom';
  hideGateways?: boolean;
  hideNyxNative?: boolean;
}

// Structured provider order for the selector
const PROVIDER_ORDER = ['gemini', 'openrouter', 'nvidia-nim', 'nyx-native'];

const DEFAULT_GATEWAY_URLS: Record<string, string> = {
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  openrouter: 'https://openrouter.ai/api/v1',
  'nvidia-nim': 'https://integrate.api.nvidia.com/v1',
};

// Emil Kowalski stagger animations
const listContainerVariants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.025,
      delayChildren: 0.02,
    },
  },
};

const listItemVariants = {
  hidden: { opacity: 0, y: 8, scale: 0.97 },
  show: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      type: 'spring' as any,
      stiffness: 380,
      damping: 28,
      mass: 0.8,
    },
  },
};

export const ModelSelector: React.FC<Props> = ({
  currentModelId,
  allModels,
  selectedProvider,
  searchTerm,
  onProviderChange,
  onSearchChange,
  onSelect,
  onClose,
  providerStatuses,
  isCoder,
  onResetContext,
  gatewayUrls = {},
  dropdown = false,
  alignDropdown = 'top',
  hideGateways = false,
  hideNyxNative = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const parentRef = useRef<HTMLDivElement>(null);
  const localLibraryModels = useModelStore((s) => s.localLibraryModels);
  const loadedLocalModel = useModelStore((s) => s.loadedLocalModel);
  const setLoadedLocalModel = useModelStore((s) => s.setLoadedLocalModel);
  const loadLocalLibraryModels = useModelStore((s) => s.loadLocalLibraryModels);
  const [togglingModelId, setTogglingModelId] = React.useState<string | null>(null);
  const [loadingStatus, setLoadingStatus] = React.useState<string | null>(null);

  // Actively sync backend state so the UI always knows if a model is running
  useLocalServerStatus();

  const modelConfigs = useNyxStore((s) => s.modelConfigs);
  const updateModelConfig = useNyxStore((s) => s.updateModelConfig);
  const executionMode = useNyxStore((s) => s.executionMode);
  const setExecutionMode = useNyxStore((s) => s.setExecutionMode);

  const [expandedModelId, setExpandedModelId] = React.useState<string | null>(null);
  // Config is pulled dynamically inside handleLoadModel

  React.useEffect(() => {
    loadLocalLibraryModels();
  }, []);

  const handleLoadModel = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const mBaseMatch = (a: string, b: string) => {
      const aClean = a.replace(/\\/g, '/').split('/').pop()?.toLowerCase();
      const bClean = b.replace(/\\/g, '/').split('/').pop()?.toLowerCase();
      return !!aClean && !!bClean && aClean === bClean;
    };

    const isDownloaded = localLibraryModels.some(
      (m) =>
        isModelLoaded(m.id, id) ||
        m.id === id ||
        m.id?.replace(/\\/g, '/') === id.replace(/\\/g, '/') ||
        (m as any).name === id ||
        (m as any).filePath === id ||
        ((m as any).filePath &&
          (m as any).filePath.replace(/\\/g, '/') === id.replace(/\\/g, '/')) ||
        mBaseMatch(m.id || '', id)
    );
    const isLocalExt = ['.gguf', '.safetensors', '.bin', '.pt', '.pth', '.onnx', '.ckpt'].some(
      (ext) => id.toLowerCase().endsWith(ext)
    );
    const isNativeModel = allModels.some(
      (m) => (m.id === id || m.name === id) && m.provider === 'nyx-native'
    );
    if (!isDownloaded && !isLocalExt && !isNativeModel) {
      toast.error(`Model '${id}' is not downloaded locally. Please download it first.`);
      return;
    }

    setTogglingModelId(id);
    setLoadingStatus('Starting...');

    const state = useNyxStore.getState();
    const targetConfig = state.modelConfigs?.[id] || DEFAULT_SETTINGS;
    const {
      contextSize,
      gpuLayers,
      threads: cpuThreads,
      flashAttention,
      kvCacheType,
      useMlock,
      batchSize,
      draftModelId,
      disableKvOffload,
    } = targetConfig;

    // Pass kvCacheType directly (defaults to 'auto' so the backend derives it dynamically from the GGUF file)
    const resolvedKvCacheType = kvCacheType || 'auto';

    let unlistenFns: Array<() => void> = [];
    const cleanup = () => {
      for (const fn of unlistenFns) {
        try {
          fn();
        } catch {}
      }
      unlistenFns = [];
    };

    try {
      let readyPayload: any = null;
      const [unlistenLoading, unlistenDownload, unlistenVram, unlistenReady] = await Promise.all([
        listen<{ elapsed_secs?: number; status?: string }>('llm-server-loading', (event) => {
          const { elapsed_secs, status } = event.payload;
          if (status) {
            setLoadingStatus(status);
          } else if (elapsed_secs !== undefined) {
            const timeStr =
              elapsed_secs > 60
                ? `${Math.floor(elapsed_secs / 60)}m ${elapsed_secs % 60}s`
                : `${elapsed_secs}s`;
            setLoadingStatus(`Loading model tensors (${timeStr})...`);
          }
        }),
        listen<{ progress: number; status: string }>('llm-download-progress', (event) => {
          const { progress, status } = event.payload;
          setLoadingStatus(`${status} (${Math.round(progress)}%)`);
        }),
        listen<{
          ngl: number;
          fully_gpu: boolean;
          suggest_cloud_fallback: boolean;
          message: string;
        }>('vram-decision', (event) => {
          if (event.payload.suggest_cloud_fallback) {
            toast.warning(event.payload.message, { duration: 10000, id: 'vram-decision' });
          } else {
            toast.info(event.payload.message, { id: 'vram-decision' });
          }
        }),
        listen<any>('llm-server-ready', (event) => {
          readyPayload = event.payload;
        }),
      ]);

      unlistenFns = [unlistenLoading, unlistenDownload, unlistenVram, unlistenReady];

      await invoke('start_local_server', {
        modelId: id,
        contextSize: contextSize && contextSize > 0 ? contextSize : 0,
        gpuLayers,
        cpuThreads,
        flashAttention,
        kvCacheType: resolvedKvCacheType,
        useMlock: useMlock ?? false,
        batchSize,
        draftModelId,
        disableKvOffload: disableKvOffload ?? false,
        reasoning: useAppStore.getState().reasoningEnabled,
        loadDraftModel: modelConfigs?.[id]?.enableSpeculative ?? true,
        loadVisionProjector: false,
      });

      setLoadedLocalModel(id);
      const extras: string[] = [];
      if (readyPayload?.has_mtp) extras.push('⚡ MTP Draft');
      if (readyPayload?.has_mmproj) extras.push('👁️ Multimodal');
      const extraMsg = extras.length > 0 ? ` (${extras.join(' + ')})` : '';
      toast.success(`Model loaded${extraMsg}!`);
      onSelect(id);
    } catch (err: any) {
      console.error('Failed to load local model:', err);
      toast.error(String(err?.message || err || 'Failed to load model'));
    } finally {
      cleanup();
      setTogglingModelId(null);
      setLoadingStatus(null);
    }
  };

  const handleUnloadModel = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      setTogglingModelId(loadedLocalModel);
      await invoke('stop_local_server');
      setLoadedLocalModel(null);
      setTogglingModelId(null);
      toast.success('Model unloaded successfully');
    } catch (err: any) {
      console.error(err);
      toast.error(err || 'Failed to unload model');
      setTogglingModelId(null);
    }
  };

  useEffect(() => {
    if (!onClose) return;

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-model-selector-trigger="true"]')) {
        return;
      }
      if (containerRef.current && !containerRef.current.contains(target as Node)) {
        onClose();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [dropdown, onClose]);

  const getGatewayUrl = (provider: string): string => {
    return gatewayUrls[provider] || DEFAULT_GATEWAY_URLS[provider] || '';
  };

  // Combine all models for grouping logic
  const mergedModels = useMemo(() => {
    const seenIds = new Set();

    // For nyx-native, ONLY use localLibraryModels (authoritative from the Rust backend).
    // Exclude any nyx-native entries from allModels so phantom/stale presets never appear.
    const cloudOnlyModels = allModels.filter((m) => m.provider !== 'nyx-native');
    const nativeSource = localLibraryModels;

    const allSources = [...nativeSource, ...cloudOnlyModels];
    return allSources
      .filter((m) => {
        if (!m || !m.id) return false;
        if (isCompanionSupportFile(m.name) || isCompanionSupportFile(m.id)) return false;
        const key = `${m.provider || 'unknown'}:${m.id}`;
        if (seenIds.has(key)) return false;
        seenIds.add(key);
        return true;
      })
      .map((m) => {
        const caps = (m as any).capabilities || {};
        const isVision =
          caps.vision ?? (m as any).supports_vision ?? (m as any).has_mmproj ?? false;
        const isReasoning = caps.reasoning ?? (m as any).supports_reasoning ?? false;
        const isTools = caps.toolCalling ?? caps.tools ?? (m as any).supports_tools ?? false;
        const isAudio = caps.audio ?? (m as any).supports_audio ?? false;

        return {
          ...m,
          capabilities: {
            ...caps,
            vision: isVision,
            reasoning: isReasoning,
            toolCalling: isTools,
            tools: isTools,
            audio: isAudio,
          },
        };
      });
  }, [allModels, localLibraryModels]);

  const selectedModel = useMemo(() => {
    if (!currentModelId) return null;
    return (
      mergedModels.find((m) => m.id === currentModelId || (m as any).realId === currentModelId) ||
      null
    );
  }, [mergedModels, currentModelId]);

  const selectedModelName = useMemo(() => {
    if (selectedModel?.name) return selectedModel.name;
    if (currentModelId) {
      if (currentModelId.includes('/') || currentModelId.includes('\\')) {
        const parts = currentModelId.split(/[/\\]/);
        return parts[parts.length - 1].replace(/\.[^/.]+$/, '');
      }
      return currentModelId;
    }
    return 'None Selected';
  }, [selectedModel, currentModelId]);

  const groupedModels = useMemo(() => {
    const groups: Record<string, ModelOption[]> = {
      gemini: [],
      openrouter: [],
      'nvidia-nim': [],
      'nyx-native': [],
    };
    mergedModels.forEach((model) => {
      let p = model.provider || 'unknown';
      if (p === 'nvidia') p = 'nvidia-nim';
      if (!groups[p]) groups[p] = [];
      groups[p].push(model);
    });
    return groups;
  }, [mergedModels]);

  // Sort providers in structured order
  const sortedProviders = useMemo(() => {
    let providers = Object.keys(groupedModels);
    if (hideNyxNative) {
      providers = providers.filter((p) => p !== 'nyx-native');
    }
    return providers.sort((a, b) => {
      const aIdx = PROVIDER_ORDER.indexOf(a);
      const bIdx = PROVIDER_ORDER.indexOf(b);
      if (aIdx === -1 && bIdx === -1) return a.localeCompare(b);
      if (aIdx === -1) return 1;
      if (bIdx === -1) return -1;
      return aIdx - bIdx;
    });
  }, [groupedModels, hideNyxNative]);

  const filteredModels = useMemo(() => {
    const query = searchTerm.toLowerCase();
    const modelsForProvider = groupedModels[selectedProvider] || [];
    return modelsForProvider.filter(
      (m) => m.name.toLowerCase().includes(query) || m.id.toLowerCase().includes(query)
    );
  }, [groupedModels, selectedProvider, searchTerm]);

  // Virtualizer setup — scrollable list with max 5 rows visible
  const MAX_VISIBLE_ROWS = 5;
  const ROW_ESTIMATE_PX = 56;
  const listMaxHeight =
    Math.min(Math.max(filteredModels.length, 1), MAX_VISIBLE_ROWS) * ROW_ESTIMATE_PX;

  const rowVirtualizer = useVirtualizer({
    count: filteredModels.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_ESTIMATE_PX,
    overscan: 5,
  });

  const dropdownClassName =
    alignDropdown === 'bottom'
      ? 'fixed inset-x-3 top-14 sm:absolute sm:inset-x-auto sm:top-full sm:left-0 sm:mt-3.5 z-[500] w-auto sm:w-[560px] max-w-[calc(100vw-1.5rem)] sm:max-w-[560px]'
      : 'fixed inset-x-3 bottom-24 sm:absolute sm:inset-x-auto sm:bottom-full sm:left-0 sm:mb-3.5 z-[500] w-auto sm:w-[560px] max-w-[calc(100vw-1.5rem)] sm:max-w-[560px]';

  const transformOrigin = dropdown
    ? alignDropdown === 'bottom'
      ? 'top left'
      : 'bottom left'
    : 'center';

  const entryY = alignDropdown === 'bottom' ? -12 : 12;
  const exitY = alignDropdown === 'bottom' ? -8 : 8;

  return (
    <div
      ref={containerRef}
      className={
        dropdown ? dropdownClassName : 'fixed inset-0 z-[500] flex items-center justify-center p-4'
      }
    >
      {dropdown ? null : (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-black/65 backdrop-blur-sm cursor-pointer"
        />
      )}
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: entryY }}
        animate={{
          opacity: 1,
          scale: 1,
          y: 0,
          transition: {
            duration: 0.2,
            ease: [0.23, 1, 0.32, 1],
          },
        }}
        exit={{
          opacity: 0,
          scale: 0.95,
          y: exitY,
          transition: {
            duration: 0.15,
            ease: [0.23, 1, 0.32, 1],
          },
        }}
        style={{ transformOrigin }}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-[600px] bg-popover border border-border-strong rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[68vh] cursor-default"
      >
        {/* Top Edge Highlight */}
        <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-foreground/10 to-transparent" />

        {/* Header Bar: Selected Model & Filter */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-border bg-card/80 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-muted-foreground shrink-0">
              Selected:
            </span>
            <span
              className="text-xs font-semibold text-foreground truncate"
              title={selectedModelName}
            >
              {selectedModelName}
            </span>
            {selectedModel?.provider && (
              <span className="text-[11px] font-mono text-muted-foreground shrink-0 px-1.5 py-0.5 bg-muted rounded border border-border">
                {getProviderLabel(selectedModel.provider)}
              </span>
            )}
          </div>

          {/* Search Input */}
          <div className="relative flex items-center w-40 sm:w-48 shrink-0">
            <Search className="absolute left-2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Filter models..."
              aria-label="Filter models"
              className="w-full h-7 pl-7 pr-6 bg-input border border-border rounded-md text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-border-strong transition-colors"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear model filter"
                className="absolute right-1.5 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        {/* Main Content Split Area */}
        <div className="flex flex-col sm:flex-row flex-1 min-h-0 gap-2 p-2 overflow-hidden">
          {/* Left Box: Providers (Gateways) */}
          {!hideGateways && (
            <div className="w-full sm:w-[144px] shrink-0 bg-card/60 border border-border rounded-lg flex flex-row sm:flex-col flex-wrap sm:flex-nowrap items-center sm:items-stretch p-1.5 gap-1 sm:gap-0 sm:space-y-1 overflow-x-auto sm:overflow-x-hidden sm:overflow-y-auto custom-scrollbar">
              <span className="hidden sm:block px-1.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Gateways
              </span>
              {sortedProviders.map((provider) => {
                let status = providerStatuses?.[provider];
                if (!status || status === 'offline' || status === 'no-key') {
                  if (provider === 'nvidia-nim' && providerStatuses?.['nvidia']) {
                    status = providerStatuses['nvidia'];
                  } else if (provider === 'nvidia' && providerStatuses?.['nvidia-nim']) {
                    status = providerStatuses['nvidia-nim'];
                  }
                }

                // If still not online, check if a valid API key exists for this provider in store or vault
                if (!status || status === 'offline' || status === 'no-key') {
                  try {
                    const storeKeys = useNyxStore.getState().apiKeys || {};
                    const keyVal =
                      provider === 'gemini'
                        ? storeKeys['gemini'] || storeKeys['google']
                        : provider === 'nvidia-nim'
                          ? storeKeys['nvidia-nim'] || storeKeys['nvidia']
                          : provider === 'nvidia'
                            ? storeKeys['nvidia'] || storeKeys['nvidia-nim']
                            : storeKeys[provider];
                    if (keyVal && typeof keyVal === 'string' && keyVal.trim().length > 0) {
                      status = 'online';
                    }
                  } catch {}
                }

                const isActive = selectedProvider === provider;

                return (
                  <motion.button
                    key={provider}
                    whileTap={{ scale: 0.97 }}
                    type="button"
                    onClick={() => {
                      onProviderChange(provider);
                      onSearchChange('');
                    }}
                    className={`
                    w-auto sm:w-full shrink-0 flex items-center justify-between gap-1.5 px-2.5 sm:px-2 py-1 sm:py-1.5 rounded-md transition-colors group cursor-pointer border
                    ${
                      isActive
                        ? 'bg-muted border-border-strong text-foreground font-semibold'
                        : 'hover:bg-muted/50 border-transparent text-muted-foreground hover:text-foreground'
                    }
                  `}
                  >
                    <span className="sm:flex-1 text-left text-xs font-medium truncate">
                      {getProviderLabel(provider)}
                    </span>

                    {/* Status Indicator Dot */}
                    {providerStatuses && (
                      <div className="relative flex items-center shrink-0 ml-1.5">
                        <div
                          className={`w-2 h-2 rounded-full ${
                            status === 'online'
                              ? 'bg-emerald-400'
                              : status === 'no-key'
                                ? 'bg-zinc-600'
                                : 'bg-zinc-700'
                          }`}
                        />
                      </div>
                    )}
                  </motion.button>
                );
              })}
            </div>
          )}

          {/* Right Box: Models Grid */}
          <div className="flex-1 bg-card/40 border border-border rounded-lg overflow-hidden flex flex-col">
            {/* Context Sub-header */}
            <div className="p-2 px-2.5 border-b border-border flex items-center justify-between bg-card/80">
              <span className="text-xs font-semibold text-foreground capitalize shrink-0">
                {getProviderLabel(selectedProvider)}
              </span>
              <div className="px-2 py-0.5 rounded bg-muted border border-border text-[11px] font-mono font-semibold text-foreground">
                {filteredModels.length.toString().padStart(2, '0')}
              </div>
            </div>

            {/* Scrollable list of models */}
            <div
              ref={parentRef}
              className="flex-1 overflow-y-auto p-2 custom-scrollbar"
              style={{
                maxHeight: `${MAX_VISIBLE_ROWS * ROW_ESTIMATE_PX}px`,
                minHeight:
                  filteredModels.length > 0
                    ? `${Math.min(filteredModels.length, MAX_VISIBLE_ROWS) * ROW_ESTIMATE_PX}px`
                    : '120px',
              }}
            >
              {filteredModels.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-muted-foreground text-center space-y-2 py-6">
                  <div className="w-8 h-8 rounded-md bg-muted/40 flex items-center justify-center border border-dashed border-border">
                    <Bot className="w-4 h-4 opacity-40" />
                  </div>
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    None found
                  </p>
                </div>
              ) : (
                <div
                  style={{
                    height: `${rowVirtualizer.getTotalSize()}px`,
                    width: '100%',
                    position: 'relative',
                  }}
                >
                  {rowVirtualizer.getVirtualItems().map((virtualItem) => {
                    const model = filteredModels[virtualItem.index];
                    const isSelected =
                      currentModelId === model.id || currentModelId === (model as any).realId;
                    const isNoKey = providerStatuses?.[model.provider] === 'no-key';
                    const isOnline = providerStatuses?.[model.provider] === 'online';
                    const isExpanded = expandedModelId === model.id;

                    return (
                      <div
                        key={virtualItem.key}
                        data-index={virtualItem.index}
                        ref={rowVirtualizer.measureElement}
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          width: '100%',
                          transform: `translateY(${virtualItem.start}px)`,
                          paddingBottom: '4px',
                        }}
                      >
                        <motion.div
                          variants={listItemVariants}
                          onClick={() => {
                            onSelect((model as any).realId || model.id, model.provider);
                          }}
                          className={`
                            flex flex-col gap-1.5 p-1.5 rounded-md transition-all duration-300 border text-left group relative overflow-hidden h-full cursor-pointer
                            ${
                              isSelected
                                ? isNoKey
                                  ? 'bg-muted border-border'
                                  : 'bg-primary/5 border-primary/10'
                                : 'bg-transparent border-transparent hover:bg-muted/40 hover:border-border'
                            }
                          `}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex-1 min-w-0 pr-2">
                              <div className="flex items-center gap-1.5">
                                <h4
                                  className={`text-xs font-semibold truncate leading-tight ${
                                    isSelected ? 'text-foreground font-bold' : 'text-foreground/90'
                                  } ${
                                    (model as any).status === 'deprecated'
                                      ? 'line-through opacity-60'
                                      : ''
                                  }`}
                                >
                                  {model.name}
                                </h4>

                                {/* Model lifecycle status badge (preview / deprecated / alias) */}
                                {(model as any).status && (model as any).status !== 'ga' && (
                                  <ModelStatusBadge
                                    status={(model as any).status}
                                    shutdownDate={(model as any).shutdownDate}
                                    compact
                                  />
                                )}

                                {(model as any).has_mtp && (
                                  <span className="px-1.5 py-0.5 rounded text-[11px] font-mono font-semibold bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shrink-0">
                                    MTP
                                  </span>
                                )}
                              </div>

                              <p className="text-[11px] font-mono text-muted-foreground truncate mt-0.5 leading-snug">
                                {model.description || model.id}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                              {/* Info Button: Placed directly next to the Select button */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setExpandedModelId(isExpanded ? null : model.id);
                                }}
                                aria-label={`Inspect ${model.name} capabilities`}
                                className={`p-1.5 rounded-md border transition-colors shrink-0 cursor-pointer ${
                                  isExpanded
                                    ? 'bg-muted border-border-strong text-foreground'
                                    : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground'
                                }`}
                                title="Model Capabilities, Specs & Maximum Potential"
                              >
                                <Info size={12} />
                              </button>

                              {/* Native Model Load/Switch/Unload Button */}
                              {model.provider === 'nyx-native' &&
                                (() => {
                                  const isThisModelLoaded = isModelLoaded(
                                    model.id,
                                    loadedLocalModel
                                  );
                                  const isAnyModelLoaded = !!loadedLocalModel;
                                  return (
                                    <button
                                      type="button"
                                      onClick={(e) =>
                                        isThisModelLoaded
                                          ? handleUnloadModel(e)
                                          : handleLoadModel(model.id, e)
                                      }
                                      disabled={togglingModelId !== null}
                                      className={`
                                         px-2.5 py-1 rounded-md border text-[11px] font-semibold tracking-wide uppercase transition-colors shrink-0 cursor-pointer
                                         ${
                                           isThisModelLoaded
                                             ? 'bg-red-500/20 border-red-500/40 text-red-400 hover:bg-red-500/30'
                                             : isAnyModelLoaded
                                               ? 'bg-amber-500/15 border-amber-500/30 text-amber-300 hover:bg-amber-500/25'
                                               : 'bg-primary text-primary-foreground border-primary hover:opacity-90'
                                         }
                                         ${togglingModelId !== null ? 'opacity-50 cursor-not-allowed' : ''}
                                       `}
                                    >
                                      {togglingModelId === model.id
                                        ? loadingStatus || 'STARTING...'
                                        : isThisModelLoaded
                                          ? 'UNLOAD'
                                          : isAnyModelLoaded
                                            ? 'SWITCH'
                                            : 'LOAD'}
                                    </button>
                                  );
                                })()}

                              {/* Cloud Model Select Button */}
                              {model.provider !== 'nyx-native' && (
                                <button
                                  type="button"
                                  disabled={isNoKey}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (!isNoKey) onSelect((model as any).realId || model.id);
                                  }}
                                  className={`
                                    px-2.5 py-1 rounded-md border text-[11px] font-mono font-semibold tracking-wide uppercase transition-colors flex items-center gap-1 shrink-0 cursor-pointer
                                    ${
                                      isSelected
                                        ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                                        : isNoKey
                                          ? 'bg-muted/40 border-border text-muted-foreground/50 cursor-not-allowed'
                                          : 'bg-muted/50 hover:bg-primary hover:text-primary-foreground border-border text-foreground hover:border-primary'
                                    }
                                  `}
                                >
                                  {isSelected ? (
                                    <>
                                      <Check size={11} className="stroke-[2.5]" />
                                      Active
                                    </>
                                  ) : isNoKey ? (
                                    'No Key'
                                  ) : (
                                    'Select'
                                  )}
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Expanded Details: Real Capabilities, Specs & Maximum Potential */}
                          <AnimatePresence>
                            {isExpanded && (
                              <motion.div
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: 'auto', opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                className="overflow-hidden"
                              >
                                <div className="pt-2.5 mt-1.5 border-t border-border/50 flex flex-col gap-2.5">
                                  {/* Real Capabilities Grid */}
                                  <div>
                                    <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-muted-foreground">
                                      Capabilities
                                    </span>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 mt-1.5">
                                      <div
                                        className={`p-1.5 rounded-md border text-[11px] font-mono flex flex-col gap-0.5 ${
                                          (model as any).capabilities?.vision
                                            ? 'bg-muted border-border-strong text-foreground'
                                            : 'bg-muted/30 border-border text-muted-foreground'
                                        }`}
                                      >
                                        <span className="font-semibold">Vision</span>
                                        <span className="text-[11px] opacity-80 leading-tight">
                                          {(model as any).capabilities?.vision
                                            ? 'Image & Doc'
                                            : 'Text-Only'}
                                        </span>
                                      </div>

                                      <div
                                        className={`p-1.5 rounded-md border text-[11px] font-mono flex flex-col gap-0.5 ${
                                          (model as any).capabilities?.audio
                                            ? 'bg-muted border-border-strong text-foreground'
                                            : 'bg-muted/30 border-border text-muted-foreground'
                                        }`}
                                      >
                                        <span className="font-semibold">Audio</span>
                                        <span className="text-[11px] opacity-80 leading-tight">
                                          {(model as any).capabilities?.audio
                                            ? 'Native Audio'
                                            : 'No Audio'}
                                        </span>
                                      </div>

                                      <div
                                        className={`p-1.5 rounded-md border text-[11px] font-mono flex flex-col gap-0.5 ${
                                          (model as any).capabilities?.reasoning ||
                                          (model as any).supportsThinking
                                            ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                                            : 'bg-muted/30 border-border text-muted-foreground'
                                        }`}
                                      >
                                        <span className="font-semibold">Reasoning</span>
                                        <span className="text-[11px] opacity-80 leading-tight">
                                          {(model as any).capabilities?.reasoning ||
                                          (model as any).supportsThinking
                                            ? 'Deep Thinking'
                                            : 'Standard'}
                                        </span>
                                      </div>

                                      <div
                                        className={`p-1.5 rounded-md border text-[11px] font-mono flex flex-col gap-0.5 ${
                                          (model as any).capabilities?.toolCalling
                                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                                            : 'bg-muted/30 border-border text-muted-foreground'
                                        }`}
                                      >
                                        <span className="font-semibold">Tools</span>
                                        <span className="text-[11px] opacity-80 leading-tight">
                                          {(model as any).capabilities?.toolCalling
                                            ? 'Functions'
                                            : 'Text-Only'}
                                        </span>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Specifications Matrix */}
                                  <div className="grid grid-cols-2 gap-x-3 gap-y-2 bg-muted/30 p-2 rounded-md border border-border text-[11px] font-mono">
                                    <div className="min-w-0">
                                      <span className="text-muted-foreground block">Context:</span>
                                      <span className="font-semibold text-foreground block truncate">
                                        {model.specs?.contextWindow || '128K'}
                                      </span>
                                    </div>
                                    <div className="min-w-0">
                                      <span className="text-muted-foreground block">
                                        Max Output:
                                      </span>
                                      <span className="font-semibold text-foreground block truncate">
                                        {model.specs?.maxOutput || '8K'}
                                      </span>
                                    </div>
                                    <div className="col-span-2 min-w-0">
                                      <span className="text-muted-foreground block">Modality:</span>
                                      <span
                                        className="font-semibold text-foreground block truncate"
                                        title={model.specs?.modality || 'Text'}
                                      >
                                        {model.specs?.modality || 'Text'}
                                      </span>
                                    </div>
                                  </div>

                                  {/* Model Description */}
                                  {model.description && (
                                    <p className="text-xs text-foreground/85 leading-relaxed">
                                      {model.description}
                                    </p>
                                  )}

                                  {/* Features List */}
                                  {model.features && model.features.length > 0 && (
                                    <div>
                                      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                        Highlights
                                      </span>
                                      <ul className="list-disc list-outside ml-4 mt-1 space-y-0.5">
                                        {model.features.map((f: string, i: number) => (
                                          <li
                                            key={i}
                                            className="text-[11px] text-foreground/85 leading-snug"
                                          >
                                            {f}
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}

                                  {/* Pros and Cons */}
                                  {model.pros && model.pros.length > 0 && (
                                    <div>
                                      <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                                        Strengths
                                      </span>
                                      <ul className="list-disc list-outside ml-4 mt-1 space-y-0.5">
                                        {model.pros.map((p: string, i: number) => (
                                          <li
                                            key={i}
                                            className="text-[11px] text-emerald-400/90 leading-snug"
                                          >
                                            {p}
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}
                                  {model.cons && model.cons.length > 0 && (
                                    <div>
                                      <span className="text-[11px] font-semibold uppercase tracking-wider text-destructive">
                                        Considerations
                                      </span>
                                      <ul className="list-disc list-outside ml-4 mt-1 space-y-0.5">
                                        {model.cons.map((c: string, i: number) => (
                                          <li
                                            key={i}
                                            className="text-[11px] text-destructive/90 leading-snug"
                                          >
                                            {c}
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </motion.div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </motion.div>

      {/* CSS Scrollbar Overrides */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { 
          background: rgba(255, 255, 255, 0.05); 
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(255, 255, 255, 0.15); }
      `,
        }}
      />
    </div>
  );
};
