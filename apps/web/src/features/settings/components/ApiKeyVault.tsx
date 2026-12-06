// fallow-ignore-file code-duplication
import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  EyeIcon as Eye,
  EyeOffIcon as EyeOff,
  CheckIcon as Check,
  XIcon as X,
  ExternalLinkIcon as ExternalLink,
} from '@animateicons/react/lucide';
import { Loader2, ChevronDown } from 'lucide-react';
import { AVAILABLE_MODELS } from '@shared/config/models';
import { useTokenUsage } from '@src/shared/context/TokenUsageContext';
import { toast } from '@src/shared/components/ui/sonner';
import { useNyxStore } from '@src/stores/useNyxStore';
import { invoke } from '@tauri-apps/api/core';

interface ProviderGuide {
  id: string;
  name: string;
  badge: string;
  signupUrl: string;
  urlLabel: string;
  freeTierInfo: string;
  keyPrefixHint: string;
  instructions: string[];
}

const PROVIDER_GUIDES: Record<string, ProviderGuide> = {
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    badge: 'Official Free Tier',
    signupUrl: 'https://aistudio.google.com/app/apikey',
    urlLabel: 'aistudio.google.com/app/apikey',
    freeTierInfo:
      'Generous Free Tier: Up to 15 Requests Per Minute (RPM) & 1,500 Requests Per Day (RPD) with no credit card required.',
    keyPrefixHint: 'Starts with AIzaSy...',
    instructions: [
      'Navigate to Google AI Studio API Key Manager.',
      'Sign in with your standard Google / Gmail account.',
      'Click "+ Create API key" and select "Create key in new project" (or select an existing project).',
      'Copy the generated key string and paste it into the Google Gemini field above.',
    ],
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter',
    badge: 'Aggregator & Free Tier',
    signupUrl: 'https://openrouter.ai/keys',
    urlLabel: 'openrouter.ai/keys',
    freeTierInfo:
      'Free Access: Includes free models (Llama 3.3 70B, DeepSeek R1, Gemini 2.0 Flash) with $0 credit balance required.',
    keyPrefixHint: 'Starts with sk-or-v1-...',
    instructions: [
      'Visit OpenRouter API Keys Console.',
      'Sign in with Google, GitHub, or Email.',
      'Click "Create Key", give it any name (e.g. "NYX"), and click "Create".',
      'Copy the full key immediately and paste it into the OpenRouter field above.',
    ],
  },
  'nvidia-nim': {
    id: 'nvidia-nim',
    name: 'NVIDIA NIM',
    badge: '1,000 Free Credits',
    signupUrl: 'https://build.nvidia.com/',
    urlLabel: 'build.nvidia.com',
    freeTierInfo:
      'Free Developer Credits: Grants 1,000 free API invocation credits upon signing up with an NVIDIA Developer account.',
    keyPrefixHint: 'Starts with nvapi-...',
    instructions: [
      'Go to the NVIDIA API Catalog (build.nvidia.com).',
      'Sign in or create a free NVIDIA Developer account.',
      'Select any model card (e.g. Llama 3.3 70B, DeepSeek R1, Nemotron 3 Super) and click "Get API Key".',
      'Generate and copy the nvapi-... key, then paste it into the NVIDIA NIM field above.',
    ],
  },
  huggingface: {
    id: 'huggingface',
    name: 'HuggingFace Hub',
    badge: '100% Free Open Source',
    signupUrl: 'https://huggingface.co/settings/tokens',
    urlLabel: 'huggingface.co/settings/tokens',
    freeTierInfo:
      'Free Community Access: Unlimited read & inference access to thousands of open-source models, embeddings, and datasets.',
    keyPrefixHint: 'Starts with hf_...',
    instructions: [
      'Go to Hugging Face Access Tokens Settings.',
      'Sign in or register a free Hugging Face account.',
      'Click "Create new token", name it (e.g. "NYX"), set Type to "Read", and click "Create token".',
      'Copy the hf_... token and paste it into the Hugging Face field above.',
    ],
  },
};

