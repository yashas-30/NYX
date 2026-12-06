import React, { memo } from 'react';
import { ChatMessage } from '@src/infrastructure/types';
import { AVAILABLE_MODELS } from '@src/shared/config/models';

interface MessageHeaderProps {
  msg: ChatMessage;
  activeModel?: string;
  isStreaming: boolean;
  isLast: boolean;
  isSetupMessage: boolean;
}

export const MessageHeader: React.FC<MessageHeaderProps> = memo(
  ({ msg, activeModel, isStreaming, isLast, isSetupMessage }) => {
    if (isSetupMessage) return null;

    const rawModel = msg.model || activeModel;
    const messageModel =
      typeof rawModel === 'string'
        ? rawModel
        : rawModel && typeof rawModel === 'object'
          ? (rawModel as Record<string, string>).id ||
            (rawModel as Record<string, string>).name ||
            ''
          : String(rawModel || '');

    if (!messageModel || String(messageModel).toLowerCase() === 'default') return null;

    const found = AVAILABLE_MODELS.find((m) => m.id === messageModel);
    const displayName = found
      ? found.name
      : rawModel && typeof rawModel === 'object'
        ? (rawModel as Record<string, string>).name || messageModel
        : messageModel;

    if (!displayName || String(displayName).toLowerCase() === 'default') return null;

    if (
      !(
        msg.content ||
        msg.reasoning ||
        (msg.toolCalls && msg.toolCalls.length > 0) ||
        msg.status === 'loading'
      )
    ) {
      return null;
    }

    const stateColor =
      msg.status === 'error'
        ? 'bg-destructive'
        : isStreaming && isLast
          ? 'bg-emerald-400 animate-pulse'
          : 'bg-muted-foreground/60';

    return (
      <div className="flex items-center gap-2 mb-1.5 select-none">
        <div className={`w-1.5 h-1.5 rounded-full ${stateColor}`} />
        <span className="text-[11px] font-mono font-medium text-muted-foreground">
          {displayName}
        </span>
      </div>
    );
  }
);
MessageHeader.displayName = 'MessageHeader';
