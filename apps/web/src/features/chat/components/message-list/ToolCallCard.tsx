import React, { memo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ThinkingOrb, type OrbState } from 'thinking-orbs';
import { ExternalLink, Globe, Layers, AlertTriangle } from 'lucide-react';
import { ToolCall } from '@nyx/shared';

export const formatToolAction = (
  rawName: any,
  argsInput: any,
  status: string
): { label: string; orbState: OrbState } => {
  const name = typeof rawName === 'string' ? rawName : rawName ? String(rawName) : 'tool';
  const isDone = status === 'completed' || status === 'success';
  const isRetrying = status === 'retrying';
  const isError = status === 'error';

  if (isError) {
    return { label: 'Failed', orbState: 'working' };
  }
  if (isRetrying) {
    return { label: 'Retrying....', orbState: 'working' };
  }

  switch (name) {
    case 'deep_research': {
      let stepText = '';
      if (typeof argsInput === 'string') {
        try {
          const parsed = JSON.parse(argsInput);
          stepText = parsed.currentStep || '';
        } catch {
          stepText = '';
        }
      } else if (argsInput?.currentStep) {
        stepText = argsInput.currentStep;
      }
      return {
        label: isDone ? 'Deep research complete' : stepText || 'Deep researching in background…',
        orbState: 'searching',
      };
    }
    case 'searchWeb':
    case 'web_search':
    case 'search_web':
    case 'google_search':
    case 'duckduckgo_search':
    case 'webSearch':
    case 'search':
    case 'fetch_page_content':
    case 'read_url_content':
      return {
        label: isDone ? 'Search completed' : 'Searching....',
        orbState: 'searching',
      };
    case 'diagram_design':
    case 'create_diagram':
    case 'diagram':
      return {
        label: isDone ? 'Diagram generated' : 'Designing diagram....',
        orbState: 'working',
      };
    case 'create_presentation':
    case 'generate_presentation':
    case 'slidev_presentation':
    case 'create_slides':
    case 'presentation':
      return {
        label: isDone ? 'Presentation generated' : 'Creating presentation....',
        orbState: 'working',
      };
    default: {
      const formattedName = name
        .replace(/([A-Z])/g, ' $1')
        .replace(/_/g, ' ')
        .trim();
      return {
        label: isDone ? `Used ${formattedName.toLowerCase()}` : 'Working....',
        orbState: 'working',
      };
    }
  }
};

