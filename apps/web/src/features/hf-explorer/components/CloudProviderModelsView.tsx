// src/features/hf-explorer/components/CloudProviderModelsView.tsx
import React, { useMemo, useState } from 'react';
import {
  Cloud,
  CaretDown,
  CaretUp,
} from '@phosphor-icons/react';
import { AVAILABLE_MODELS } from '../../../shared/config/models';
import type { ModelOption } from '../../../types';
import { ProviderIcon, getProviderLabel } from '../../../shared/components/ui/ProviderIcon';
import { useNyxStore } from '@src/stores/useNyxStore';
import { useModelStore } from '../../../stores/useModelStore';
import { useAppStore } from '../../../stores/useAppStore';
import { CLOUD_PROVIDERS } from './CloudProviderList';
import { toast } from '@src/shared/components/ui/sonner';

interface CloudProviderModelsViewProps {
  providerId: string;
  searchQuery?: string;
}

export const CloudProviderModelsView: React.FC<CloudProviderModelsViewProps> = ({
  providerId,
  searchQuery = '',
}) => {
  const apiKeys = useNyxStore((s: any) => s.apiKeys);
  const currentModel = useNyxStore((s: any) => s.currentModel);
  const setCurrentModel = useNyxStore((s: any) => s.setCurrentModel);
  const setCloudModelId = useNyxStore((s: any) => s.setCloudModelId);
  const setActiveMode = useNyxStore((s: any) => s.setActiveMode);

  const [expandedModelId, setExpandedModelId] = useState<string | null>(null);

  const providerInfo = useMemo(() => {
    return (
      CLOUD_PROVIDERS.find((p) => p.id === providerId) || {
        id: providerId,
        name: getProviderLabel(providerId),
        description: 'Frontier Cloud AI Models',
      }
    );
  }, [providerId]);

  // Check if API key exists for this provider
  const providerKey =
    providerId === 'all'
      ? apiKeys?.['gemini'] ||
        apiKeys?.['google'] ||
        apiKeys?.['openrouter'] ||
        apiKeys?.['nvidia-nim'] ||
        apiKeys?.['nvidia']
      : providerId === 'gemini'
        ? apiKeys?.['gemini'] || apiKeys?.['google']
        : apiKeys?.[providerId];
  const hasKey = Boolean(providerKey && providerKey.trim().length > 0);

  // Models belonging to this provider
  const models = useMemo(() => {
    return AVAILABLE_MODELS.filter(
      (m) =>
        (providerId === 'all' ||
          m.provider === providerId ||
          (providerId === 'nvidia-nim' && m.provider === 'nvidia')) &&
        m.provider !== 'nyx-native'
    );
  }, [providerId]);

  // Filter models by search query if provided
  const filteredModels = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return models;
    return models.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        (m.description && m.description.toLowerCase().includes(q))
    );
  }, [models, searchQuery]);

  const handleSelectModel = (model: ModelOption) => {
    setCurrentModel(model);
    setCloudModelId(model.id);
    useNyxStore.getState().setLocalModelId(null);
    useModelStore.getState().setModel('chat', model.id);
    useAppStore.getState().setSelectedModel(model);
    toast.success(`Active model set to ${model.name}`);
  };

  const handleStartChatting = (model: ModelOption) => {
    setCurrentModel(model);
    setCloudModelId(model.id);
    useNyxStore.getState().setLocalModelId(null);
    useModelStore.getState().setModel('chat', model.id);
    useAppStore.getState().setSelectedModel(model);
    setActiveMode('chat');
    toast.success(`Switched to Chat with ${model.name}`);
  };

  return (
    <div className="flex flex-col h-full bg-background overflow-y-auto custom-scrollbar text-foreground">
      {/* ── Provider Header ─────────────────────────────────────────── */}
      <div className="p-6 border-b border-border flex items-start justify-between gap-4 flex-wrap bg-background">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-card border border-border flex items-center justify-center text-foreground shrink-0">
            <ProviderIcon provider={providerId} size={18} />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-lg font-medium text-foreground tracking-tight">
                {providerInfo.name}
              </h1>
              <span className="text-xs font-mono text-muted-foreground">
                {models.length} {models.length === 1 ? 'model' : 'models'}
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {providerInfo.description}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              hasKey ? 'bg-emerald-400' : 'bg-muted-foreground/50'
            }`}
            aria-hidden="true"
          />
          <span>{hasKey ? 'API key configured' : 'No API key configured'}</span>
        </div>
      </div>

      {/* ── Models List for this Provider ──────────────────────────── */}
      <div className="p-6 flex flex-col gap-3 flex-1">
        {filteredModels.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center gap-2 text-muted-foreground">
            <Cloud size={28} className="opacity-40" />
            <div className="text-sm font-medium text-foreground">
              {searchQuery
                ? `No models matching "${searchQuery}" for ${providerInfo.name}`
                : 'No models found for this provider'}
            </div>
          </div>
        ) : (
          filteredModels.map((m) => {
            const isActive = currentModel?.id === m.id;
            const isExpanded = expandedModelId === m.id;
            const isVision = Boolean((m as any).capabilities?.vision);
            const isReasoning = Boolean(
              (m as any).capabilities?.reasoning || (m as any).supportsThinking
            );
            const isTools = Boolean((m as any).capabilities?.toolCalling);
            const capabilitiesList = [
              isVision ? 'Vision' : null,
              isReasoning ? 'Thinking' : null,
              isTools ? 'Tools' : null,
            ].filter(Boolean);

            return (
              <div
                key={m.id}
                className={`rounded-xl border transition-colors bg-card ${
                  isActive
                    ? 'border-border-strong'
                    : 'border-border hover:border-border-strong'
                }`}
              >
                <div className="p-4 flex flex-col gap-3">
                  {/* Top Row: Title & Active label */}
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-medium text-foreground">
                          {m.name}
                        </h3>
                        <span className="text-xs font-mono text-muted-foreground">{m.id}</span>
                      </div>
                      {capabilitiesList.length > 0 && (
                        <p className="text-xs text-muted-foreground">
                          {capabilitiesList.join(' · ')}
                        </p>
                      )}
                    </div>

                    {isActive && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                        Active
                      </span>
                    )}
                  </div>

                  {/* Specifications row */}
                  {(m.specs?.contextWindow || m.specs?.maxOutput || m.specs?.modality) && (
                    <div className="flex items-center gap-3 flex-wrap text-xs font-mono text-muted-foreground">
                      {m.specs?.contextWindow && <span>Context: {m.specs.contextWindow}</span>}
                      {m.specs?.maxOutput && <span>Output: {m.specs.maxOutput}</span>}
                      {m.specs?.modality && <span>Modality: {m.specs.modality}</span>}
                    </div>
                  )}

                  {/* Description */}
                  {m.description && (
                    <p className="text-xs text-muted-foreground leading-relaxed">{m.description}</p>
                  )}

                  {/* Action Buttons Row */}
                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-border flex-wrap">
                    <button
                      type="button"
                      onClick={() => setExpandedModelId(isExpanded ? null : m.id)}
                      className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 cursor-pointer"
                    >
                      {isExpanded ? <CaretUp size={12} /> : <CaretDown size={12} />}
                      <span>{isExpanded ? 'Hide specs' : 'Architecture & specs'}</span>
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleSelectModel(m)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-muted border-border-strong text-foreground'
                            : 'bg-background border-border text-muted-foreground hover:text-foreground hover:bg-muted/50'
                        }`}
                      >
                        {isActive ? 'Selected' : 'Select model'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStartChatting(m)}
                        className="px-3 py-1.5 rounded-md bg-primary text-primary-foreground hover:opacity-90 text-xs font-medium transition-opacity cursor-pointer"
                      >
                        Start chat
                      </button>
                    </div>
                  </div>

                  {/* Expanded Details: Features, Strengths, Considerations */}
                  {isExpanded && (
                    <div className="pt-3 border-t border-border flex flex-col gap-3 text-xs">
                      {m.features && m.features.length > 0 && (
                        <div>
                          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                            Architectural Highlights
                          </span>
                          <ul className="list-disc list-outside ml-4 mt-1 space-y-0.5 text-foreground/80">
                            {m.features.map((f, i) => (
                              <li key={i}>{f}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {m.pros && m.pros.length > 0 && (
                        <div>
                          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400">
                            Strengths
                          </span>
                          <ul className="list-disc list-outside ml-4 mt-1 space-y-0.5 text-emerald-300/90">
                            {m.pros.map((p, i) => (
                              <li key={i}>{p}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {m.cons && m.cons.length > 0 && (
                        <div>
                          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-rose-400">
                            Considerations
                          </span>
                          <ul className="list-disc list-outside ml-4 mt-1 space-y-0.5 text-rose-300/90">
                            {m.cons.map((c, i) => (
                              <li key={i}>{c}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
