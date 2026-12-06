// fallow-ignore-file code-duplication
/**
 * @file src/features/chat/components/ChatMessageList.tsx
 * @description Production-grade message list with reasoning display,
 *   tool visualization, branching, and Claude/Kimi-parity UX.
 */

import React, { useRef, useEffect, useState, useCallback, useMemo, memo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowDown } from 'lucide-react';
import { ChatMessage } from '@src/infrastructure/types';
import { useAppStore } from '@src/stores/useAppStore';
import { Citation } from './CitationCard';
import { ImageLightbox } from './ImageLightbox';
import { MessageBubble } from './MessageBubble';
import type {
  VisualAttachment,
  VisualAttachment as StreamingArtifact,
} from './MessageBubble/ArtifactRenderer';

import {
  EmptyState,
  ToolCallCard,
  formatToolAction,
  InlineSourceAvatar,
  ImageAttachment,
  FileAttachment,
  StreamingCursor,
  deduplicateMarkdownMedia,
  distributeMediaIntoMarkdown,
  MemoizedMarkdownBlock,
  PreBlockContext,
  MarkdownContent,
  MessageActions,
  formatRelativeTime,
  FeedbackButtons,
  SourcesToggle,
  ErrorCard,
  extractArtifactTitle,
  replaceCodeBlockInContent,
} from './message-list';

// ---------------------------------------------------------------------------
// Re-exports for consumers and backwards compatibility
// ---------------------------------------------------------------------------