export const ToolCallCard: React.FC<{
  tool: ToolCall;
  status: 'pending' | 'running' | 'completed' | 'success' | 'error' | 'retrying';
}> = memo(({ tool, status }) => {
  const [expanded, setExpanded] = useState(false);
  const isError = status === 'error';

  const toolName = tool?.function?.name || (tool as any)?.name || (tool as any)?.tool || 'tool';
  const rawArgs =
    tool?.function?.arguments || (tool as any)?.args || (tool as any)?.arguments || '{}';
  const { label: actionText, orbState } = formatToolAction(toolName, rawArgs, status);

  let formattedArgs = rawArgs;
  if (typeof rawArgs === 'string') {
    try {
      formattedArgs = JSON.stringify(JSON.parse(rawArgs || '{}'), null, 2);
    } catch {
      formattedArgs = rawArgs;
    }
  } else if (typeof rawArgs === 'object' && rawArgs !== null) {
    formattedArgs = JSON.stringify(rawArgs, null, 2);
  }

  return (
    <div className="my-1.5 flex flex-col w-full group">
      {/* Capsule pill matching the attached playground design */}
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="w-fit flex items-center gap-2.5 px-4 py-2 rounded-full text-left cursor-pointer bg-card hover:bg-muted/60 transition-colors border border-border outline-none select-none shadow-sm"
      >
        <ThinkingOrb state={orbState} size={20} theme="dark" className="shrink-0 scale-125" />

        <span
          className={`text-[14px] font-normal tracking-tight ${
            isError ? 'text-red-500' : 'text-foreground'
          }`}
        >
          {actionText}
        </span>
      </button>

      {/* Expandable tool payload drawer */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden w-full mt-2"
          >
            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm text-xs font-mono space-y-3">
              <div>
                <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1.5 font-semibold">
                  Parameters ({toolName})
                </div>
                <pre className="p-3 rounded-xl bg-muted/50 border border-border text-foreground overflow-x-auto no-scrollbar max-h-[220px]">
                  {formattedArgs}
                </pre>
              </div>

              {toolName === 'deep_research' &&
                (() => {
                  let researchData: any = null;
                  try {
                    researchData =
                      typeof tool.result === 'string' ? JSON.parse(tool.result) : tool.result;
                  } catch {}

                  if (researchData && (researchData.tier1Queries || researchData.citations)) {
                    return (
                      <div className="space-y-3 pt-1 border-t border-border">
                        {researchData.summary && (
                          <div className="text-zinc-300 text-xs font-sans">
                            {researchData.summary}
                          </div>
                        )}

                        {researchData.stats && (
                          <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-400 font-mono">
                            <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10">
                              {researchData.stats.scannedCount} sources scanned
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10">
                              {researchData.stats.scrapedCount} deeply scraped
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10">
                              {Math.round(researchData.stats.characterCount / 1000)}k chars evidence
                            </span>
                          </div>
                        )}

                        {researchData.discrepancies && researchData.discrepancies.length > 0 && (
                          <div>
                            <div className="text-[10px] text-amber-400 uppercase tracking-wider mb-1 font-semibold flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3 text-amber-400" />
                              <span>Contradictions & Discrepancies Analyzed</span>
                            </div>
                            <div className="flex flex-col gap-1">
                              {researchData.discrepancies.map((d: string, i: number) => (
                                <div
                                  key={i}
                                  className="px-2.5 py-1 rounded-lg bg-amber-950/20 border border-amber-500/20 text-amber-300 text-[11px] font-sans"
                                >
                                  {d}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {researchData.tier1Queries && researchData.tier1Queries.length > 0 && (
                          <div>
                            <div className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1 font-semibold flex items-center gap-1">
                              <Layers className="w-3 h-3 text-purple-400" />
                              <span>Tier 1 Decomposed Vectors</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {researchData.tier1Queries.map((q: string, i: number) => (
                                <span
                                  key={i}
                                  className="px-2 py-0.5 rounded-full bg-purple-950/30 border border-purple-500/20 text-purple-300 text-[11px] font-sans"
                                >
                                  {q}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {researchData.tier2Queries && researchData.tier2Queries.length > 0 && (
                          <div>
                            <div className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1 font-semibold flex items-center gap-1">
                              <Layers className="w-3 h-3 text-emerald-400" />
                              <span>Tier 2 Gap Drilldown</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {researchData.tier2Queries.map((q: string, i: number) => (
                                <span
                                  key={i}
                                  className="px-2 py-0.5 rounded-full bg-emerald-950/30 border border-emerald-500/20 text-emerald-300 text-[11px] font-sans"
                                >
                                  {q}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {researchData.citations && researchData.citations.length > 0 && (
                          <div>
                            <div className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1 font-semibold flex items-center gap-1">
                              <Globe className="w-3 h-3 text-blue-400" />
                              <span>Verified Sources ({researchData.citations.length})</span>
                            </div>
                            <div className="flex flex-col gap-1 max-h-[160px] overflow-y-auto no-scrollbar">
                              {researchData.citations.map((url: string, i: number) => {
                                let domain = '';
                                try {
                                  domain = new URL(url).hostname;
                                } catch {
                                  domain = url;
                                }
                                return (
                                  <a
                                    key={i}
                                    href={url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-300 font-sans transition-colors cursor-pointer"
                                  >
                                    <div className="flex items-center gap-1.5 truncate">
                                      <span className="text-[10px] text-zinc-500 font-mono">
                                        [{i + 1}]
                                      </span>
                                      <span className="truncate">{domain}</span>
                                    </div>
                                    <ExternalLink className="w-3 h-3 text-zinc-500 shrink-0 ml-1" />
                                  </a>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  }
                  return null;
                })()}

              {toolName !== 'deep_research' && tool.result && (
                <div>
                  <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1.5 font-semibold">
                    Result
                  </div>
                  <pre className="p-3 rounded-xl bg-muted/50 border border-border text-foreground overflow-x-auto no-scrollbar max-h-[260px]">
                    {tool.result}
                  </pre>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});

ToolCallCard.displayName = 'ToolCallCard';
