import React, { memo, useRef, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAutoAnimate } from '@formkit/auto-animate/react';
import { Loader2, Square, Shield, Zap, Presentation, Tv, FileDown } from 'lucide-react';
import { CheckIcon as Check, XIcon as X } from '@animateicons/react/lucide';
import { ChatMessage, ToolCall } from '@src/infrastructure/types';
import { isReasoningModel } from '@src/infrastructure/utils/provider';
import { toast } from '@src/shared/components/ui/sonner';
import { useAppStore } from '@src/stores/useAppStore';
import { stripResponsePreamble, extractThinkingAndContent } from '../../utils/streamFilter';

import { ThinkingBlock } from '../ThinkingBlock';
import { TwinOrbit } from '@src/components/loading-ui/twin-orbit';
import { WanderingEyes } from '@src/components/loading-ui/wandering-eyes';
import { AnalyzingImage } from '@src/components/loading-ui/analyzing-image';
import { DuckyIcon, DuckyVariant } from '@src/components/loading-ui/DuckyIcon';
import { ChubbyDuckMascot } from '@src/components/mascot/ChubbyDuckMascot';
import { StreamingCursor } from '../ChatMessageList';
import { MarkdownContent, replaceCodeBlockInContent } from '../ChatMessageList';
import { MessageActions } from '../ChatMessageList';
import { FileAttachment } from '../ChatMessageList';
import { ImageAttachment } from '../ChatMessageList';

import { CollapsibleUserText } from './CollapsibleUserText';
import { ErrorRenderer, classifyErrorMessage } from './ErrorRenderer';
import { ToolCallRenderer } from './ToolCallRenderer';
import { ImageArtifactCard } from '../ImageArtifactCard';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface MessageBubbleProps {
  msg: ChatMessage;
  previousMsg?: ChatMessage;
  index: number;
  isLast: boolean;
  isStreaming: boolean;
  onCopy: (text: string, id: string) => void;
  copiedId: string | null;
  submitReward?: (id: string, reward: number) => void;
  onEdit?: (index: number, content: string) => void;
  onSubmitPrompt?: (prompt: string) => void;
  onRegenerate?: (index: number) => void;
  onBranch?: (index: number) => void;
  activeModel?: string;
  onBranchChange?: (index: number, branchOffset: number) => void;
  onArtifactClick?: (artifact: {
    id: string;
    type: string;
    title: string;
    content: string;
    language?: string;
  }) => void;
  onOpenCodePanel?: (codeBlock: any) => void;
  approveTool?: (index: number, approvalId: string) => void;
  rejectTool?: (index: number, approvalId: string) => void;
  onPinToggle?: (index: number) => void;
  onOpenLightbox?: (url?: string, prompt?: string, engine?: string) => void;
  hasSupersededArtifact?: boolean;
}

// ---------------------------------------------------------------------------
// Content parsing helpers
// ---------------------------------------------------------------------------

interface ParsedContent {
  parsedReasoning: string;
  parsedContent: string;
}

