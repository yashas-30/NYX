import { useEffect } from 'react';
import { AppDashboard } from '@src/features/dashboard';
import { SharedChatView } from '@src/features/chat';
import { Toaster, toast } from '@src/shared/components/ui/sonner';
import { useTheme } from '@src/shared/context/ThemeContext';
import { ErrorBoundary } from '@src/shared/components/ErrorBoundary';
import { useNyxStore } from '@src/stores/useNyxStore';
import { DebugLogger } from '@src/core/utils/DebugLogger';
import { Providers } from './providers';
import { WindowResizeHandles } from '@src/shared/components/WindowResizeHandles';

export default function App() {
  return (
    <Providers>
      <AppContent />
    </Providers>
  );
}

function AppContent() {
  const { theme } = useTheme();
  const privacyMode = useNyxStore((state) => state.privacyMode);
  const clearPrivacyData = useNyxStore((state) => state.clearPrivacyData);

  useEffect(() => {
    DebugLogger.init();
    let unlistenDownload: (() => void) | null = null;
    let unlistenDownloadComplete: (() => void) | null = null;

    // Initialize Local LLM Environment after vault keys finish loading
    const initLocalLLM = async () => {
      try {
        await useNyxStore.getState().loadSecureKeys();
        if (
          typeof window !== 'undefined' &&
          ('__TAURI__' in window || '__TAURI_INTERNALS__' in window)
        ) {
          const { invoke } = await import('@tauri-apps/api/core');
          const { listen } = await import('@tauri-apps/api/event');

          let toastId: string | number | undefined;

          unlistenDownload = await listen<{ progress: number; status: string }>(
            'llm-download-progress',
            (event) => {
              const { progress, status } = event.payload;
              if (!toastId && progress < 100) {
                toastId = toast.loading(`Initializing Local Intelligence: ${status}`, {
                  duration: Infinity,
                });
              } else if (toastId && progress < 100) {
                toast.loading(`${status} (${Math.round(progress)}%)`, { id: toastId });
              }
            }
          );

          unlistenDownloadComplete = await listen('llm-download-complete', async () => {
            if (toastId) toast.success('Local model downloaded successfully!', { id: toastId });
            toastId = undefined;

            const nyxState = useNyxStore.getState();
            const hasAnyApiKey = Object.values(nyxState.apiKeys || {}).some(
              (k) => typeof k === 'string' && k.trim() !== ''
            );

            // Auto-start bundled model in Free Mode if user has no cloud API keys configured
            if (!hasAnyApiKey) {
              try {
                await invoke('start_local_server', {
                  modelId: 'qwen2.5-1.5b-instruct-q4_k_m.gguf',
                  contextSize: 4096,
                  gpuLayers: null,
                  cpuThreads: 4,
                });
                useNyxStore.getState().setLocalModelId('qwen2.5-1.5b-instruct-q4_k_m.gguf');
                toast.success('NYX Free Mode Active: Qwen 2.5 1.5B running on-device.');
              } catch (startErr) {
                console.debug('[FreeTier] Auto-start local model note:', startErr);
              }
            }
          });

          // Ensure assets exist: if no API keys are configured, bootstrap lightweight Qwen2.5 1.5B
          const nyxState = useNyxStore.getState();
          const hasAnyApiKey = Object.values(nyxState.apiKeys || {}).some(
            (k) => typeof k === 'string' && k.trim() !== ''
          );

          if (!hasAnyApiKey) {
            invoke('hf_download_model', {
              modelId: 'Qwen/Qwen2.5-1.5B-Instruct-GGUF',
              filename: 'qwen2.5-1.5b-instruct-q4_k_m.gguf',
              revision: 'main',
            }).catch((err) => {
              if (!String(err).includes('already')) {
                invoke('download_local_model').catch(() => {});
              }
            });
          } else {
            invoke('download_local_model').catch((err) => {
              if (String(err).includes('already being downloaded')) {
                console.log('[App] Local LLM init skipped: download already in progress');
              } else {
                console.error('[App] Failed to init Local LLM:', err);
              }
            });
          }
        }
      } catch (err) {
        console.error('[App] Init Local LLM failed:', err);
      }
    };
    initLocalLLM();

    // Sync search settings to backend (DuckDuckGo Multi-Engine) when running in Tauri desktop
    const syncSearchSettings = async () => {
      if (
        typeof window === 'undefined' ||
        (!('__TAURI__' in window) && !('__TAURI_INTERNALS__' in window))
      ) {
        return;
      }
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('set_search_settings', {
          provider: 'duckduckgo',
          apiKey: '',
        });
      } catch (e) {
        console.error('Failed to sync search settings:', e);
      }
    };

    syncSearchSettings();

    if (!privacyMode) {
      return () => {
        unlistenDownload?.();
        unlistenDownloadComplete?.();
      };
    }

    let timeoutId: NodeJS.Timeout;

    const resetTimer = () => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(
        () => {
          clearPrivacyData();
          window.dispatchEvent(new Event('nyx:privacy-inactivity-wipe'));
          toast.error(
            'Session auto-destructed due to 5 minutes of inactivity. Ephemeral keys and private history have been wiped.',
            {
              duration: 8000,
            }
          );
        },
        5 * 60 * 1000
      ); // 5 minutes
    };

    const events = ['mousemove', 'keydown', 'click', 'scroll', 'mousedown', 'touchstart'];

    events.forEach((event) => {
      window.addEventListener(event, resetTimer);
    });

    // Initialize timer
    resetTimer();

    return () => {
      unlistenDownload?.();
      unlistenDownloadComplete?.();
      if (timeoutId) clearTimeout(timeoutId);
      events.forEach((event) => {
        window.removeEventListener(event, resetTimer);
      });
    };
  }, [privacyMode, clearPrivacyData]);

  return (
    <div className="h-screen w-full overflow-hidden bg-background text-foreground selection:bg-primary/30 font-sans">
      <ErrorBoundary>
        {window.location.pathname.startsWith('/share/') ? (
          <SharedChatView />
        ) : (
          <AppDashboard onExit={() => {}} />
        )}
      </ErrorBoundary>
      <WindowResizeHandles />
      <Toaster position="top-right" />
    </div>
  );
}
