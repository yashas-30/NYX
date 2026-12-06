/**
 * @file message-list/EmptyState.tsx
 * @description Minimalist empty chat state with restrained typography and optional prompt rows.
 */

import React, { memo } from 'react';

export const EmptyState: React.FC<{
  suggestedPrompts?: string[];
  onSuggestedPromptClick?: (prompt: string) => void;
}> = memo(({ suggestedPrompts, onSuggestedPromptClick }) => {
  const chips = (suggestedPrompts || []).slice(0, 4);

  return (
    <div className="flex flex-col items-center justify-center min-h-[62vh] text-center px-6 gap-6">
      <div className="space-y-1.5">
        <h1
          className="text-xl font-medium tracking-tight text-foreground"
          style={{ textWrap: 'balance' }}
        >
          NYX
        </h1>
        <p className="text-xs text-muted-foreground">
          Start a conversation below
        </p>
      </div>

      {chips.length > 0 && (
        <div className="w-full max-w-md rounded-xl border border-border bg-card divide-y divide-border overflow-hidden text-left">
          {chips.map((p, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => onSuggestedPromptClick?.(p)}
              className="w-full px-3.5 py-2.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors cursor-pointer flex items-center justify-between gap-3"
            >
              <span className="truncate">{p}</span>
              <span className="text-muted-foreground/60 shrink-0 text-[11px] font-mono">
                Enter
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
});
EmptyState.displayName = 'EmptyState';