interface ProviderConfig {
  id: string;
  name: string;
  hasModels: boolean;
  modelCount: number;
}

const PROVIDER_CONFIGS: ProviderConfig[] = [
  { id: 'gemini', name: 'Google Gemini', hasModels: true, modelCount: 0 },
  { id: 'openrouter', name: 'OpenRouter', hasModels: true, modelCount: 0 },
  { id: 'nvidia-nim', name: 'NVIDIA NIM', hasModels: true, modelCount: 0 },
  { id: 'huggingface', name: 'HuggingFace Hub', hasModels: false, modelCount: 0 },
];

const getModelCountForProvider = (provider: string): number => {
  return AVAILABLE_MODELS.filter((m) => m.provider === provider).length;
};

interface ApiKeyVaultProps {
  apiKeys: Record<string, string>;
  vaultStatus: Record<string, boolean>;
  keysInput: Record<string, string>;
  setKeysInput: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  expandedProvider: string | null;
  toggleExpanded: (providerId: string) => void;
  fetchVaultStatus: () => Promise<void>;
  clearApiKeys: () => void;
}

export const ApiKeyVault: React.FC<ApiKeyVaultProps> = ({
  apiKeys,
  vaultStatus,
  keysInput,
  setKeysInput,
  expandedProvider,
  toggleExpanded,
  fetchVaultStatus,
  clearApiKeys,
}) => {
  const { usage, feedback, resetUsage } = useTokenUsage();
  const rememberKeys = useNyxStore((state) => state.rememberKeys);
  const setRememberKeys = useNyxStore((state) => state.setRememberKeys);
  const updateApiKey = useNyxStore((state) => state.updateApiKey);

  const [visibleKeys, setVisibleKeys] = React.useState<Record<string, boolean>>({});

  const toggleVisibility = (id: string) => {
    setVisibleKeys((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleOpenUrl = async (url: string) => {
    try {
      await invoke('app_open_external', { url });
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const [validationStatus, setValidationStatus] = React.useState<
    Record<string, 'idle' | 'loading' | 'valid' | 'invalid'>
  >({});
  const validationTimeoutRef = React.useRef<Record<string, NodeJS.Timeout>>({});
  const revertTimeoutRef = React.useRef<Record<string, NodeJS.Timeout>>({});
  const [confirmPurgeVault, setConfirmPurgeVault] = React.useState(false);
  const [geminiForceSaveKey, setGeminiForceSaveKey] = React.useState<string | null>(null);

  const providers = PROVIDER_CONFIGS.map((p) => ({
    ...p,
    modelCount: getModelCountForProvider(p.id),
  }));

  const validateProviderKey = async (
    provider: string,
    key: string
  ): Promise<{ valid: boolean; error?: string }> => {
    try {
      if (provider === 'gemini') {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${key}`,
          {
            method: 'GET',
            headers: { 'Content-Type': 'application/json' },
          }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return {
            valid: false,
            error: data.error?.message || `Server returned status ${res.status}`,
          };
        }
        return { valid: true };
      }

      if (provider === 'openrouter') {
        const res = await fetch('https://openrouter.ai/api/v1/auth/key', {
          method: 'GET',
          headers: { Authorization: `Bearer ${key}` },
        });
        if (!res.ok) {
          if (res.status === 429) return { valid: true };
          return { valid: false, error: `Invalid OpenRouter API Key (${res.status})` };
        }
        return { valid: true };
      }

      if (provider === 'nvidia-nim' || provider === 'nvidia') {
        const res = await fetch('https://integrate.api.nvidia.com/v1/models', {
          method: 'GET',
          headers: { Authorization: `Bearer ${key}` },
        });
        if (!res.ok) {
          if (res.status === 429) return { valid: true };
          return { valid: false, error: `Invalid NVIDIA NIM Key (${res.status})` };
        }
        return { valid: true };
      }

      return { valid: true };
    } catch (err: any) {
      return { valid: false, error: err.message || 'Network error' };
    }
  };

  const triggerValidation = (provider: string, key: string) => {
    if (!key) {
      setValidationStatus((prev) => ({ ...prev, [provider]: 'idle' }));
      return;
    }

    if (validationTimeoutRef.current[provider]) {
      clearTimeout(validationTimeoutRef.current[provider]);
    }
    if (revertTimeoutRef.current[provider]) {
      clearTimeout(revertTimeoutRef.current[provider]);
    }

    setValidationStatus((prev) => ({ ...prev, [provider]: 'loading' }));

    validationTimeoutRef.current[provider] = setTimeout(async () => {
      const result = await validateProviderKey(provider, key);

      setValidationStatus((prev) => ({ ...prev, [provider]: result.valid ? 'valid' : 'invalid' }));

      revertTimeoutRef.current[provider] = setTimeout(() => {
        setValidationStatus((prev) => ({ ...prev, [provider]: 'idle' }));
      }, 2500);
    }, 800);
  };

  const handleSaveToVault = async (overrideInvalidGemini = false) => {
    // Validate Gemini key if it's being updated
    const geminiKey = keysInput['gemini'];
    let isGeminiValid = true;
    let validationError = '';
    if (!overrideInvalidGemini && geminiKey && geminiKey.trim().length > 0) {
      toast.info('Validating Gemini API Key...');
      const result = await validateProviderKey('gemini', geminiKey);
      isGeminiValid = result.valid;
      validationError = result.error || '';

      if (!isGeminiValid) {
        const isNetworkErr =
          validationError.toLowerCase().includes('connection') ||
          validationError.toLowerCase().includes('fetch') ||
          validationError.toLowerCase().includes('unreachable') ||
          validationError.toLowerCase().includes('timeout') ||
          validationError.toLowerCase().includes('starting') ||
          validationError.toLowerCase().includes('retry') ||
          validationError.toLowerCase().includes('status 5');

        if (isNetworkErr) {
          toast.warning(
            `Could not reach validation server (${validationError}). Saving key anyway...`
          );
          isGeminiValid = true;
        } else {
          setGeminiForceSaveKey(geminiKey);
          toast.error(
            `Invalid Gemini API Key: ${validationError}. Click "Save Anyway" above to override.`
          );
        }
      } else {
        setGeminiForceSaveKey(null);
        toast.success('Gemini API Key validated successfully.');
      }
    } else if (overrideInvalidGemini) {
      setGeminiForceSaveKey(null);
    }

    const keysToSave = { ...keysInput };
    if (!isGeminiValid) {
      delete keysToSave['gemini'];
      setKeysInput((prev) => {
        const next = { ...prev };
        delete next['gemini'];
        return next;
      });
    }

    if (Object.keys(keysToSave).filter((k) => keysToSave[k]?.trim().length > 0).length === 0) {
      return;
    }

    try {
      for (const provider of Object.keys(keysToSave)) {
        const val = keysToSave[provider];
        if (val !== undefined) {
          await updateApiKey(provider, val);
        }
      }

      toast.success('API keys successfully encrypted & saved to device vault!');

      setKeysInput((prev) => {
        const next = { ...prev };
        for (const k of Object.keys(keysToSave)) delete next[k];
        return next;
      });
      await fetchVaultStatus();
    } catch (error: any) {
      toast.error(`Error saving keys: ${error.message}`);
    }
  };

  const handlePurgeVault = async () => {
    try {
      await clearApiKeys();
      setConfirmPurgeVault(false);
      toast.success('All API keys removed from device vault and RAM');
      await fetchVaultStatus();
    } catch (error: any) {
      toast.error(`Error: ${error.message}`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Keychain & Providers grouped list */}
      <div className="rounded-xl border border-border bg-card divide-y divide-border">
        {/* Keychain persistence toggle */}
        <div className="p-4 flex items-center justify-between gap-4 select-none">
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">Keychain persistence</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Store encrypted API keys in your device keychain across restarts.
            </p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer shrink-0">
            <input
              type="checkbox"
              aria-label="Enable secure device key storage"
              checked={rememberKeys}
              onChange={(e) => {
                setRememberKeys(e.target.checked);
                if (e.target.checked) {
                  toast.success('Keychain storage enabled.');
                } else {
                  toast.info('Keychain storage disabled (session memory only).');
                }
              }}
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-muted rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-primary-foreground after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-muted-foreground after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary peer-checked:after:bg-primary-foreground" />
          </label>
        </div>

        {geminiForceSaveKey && (
          <div className="p-4 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-amber-200 leading-relaxed">
              Gemini key validation failed. Save anyway (for restricted regions or custom quotas)?
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleSaveToVault(true)}
                className="px-3 py-1.5 rounded-md bg-amber-500 text-black text-xs font-semibold cursor-pointer hover:opacity-90"
              >
                Save Anyway
              </button>
              <button
                type="button"
                onClick={() => setGeminiForceSaveKey(null)}
                className="px-2.5 py-1.5 rounded-md bg-muted border border-border text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              >
                Discard
              </button>
            </div>
          </div>
        )}

        {/* Provider Rows */}
        {providers.map((p) => {
          const hasKey = vaultStatus[p.id] || !!(apiKeys[p.id] && apiKeys[p.id].trim().length > 0);
          const isExpanded = expandedProvider === p.id;
          const providerUsage = usage[p.id];
          const guide = PROVIDER_GUIDES[p.id];

          return (
            <div key={p.id} className="p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="text-sm font-medium text-foreground">{p.name}</span>
                  {hasKey && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 font-medium">
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-emerald-400"
                        aria-hidden="true"
                      />
                      {vaultStatus[p.id] ? 'Keychain' : 'Saved'}
                    </span>
                  )}
                  {feedback?.[p.id] &&
                    (feedback[p.id].thumbsUp > 0 || feedback[p.id].thumbsDown > 0) && (
                      <span
                        className="text-[11px] font-mono text-muted-foreground"
                        title="User Feedback Rating"
                      >
                        +{feedback[p.id].thumbsUp} / -{feedback[p.id].thumbsDown}
                      </span>
                    )}
                </div>

                <div className="flex items-center gap-3">
                  {providerUsage && hasKey && (
                    <button
                      type="button"
                      onClick={() => resetUsage(p.id)}
                      className="text-xs text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
                    >
                      Reset usage
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleExpanded(p.id)}
                    aria-expanded={isExpanded}
                    aria-label={
                      isExpanded
                        ? `Hide instructions for ${p.name}`
                        : `Show instructions for ${p.name}`
                    }
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                  >
                    <span>{isExpanded ? 'Hide guide' : 'Setup'}</span>
                    <ChevronDown
                      size={13}
                      className={`transition-transform duration-150 ${isExpanded ? 'rotate-180' : ''}`}
                    />
                  </button>
                </div>
              </div>

              <div className="relative flex items-center">
                <input
                  type={visibleKeys[p.id] ? 'text' : 'password'}
                  aria-label={`${p.name} API key`}
                  value={keysInput[p.id] ?? apiKeys[p.id] ?? ''}
                  onChange={(e) => {
                    setKeysInput((prev) => ({ ...prev, [p.id]: e.target.value }));
                    triggerValidation(p.id, e.target.value);
                  }}
                  placeholder={hasKey ? '••••••••••••••••••••••••••••••••' : `Paste ${p.name} key`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.currentTarget.blur();
                    }
                  }}
                  className="w-full h-9 bg-input border border-border rounded-md pl-3 pr-9 text-xs font-mono transition-colors outline-none text-foreground placeholder:text-muted-foreground/60 focus:border-border-strong"
                />
                <button
                  type="button"
                  onClick={() => {
                    if ((validationStatus[p.id] || 'idle') === 'idle') {
                      toggleVisibility(p.id);
                    }
                  }}
                  aria-label={
                    visibleKeys[p.id] ? `Hide ${p.name} API key` : `Show ${p.name} API key`
                  }
                  className={`absolute right-2.5 transition-colors ${(validationStatus[p.id] || 'idle') === 'idle' ? 'text-muted-foreground hover:text-foreground cursor-pointer' : 'text-muted-foreground/40 cursor-default'}`}
                  title={
                    (validationStatus[p.id] || 'idle') === 'idle'
                      ? visibleKeys[p.id]
                        ? 'Hide API key'
                        : 'Show API key'
                      : undefined
                  }
                >
                  {(validationStatus[p.id] || 'idle') === 'loading' && (
                    <Loader2 size={14} className="animate-spin text-foreground" />
                  )}
                  {(validationStatus[p.id] || 'idle') === 'valid' && (
                    <Check size={14} className="text-emerald-400" />
                  )}
                  {(validationStatus[p.id] || 'idle') === 'invalid' && (
                    <X size={14} className="text-destructive" />
                  )}
                  {(validationStatus[p.id] || 'idle') === 'idle' &&
                    (visibleKeys[p.id] ? <EyeOff size={14} /> : <Eye size={14} />)}
                </button>
              </div>

              {/* Expandable Guide & Models */}
              <AnimatePresence>
                {isExpanded && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.16 }}
                    className="pt-3 border-t border-border/70 overflow-hidden space-y-3"
                  >
                    {guide && (
                      <div className="space-y-2.5 text-xs text-muted-foreground">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span>{guide.freeTierInfo}</span>
                          <button
                            type="button"
                            onClick={() => handleOpenUrl(guide.signupUrl)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-foreground hover:underline cursor-pointer shrink-0"
                          >
                            <span>Get key ({guide.urlLabel})</span>
                            <ExternalLink size={12} />
                          </button>
                        </div>
                        <p className="font-mono text-[11px] text-muted-foreground/80">
                          {guide.keyPrefixHint}
                        </p>
                        <ol className="space-y-1 pl-4 list-decimal text-xs text-muted-foreground">
                          {guide.instructions.map((step, idx) => (
                            <li key={idx}>{step}</li>
                          ))}
                        </ol>
                      </div>
                    )}

                    {p.hasModels && (
                      <div className="space-y-1.5 pt-1">
                        <p className="text-[11px] font-medium text-muted-foreground">
                          {p.modelCount} available models
                        </p>
                        <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto custom-scrollbar">
                          {AVAILABLE_MODELS.filter((m) => m.provider === p.id).map((m) => (
                            <span
                              key={m.id}
                              className="text-[11px] font-mono px-2 py-0.5 rounded bg-muted text-foreground/90 border border-border"
                            >
                              {m.name}
                              {m.specs?.contextWindow ? ` · ${m.specs.contextWindow}` : ''}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>

      {/* Footer Actions */}
      <div className="flex items-center justify-between gap-3">
        <div>
          {Object.keys(keysInput).some((k) => keysInput[k].trim().length > 0) && (
            <button
              type="button"
              onClick={() => handleSaveToVault(false)}
              className="px-4 py-2 rounded-md bg-primary hover:opacity-90 text-primary-foreground text-xs font-medium transition-opacity cursor-pointer"
            >
              Save keys
            </button>
          )}
        </div>

        <div>
          {confirmPurgeVault ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePurgeVault}
                className="px-3 py-1.5 rounded-md bg-destructive text-destructive-foreground text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer"
              >
                Confirm clear all keys
              </button>
              <button
                type="button"
                onClick={() => setConfirmPurgeVault(false)}
                className="px-2.5 py-1.5 rounded-md bg-muted border border-border text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmPurgeVault(true)}
              className="px-2.5 py-1.5 rounded-md text-xs text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
            >
              Clear saved keys
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
