/**
 * @file src/features/chat/components/ChatHeader.tsx
 * @description Floating model selector and sidebar toggle for the chat view.
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  PanelLeftOpen,
  PanelLeftClose,
  ChevronDown,
  Brain,
  GitBranch,
  Share2,
  Download,
} from 'lucide-react';
import { toast } from '@src/shared/components/ui/sonner';
import { useNyxStore } from '@src/stores/useNyxStore';
import { ModelSelector } from '@src/features/model-registry/ui/ModelSelector';
import { ModelInfo } from '@src/types';
import { useModelStore } from '@src/stores/useModelStore';
import { useAppStore } from '@src/stores/useAppStore';
import { inferProviderFromId } from '@src/shared/components/ui/ProviderIcon';
import { isLocalModel, detectProvider } from '@src/infrastructure/utils/provider';

export type { ModelInfo };

export interface ChatMetrics {
  latency: number;
  tokens: number;
  tps: number;
  totalMessages: number;
  contextTokens: number;
  contextLimit: number;
  estimatedCostUsd?: number;
}

export interface ChatHeaderProps {
  metrics: ChatMetrics;
  isLoading: boolean;
  onClear: () => void;
  onStopGeneration?: () => void;
  sidebarOpen?: boolean;
  onToggleSidebar?: () => void;
  isCodePanelOpen?: boolean;
  sessionTitle?: string;
  onTitleChange?: (title: string) => void;
  onOpenLightning?: () => void;
  availableModels?: any[];
  activeModel?: any;
  onModelChange?: any;
  allModels?: any[];
  currentModelId?: string | null;
  currentModel?: any;
  onModelSelect?: (id: string) => void;
  providerStatuses?: Record<string, 'online' | 'offline' | 'no-key'>;
  gatewayUrls?: Record<string, string>;
  onAttachFiles?: (files: File[]) => void;
  onExportChat?: (
    format: 'markdown' | 'json' | 'txt' | 'html' | 'obsidian' | 'notion' | 'gist'
  ) => void;
  connectionStatus?: 'online' | 'offline' | 'degraded';
  isNewChat?: boolean;
  onShareChat?: (expiration?: string) => Promise<string>;
  onToggleMemory?: () => void;
  onOpenBranchManager?: () => void;
}

export const ChatHeader: React.FC<ChatHeaderProps> = ({
  isLoading,
  onClear,
  sidebarOpen = true,
  onToggleSidebar,
  isCodePanelOpen = false,
  allModels,
  currentModel,
  currentModelId: propModelId,
  onModelSelect,
  providerStatuses,
  gatewayUrls,
  onExportChat,
  onShareChat,
  onToggleMemory,
  onOpenBranchManager,
  isNewChat = false,
}) => {
  const [showCloudSelector, setShowCloudSelector] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const [modelSearch, setModelSearch] = useState('');
  const [selectedProvider, setSelectedProvider] = useState<string>('gemini');

  useEffect(() => {
    if (!showExportMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setShowExportMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowExportMenu(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showExportMenu]);

  const cloudModelId = useNyxStore((s) => s.cloudModelId);
  const localModelId = useNyxStore((s) => s.localModelId);
  const setCloudModelId = useNyxStore((s) => s.setCloudModelId);
  const setLocalModelId = useNyxStore((s) => s.setLocalModelId);
  const localLibraryModels = useModelStore((s) => s.localLibraryModels);

  const effectiveModelId = cloudModelId || localModelId || propModelId;

  // Derive active model name
  const activeModelName = useMemo(() => {
    if (currentModel?.name) return currentModel.name;
    if (effectiveModelId) {
      const found =
        allModels?.find(
          (m) => m.id === effectiveModelId || (m as any).realId === effectiveModelId
        ) ||
        localLibraryModels?.find(
          (m) => m.id === effectiveModelId || (m as any).realId === effectiveModelId
        );
      if (found?.name) return found.name;
      if (effectiveModelId.includes('/') || effectiveModelId.includes('\\')) {
        const parts = effectiveModelId.split(/[/\\]/);
        return parts[parts.length - 1].replace(/\.[^/.]+$/, '');
      }
      return effectiveModelId;
    }
    return 'Select Model';
  }, [currentModel, effectiveModelId, allModels, localLibraryModels]);

  // Derive active provider
  const activeProvider = useMemo(() => {
    if (localModelId && effectiveModelId === localModelId) return 'nyx-native';
    if (currentModel?.provider) return currentModel.provider;
    if (effectiveModelId) {
      if (localLibraryModels?.some((m) => m.id === effectiveModelId)) return 'nyx-native';
      try {
        return detectProvider(effectiveModelId);
      } catch {
        return inferProviderFromId(effectiveModelId);
      }
    }
    return undefined;
  }, [localModelId, effectiveModelId, currentModel, localLibraryModels]);

  // Sanitize state if both models are selected
  useEffect(() => {
    if (cloudModelId && localModelId) {
      setLocalModelId(null);
    }
  }, [cloudModelId, localModelId, setLocalModelId]);

  return (
    <div className="absolute top-3 left-3 z-30 flex items-center gap-1 select-none pointer-events-auto">
      {onToggleSidebar && !sidebarOpen && (
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Open sidebar"
          className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-muted/70 transition-colors shrink-0 text-muted-foreground hover:text-foreground cursor-pointer"
          title="Open sidebar"
        >
          <PanelLeftOpen size={15} />
        </button>
      )}

      {/* Minimalist Model Selector Trigger */}
      <div className="relative">
        <button
          type="button"
          data-model-selector-trigger="true"
          onClick={(e) => {
            e.stopPropagation();
            if (!showCloudSelector && activeProvider) {
              setSelectedProvider(activeProvider);
            }
            setShowCloudSelector((v) => !v);
          }}
          disabled={isLoading}
          title={activeModelName ? `Model: ${activeModelName}` : 'Select AI Generation Model'}
          className={`h-8 px-2.5 flex items-center gap-1.5 rounded-md transition-colors cursor-pointer max-w-[220px] sm:max-w-[300px] select-none ${
            showCloudSelector
              ? 'bg-muted text-foreground'
              : 'hover:bg-muted/70 text-foreground/90 hover:text-foreground'
          } ${isLoading ? 'opacity-50 cursor-not-allowed' : ''}`}
        >
          <span className="text-xs font-medium text-foreground truncate max-w-[160px] sm:max-w-[240px]">
            {activeModelName}
          </span>
          <ChevronDown
            size={13}
            className={`text-muted-foreground transition-transform duration-150 shrink-0 ${
              showCloudSelector ? 'rotate-180 text-foreground' : ''
            }`}
          />
        </button>

        <AnimatePresence>
          {showCloudSelector && (
            <ModelSelector
              currentModelId={cloudModelId || localModelId || undefined}
              allModels={allModels || []}
              selectedProvider={selectedProvider}
              searchTerm={modelSearch}
              onProviderChange={setSelectedProvider}
              onSearchChange={setModelSearch}
              onSelect={(id, provider) => {
                const matched =
                  allModels?.find((m) => m.id === id && (!provider || m.provider === provider)) ||
                  localLibraryModels?.find((m) => m.id === id) ||
                  allModels?.find((m) => m.id === id);
                const isLocal =
                  matched?.provider === 'nyx-native' || (Boolean(id) && isLocalModel(id));
                if (isLocal) {
                  setLocalModelId(id);
                  setCloudModelId(null);
                } else {
                  setCloudModelId(id);
                  setLocalModelId(null);
                }
                if (matched) {
                  useNyxStore.getState().setCurrentModel(matched);
                  useAppStore.getState().setSelectedModel(matched);
                }
                useModelStore.getState().setModel('chat', id);
                if (onModelSelect && id) onModelSelect(id);
                setShowCloudSelector(false);
                setModelSearch('');
              }}
              onClose={() => setShowCloudSelector(false)}
              providerStatuses={providerStatuses || {}}
              isCoder={false}
              onResetContext={() => {
                onClear();
                toast.success('Context reset');
              }}
              gatewayUrls={gatewayUrls || {}}
              dropdown={true}
              alignDropdown="bottom"
              hideNyxNative={false}
            />
          )}
        </AnimatePresence>
      </div>

      {/* Action Buttons: Memory Bank + Branching Tree + Share + Export */}
      {onToggleMemory && (
        <button
          type="button"
          onClick={onToggleMemory}
          title="Memory Bank"
          aria-label="Memory Bank"
          className="h-8 w-8 flex items-center justify-center rounded-md hover:bg-muted/70 text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
        >
          <Brain size={15} />
        </button>
      )}

      {onOpenBranchManager && (
        <button
          type="button"
          onClick={onOpenBranchManager}
          title="Conversation Branches"
          aria-label="Conversation Branches"
          className="h-8 w-8 flex items-center justify-center rounded-md hover:bg-muted/70 text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
        >
          <GitBranch size={15} />
        </button>
      )}

      {!isNewChat && onShareChat && (
        <button
          type="button"
          onClick={async () => {
            try {
              const url = await onShareChat();
              if (url) {
                await navigator.clipboard.writeText(url);
                toast.success('Share link copied to clipboard!');
              }
            } catch (e: any) {
              toast.error(e?.message || 'Failed to generate share link');
            }
          }}
          title="Share Conversation"
          aria-label="Share Conversation"
          className="h-8 w-8 flex items-center justify-center rounded-md hover:bg-muted/70 text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
        >
          <Share2 size={15} />
        </button>
      )}

      {!isNewChat && onExportChat && (
        <div ref={exportMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setShowExportMenu((v) => !v)}
            aria-label="Export conversation"
            aria-expanded={showExportMenu}
            title="Export Conversation"
            className="h-8 w-8 flex items-center justify-center rounded-md hover:bg-muted/70 text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
          >
            <Download size={15} />
          </button>

          <AnimatePresence>
            {showExportMenu && (
              <motion.div
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 5 }}
                className="absolute top-full mt-1.5 left-0 w-36 bg-popover border border-border rounded-lg shadow-xl py-1 z-50 flex flex-col"
              >
                {(['markdown', 'json', 'html', 'txt'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => {
                      onExportChat(fmt);
                      setShowExportMenu(false);
                      toast.success(`Exported as .${fmt === 'markdown' ? 'md' : fmt}`);
                    }}
                    className="px-3 py-1.5 text-xs text-left text-muted-foreground hover:text-foreground hover:bg-muted transition-colors uppercase font-mono cursor-pointer"
                  >
                    .{fmt === 'markdown' ? 'md' : fmt}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
};
