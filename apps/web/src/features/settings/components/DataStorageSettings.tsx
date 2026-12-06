import React, { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { toast } from '@src/shared/components/ui/sonner';
import { useChatStore } from '@src/stores/useChatStore';

export const DataStorageSettings: React.FC = () => {
  const [isClearingCache, setIsClearingCache] = useState(false);
  const [isClearingHistory, setIsClearingHistory] = useState(false);
  const [isClearingAll, setIsClearingAll] = useState(false);
  const [showHistoryConfirm, setShowHistoryConfirm] = useState(false);
  const [showAllConfirm, setShowAllConfirm] = useState(false);
  const [lastClearedCacheCount, setLastClearedCacheCount] = useState<number | null>(null);

  const purgeLocalChatState = () => {
    useChatStore.setState({
      regularSessions: [],
      activeSid: null,
      folders: [],
    });

    try {
      localStorage.removeItem('nyx-chat-sessions');
    } catch (e) {
      console.warn('Failed to remove nyx-chat-sessions from localStorage:', e);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('nyx:chat-history-cleared'));
    }
  };

  const purgeClientCaches = () => {
    try {
      sessionStorage.clear();
    } catch (e) {
      console.warn('Failed to clear sessionStorage:', e);
    }

    if (typeof window !== 'undefined' && 'caches' in window) {
      caches
        .keys()
        .then((names) => {
          names.forEach((name) => caches.delete(name));
        })
        .catch(() => {});
    }
  };

  const handleClearCache = async () => {
    setIsClearingCache(true);
    try {
      let count = 0;
      try {
        count = await invoke<number>('db_clear_all_cache');
      } catch (err: any) {
        console.warn('Backend db_clear_all_cache failed, falling back to prompt cache:', err);
        count = await invoke<number>('clear_prompt_cache_command').catch(() => 0);
      }

      purgeClientCaches();
      setLastClearedCacheCount(count);
      toast.success(`Application cache cleared (${count} entries removed).`);
    } catch (error: any) {
      toast.error(`Failed to clear cache: ${error?.message || error}`);
    } finally {
      setIsClearingCache(false);
    }
  };

  const handleClearHistory = async () => {
    setIsClearingHistory(true);
    setShowHistoryConfirm(false);
    try {
      await invoke('db_clear_all_chat_history');
      purgeLocalChatState();
      toast.success('All chat conversations and messages deleted.');
    } catch (error: any) {
      purgeLocalChatState();
      toast.error(`Database clear error: ${error?.message || error}`);
    } finally {
      setIsClearingHistory(false);
    }
  };

  const handleClearAll = async () => {
    setIsClearingAll(true);
    setShowAllConfirm(false);
    try {
      await Promise.all([
        invoke('db_clear_all_chat_history').catch((e) => console.warn(e)),
        invoke('db_clear_all_cache').catch((e) => console.warn(e)),
      ]);

      purgeLocalChatState();
      purgeClientCaches();
      toast.success('Cache and chat history cleared.');
    } catch (error: any) {
      toast.error(`Error during reset: ${error?.message || error}`);
    } finally {
      setIsClearingAll(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-card divide-y divide-border">
        {/* Application Cache */}
        <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-medium text-foreground">Application cache</h3>
              {lastClearedCacheCount !== null && (
                <span className="text-xs font-mono text-muted-foreground">
                  Cleared {lastClearedCacheCount}
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Clears search results, cached pages, and temporary session state.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClearCache}
            disabled={isClearingCache}
            className="px-3 py-1.5 rounded-md text-xs font-medium bg-muted hover:bg-muted/80 text-foreground border border-border transition-colors cursor-pointer disabled:opacity-50 shrink-0 self-start sm:self-center"
          >
            {isClearingCache ? 'Clearing...' : 'Clear cache'}
          </button>
        </div>

        {/* Chat History */}
        <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h3 className="text-sm font-medium text-foreground">Conversation history</h3>
            <p className="text-xs text-muted-foreground">
              Permanently deletes all chats, branches, and folders. API keys and downloaded models
              remain untouched.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowHistoryConfirm(true)}
            disabled={isClearingHistory}
            className="px-3 py-1.5 rounded-md text-xs font-medium text-destructive bg-destructive/10 hover:bg-destructive/20 border border-destructive/25 transition-colors cursor-pointer disabled:opacity-50 shrink-0 self-start sm:self-center"
          >
            {isClearingHistory ? 'Deleting...' : 'Delete history'}
          </button>
        </div>

        {/* Reset Both */}
        <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h3 className="text-sm font-medium text-foreground">Reset workspace data</h3>
            <p className="text-xs text-muted-foreground">
              Clears both application caches and all conversation history in one step.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAllConfirm(true)}
            disabled={isClearingAll}
            className="px-3 py-1.5 rounded-md text-xs font-medium text-destructive bg-destructive/10 hover:bg-destructive/20 border border-destructive/25 transition-colors cursor-pointer disabled:opacity-50 shrink-0 self-start sm:self-center"
          >
            {isClearingAll ? 'Resetting...' : 'Reset all'}
          </button>
        </div>
      </div>

      {/* Confirmation Modal for Chat History */}
      {showHistoryConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-history-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm bg-popover border border-border-strong rounded-xl p-5 shadow-2xl space-y-4">
            <div className="space-y-1">
              <h3 id="clear-history-dialog-title" className="text-sm font-medium text-foreground">
                Delete all chat history?
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Saved conversations, folders, and branch structures will be permanently removed. API
                keys and local model weights stay intact.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowHistoryConfirm(false)}
                className="px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted rounded-md transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearHistory}
                className="px-3.5 py-1.5 text-xs font-medium bg-destructive text-destructive-foreground hover:opacity-90 rounded-md transition-opacity cursor-pointer"
              >
                Delete history
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Reset All */}
      {showAllConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-all-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm bg-popover border border-border-strong rounded-xl p-5 shadow-2xl space-y-4">
            <div className="space-y-1">
              <h3 id="reset-all-dialog-title" className="text-sm font-medium text-foreground">
                Reset workspace data?
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                All caches and chat conversations will be cleared. API keys and local model weights
                will not be removed.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAllConfirm(false)}
                className="px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted rounded-md transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearAll}
                className="px-3.5 py-1.5 text-xs font-medium bg-destructive text-destructive-foreground hover:opacity-90 rounded-md transition-opacity cursor-pointer"
              >
                Reset all
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
