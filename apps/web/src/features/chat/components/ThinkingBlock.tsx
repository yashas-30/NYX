import React, { useState, useMemo, useRef, useEffect, memo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkBreaks from 'remark-breaks';
import rehypeKatex from 'rehype-katex';
import { ThinkingOrb } from 'thinking-orbs';
import { useSmoothTypewriter } from '../hooks/useSmoothTypewriter';

const THINKING_REMARK_PLUGINS = [remarkGfm, remarkMath, remarkBreaks];
const THINKING_REHYPE_PLUGINS = [rehypeKatex];
const THINKING_MARKDOWN_COMPONENTS = {
  pre({ children }: any) {
    return (
      <div className="my-2 rounded-xl bg-muted/50 border border-border overflow-hidden">
        <pre className="p-3 overflow-x-auto no-scrollbar text-[12px] text-foreground font-mono">
          {children}
        </pre>
      </div>
    );
  },
  code({ inline, className, children, ...props }: any) {
    if (!inline) {
      return (
        <code className={className} {...props}>
          {children}
        </code>
      );
    }
    return (
      <code
        className="px-1.5 py-0.5 rounded bg-muted/70 border border-border text-foreground font-mono text-[12px]"
        {...props}
      >
        {children}
      </code>
    );
  },
};

interface ThinkingBlockProps {
  content: string;
  responseContent?: string;
  isComplete?: boolean;
  isStarting?: boolean;
  startedAt?: number;
  thinkingTimeMs?: number;
}

export const ThinkingBlock: React.FC<ThinkingBlockProps> = memo(
  ({
    content,
    responseContent,
    isComplete = true,
    isStarting = false,
    startedAt,
    thinkingTimeMs,
  }) => {
    // Automatically open thinking block when active, and auto-close when reasoning completes
    const [isExpanded, setIsExpanded] = useState(!isComplete);
    const prevIsComplete = useRef(isComplete);
    const hasAutoClosedRef = useRef(isComplete);

    useEffect(() => {
      const isReasoningDone = isComplete || Boolean(responseContent?.trim());

      if (isReasoningDone) {
        if (!hasAutoClosedRef.current) {
          hasAutoClosedRef.current = true;
          setIsExpanded(false);
        }
      } else {
        hasAutoClosedRef.current = false;
        setIsExpanded(true);
      }
      prevIsComplete.current = isComplete;
    }, [isComplete, responseContent]);

    const cleanReasoning = useMemo(() => {
      if (!content) return '';
      const stripped = content
        .replace(/<\|channel\|?>thought\s*/gi, '')
        .replace(/<channel\|?>|<\|channel\|?>/gi, '')
        .replace(/<\/?(?:think|thought|thinking)>/gi, '')
        .trim();
      return stripped || content.trim();
    }, [content]);

    // Smooth typewriter for reasoning streaming
    const smoothReasoning = useSmoothTypewriter(cleanReasoning, !isComplete);

    const [internalStartedAt] = useState(() => startedAt || Date.now());
    const [elapsedMs, setElapsedMs] = useState(0);

    useEffect(() => {
      if (isComplete) return;
      const interval = setInterval(() => {
        setElapsedMs(Date.now() - internalStartedAt);
      }, 100);
      return () => clearInterval(interval);
    }, [isComplete, internalStartedAt]);

    const scrollRef = useRef<HTMLDivElement>(null);
    const userScrolledUp = useRef(false);

    const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
      const el = e.currentTarget;
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      userScrolledUp.current = distanceFromBottom > 30;
    };

    // Reset scroll lock when new stream starts
    useEffect(() => {
      if (!isComplete) {
        userScrolledUp.current = false;
      }
    }, [isComplete]);

    // Autoscroll to bottom as new reasoning chunks stream in
    useEffect(() => {
      if (!isExpanded) return;
      if (!userScrolledUp.current) {
        const scrollEl = scrollRef.current;
        if (scrollEl) {
          requestAnimationFrame(() => {
            scrollEl.scrollTop = scrollEl.scrollHeight;
          });
        }
      }
    }, [smoothReasoning, isExpanded]);

    if (!cleanReasoning && !isStarting) return null;

    const totalDurationMs =
      thinkingTimeMs || elapsedMs || (isComplete ? 0 : Date.now() - internalStartedAt);
    const totalSecs = totalDurationMs / 1000;
    const timeFormatted =
      totalSecs >= 60
        ? `${Math.floor(totalSecs / 60)}m ${(totalSecs % 60).toFixed(1)}s`
        : totalSecs > 0
          ? `${totalSecs.toFixed(1)}s`
          : '';

    return (
      <div className="my-2.5 flex flex-col w-full group">
        {/* Thinking capsule pill */}
        <button
          type="button"
          onClick={() => setIsExpanded((v) => !v)}
          className="w-fit flex items-center gap-2.5 px-4 py-2 rounded-full text-left cursor-pointer bg-card hover:bg-muted/60 transition-colors border border-border outline-none select-none shadow-sm font-sans"
        >
          <ThinkingOrb
            state={!isComplete ? 'working' : 'breathing'}
            size={20}
            theme="dark"
            className="shrink-0 scale-125 pointer-events-none"
          />

          <span className="text-[14px] font-normal font-sans text-foreground tracking-tight pointer-events-none">
            {!isComplete
              ? 'Thinking....'
              : timeFormatted
                ? `Thought for ${timeFormatted}`
                : 'Thought'}
          </span>

          {/* Chevron > rotated when expanded with reasoning content */}
          <span
            className="text-[14px] font-normal text-muted-foreground select-none ml-0.5 transition-transform duration-150 inline-block pointer-events-none font-sans"
            style={{
              transform: isExpanded ? 'rotate(90deg)' : 'none',
            }}
          >
            &gt;
          </span>
        </button>

        {/* Expandable reasoning container with invisible scrollbar & autoscroll */}
        <AnimatePresence>
          {isExpanded && (
            <motion.div
              key="reasoning-body"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="overflow-hidden w-full mt-2 font-sans"
            >
              <div className="rounded-xl border border-border bg-card p-4 shadow-sm font-sans">
                <div
                  ref={scrollRef}
                  onScroll={handleScroll}
                  className="max-h-[440px] overflow-y-auto no-scrollbar text-[13px] font-sans text-foreground/90 leading-relaxed space-y-2 select-text"
                >
                  {smoothReasoning ? (
                    <ReactMarkdown
                      remarkPlugins={THINKING_REMARK_PLUGINS}
                      rehypePlugins={THINKING_REHYPE_PLUGINS}
                      components={THINKING_MARKDOWN_COMPONENTS}
                    >
                      {smoothReasoning}
                    </ReactMarkdown>
                  ) : !isComplete ? (
                    isStarting ? (
                      <div className="text-zinc-500 italic text-xs animate-pulse">
                        Formulating reasoning…
                      </div>
                    ) : null
                  ) : (
                    <div className="text-zinc-500 italic text-xs">
                      Thinking process completed with no raw text output.
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }
);

ThinkingBlock.displayName = 'ThinkingBlock';
