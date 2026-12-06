import React, { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useTokenUsage } from '@src/shared/context/TokenUsageContext';
import { ApiKeyVault } from './ApiKeyVault';
import { DataStorageSettings } from './DataStorageSettings';
import { MemoryVaultSettings } from './MemoryVaultSettings';

interface SettingsViewProps {
  apiKeys: Record<string, string>;
  updateApiKey: (provider: string, key: string) => void;
  clearApiKeys: () => void;
  gatewayUrls?: Record<string, string>;
  updateGatewayUrl?: (provider: string, url: string) => void;
  activeMode?: 'coder' | 'registry' | 'settings';
  setActiveMode?: (mode: 'coder' | 'registry' | 'settings') => void;
  sidebarOpen?: boolean;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  apiKeys,
  clearApiKeys,
  sidebarOpen = true,
}) => {
  const { refreshProviderQuota } = useTokenUsage();
  const [activeTab, setActiveTab] = useState<'vault' | 'storage' | 'memory'>('vault');
  const [expandedProvider, setExpandedProvider] = useState<string | null>(null);
  const [vaultStatus, setVaultStatus] = useState<Record<string, boolean>>({});
  const [keysInput, setKeysInput] = useState<Record<string, string>>({});

  const fetchVaultStatus = async () => {
    if (
      typeof window === 'undefined' ||
      (!('__TAURI__' in window) && !('__TAURI_INTERNALS__' in window))
    ) {
      return;
    }
    try {
      const res: any = await invoke('vault:status');
      if (res && res.success && res.data) {
        setVaultStatus(res.data);
      }
    } catch (e: any) {
      console.error('Failed to fetch vault status:', e);
    }
  };

  useEffect(() => {
    fetchVaultStatus();
  }, []);

  useEffect(() => {
    ['gemini'].forEach((provider) => {
      if (vaultStatus[provider]) {
        refreshProviderQuota(provider);
      }
    });
  }, [vaultStatus, refreshProviderQuota]);

  const toggleExpanded = (providerId: string) => {
    setExpandedProvider((prev) => (prev === providerId ? null : providerId));
  };

  const hasAnyApiKey = Object.values(apiKeys || {}).some(
    (k) => typeof k === 'string' && k.trim() !== ''
  );

  const tabs: Array<{ id: 'vault' | 'storage' | 'memory'; label: string }> = [
    { id: 'vault', label: 'API Keys' },
    { id: 'storage', label: 'Storage' },
    { id: 'memory', label: 'Memory' },
  ];

  return (
    <div className="h-full w-full flex flex-col min-h-0 overflow-hidden bg-background">
      {/* Minimalist Settings header */}
      <header
        className={`h-11 flex items-center justify-between gap-4 px-4 sm:px-6 ${!sidebarOpen ? 'pl-14' : ''} border-b border-border shrink-0 select-none bg-background transition-all duration-200`}
      >
        <div className="flex items-center gap-4 min-w-0 flex-1 overflow-x-auto no-scrollbar">
          <h2 className="text-sm font-medium tracking-tight text-foreground shrink-0">
            Settings
          </h2>

          <nav
            aria-label="Settings sections"
            className="flex items-center gap-1 shrink-0"
          >
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={activeTab === tab.id ? 'page' : undefined}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-muted text-foreground'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      {/* Readable centered settings column */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 bg-background custom-scrollbar">
        <div className="w-full max-w-2xl mx-auto space-y-6 pb-12">
          {!hasAnyApiKey && activeTab === 'vault' && (
            <p className="text-xs text-muted-foreground px-1">
              Local fallback active (Qwen 2.5 1.5B). Add a provider key below to enable cloud models.
            </p>
          )}
          {activeTab === 'vault' ? (
            <ApiKeyVault
              apiKeys={apiKeys}
              vaultStatus={vaultStatus}
              keysInput={keysInput}
              setKeysInput={setKeysInput}
              expandedProvider={expandedProvider}
              toggleExpanded={toggleExpanded}
              fetchVaultStatus={fetchVaultStatus}
              clearApiKeys={clearApiKeys}
            />
          ) : activeTab === 'storage' ? (
            <DataStorageSettings />
          ) : (
            <MemoryVaultSettings />
          )}
        </div>
      </div>
    </div>
  );
};

