import React, { useState } from 'react';
import {
  CheckIcon as Check,
  TerminalIcon as Terminal,
  ChevronDownIcon as ChevronDown,
} from '@animateicons/react/lucide';
import { CopyIcon as Copy } from '@animateicons/react/lucide';
import { RefreshCw, AlertTriangle } from 'lucide-react';
import { toast } from '@src/shared/components/ui/sonner';

interface ErrorRendererProps {
  content: string;
  onRetry?: () => void;
}

export function classifyErrorMessage(content?: string): {
  isDailyQuota: boolean;
  isRateLimit: boolean;
  isModelNotFound: boolean;
} {
  if (!content) {
    return { isDailyQuota: false, isRateLimit: false, isModelNotFound: false };
  }
  const lower = content.toLowerCase();

  const isModelNotFound = !!(
    /Request failed \(40[04]\)/i.test(content) ||
    lower.includes('not found') ||
    lower.includes('does not exist') ||
    lower.includes('no longer available')
  );

  // Short-term rate limits or retry cooldowns (seconds/minutes) are rate limits, NOT permanent daily quotas
  const hasRateLimitIndicator =
    /retry in \d+/i.test(content) ||
    /retry after \d+/i.test(content) ||
    /try again in \d+/i.test(content) ||
    content.includes('[UNAVAILABLE]') ||
    lower.includes('high demand') ||
    lower.includes('rate limit') ||
    lower.includes('rate_limit') ||
    lower.includes('too many request') ||
    /\b429\b/.test(content) ||
    /Request failed \(429\)/i.test(content) ||
    lower.includes('free_tier_requests');

  const isDailyQuota =
    !isModelNotFound &&
    !hasRateLimitIndicator &&
    !!(
      lower.includes('daily quota') ||
      lower.includes('daily limit') ||
      lower.includes('generaterequestsperday') ||
      lower.includes('credit balance is too low') ||
      lower.includes('credits exhausted') ||
      lower.includes('out of credits') ||
      lower.includes('insufficient_quota') ||
      lower.includes('insufficient credit') ||
      lower.includes('requires more credits') ||
      lower.includes('openrouter_credits') ||
      /Request failed \(402\)/i.test(content) ||
      (lower.includes('resource_exhausted') && lower.includes('per day')) ||
      (lower.includes('quota exceeded') && !lower.includes('retry')) ||
      (lower.includes('exceeded your current quota') && !lower.includes('retry'))
    );

  const isRateLimit =
    !isModelNotFound &&
    !isDailyQuota &&
    (hasRateLimitIndicator ||
      lower.includes('resource_exhausted') ||
      lower.includes('quota exceeded') ||
      lower.includes('quota metric'));

  return { isDailyQuota, isRateLimit, isModelNotFound };
}

/**
 * Renders the styled error card for assistant messages with status === 'error'.
 * Extracted from the IIFE at ~L1241 in ChatMessageList. Handles daily quota exceeded,
 * high-demand/rate-limit (429), and generic execution errors with distinct visual treatment.
 */
