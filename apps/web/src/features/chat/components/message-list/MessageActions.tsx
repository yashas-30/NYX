/**
 * @file message-list/MessageActions.tsx
 * @description Edit, copy, regenerate, branch, pin, TTS, and timestamp actions bar.
 */

import React, { useState, useRef, useEffect, useCallback, memo } from 'react';
import {
  CopyIcon as Copy,
  CheckIcon as Check,
  GitBranchIcon as GitBranch,
  ChevronDownIcon as ChevronDown,
} from '@animateicons/react/lucide';
import {
  Pencil,
  RefreshCw,
  Volume2,
  VolumeX,
  Pin,
  PinOff,
} from 'lucide-react';
import { tts } from '@src/features/voice/tts';
import type { ChatMessage } from '@src/infrastructure/types';

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

export function formatRelativeTime(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
}

// ---------------------------------------------------------------------------
// TTS Speaker Button
// ---------------------------------------------------------------------------

const TtsSpeakerButton: React.FC<{
  isSpeaking: boolean;
  onToggle: () => void;
}> = memo(({ isSpeaking, onToggle }) => {
  return (
    <button
      onClick={onToggle}
      title={isSpeaking ? 'Stop reading' : 'Read aloud'}
      className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs text-muted-foreground hover:text-primary hover:bg-muted/40 transition-all cursor-pointer font-medium tracking-normal"
    >
      {isSpeaking ? <VolumeX size={13} /> : <Volume2 size={13} />}
      <span>{isSpeaking ? 'Stop' : 'Listen'}</span>
    </button>
  );
});
TtsSpeakerButton.displayName = 'TtsSpeakerButton';

// ---------------------------------------------------------------------------
// MessageActions
// ---------------------------------------------------------------------------

export const MessageActions: React.FC<{
  index: number;
  content: string;
  isPinned?: boolean;
  onEdit?: (index: number, content: string) => void;
  onRegenerate?: (index: number) => void;
  onBranch?: (index: number) => void;
  onPinToggle?: (index: number) => void;
  onCopy: (text: string, id: string) => void;
  copiedId: string | null;
  msgId: string;
  isUser: boolean;
  activeModel?: string;
  siblingCount?: number;
  currentIndex?: number;
  timestamp?: number;
  onBranchChange?: (index: number, branchOffset: number) => void;
}> = memo(
  ({
    index,
    content,
    isPinned,
    onEdit,
    onRegenerate,
    onBranch,
    onPinToggle,
    onCopy,
    copiedId,
    msgId,
    isUser,
    activeModel,
    siblingCount,
    currentIndex,
    timestamp,
    onBranchChange,
  }) => {
    const [isEditing, setIsEditing] = useState(false);
    const [editValue, setEditValue] = useState(content);
    const editRef = useRef<HTMLTextAreaElement>(null);
    const [isSpeaking, setIsSpeaking] = useState(false);

    const handleTtsToggle = useCallback(() => {
      if (isSpeaking) {
        tts.stop();
        setIsSpeaking(false);
      } else {
        setIsSpeaking(true);
        tts.speak(content).finally(() => setIsSpeaking(false));
      }
    }, [content, isSpeaking]);

    // Sync editValue when content changes externally (e.g. branch switch)
    useEffect(() => {
      if (!isEditing) setEditValue(content);
    }, [content, isEditing]);

    useEffect(() => {
      if (isEditing) {
        editRef.current?.focus();
        editRef.current?.setSelectionRange(editValue.length, editValue.length);
      }
    }, [isEditing]);

    const handleEditSubmit = () => {
      const trimmed = editValue.trim();
      if (trimmed && trimmed !== content) {
        onEdit?.(index, trimmed);
      }
      setIsEditing(false);
    };

    if (isEditing) {
      return (
        <div className="mt-2 space-y-2">
          <textarea
            ref={editRef}
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.metaKey) handleEditSubmit();
              if (e.key === 'Escape') setIsEditing(false);
            }}
            className="w-full min-h-[80px] bg-card border border-border rounded-md p-3 text-sm text-foreground/90 resize-y focus:outline-none focus:border-primary/30"
          />
          <div className="flex items-center gap-2">
            <button
              onClick={handleEditSubmit}
              className="px-3 py-1.5 rounded-md bg-primary/10 border border-primary/20 text-primary text-xs font-semibold hover:bg-primary/20 transition-colors cursor-pointer"
            >
              Save &amp; Submit
            </button>
            <button
              onClick={() => setIsEditing(false)}
              className="px-3 py-1.5 rounded-md bg-muted border border-border text-muted-foreground text-xs font-semibold hover:bg-muted/80 transition-colors cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      );
    }

    return (
      <div
        className={`mt-3 flex items-center ${isUser ? 'justify-end' : 'justify-start'} gap-1.5 focus-within:opacity-100 transition-opacity duration-200 ${isSpeaking ? 'opacity-100' : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100'}`}
      >
        {siblingCount && siblingCount > 1 && currentIndex !== undefined && (
          <div className="flex items-center gap-1 mr-2 px-1.5 py-1 rounded-md bg-muted/30 border border-border/50">
            <button
              onClick={() => onBranchChange?.(index, -1)}
              disabled={currentIndex <= 0}
              className="p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronDown size={14} className="rotate-90" />
            </button>
            <span className="text-[11px] font-mono font-medium text-muted-foreground px-1 select-none">
              {currentIndex + 1} / {siblingCount}
            </span>
            <button
              onClick={() => onBranchChange?.(index, 1)}
              disabled={currentIndex >= siblingCount - 1}
              className="p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronDown size={14} className="-rotate-90" />
            </button>
          </div>
        )}
        <button
          onClick={() => onCopy(content, msgId)}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs text-muted-foreground hover:text-primary hover:bg-muted/40 transition-all cursor-pointer font-medium tracking-normal"
        >
          {copiedId === msgId ? (
            <>
              <Check size={13} className="text-emerald-400" />
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Copy size={13} />
              <span>Copy</span>
            </>
          )}
        </button>

        {isUser && onEdit && (
          <button
            onClick={() => setIsEditing(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs text-muted-foreground hover:text-primary hover:bg-muted/40 transition-all cursor-pointer font-medium"
          >
            <Pencil size={13} />
            <span>Edit</span>
          </button>
        )}

        {!isUser && onRegenerate && (
          <button
            onClick={() => onRegenerate(index)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs text-muted-foreground hover:text-primary hover:bg-muted/40 transition-all cursor-pointer font-medium"
            title={`Regenerate with ${activeModel || 'current model'}`}
          >
            <RefreshCw size={13} />
            <span>Regenerate</span>
          </button>
        )}

        {!isUser && content && (
          <TtsSpeakerButton isSpeaking={isSpeaking} onToggle={handleTtsToggle} />
        )}

        {onPinToggle && (
          <button
            onClick={() => onPinToggle(index)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs text-muted-foreground hover:text-primary hover:bg-muted/40 transition-all cursor-pointer font-medium"
            title={isPinned ? 'Unpin message' : 'Pin message'}
          >
            {isPinned ? <PinOff size={13} /> : <Pin size={13} />}
            <span>{isPinned ? 'Unpin' : 'Pin'}</span>
          </button>
        )}
        {timestamp && (
          <span
            className="ml-auto text-[10px] text-muted-foreground/50 tabular-nums select-none hidden sm:inline-block"
            title={new Date(timestamp).toLocaleString()}
          >
            {formatRelativeTime(timestamp)}
          </span>
        )}
      </div>
    );
  }
);
MessageActions.displayName = 'MessageActions';
