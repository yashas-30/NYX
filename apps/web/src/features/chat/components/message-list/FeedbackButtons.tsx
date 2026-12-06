/**
 * @file message-list/FeedbackButtons.tsx
 * @description Thumbs up/down feedback for assistant messages.
 */

import React, { useState, memo } from 'react';
import {
  ThumbsUpIcon as ThumbsUp,
  ThumbsDownIcon as ThumbsDown,
} from '@animateicons/react/lucide';
import { toast } from '@src/shared/components/ui/sonner';
import type { ChatMessage } from '@src/infrastructure/types';

export const FeedbackButtons: React.FC<{
  msg: ChatMessage;
  submitReward?: (id: string, reward: number) => void;
}> = memo(({ msg, submitReward }) => {
  const [reward, setReward] = useState<number | undefined>(msg.reward ?? undefined);

  const handleReward = (value: number) => {
    if (reward !== undefined) return;
    setReward(value);
    if (msg.rolloutId && submitReward) {
      submitReward(msg.rolloutId, value);
    }
    toast.info(value === 1 ? 'Thanks for the feedback!' : "Feedback noted. We'll improve.", {
      icon: value === 1 ? <ThumbsUp size={14} /> : <ThumbsDown size={14} />,
    });
  };

  return (
    <div className="flex items-center gap-2 mt-2 pt-2 border-t border-border">
      <span className="text-[10px] text-muted-foreground font-bold uppercase tracking-wider select-none">
        Helpful?
      </span>
      <button
        onClick={() => handleReward(1)}
        disabled={reward !== undefined}
        className={`p-1.5 rounded transition-colors cursor-pointer ${
          reward === 1 ? 'text-emerald-400' : 'text-muted-foreground hover:text-emerald-400'
        } ${reward !== undefined ? 'opacity-50 cursor-default' : ''}`}
      >
        <ThumbsUp size={14} />
      </button>
      <button
        onClick={() => handleReward(0)}
        disabled={reward !== undefined}
        className={`p-1.5 rounded transition-colors cursor-pointer ${
          reward === 0 ? 'text-red-400' : 'text-muted-foreground hover:text-red-400'
        } ${reward !== undefined ? 'opacity-50 cursor-default' : ''}`}
      >
        <ThumbsDown size={14} />
      </button>
    </div>
  );
});
FeedbackButtons.displayName = 'FeedbackButtons';
