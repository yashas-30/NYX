import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import React from 'react';
import { MessageBubble } from '../features/chat/components/MessageBubble';
import { ChatMessage } from '../infrastructure/types';

describe('MessageBubble Attachments Safety', () => {
  it('renders assistant message safely when previousMsg has object attachments instead of array', () => {
    const previousMsg: any = {
      id: 'msg-user-1',
      role: 'user',
      content: 'Hello, explain this diagram',
      timestamp: Date.now() - 1000,
      // Simulates corrupt or metadata-wrapped object from DB
      attachments: { reasoning: 'meta', artifacts: [] },
      images: null,
    };

    const currentMsg: ChatMessage = {
      id: 'msg-asst-1',
      role: 'assistant',
      content: 'Here is the explanation.',
      timestamp: Date.now(),
    };

    expect(() => {
      render(
        <MessageBubble
          msg={currentMsg}
          previousMsg={previousMsg}
          index={1}
          isLast={true}
          isStreaming={false}
          onCopy={() => {}}
          copiedId={null}
        />
      );
    }).not.toThrow();
  });

  it('renders user message safely when attachments is an object or invalid type', () => {
    const userMsg: any = {
      id: 'msg-user-2',
      role: 'user',
      content: 'User message with invalid attachments',
      timestamp: Date.now(),
      attachments: { invalid: true },
      images: { invalid: true },
    };

    expect(() => {
      render(
        <MessageBubble
          msg={userMsg}
          index={0}
          isLast={false}
          isStreaming={false}
          onCopy={() => {}}
          copiedId={null}
        />
      );
    }).not.toThrow();
  });

  it('detects image inputs properly when previousMsg.attachments is a valid array', () => {
    const previousMsg: any = {
      id: 'msg-user-3',
      role: 'user',
      content: 'Look at this',
      timestamp: Date.now() - 1000,
      attachments: [{ name: 'screenshot.png', type: 'image/png' }],
    };

    const currentMsg: ChatMessage = {
      id: 'msg-asst-3',
      role: 'assistant',
      content: 'I see your image.',
      timestamp: Date.now(),
    };

    expect(() => {
      render(
        <MessageBubble
          msg={currentMsg}
          previousMsg={previousMsg}
          index={1}
          isLast={true}
          isStreaming={false}
          onCopy={() => {}}
          copiedId={null}
        />
      );
    }).not.toThrow();
  });
});