export type { Citation, VisualAttachment, StreamingArtifact };
export {
  EmptyState,
  ToolCallCard,
  formatToolAction,
  InlineSourceAvatar,
  ImageAttachment,
  FileAttachment,
  StreamingCursor,
  deduplicateMarkdownMedia,
  distributeMediaIntoMarkdown,
  MemoizedMarkdownBlock,
  PreBlockContext,
  MarkdownContent,
  MessageActions,
  formatRelativeTime,
  FeedbackButtons,
  SourcesToggle,
  ErrorCard,
  extractArtifactTitle,
  replaceCodeBlockInContent,
};

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ChatMessageListProps {
  history: ChatMessage[];
  activeStreamMessage?: ChatMessage | null;
  isLoading: boolean;
  onCopy: (text: string, id: string) => void;
  copiedId: string | null;
  suggestedPrompts?: string[];
  onSuggestedPromptClick?: (prompt: string) => void;
  submitReward?: (id: string, reward: number) => void;
  onEditMessage?: (index: number, newContent: string) => void;
  onSubmitPrompt?: (prompt: string) => void;
  onRegenerate?: (index: number) => void;
  onBranchFromMessage?: (index: number) => void;
  onBranchChange?: (index: number, branchOffset: number) => void;

  activeModel?: string;
  /** Typed via StreamingArtifact */
  onArtifactClick?: (artifact: StreamingArtifact) => void;
  onOpenCodePanel?: (codeBlock: any) => void;
  approveTool?: (index: number, approvalId: string) => void;
  rejectTool?: (index: number, approvalId: string) => void;
  onPinToggle?: (index: number) => void;
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------

export const ChatMessageList: React.FC<ChatMessageListProps> = memo(
  ({
    history,
    activeStreamMessage,
    isLoading,
    onCopy,
    copiedId,
    suggestedPrompts,
    onSuggestedPromptClick,
    submitReward,
    onEditMessage,
    onSubmitPrompt,
    onRegenerate,
    onBranchFromMessage,
    activeModel,
    onArtifactClick,
    onOpenCodePanel,
    onBranchChange,
    approveTool,
    rejectTool,
    onPinToggle,
  }) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const [autoScroll, setAutoScroll] = useState(true);
    const [showJumpToBottom, setShowJumpToBottom] = useState(false);
    const autoScrollRef = useRef(autoScroll);
    autoScrollRef.current = autoScroll;
    const showJumpToBottomRef = useRef(showJumpToBottom);
    showJumpToBottomRef.current = showJumpToBottom;
    const scrollContainerRef = useRef<HTMLDivElement>(null);

    // Lightbox viewer state for inspect / zoom / pan
    const [lightbox, setLightbox] = useState<{
      isOpen: boolean;
      imageUrl: string;
      prompt: string;
      engine?: string;
    }>({
      isOpen: false,
      imageUrl: '',
      prompt: '',
      engine: undefined,
    });

    const handleOpenLightbox = useCallback(
      (imageUrl?: string, prompt?: string, engine?: string) => {
        if (imageUrl) {
          setLightbox({ isOpen: true, imageUrl, prompt: prompt || '', engine });
        }
      },
      []
    );

    const handleCloseLightbox = useCallback(() => {
      setLightbox((prev) => ({ ...prev, isOpen: false }));
    }, []);

    // Build the display list: history + active stream message (if any), omitting raw internal tool feedback
    const allMessages = useMemo(() => {
      const raw = activeStreamMessage ? [...history, activeStreamMessage] : history;
      return raw.filter((msg) => {
        if (
          msg.role === 'user' &&
          typeof msg.content === 'string' &&
          (msg.content.startsWith('[TOOL_RESULT for') ||
            msg.content.startsWith('[TOOL_ERROR for') ||
            msg.content.startsWith('[AVAILABLE TOOLS]'))
        ) {
          return false;
        }
        return true;
      });
    }, [history, activeStreamMessage]);

    const bottomRef = useRef<HTMLDivElement>(null);

    const scrollToBottom = useCallback((smooth = false) => {
      if (smooth) {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      } else if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
      }
    }, []);

    const userScrolledUpRef = useRef(false);
    const isUserInteractingRef = useRef(false);

    // Reset autoScroll state when new generation or streaming begins
    const prevStreamingRef = useRef<boolean>(false);
    useEffect(() => {
      const isNowStreaming = !!activeStreamMessage || isLoading;
      if (isNowStreaming && !prevStreamingRef.current) {
        userScrolledUpRef.current = false;
        setAutoScroll(true);
        setShowJumpToBottom(false);
      }
      prevStreamingRef.current = isNowStreaming;
    }, [activeStreamMessage, isLoading]);

    const jumpToBottom = useCallback(() => {
      userScrolledUpRef.current = false;
      scrollToBottom(true);
      setAutoScroll(true);
      setShowJumpToBottom(false);
    }, [scrollToBottom]);

    const handleWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
      if (e.deltaY < -2) {
        userScrolledUpRef.current = true;
        setAutoScroll(false);
        setShowJumpToBottom(true);
      } else if (e.deltaY > 2 && scrollContainerRef.current) {
        const { scrollHeight, clientHeight, scrollTop } = scrollContainerRef.current;
        if (scrollHeight - clientHeight - scrollTop < 60) {
          userScrolledUpRef.current = false;
          setAutoScroll(true);
          setShowJumpToBottom(false);
        }
      }
    }, []);

    const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
      const target = e.currentTarget;
      const distanceFromBottom = target.scrollHeight - target.clientHeight - target.scrollTop;
      const isAtBottom = distanceFromBottom < 50;

      if (isAtBottom) {
        userScrolledUpRef.current = false;
        if (!autoScrollRef.current) setAutoScroll(true);
        if (showJumpToBottomRef.current) setShowJumpToBottom(false);
      } else if (userScrolledUpRef.current || isUserInteractingRef.current) {
        if (autoScrollRef.current) setAutoScroll(false);
        if (!showJumpToBottomRef.current && distanceFromBottom > 120) setShowJumpToBottom(true);
      }
    }, []);

    // RAF-batched auto-scroll — fires at most once per animation frame so it never
    // fights CSS smooth scrolling or causes mid-render layout thrash.
    const rafScrollRef = useRef<number | null>(null);
    useEffect(() => {
      if (!autoScroll || allMessages.length === 0) return;
      if (rafScrollRef.current !== null) cancelAnimationFrame(rafScrollRef.current);
      rafScrollRef.current = requestAnimationFrame(() => {
        if (scrollContainerRef.current) {
          scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
        }
        rafScrollRef.current = null;
      });
      return () => {
        if (rafScrollRef.current !== null) {
          cancelAnimationFrame(rafScrollRef.current);
          rafScrollRef.current = null;
        }
      };
    }, [allMessages, autoScroll]);

    // Keyboard shortcut: Escape to stop auto-scroll
    useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setAutoScroll(false);
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    // Determine the index of the latest assistant message containing an artifact/code block.
    // When a newer response provides an updated artifact, older code blocks are superseded so
    // that the previous response retains its conversational explanations while the code block
    // card is attached exclusively to the latest response.
    const latestArtifactMessageIndex = useMemo(() => {
      const nonArtifactLangs = ['markdown', 'md', 'text', 'txt', 'table'];
      const fenceRegex = /(?:^|\n)```([a-zA-Z0-9_-]*)[ \t]*\r?\n([\s\S]*?)(?:\n```|$)/g;

      for (let i = allMessages.length - 1; i >= 0; i--) {
        const msg = allMessages[i];
        if (msg.role !== 'assistant') continue;
        const text = typeof msg.content === 'string' ? msg.content : '';
        fenceRegex.lastIndex = 0;
        let match: RegExpExecArray | null;
        let hasArtifact = false;
        while ((match = fenceRegex.exec(text)) !== null) {
          const lang = (match[1] || 'html').toLowerCase().trim();
          const code = (match[2] || '').trim();
          if (!nonArtifactLangs.includes(lang) && code.length > 0) {
            const isShortCmd =
              ['bash', 'sh', 'shell', 'cmd', 'powershell', 'zsh', 'terminal'].includes(lang) &&
              code.split('\n').length <= 2;
            if (!isShortCmd) {
              hasArtifact = true;
              break;
            }
          }
        }
        if (hasArtifact) {
          return i;
        }
      }
      return -1;
    }, [allMessages]);

    return (
      <div className="flex-1 min-h-0 relative flex flex-col overflow-hidden w-full bg-background">
        <div
          ref={containerRef}
          className="flex-1 min-h-0 relative w-full"
          aria-live="polite"
          aria-atomic="false"
        >
          {history.length === 0 ? (
            isLoading ? (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.15, ease: [0.23, 1, 0.32, 1] }}
                className="flex-1 flex flex-col items-center justify-center min-h-[65vh] gap-4"
              >
                <div className="flex flex-col items-center gap-3.5">
                  <div className="relative w-11 h-11 flex items-center justify-center">
                    <div className="absolute inset-0 rounded-full border border-white/10" />
                    <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-primary animate-spin [animation-duration:0.85s] will-change-transform" />
                    <div className="w-2 h-2 rounded-full bg-primary/90 animate-pulse" />
                  </div>
                  <span className="text-xs font-mono text-zinc-500 tracking-wide">
                    Initializing session…
                  </span>
                </div>
              </motion.div>
            ) : (
              <EmptyState
                suggestedPrompts={suggestedPrompts}
                onSuggestedPromptClick={onSuggestedPromptClick}
              />
            )
          ) : (
            <div
              ref={scrollContainerRef}
              className="absolute inset-0 overflow-y-auto overflow-x-clip custom-scrollbar overscroll-y-contain"
              style={{ overflowAnchor: 'none' }}
              onWheel={handleWheel}
              onTouchStart={() => {
                isUserInteractingRef.current = true;
              }}
              onTouchEnd={() => {
                isUserInteractingRef.current = false;
              }}
              onScroll={handleScroll}
            >
              <div className="flex flex-col gap-6 pt-14 pb-36 sm:pb-40 px-4 sm:px-6 md:px-8 lg:px-12 w-full max-w-[1440px] mx-auto">
                {allMessages.map((msg, index) => {
                  const isLast = index === allMessages.length - 1;
                  const isStreaming = isLast && (activeStreamMessage ? true : isLoading);
                  const msgKey =
                    msg.id || (msg.timestamp ? `${msg.timestamp}-${index}` : `msg-${index}`);
                  const hasSupersededArtifact =
                    latestArtifactMessageIndex !== -1 && index < latestArtifactMessageIndex;

                  return (
                    <div key={msgKey} className="w-full" style={{ contain: 'layout style' }}>
                      <MessageBubble
                        msg={msg}
                        previousMsg={index > 0 ? allMessages[index - 1] : undefined}
                        index={index}
                        isLast={isLast}
                        isStreaming={isStreaming}
                        hasSupersededArtifact={hasSupersededArtifact}
                        onCopy={onCopy}
                        copiedId={copiedId}
                        submitReward={submitReward}
                        onEdit={onEditMessage}
                        onSubmitPrompt={onSubmitPrompt}
                        onRegenerate={onRegenerate}
                        onBranch={onBranchFromMessage}
                        onBranchChange={onBranchChange}
                        activeModel={activeModel}
                        onArtifactClick={onArtifactClick}
                        onOpenCodePanel={onOpenCodePanel}
                        approveTool={approveTool}
                        rejectTool={rejectTool}
                        onPinToggle={onPinToggle}
                        onOpenLightbox={handleOpenLightbox}
                      />
                    </div>
                  );
                })}
                <div ref={bottomRef} className="h-4 w-full shrink-0 pointer-events-none" />
              </div>
            </div>
          )}
        </div>

        {/* Jump to bottom button */}
        <AnimatePresence>
          {showJumpToBottom && (
            <motion.button
              initial={{ opacity: 0, scale: 0.85, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.85, y: 12 }}
              onClick={jumpToBottom}
              className="absolute bottom-28 md:bottom-32 right-6 z-20 flex items-center gap-1.5 px-3.5 py-2.5 rounded-md bg-card/90 border border-border text-foreground/70 hover:text-foreground shadow-sm text-[10px] font-bold uppercase tracking-wider backdrop-blur-md transition-all hover:bg-muted/90 cursor-pointer"
            >
              <ArrowDown className="w-3 h-3" />
              Latest
              {isLoading && <span className="w-1.5 h-1.5 rounded-md bg-primary animate-pulse" />}
            </motion.button>
          )}
        </AnimatePresence>

        {/* New messages indicator */}
        {!autoScroll && isLoading && (
          <div className="absolute top-0 left-0 right-0 z-10 flex justify-center pt-2 pointer-events-none">
            <div className="flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-card/90 border border-border backdrop-blur-md shadow-md text-xs font-mono text-foreground">
              <div className="w-3.5 h-3.5 rounded-full border-2 border-transparent border-t-primary animate-spin [animation-duration:0.85s] shrink-0 will-change-transform" />
              <span>Generating…</span>
            </div>
          </div>
        )}
        {/* Image Inspect Lightbox Modal */}
        <ImageLightbox
          isOpen={lightbox.isOpen}
          imageUrl={lightbox.imageUrl}
          prompt={lightbox.prompt}
          engine={lightbox.engine}
          onClose={handleCloseLightbox}
        />
      </div>
    );
  }
);
ChatMessageList.displayName = 'ChatMessageList';
