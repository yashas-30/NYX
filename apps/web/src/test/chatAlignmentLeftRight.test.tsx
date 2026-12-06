import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { MessageBubble } from '../features/chat/components/MessageBubble';
import { ChatMessage } from '../infrastructure/types';

describe('Chat Alignment: Prompt on Right, Response on Left', () => {
  it('renders user prompt aligned to the right side (justify-end)', () => {
    const userMsg: ChatMessage = {
      id: 'msg-user-1',
      role: 'user',
      content: 'Avengers: Doomsday release timeline and plot details',
      status: 'success',
      timestamp: Date.now(),
    };

    const { container } = render(
      <MessageBubble
        msg={userMsg}
        index={0}
        isLast={false}
        isStreaming={false}
        onCopy={() => {}}
        copiedId={null}
      />
    );

    const outerFlex = container.firstChild as HTMLElement;
    expect(outerFlex).toHaveClass('justify-end');
    expect(outerFlex).not.toHaveClass('justify-start');
    expect(screen.getByText(/Avengers: Doomsday/)).toBeInTheDocument();
  });

  it('renders assistant response aligned to the left side (justify-start) with left-aligned avatar', () => {
    const assistantMsg: ChatMessage = {
      id: 'msg-assistant-1',
      role: 'assistant',
      content: 'Avengers: Doomsday is scheduled for release in May 2026.',
      status: 'success',
      timestamp: Date.now(),
    };

    const { container } = render(
      <MessageBubble
        msg={assistantMsg}
        index={1}
        isLast={true}
        isStreaming={false}
        onCopy={() => {}}
        copiedId={null}
      />
    );

    const outerFlex = container.firstChild as HTMLElement;
    expect(outerFlex).toHaveClass('justify-start');
    expect(outerFlex).not.toHaveClass('justify-end');

    // Assistant inner wrapper should be left-aligned with responsive left padding for the avatar
    // and stretch across the page width (w-full without artificial max-w-4xl clamp)
    const innerWrapper = outerFlex.querySelector('.flex-col') as HTMLElement;
    expect(innerWrapper).toHaveClass('md:pl-20');
    expect(innerWrapper).toHaveClass('w-full');
    expect(innerWrapper).not.toHaveClass('max-w-4xl');
    expect(screen.getByText(/Avengers: Doomsday is scheduled/)).toBeInTheDocument();
  });
});