export const ErrorRenderer: React.FC<ErrorRendererProps> = ({ content, onRetry }) => {
  const [showLogs, setShowLogs] = useState(false);
  const [copied, setCopied] = useState(false);

  const { isDailyQuota, isRateLimit, isModelNotFound } = classifyErrorMessage(content);

  const cleanErrorMessage = content.startsWith('Error: Error:') ? content.substring(7) : content;
  const errorMessage =
    cleanErrorMessage ||
    'Error: Generation failed. Please check your model settings or connection.';

  const copyDiagnostics = () => {
    navigator.clipboard.writeText(errorMessage);
    setCopied(true);
    toast.success('Diagnostics copied to clipboard');
    setTimeout(() => setCopied(false), 2000);
  };

  const retryMatch = content ? content.match(/retry (?:in|after) ([\d.]+\s*s(?:econds?)?)/i) : null;
  const cooldownStr = retryMatch ? ` Please retry in ${retryMatch[1]}.` : '';

  const bgClass = isDailyQuota
    ? 'border-amber-500/25 bg-amber-500/[0.04] shadow-amber-950/10 text-amber-200'
    : isRateLimit
      ? 'border-orange-500/20 bg-orange-500/[0.03] shadow-orange-950/5 text-orange-200'
      : isModelNotFound
        ? 'border-zinc-500/20 bg-zinc-500/[0.03] shadow-zinc-950/5 text-zinc-200'
        : 'border-red-500/20 bg-red-500/[0.03] shadow-red-950/5 text-red-200';

  const badgeClass = isDailyQuota
    ? 'bg-amber-500/10 text-amber-300 border-amber-500/25'
    : isRateLimit
      ? 'bg-orange-500/10 text-orange-300 border-orange-500/20'
      : isModelNotFound
        ? 'bg-zinc-500/10 text-zinc-300 border-zinc-500/20'
        : 'bg-red-500/10 text-red-300 border-red-500/20';

  const lower = (content || '').toLowerCase();
  const isInsufficientCredits =
    lower.includes('insufficient credit') ||
    lower.includes('requires more credits') ||
    lower.includes('openrouter_credits') ||
    lower.includes('credit balance is too low') ||
    lower.includes('out of credits') ||
    lower.includes('credits exhausted') ||
    /Request failed \(402\)/i.test(content || '');

  const iconClass = isDailyQuota
    ? 'text-amber-400'
    : isRateLimit
      ? 'text-orange-400 animate-pulse'
      : isModelNotFound
        ? 'text-zinc-400'
        : 'text-red-400';

  const title = isInsufficientCredits
    ? 'Insufficient Account Credits'
    : isDailyQuota
      ? 'Daily Quota Exceeded'
      : isRateLimit
        ? 'Rate Limit Exceeded'
        : isModelNotFound
          ? 'Model Not Available'
          : 'Execution Engine Alert';

  const badgeText = isInsufficientCredits
    ? 'Credits Depleted (402)'
    : isDailyQuota
      ? 'Quota Exceeded'
      : isRateLimit
        ? 'Too Many Requests (429)'
        : isModelNotFound
          ? '404 Not Found'
          : 'Inference Error';

  const description = isInsufficientCredits
    ? 'Your provider account has insufficient credits for this request. Please add credits at your provider billing portal (e.g. openrouter.ai/settings/credits) or switch to a free model (such as OpenRouter Free (:free) or local offline GGUF).'
    : isDailyQuota
      ? 'Daily quota exceeded. Please change the provider or switch to an offline local model to continue generating responses without interruption.'
      : isRateLimit
        ? `Too many requests have been sent in a short period. Rate limit exceeded.${cooldownStr} Please wait a moment, or switch to an alternate model.`
        : isModelNotFound
          ? 'The selected model ID was not found on the API. It may have been deprecated or renamed. Open the model selector and choose an active model (such as Gemini 2.5 Flash or Gemini 3.6 Flash).'
          : 'An unexpected error occurred during execution. Check your API key and network connection, then retry.';

  const guidanceText = isInsufficientCredits
    ? 'Add credits at openrouter.ai/settings/credits or select an OpenRouter Free (:free) model'
    : isDailyQuota
      ? 'Switch provider or choose a local GGUF model to continue'
      : isRateLimit
        ? retryMatch
          ? `Cooldown: ${retryMatch[1]} — wait or switch model`
          : 'Wait a moment or switch to an alternate model'
        : 'Or select another model in the menu to retry';

  return (
    <div
      className={`my-3 rounded-xl border p-4 shadow-sm backdrop-blur-md transition-all duration-300 ${bgClass}`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`p-2 rounded-lg bg-background/50 border border-border/10 shrink-0 ${iconClass}`}
        >
          <AlertTriangle className="w-5 h-5 animate-pulse" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h4 className="font-semibold text-[13px] tracking-tight">{title}</h4>
            <span
              className={`text-[9px] font-mono tracking-wider uppercase px-2 py-0.5 rounded border ${badgeClass}`}
            >
              {badgeText}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground leading-relaxed whitespace-pre-wrap break-words max-w-full font-sans">
            {description}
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
              <RefreshCw className="w-4 h-4 transition-transform duration-500 group-hover:rotate-180" />
              <span>Retry Request</span>
            </button>
          )}
          <span className="text-[10px] text-muted-foreground/60 select-none">
            {guidanceText}
          </span>
        </div>

        <button
          onClick={() => setShowLogs(!showLogs)}
          className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer select-none"
        >
          <Terminal className="w-4 h-4 text-muted-foreground" />
          <span>{showLogs ? 'Hide Diagnostics' : 'Inspect Diagnostics'}</span>
          <ChevronDown
            className={`w-4 h-4 transition-transform duration-200 ${showLogs ? 'rotate-180' : ''}`}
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
            {errorMessage}
          </pre>
        </div>
      )}
    </div>
  );
};
ErrorRenderer.displayName = 'ErrorRenderer';
