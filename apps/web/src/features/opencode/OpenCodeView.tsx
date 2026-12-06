/**
 * @file src/views/OpenCodeView.tsx
 * @description Dedicated OpenCode CLI page hosting the authentic OpenCode interactive terminal interface.
 * Pixel-perfect ConPTY rendering, zero padding to prevent column wrapping, convertEol: false, and alternate screen buffer.
 * Includes build update detection, pure-Rust native installer, and session lifecycle controls.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import '@xterm/xterm/css/xterm.css';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  Terminal,
  ArrowUpCircle,
  RefreshCw,
  RotateCcw,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';

interface OpenCodeStatus {
  installed: boolean;
  version: string | null;
  binary_path: string | null;
  skills_count: number;
  skills_connected: boolean;
  latest_version?: string | null;
  update_available?: boolean;
  error?: string | null;
}

interface OpenCodeUpdateCheck {
  current_version: string | null;
  latest_version: string;
  update_available: boolean;
  binary_path: string | null;
}

interface OpenCodeUpdateProgress {
  stage: string;
  message: string;
  percent?: number | null;
  version?: string | null;
}

const isTauriEnv = () =>
  typeof window !== 'undefined' && ('__TAURI__' in window || '__TAURI_INTERNALS__' in window);

export const OpenCodeView: React.FC<{ sidebarOpen?: boolean }> = ({ sidebarOpen = true }) => {
  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermInstance = useRef<XTerm | null>(null);
  const fitAddonInstance = useRef<FitAddon | null>(null);
  const currentSessionId = useRef<string>('');
  const resizeTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Version and update state
  const [currentVersion, setCurrentVersion] = useState<string | null>(null);
  const [latestVersion, setLatestVersion] = useState<string | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState<boolean>(false);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState<boolean>(false);
  const [isUpdating, setIsUpdating] = useState<boolean>(false);
  const [updateProgress, setUpdateProgress] = useState<OpenCodeUpdateProgress | null>(null);
  const [sessionActive, setSessionActive] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const activeRef = useRef<boolean>(true);
  const unlistenDataRef = useRef<(() => void) | null>(null);
  const unlistenExitRef = useRef<(() => void) | null>(null);

  // Cleanup active session
  const cleanupCurrentSession = useCallback(() => {
    if (unlistenDataRef.current) {
      unlistenDataRef.current();
      unlistenDataRef.current = null;
    }
    if (unlistenExitRef.current) {
      unlistenExitRef.current();
      unlistenExitRef.current = null;
    }
    if (currentSessionId.current) {
      invoke('pty_close', { id: currentSessionId.current }).catch(() => {});
      currentSessionId.current = '';
    }
    setSessionActive(false);
  }, []);

  // Launch a new PTY session
  const spawnSession = useCallback(async () => {
    if (!xtermInstance.current || !fitAddonInstance.current || !activeRef.current) return;
    cleanupCurrentSession();

    const term = xtermInstance.current;
    const fitAddon = fitAddonInstance.current;

    term.reset();
    try {
      fitAddon.fit();
    } catch {}

    if (!isTauriEnv()) {
      term.writeln('\x1b[1;37mNYX OpenCode CLI\x1b[0m');
      term.writeln(
        '\x1b[90mInteractive local PTY terminal requires the NYX Desktop (Tauri) runtime.\x1b[0m'
      );
      setSessionActive(false);
      return;
    }

    const rows = term.rows > 10 ? term.rows : 32;
    const cols = term.cols > 20 ? term.cols : 120;

    const sessionId = `opencode-${Date.now()}`;
    currentSessionId.current = sessionId;

    unlistenDataRef.current = await listen<string>(`pty-data-${sessionId}`, (event) => {
      if (activeRef.current && term) {
        term.write(event.payload);
      }
    });

    unlistenExitRef.current = await listen(`pty-exit-${sessionId}`, () => {
      if (activeRef.current && term) {
        term.write('\r\n\x1b[90m[OpenCode process exited]\x1b[0m\r\n');
      }
      setSessionActive(false);
    });

    try {
      await invoke('opencode_spawn_session', {
        sessionId,
        cwd: null,
        args: [],
        rows,
        cols,
      });
      if (activeRef.current) {
        setSessionActive(true);
        term.focus();
      }
    } catch (err: any) {
      if (activeRef.current) {
        term.write(`\r\n\x1b[31m[Failed to launch OpenCode]: ${err}\x1b[0m\r\n`);
        setSessionActive(false);
      }
    }
  }, [cleanupCurrentSession]);

  // Check for updates
  const checkForUpdates = useCallback(async (manual = false) => {
    if (!isTauriEnv()) return;
    setIsCheckingUpdate(true);
    setStatusMessage(null);
    try {
      const check = await invoke<OpenCodeUpdateCheck>('opencode_check_update');
      if (check.current_version) {
        setCurrentVersion(check.current_version);
      }
      setLatestVersion(check.latest_version);
      setUpdateAvailable(check.update_available);
      if (manual && !check.update_available) {
        setStatusMessage({
          type: 'success',
          text: `OpenCode is up to date (v${check.latest_version})`,
        });
        setTimeout(() => setStatusMessage(null), 4000);
      }
    } catch (err: any) {
      if (manual) {
        setStatusMessage({ type: 'error', text: `Update check failed: ${err}` });
        setTimeout(() => setStatusMessage(null), 4000);
      }
    } finally {
      setIsCheckingUpdate(false);
    }
  }, []);

  // Perform binary update
  const performUpdate = useCallback(async () => {
    if (isUpdating) return;
    setIsUpdating(true);
    setStatusMessage(null);
    setUpdateProgress({ stage: 'starting', message: 'Starting OpenCode update...' });

    try {
      const updatedStatus = await invoke<OpenCodeStatus>('opencode_perform_update');
      if (updatedStatus.version) {
        setCurrentVersion(updatedStatus.version);
      }
      setUpdateAvailable(false);
      setStatusMessage({
        type: 'success',
        text: `OpenCode updated to v${updatedStatus.version || latestVersion}! Reloading session...`,
      });

      // Give 1.5s for user to read success message, then automatically restart terminal session
      setTimeout(() => {
        setStatusMessage(null);
        spawnSession();
      }, 1500);
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: `Update failed: ${err}` });
    } finally {
      setIsUpdating(false);
      setUpdateProgress(null);
    }
  }, [isUpdating, latestVersion, spawnSession]);

  useEffect(() => {
    activeRef.current = true;
    let unlistenProgress: (() => void) | null = null;

    if (isTauriEnv()) {
      // Listen for progress updates
      listen<OpenCodeUpdateProgress>('opencode-update-progress', (event) => {
        if (activeRef.current) {
          setUpdateProgress(event.payload);
        }
      })
        .then((unlisten) => {
          unlistenProgress = unlisten;
        })
        .catch(() => {});
    }

    // ConPTY emits raw VT/ANSI sequences. convertEol MUST BE false so that
    // vertical cursor positioning in TUI applications does not force line-resets.
    const term = new XTerm({
      cursorBlink: true,
      cursorStyle: 'block',
      fontFamily: "'Cascadia Code', 'Consolas', 'JetBrains Mono', 'Fira Code', monospace",
      fontSize: 14,
      lineHeight: 1.0,
      letterSpacing: 0,
      convertEol: false,
      scrollback: 0,
      theme: {
        background: '#18181b',
        foreground: '#f4f4f5',
        cursor: '#f4f4f5',
        cursorAccent: '#18181b',
        selectionBackground: 'rgba(255, 255, 255, 0.20)',
        black: '#27272a',
        red: '#ef4444',
        green: '#22c55e',
        yellow: '#eab308',
        blue: '#3b82f6',
        magenta: '#a855f7',
        cyan: '#06b6d4',
        white: '#f4f4f5',
        brightBlack: '#71717a',
        brightRed: '#f87171',
        brightGreen: '#4ade80',
        brightYellow: '#fde047',
        brightBlue: '#60a5fa',
        brightMagenta: '#c084fc',
        brightCyan: '#22d3ee',
        brightWhite: '#ffffff',
      },
      allowTransparency: false,
    });

    const fitAddon = new FitAddon();
    const webLinksAddon = new WebLinksAddon();

    term.loadAddon(fitAddon);
    term.loadAddon(webLinksAddon);

    if (terminalRef.current) {
      term.open(terminalRef.current);
    }

    xtermInstance.current = term;
    fitAddonInstance.current = fitAddon;

    const dataDisposable = term.onData((data) => {
      if (currentSessionId.current) {
        invoke('pty_write', {
          id: currentSessionId.current,
          data,
        }).catch(() => {});
      }
    });

    const resizeObserver = new ResizeObserver(() => {
      if (resizeTimeoutRef.current) clearTimeout(resizeTimeoutRef.current);
      resizeTimeoutRef.current = setTimeout(() => {
        if (!terminalRef.current || !activeRef.current) return;
        const width = terminalRef.current.clientWidth;
        const height = terminalRef.current.clientHeight;
        if (width < 100 || height < 100) return;

        try {
          fitAddon.fit();
          if (currentSessionId.current && term.rows >= 10 && term.cols >= 20) {
            invoke('pty_resize', {
              id: currentSessionId.current,
              rows: term.rows,
              cols: term.cols,
            }).catch(() => {});
          }
        } catch {}
      }, 50);
    });

    if (terminalRef.current) {
      resizeObserver.observe(terminalRef.current);
    }

    // Initial setup: check installed status, launch session, check for updates
    const init = async () => {
      // 1. Fetch initial status (only in Tauri runtime)
      if (isTauriEnv()) {
        try {
          const st = await invoke<OpenCodeStatus>('opencode_check_status');
          if (st.version) {
            setCurrentVersion(st.version);
          }
        } catch {}
      }

      // 2. Allow DOM measurement before fitting & spawning
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      await spawnSession();

      // 3. Check for updates in background
      if (isTauriEnv()) {
        checkForUpdates(false);
      }
    };

    init();

    return () => {
      activeRef.current = false;
      if (resizeTimeoutRef.current) clearTimeout(resizeTimeoutRef.current);
      if (unlistenProgress) unlistenProgress();
      dataDisposable.dispose();
      resizeObserver.disconnect();
      cleanupCurrentSession();
      term.dispose();
    };
  }, [checkForUpdates, cleanupCurrentSession, spawnSession]);

  return (
    <div
      className="flex flex-col h-full w-full bg-background overflow-hidden relative select-none"
      onClick={() => xtermInstance.current?.focus()}
    >
      {/* Minimalist Dark Header Toolbar */}
      <div
        className={`h-11 shrink-0 w-full bg-card border-b border-border pr-3 ${
          !sidebarOpen ? 'pl-14' : 'pl-3'
        } flex items-center justify-between text-xs select-none z-10 transition-all duration-200`}
      >
        {/* Left: Terminal metadata & version pill */}
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-2">
            <Terminal size={14} className="text-muted-foreground" />
            <span className="font-semibold text-foreground tracking-tight">OpenCode CLI</span>
          </div>

          {currentVersion && (
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-muted border border-border text-muted-foreground">
              v{currentVersion}
            </span>
          )}

          <div className="flex items-center gap-1.5 pl-1">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                sessionActive ? 'bg-emerald-500 animate-pulse' : 'bg-muted-foreground/50'
              }`}
            />
            <span className="text-[11px] text-muted-foreground font-mono">
              {sessionActive ? 'running' : 'idle'}
            </span>
          </div>
        </div>

        {/* Right: Actions & Update Status */}
        <div className="flex items-center gap-2">
          {/* Status notification banner (toast-style) */}
          {statusMessage && (
            <div
              className={`flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded transition-all ${
                statusMessage.type === 'success'
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                  : 'bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20'
              }`}
            >
              {statusMessage.type === 'success' ? (
                <CheckCircle2 size={12} />
              ) : (
                <AlertCircle size={12} />
              )}
              <span>{statusMessage.text}</span>
            </div>
          )}

          {/* Update Available Highlight & Install Button */}
          {updateAvailable && latestVersion && !isUpdating && (
            <div className="flex items-center gap-2 animate-in fade-in duration-300">
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-amber-700 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded font-mono">
                <Sparkles size={11} className="text-amber-500" />
                Build v{latestVersion} available
              </span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  performUpdate();
                }}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-primary hover:opacity-90 text-primary-foreground font-medium text-[11px] transition-all cursor-pointer shadow-sm active:scale-95"
                title={`Upgrade OpenCode CLI to v${latestVersion}`}
              >
                <ArrowUpCircle size={12} className="stroke-[2.5]" />
                <span>Update Now</span>
              </button>
            </div>
          )}

          {/* Updating In-Progress Indicator */}
          {isUpdating && (
            <div className="flex items-center gap-2 px-2.5 py-1 rounded bg-muted border border-border text-foreground text-[11px]">
              <Loader2 size={12} className="animate-spin text-primary" />
              <span>
                {updateProgress?.message || 'Updating OpenCode...'}
                {updateProgress?.percent ? ` (${updateProgress.percent}%)` : ''}
              </span>
            </div>
          )}

          {/* Refresh / Check for Updates Button */}
          {!updateAvailable && !isUpdating && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                checkForUpdates(true);
              }}
              disabled={isCheckingUpdate}
              className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground border border-transparent hover:border-border transition-colors cursor-pointer disabled:opacity-50"
              title="Check for OpenCode updates"
            >
              <RefreshCw
                size={13}
                className={isCheckingUpdate ? 'animate-spin text-primary' : ''}
              />
            </button>
          )}

          {/* Restart Session Button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              spawnSession();
            }}
            disabled={isUpdating}
            className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground border border-transparent hover:border-border transition-colors cursor-pointer disabled:opacity-50"
            title="Restart OpenCode Terminal Session"
          >
            <RotateCcw size={13} />
          </button>
        </div>
      </div>

      {/* Terminal Viewport */}
      <div
        ref={terminalRef}
        className="w-full flex-1 p-0 m-0 overflow-hidden bg-background"
        style={{ width: '100%' }}
      />
    </div>
  );
};

export default OpenCodeView;