function parseMessageContent(
  msg: ChatMessage,
  isUser: boolean,
  reasoningEnabled: boolean
): ParsedContent {
  let parsedReasoning = msg.reasoning || '';
  let parsedContent = (msg.content as string) || '';

  // Clean inline tool tags and noise from assistant messages
  if (!isUser && typeof parsedContent === 'string') {
    parsedContent = parsedContent
      .replace(/\[TOOL_RESULT for [^\]]+\]:\s*[\s\S]*?(?=\n\n|\n[A-Z]|$)/g, '')
      .replace(/\[TOOL_ERROR for [^\]]+\]:\s*[\s\S]*?(?=\n\n|\n[A-Z]|$)/g, '')
      .replace(/\*Lucifer Executing Tool:\s*`[^`]+`\.\.\.\*/g, '')
      // Strip the raw ENTITY IMAGE ATTACHMENT instruction block — it is a backend
      // protocol marker not meant for display. The model is instructed to embed
      // the image as a normal ![Caption](url) instead.
      .replace(/\[ENTITY IMAGE ATTACHMENT\][\s\S]*?\[\/ENTITY IMAGE ATTACHMENT\]/g, '')

      // Strip leaked web search injection blocks (may appear in stored messages from old sessions)
      .replace(/^\[LIVE WEB SEARCH RESULTS\][\s\S]*?\[\/LIVE WEB SEARCH RESULTS\]\s*/i, '')
      // Strip the "User question:" prefix injected for web-search-augmented prompts
      .replace(/^(?:User question|User query|User's question|User's query):\s*/i, '')
      .trim();

    parsedContent = stripResponsePreamble(parsedContent);
  }

  if (!isUser) {
    return extractThinkingAndContent(parsedContent, parsedReasoning, {
      stripReasoning: !reasoningEnabled,
    });
  }

  return { parsedReasoning, parsedContent };
}

// ---------------------------------------------------------------------------
// MessageBubble
// ---------------------------------------------------------------------------

export const MessageBubble = memo<MessageBubbleProps>(
  ({
    msg,
    previousMsg,
    index,
    isLast,
    isStreaming,
    onCopy,
    copiedId,
    submitReward: _submitReward,
    onEdit,
    onSubmitPrompt,
    onRegenerate,
    onBranch,
    onBranchChange,
    activeModel,
    onArtifactClick,
    onOpenCodePanel,
    approveTool,
    rejectTool,
    onPinToggle,
    onOpenLightbox,
    hasSupersededArtifact,
  }) => {
    const isUser = msg.role === 'user';
    const isSetupMessage =
      !isUser &&
      typeof msg.content === 'string' &&
      (msg.content.startsWith('⚙️') ||
        msg.content.includes('Auto-loading Local Model') ||
        msg.content.includes('Local Model Not Loaded'));

    const msgId = `${msg.timestamp}-${index}`;
    const storeReasoningEnabled = useAppStore((s) => s.reasoningEnabled);
    const hasReasoningTokens =
      (typeof msg.reasoning === 'string' && msg.reasoning.trim().length > 0) ||
      (typeof msg.content === 'string' &&
        /<(?:think|thought|thinking|reasoning|antThinking|plan|reflection)(?:\s+[^>]*?)?>/i.test(
          msg.content
        ));
    // If the user explicitly toggled Reasoning OFF, do NOT force reasoning state unless the model actually emitted reasoning tokens
    const reasoningEnabled =
      storeReasoningEnabled === false
        ? hasReasoningTokens
        : Boolean(
            storeReasoningEnabled &&
            (isReasoningModel(msg.model || activeModel) || hasReasoningTokens)
          );
    const [sideRailRef] = useAutoAnimate<HTMLElement>({
      duration: 240,
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
    });

    const userPromptText = useMemo(() => {
      if (!previousMsg) return '';
      if (typeof previousMsg.content === 'string') return previousMsg.content;
      if (Array.isArray(previousMsg.content)) {
        return (previousMsg.content as any[])
          .map((c) => (typeof c === 'string' ? c : c?.text || ''))
          .join('\n');
      }
      return String(previousMsg.content || '');
    }, [previousMsg]);

    const isStopped = useMemo(() => {
      if (msg.status === 'stopped') return true;
      if (!isUser && (msg.metadata?.stoppedBy === 'user' || msg.metadata?.stoppedBy === 'model'))
        return true;
      return false;
    }, [msg.status, msg.metadata, isUser]);

    const isError = useMemo(() => {
      if (msg.status === 'error') return true;
      if (!isUser && typeof msg.content === 'string' && msg.content.length > 0) {
        const { isDailyQuota, isRateLimit, isModelNotFound } = classifyErrorMessage(msg.content);
        if (isDailyQuota || isRateLimit || isModelNotFound) return true;
        if (
          msg.content.startsWith('Error:') ||
          msg.content.startsWith('LiteLLM Gateway request failed') ||
          msg.content.includes('Model request failed')
        ) {
          return true;
        }
      }
      return false;
    }, [msg.status, msg.content, isUser]);

    const duckyVariant: DuckyVariant = useMemo(() => {
      if (isStopped) {
        return 'stopped';
      }
      if (isError) {
        const { isDailyQuota, isRateLimit } = classifyErrorMessage(
          typeof msg.content === 'string' ? msg.content : ''
        );
        if (isDailyQuota) return 'quota-exceeded';
        if (isRateLimit) return 'rate-limit';
      }
      return 'default';
    }, [isStopped, isError, msg.content]);

    const isStoppedByModel = useMemo(() => {
      if (!isStopped) return false;
      if (msg.metadata?.stoppedBy === 'model') return true;
      if (msg.metadata?.stoppedBy === 'user') return false;
      const content = typeof msg.content === 'string' ? msg.content.toLowerCase() : '';
      return (
        content.includes('maximum token limit reached') ||
        content.includes('safety filter triggered') ||
        content.includes('recitation filter triggered') ||
        content.includes('model stopped') ||
        content.includes('finish_reason: length') ||
        content.includes('finish_reason: content_filter')
      );
    }, [isStopped, msg.metadata, msg.content]);

    const hasImageInput = useMemo(() => {
      if (!previousMsg) return false;
      if (Array.isArray(previousMsg.images) && previousMsg.images.length > 0) return true;
      if (
        Array.isArray(previousMsg.attachments) &&
        previousMsg.attachments.some(
          (att) =>
            att?.type?.startsWith('image/') ||
            att?.mimeType?.startsWith('image/') ||
            /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(att?.name || '')
        )
      ) {
        return true;
      }
      return false;
    }, [previousMsg]);

    const handleCodeChange = useCallback(
      (oldCode: string, newCode: string, lang?: string) => {
        const currentContent = typeof msg.content === 'string' ? msg.content : '';
        const updatedContent = replaceCodeBlockInContent(currentContent, oldCode, newCode, lang);
        if (updatedContent !== currentContent) {
          onEdit?.(index, updatedContent);
        }
      },
      [msg.content, onEdit, index]
    );

    const handleAskAiEdit = useCallback(
      (instruction: string) => {
        if (onSubmitPrompt) {
          onSubmitPrompt(instruction);
        }
      },
      [onSubmitPrompt]
    );

    // Hide internal tool feedback messages (placed safely after all hook declarations)
    if (
      isUser &&
      typeof msg.content === 'string' &&
      (msg.content.startsWith('[TOOL_RESULT for') ||
        msg.content.startsWith('[TOOL_ERROR for') ||
        msg.content.startsWith('[AVAILABLE TOOLS]'))
    ) {
      return null;
    }

    const { parsedReasoning, parsedContent } = useMemo(
      () => parseMessageContent(msg, isUser, reasoningEnabled),
      [msg, isUser, reasoningEnabled]
    );
    const hasResponseContent = Boolean(parsedContent && parsedContent.trim().length > 0);
    const hasResponseStarted = Boolean(
      hasResponseContent || Boolean(msg.artifacts && msg.artifacts.length > 0)
    );

    const hasClosedThinkTag =
      typeof msg.content === 'string' &&
      /(?:<\/think>|<\/thought>|<\/thinking>|<\/reasoning>|<channel\|?>|<\|channel\|?>)/i.test(
        msg.content
      );

    const isExplicitThinkingActive =
      (msg as any).isThinking === true && !hasClosedThinkTag && !hasResponseContent;
    const isExplicitThinkingEnded =
      (msg as any).isThinking === false || hasClosedThinkTag || hasResponseContent;

    const latestTool =
      msg.toolCalls && msg.toolCalls.length > 0 ? msg.toolCalls[msg.toolCalls.length - 1] : null;
    const hasRunningTool = msg.toolCalls?.some((tc) => tc.status === 'running') ?? false;
    const isRetrying = latestTool?.status === 'retrying';

    const isThinking =
      !hasResponseContent &&
      (isExplicitThinkingActive ||
        (isStreaming &&
          isLast &&
          reasoningEnabled &&
          !isExplicitThinkingEnded &&
          !hasRunningTool &&
          (isRetrying || msg.status === 'loading' || msg.status === undefined)));

    const isThinkingComplete =
      (!isStreaming && msg.status !== 'loading') ||
      isExplicitThinkingEnded ||
      hasResponseContent ||
      (!isThinking && !isExplicitThinkingActive && (hasResponseContent || hasRunningTool));

    const isAnalyzingImage =
      hasImageInput &&
      isStreaming &&
      isLast &&
      !parsedReasoning &&
      !hasResponseContent &&
      !isExplicitThinkingActive;

    const isThinkingActive =
      !isError &&
      !isStopped &&
      isStreaming &&
      isLast &&
      !isAnalyzingImage &&
      !hasResponseContent &&
      (isExplicitThinkingActive ||
        (reasoningEnabled &&
          (Boolean(parsedReasoning) ||
            isThinking ||
            (!isThinkingComplete && (!hasResponseContent || hasRunningTool || isRetrying)))));

    const showThinking = Boolean(
      !isError &&
      !isStopped &&
      (parsedReasoning ||
        (reasoningEnabled && (isExplicitThinkingActive || (isThinking && !hasImageInput))))
    );

    const isLoadingIcon =
      (msg.status === 'loading' || msg.status === undefined) && isStreaming && isLast;

    return (
      <motion.div
        initial={isLast && isStreaming ? { opacity: 0, y: 4 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.15, ease: 'easeOut' }}
        className={`flex w-full ${isUser ? 'justify-end' : 'justify-start'} group`}
      >
        {isUser ? (
          <div className="max-w-[85%] sm:max-w-[75%] md:max-w-[65%] lg:max-w-[55%]">
            <div className="py-3 px-4.5 bg-card hover:bg-card/90 border border-border rounded-2xl rounded-tr-xs transition-all shadow-sm text-foreground">
              {Array.isArray(msg.attachments) && msg.attachments.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-3">
                  {msg.attachments.map((att, i) => (
                    <FileAttachment
                      key={i}
                      name={att?.name}
                      size={att?.size}
                      type={att?.type}
                      mimeType={att?.mimeType}
                    />
                  ))}
                </div>
              )}
              <CollapsibleUserText content={msg.content as string} />
              {Array.isArray(msg.images) && msg.images.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-3">
                  {msg.images.map((img, i) => (
                    <ImageAttachment
                      key={i}
                      src={
                        img?.url ||
                        (img?.data
                          ? img.data.startsWith('data:')
                            ? img.data
                            : `data:${img.mimeType || 'image/png'};base64,${img.data}`
                          : '')
                      }
                      alt={img?.name}
                    />
                  ))}
                </div>
              )}
            </div>
            <MessageActions
              index={index}
              content={msg.content as string}
              onEdit={onEdit}
              onCopy={onCopy}
              copiedId={copiedId}
              msgId={msgId}
              isUser={true}
              siblingCount={msg.siblingCount}
              currentIndex={msg.currentIndex}
              onBranchChange={onBranchChange}
              isPinned={msg.isPinned}
              onPinToggle={onPinToggle}
              timestamp={msg.timestamp}
            />
          </div>
        ) : (
          <div className="flex flex-col w-full relative pl-0 md:pl-20">
            {/* Left avatar / status indicator: AnalyzingImage -> WanderingEyes (in place of TwinOrbit) -> TwinOrbit -> DuckyIcon (for errors/stopped) -> ChubbyDuckMascot (for success) */}
            {!isSetupMessage && (
              <div
                className="mb-2 md:mb-0 md:absolute md:left-0 md:top-0 select-none shrink-0"
                title={
                  isStreaming && isLast && !isStopped && !isError
                    ? isAnalyzingImage
                      ? 'Analyzing image...'
                      : isThinkingActive
                        ? 'Thinking...'
                        : 'Generating...'
                    : duckyVariant === 'quota-exceeded'
                      ? 'Daily Quota Exceeded'
                      : duckyVariant === 'rate-limit'
                        ? 'Rate Limit Exceeded'
                        : duckyVariant === 'stopped'
                          ? 'Generation Stopped'
                          : isError
                            ? 'Execution Engine Alert'
                            : 'NYX Assistant (Hover to track, click to boop)'
                }
              >
                {isStreaming && isLast && !isStopped && !isError ? (
                  <div className="w-16 h-16 flex items-center justify-center text-muted-foreground">
                    {isAnalyzingImage ? (
                      <AnalyzingImage className="size-8 text-muted-foreground" />
                    ) : isThinkingActive ? (
                      <WanderingEyes className="h-6 w-14 text-muted-foreground shrink-0" />
                    ) : (
                      <TwinOrbit className="w-2 h-2" />
                    )}
                  </div>
                ) : isError || isStopped ? (
                  <div className="w-16 h-16 flex items-center justify-center">
                    <DuckyIcon
                      variant={duckyVariant}
                      className="w-16 h-16"
                      loop={true}
                      autoplay={true}
                      interactive={true}
                    />
                  </div>
                ) : (
                  <div className="w-16 h-16 flex items-center justify-center">
                    <ChubbyDuckMascot
                      size={60}
                      className="w-15 h-15"
                      title="NYX Assistant (Hover to track, click to boop)"
                    />
                  </div>
                )}
              </div>
            )}

            {isSetupMessage && (
              <span className="text-xs font-mono text-zinc-500 italic">Initializing session…</span>
            )}

            {/* Meta Rail: Thinking Card is FIRST (once response generation has started), followed by all Tool Cards */}
            {((hasResponseStarted && showThinking) ||
              Boolean(msg.toolCalls && msg.toolCalls.length > 0)) && (
              <aside
                ref={sideRailRef}
                data-testid="message-side-rail"
                className="mb-3 flex flex-col gap-2 w-full max-w-2xl z-10"
              >
                {/* 1. Thinking Block moves to right side rail once response generation has started */}
                {hasResponseStarted && showThinking && (
                  <motion.div
                    key="side-rail-thinking"
                    initial={{ opacity: 0, x: -16 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.25, ease: 'easeOut' }}
                    className="w-full"
                    data-testid="side-rail-thinking"
                  >
                    <ThinkingBlock
                      content={parsedReasoning}
                      isStarting={
                        (isThinking || isExplicitThinkingActive) &&
                        !parsedReasoning &&
                        (!hasImageInput || isExplicitThinkingActive)
                      }
                      responseContent={parsedContent}
                      thinkingTimeMs={msg.thinkingTimeMs}
                      isComplete={isThinkingComplete}
                    />
                  </motion.div>
                )}

                {/* 2. Tool Cards (Web Search, Diagram, Presentation, etc.) BELOW Thinking */}
                {msg.toolCalls && msg.toolCalls.length > 0 && (
                  <div className="w-full" data-testid="side-rail-tools">
                    <ToolCallRenderer
                      toolCalls={msg.toolCalls}
                      isStreaming={isStreaming}
                      isLast={isLast}
                    />
                  </div>
                )}
              </aside>
            )}

            {/* Central Response Area: 100% centered in the middle */}
            <div className="w-full space-y-3">
              {/* Thinking Block shows in the middle until response generation starts */}
              <AnimatePresence mode="wait">
                {!hasResponseStarted && !isError && !isStopped && showThinking && (
                  <motion.div
                    key="centered-thinking"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: 20, transition: { duration: 0.2, ease: 'easeIn' } }}
                    transition={{ duration: 0.2, ease: 'easeOut' }}
                    className="w-full"
                    data-testid="centered-thinking"
                  >
                    <ThinkingBlock
                      content={parsedReasoning}
                      isStarting={
                        (isThinking || isExplicitThinkingActive) &&
                        !parsedReasoning &&
                        (!hasImageInput || isExplicitThinkingActive)
                      }
                      responseContent={parsedContent}
                      thinkingTimeMs={msg.thinkingTimeMs}
                      isComplete={isThinkingComplete}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
              {isError && (
                <ErrorRenderer
                  content={msg.content as string}
                  onRetry={onRegenerate ? () => onRegenerate(index) : undefined}
                />
              )}

              {isStopped && (
                <p className="text-sm text-muted-foreground py-1 italic flex items-center gap-2">
                  <Square size={12} className="text-muted-foreground" />
                  {isStoppedByModel
                    ? 'Model stopped generation.'
                    : 'You stopped the response generation.'}
                </p>
              )}

              {(Boolean(parsedContent) || Boolean(msg.artifacts && msg.artifacts.length > 0)) &&
                !isError &&
                !isSetupMessage && (
                  <div className="w-full min-w-0">
                    <MarkdownContent
                      content={parsedContent}
                      blocks={(msg as any).blocks}
                      isStreaming={isStreaming && isLast}
                      citations={msg.citations}
                      images={msg.images}
                      videos={(msg as any).videos}
                      audios={(msg as any).audios}
                      artifacts={msg.artifacts}
                      onOpenLightbox={onOpenLightbox}
                      onArtifactClick={onArtifactClick as any}
                      onOpenCodePanel={onOpenCodePanel}
                      onCodeChange={handleCodeChange}
                      onAskAiEdit={handleAskAiEdit}
                      messageId={msg.id || (msg.timestamp ? String(msg.timestamp) : undefined)}
                      userPrompt={userPromptText}
                      hasSupersededArtifact={hasSupersededArtifact}
                    />

                    {msg.pendingApproval && (
                      <ToolApprovalGate
                        msg={msg}
                        index={index}
                        approveTool={approveTool}
                        rejectTool={rejectTool}
                      />
                    )}

                    {!isStreaming && !isSetupMessage && (
                      <div className="mt-3 flex items-center gap-2">
                        <MessageActions
                          index={index}
                          content={parsedContent || ''}
                          onCopy={onCopy}
                          copiedId={copiedId}
                          msgId={msgId}
                          isUser={false}
                          onRegenerate={onRegenerate}
                          onBranch={onBranch}
                          activeModel={activeModel}
                          siblingCount={msg.siblingCount}
                          currentIndex={msg.currentIndex}
                          isPinned={msg.isPinned}
                          onPinToggle={onPinToggle}
                          onBranchChange={onBranchChange}
                        />
                      </div>
                    )}
                  </div>
                )}

              {!parsedContent &&
                !parsedReasoning &&
                (!msg.toolCalls || msg.toolCalls.length === 0) &&
                (!msg.artifacts || msg.artifacts.length === 0) &&
                msg.status !== 'loading' &&
                msg.status !== 'error' && (
                  <div className="text-muted-foreground text-xs italic py-1">
                    Empty response from model.
                  </div>
                )}
            </div>
          </div>
        )}
      </motion.div>
    );
  },
  (prevProps, nextProps) => {
    // If streaming state changed on this message, re-render
    if (prevProps.isStreaming !== nextProps.isStreaming) return false;
    if (prevProps.isLast !== nextProps.isLast) return false;
    if (nextProps.isLast && (nextProps.isStreaming || nextProps.msg.status === 'loading'))
      return false;

    // Check message content and state changes
    if (prevProps.msg.content !== nextProps.msg.content) return false;
    if (prevProps.msg.reasoning !== nextProps.msg.reasoning) return false;
    if (prevProps.msg.toolCalls?.length !== nextProps.msg.toolCalls?.length) return false;
    if (
      prevProps.msg.toolCalls &&
      nextProps.msg.toolCalls &&
      prevProps.msg.toolCalls.some(
        (tc, idx) =>
          tc.status !== nextProps.msg.toolCalls?.[idx]?.status ||
          tc.result !== nextProps.msg.toolCalls?.[idx]?.result
      )
    ) {
      return false;
    }
    const prevAttsLen = Array.isArray(prevProps.msg.attachments)
      ? prevProps.msg.attachments.length
      : 0;
    const nextAttsLen = Array.isArray(nextProps.msg.attachments)
      ? nextProps.msg.attachments.length
      : 0;
    if (prevAttsLen !== nextAttsLen) return false;

    const prevImgsLen = Array.isArray(prevProps.msg.images) ? prevProps.msg.images.length : 0;
    const nextImgsLen = Array.isArray(nextProps.msg.images) ? nextProps.msg.images.length : 0;
    if (prevImgsLen !== nextImgsLen) return false;

    const prevVidsLen = Array.isArray((prevProps.msg as any).videos)
      ? (prevProps.msg as any).videos.length
      : 0;
    const nextVidsLen = Array.isArray((nextProps.msg as any).videos)
      ? (nextProps.msg as any).videos.length
      : 0;
    if (prevVidsLen !== nextVidsLen) return false;

    const prevCitsLen = Array.isArray(prevProps.msg.citations) ? prevProps.msg.citations.length : 0;
    const nextCitsLen = Array.isArray(nextProps.msg.citations) ? nextProps.msg.citations.length : 0;
    if (prevCitsLen !== nextCitsLen) return false;
    if (prevProps.msg.pendingApproval !== nextProps.msg.pendingApproval) return false;
    if (prevProps.msg.isPinned !== nextProps.msg.isPinned) return false;
    if (prevProps.activeModel !== nextProps.activeModel) return false;

    // Only re-render if copiedId changes specifically for this message
    const thisMsgId = `${nextProps.msg.timestamp}-${nextProps.index}`;
    if (
      prevProps.copiedId !== nextProps.copiedId &&
      (prevProps.copiedId === thisMsgId || nextProps.copiedId === thisMsgId)
    ) {
      return false;
    }

    // Previous completed messages remain completely static
    return true;
  }
);
MessageBubble.displayName = 'MessageBubble';

// ---------------------------------------------------------------------------
// Internal sub-components (keep colocated — no circular dep risk)
// ---------------------------------------------------------------------------

const ToolApprovalGate: React.FC<{
  msg: ChatMessage;
  index: number;
  approveTool?: (index: number, approvalId: string) => void;
  rejectTool?: (index: number, approvalId: string) => void;
}> = ({ msg, index, approveTool, rejectTool }) => {
  const approval = msg.pendingApproval as any;
  if (!approval) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      className="my-4 p-5 rounded-xl border border-border bg-card relative overflow-hidden"
    >
      <div className="flex items-start gap-3.5 relative z-10">
        <div className="p-2 rounded-lg bg-muted text-foreground border border-border shrink-0">
          <Shield size={18} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h4 className="text-sm font-bold text-foreground tracking-tight flex items-center gap-2">
              <span>Tool Authorization</span>
              <span className="text-[9px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground font-mono font-bold uppercase tracking-wider border border-border">
                Action Gate
              </span>
            </h4>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            The model requests permission to execute the following tool operation:
          </p>

          <div className="mt-3.5 bg-background border border-border rounded-lg p-3 font-mono">
            <div className="text-[11px] text-foreground font-bold mb-2 flex items-center gap-2">
              <Zap size={14} className="text-primary" />
              <span>{approval.tool}</span>
            </div>
            <pre className="text-[11px] text-muted-foreground whitespace-pre-wrap bg-muted/40 p-2.5 rounded border border-border/40 max-h-[200px] overflow-y-auto">
              {JSON.stringify(approval.input || {}, null, 2)}
            </pre>
          </div>

          <div className="flex items-center gap-3 mt-4">
            <button
              onClick={() => {
                rejectTool?.(index, approval.approvalId);
                toast.error('Action Rejected', {
                  description: 'Tool execution cancelled.',
                });
              }}
              className="px-4 py-2 rounded-lg border border-destructive/20 text-destructive bg-destructive/10 hover:bg-destructive/20 text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1.5"
            >
              <X size={16} />
              Reject Action
            </button>
            <button
              onClick={() => {
                approveTool?.(index, approval.approvalId);
                toast.success('Action Approved', { description: 'Executing tool...' });
              }}
              className="px-5 py-2 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold cursor-pointer transition-colors flex items-center gap-2"
            >
              <Check size={16} />
              Approve &amp; Execute
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
};
