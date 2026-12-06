import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ModelOption, AISettings, Provider } from '@nyx/shared/types';
import { useNyxStore } from './useNyxStore';

interface AppState {
  apiKeys: Record<Provider, string>;
  setApiKey: (provider: Provider, key: string) => void;
  clearApiKey: (provider: Provider) => void;

  selectedModel: ModelOption | null;
  setSelectedModel: (model: ModelOption | null) => void;

  settings: AISettings;
  updateSettings: (settings: Partial<AISettings>) => void;

  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  codeBlockPanelOpen: boolean;
  setCodeBlockPanelOpen: (open: boolean) => void;

  activeTab: 'chat' | 'compare' | 'registry' | 'settings';
  setActiveTab: (tab: 'chat' | 'compare' | 'registry' | 'settings') => void;

  webSearchEnabled: boolean;
  deepResearchEnabled: boolean;
  codebaseKnowledgeEnabled: boolean;
  toggleWebSearch: () => void;
  toggleDeepResearch: () => void;
  setDeepResearchEnabled: (enabled: boolean) => void;
  toggleCodebaseKnowledge: () => void;

  activePromptTool: 'diagram' | 'presentation' | null;
  setActivePromptTool: (tool: 'diagram' | 'presentation' | null) => void;

  reasoningEnabled: boolean;
  geminiThinkingLevel: 'low' | 'medium' | 'max';
  toggleReasoning: () => void;
  setReasoningEnabled: (enabled: boolean) => void;
  setGeminiThinkingLevel: (level: 'low' | 'medium' | 'max') => void;
}

const defaultSettings: AISettings = {
  temperature: 0.3,
  maxTokens: 4096,
  topP: 1.0,
};

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      apiKeys: {} as Record<Provider, string>,
      setApiKey: (provider, key) => {
        set((state) => ({
          apiKeys: { ...state.apiKeys, [provider]: key },
        }));
        try {
          useNyxStore.getState().updateApiKey(provider, key);
        } catch {
          // Safe no-op during initialization
        }
      },
      clearApiKey: (provider) => {
        set((state) => {
          const next = { ...state.apiKeys };
          delete next[provider];
          return { apiKeys: next };
        });
        try {
          useNyxStore.getState().updateApiKey(provider, '');
        } catch {
          // Safe no-op
        }
      },

      selectedModel: null,
      setSelectedModel: (model) => {
        set({ selectedModel: model });
        if (model) {
          try {
            useNyxStore.getState().setCurrentModel(model);
          } catch {
            // Safe no-op
          }
        }
      },

      settings: defaultSettings,
      updateSettings: (newSettings) => {
        set((state) => ({
          settings: { ...state.settings, ...newSettings },
        }));
        try {
          useNyxStore.getState().updateModelSettings({
            temperature: newSettings.temperature,
            maxTokens: newSettings.maxTokens,
            topP: newSettings.topP,
          });
        } catch {
          // Safe no-op
        }
      },

      sidebarOpen: true,
      codeBlockPanelOpen: false,
      setSidebarOpen: (open: boolean) =>
        set((state) => {
          if (open && state.codeBlockPanelOpen) return state;
          return { sidebarOpen: open };
        }),
      toggleSidebar: () =>
        set((state) => {
          if (!state.sidebarOpen && state.codeBlockPanelOpen) return state;
          return { sidebarOpen: !state.sidebarOpen };
        }),
      setCodeBlockPanelOpen: (open: boolean) =>
        set((state) => {
          if (open) {
            return { codeBlockPanelOpen: true, sidebarOpen: false };
          }
          return { codeBlockPanelOpen: false };
        }),

      activeTab: 'chat',
      setActiveTab: (tab) => set({ activeTab: tab }),

      webSearchEnabled: false,
      deepResearchEnabled: false,
      codebaseKnowledgeEnabled: true,
      toggleWebSearch: () => set((state) => ({ webSearchEnabled: !state.webSearchEnabled })),
      toggleDeepResearch: () =>
        set((state) => ({ deepResearchEnabled: !state.deepResearchEnabled })),
      setDeepResearchEnabled: (enabled: boolean) => set({ deepResearchEnabled: enabled }),
      toggleCodebaseKnowledge: () =>
        set((state) => ({
          codebaseKnowledgeEnabled: !state.codebaseKnowledgeEnabled,
        })),

      activePromptTool: null,
      setActivePromptTool: (tool) => set({ activePromptTool: tool }),

      reasoningEnabled: false,
      geminiThinkingLevel: 'max',
      toggleReasoning: () => set((state) => ({ reasoningEnabled: !state.reasoningEnabled })),
      setReasoningEnabled: (enabled: boolean) => set({ reasoningEnabled: enabled }),
      setGeminiThinkingLevel: (level: 'low' | 'medium' | 'max') =>
        set({ geminiThinkingLevel: level }),
    }),
    {
      name: 'nyx-app-storage',
      partialize: (state) => ({
        apiKeys: state.apiKeys,
        settings: state.settings,
        sidebarOpen: state.sidebarOpen,
        webSearchEnabled: state.webSearchEnabled,
        deepResearchEnabled: state.deepResearchEnabled,
        codebaseKnowledgeEnabled: state.codebaseKnowledgeEnabled,
        reasoningEnabled: state.reasoningEnabled,
        geminiThinkingLevel: state.geminiThinkingLevel,
      }),
    }
  )
);
