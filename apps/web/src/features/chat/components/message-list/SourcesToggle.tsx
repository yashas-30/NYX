/**
 * @file message-list/SourcesToggle.tsx
 * @description Expandable accordion showing external web sources used for grounding.
 */

import React, { useState, memo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronDownIcon as ChevronDown,
  ChevronRightIcon as ChevronRight,
} from '@animateicons/react/lucide';

export const SourcesToggle: React.FC<{
  citations: Array<{ id: string; index: number; title: string; url: string; snippet: string }>;
}> = memo(({ citations }) => {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="mt-3">
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[10px] text-muted-foreground hover:text-primary hover:bg-muted/40 transition-all cursor-pointer font-medium tracking-normal"
      >
        {expanded ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
        <span>
          {citations.length} source{citations.length !== 1 ? 's' : ''}
        </span>
      </button>
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="mt-1.5 flex flex-col gap-1.5">
              {citations.map((cite) => (
                <a
                  key={cite.id}
                  href={cite.url || '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col gap-0.5 px-3 py-2 rounded-md bg-muted/20 border border-border/50 hover:bg-muted/40 transition-colors text-left text-[12px]"
                >
                  <span className="font-medium text-foreground/90 truncate">
                    {cite.title || cite.url}
                  </span>
                  {cite.snippet && (
                    <span className="text-muted-foreground line-clamp-2">{cite.snippet}</span>
                  )}
                </a>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});
SourcesToggle.displayName = 'SourcesToggle';
