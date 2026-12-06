/**
 * @file message-list/ErrorCard.tsx
 * @description Error display card with retry button and collapsible diagnostics.
 */

import React, { useState } from 'react';
import {
  CopyIcon as Copy,
  CheckIcon as Check,
  TerminalIcon as Terminal,
  ChevronDownIcon as ChevronDown,
} from '@animateicons/react/lucide';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { toast } from '@src/shared/components/ui/sonner';

export const ErrorCard: React.FC<{
  message: string;
  isHighDemand: boolean;
  onRetry?: () => void;
}> = ({ message, isHighDemand, onRetry }) => {
  const [showLogs, setShowLogs] = useState(false);
  const [copied, setCopied] = useState(false);

  const copyDiagnostics = () => {
    navigator.clipboard.writeText(message);
    setCopied(true);
    toast.success('Diagnostics copied to clipboard');
    setTimeout(() => setCopied(false), 2000);
  };

  const bgClass = isHighDemand
    ? 'border-orange-500/30 bg-orange-500/[0.06] text-orange-950 dark:text-orange-200'
    : 'border-red-500/30 bg-red-500/[0.06] text-red-950 dark:text-red-200';

  const badgeClass = isHighDemand
    ? 'bg-orange-500/15 text-orange-800 dark:text-orange-300 border-orange-500/30'
    : 'bg-red-500/15 text-red-800 dark:text-red-300 border-red-500/30';

  const iconClass = isHighDemand ? 'text-orange-400 animate-pulse' : 'text-red-400';
  const title = isHighDemand ? 'High Server Load Detected' : 'Execution Engine Alert';

  return (
    <div
      className={`my-3 rounded-xl border p-4 shadow-sm backdrop-blur-md transition-all duration-300 ${bgClass}`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`p-2 rounded-lg bg-background/50 border border-border/10 shrink-0 ${iconClass}`}
        >
          <AlertTriangle className="w-4 h-4 animate-pulse" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h4 className="font-semibold text-[13px] tracking-tight">{title}</h4>
            <span
              className={`text-[9px] font-mono tracking-wider uppercase px-2 py-0.5 rounded border ${badgeClass}`}
            >
              {isHighDemand ? '429 Limit' : 'Inference Error'}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground leading-relaxed whitespace-pre-wrap break-words max-w-full font-sans">
            {isHighDemand
              ? 'The inference server is currently experiencing extremely high volume. Your request has been queued but rate-limited.'
              : 'An unexpected error occurred during execution. This could be due to a backend crash or configuration misalignment.'}
          </p>
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-border/10 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {onRetry && (
            <button
              onClick={onRetry}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-foreground/10 hover:bg-foreground/15 text-foreground transition-all cursor-pointer shadow-sm active:scale-95 group"
            >
              <RefreshCw className="w-3.5 h-3.5 transition-transform duration-500 group-hover:rotate-180" />
              <span>Retry Request</span>
            </button>
          )}
          <span className="text-[10px] text-muted-foreground/60 select-none">
            Or select another model in the menu to retry
          </span>
        </div>

        <button
          onClick={() => setShowLogs(!showLogs)}
          className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer select-none"
        >
          <Terminal className="w-3.5 h-3.5 text-muted-foreground" />
          <span>{showLogs ? 'Hide Diagnostics' : 'Inspect Diagnostics'}</span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-200 ${showLogs ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      {showLogs && (
        <div className="mt-3 pt-3 border-t border-border/10">
          <div className="flex items-center justify-between gap-2 mb-1.5 select-none">
            <span className="text-[10px] font-mono text-muted-foreground/50">Raw Engine Trace</span>
            <button
              onClick={copyDiagnostics}
              className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              {copied ? (
                <Check className="w-3 h-3 text-emerald-400" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              <span>{copied ? 'Copied' : 'Copy Log'}</span>
            </button>
          </div>
          <pre className="p-3 rounded-lg bg-zinc-950/80 text-[11px] font-mono text-zinc-300 overflow-x-auto border border-border/20 max-h-48 leading-relaxed scrollbar-thin">
            {message}
          </pre>
        </div>
      )}
    </div>
  );
};
ErrorCard.displayName = 'ErrorCard';
