import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { AnalyzingImage } from '../components/loading-ui/analyzing-image';
import { MessageBubble } from '../features/chat/components/MessageBubble';
import { ChatMessage } from '@src/infrastructure/types';

describe('AnalyzingImage Loader Component', () => {
  it('renders correctly with role="status" and accessibility label', () => {
    render(<AnalyzingImage className="size-6" data-testid="analyzing-image" />);
    const el = screen.getByLabelText('Analyzing image');
    expect(el).toBeInTheDocument();
    expect(el).toHaveAttribute('role', 'status');
    expect(el.classList.contains('size-6')).toBe(true);
  });
});

describe('MessageBubble Image Analysis Transition Flow', () => {
  const defaultHandlers = {
    onCopy: vi.fn(),
    copiedId: null,
  };

  it('displays AnalyzingImage icon when user message contains an image and assistant is waiting for response', () => {
    const userMsg: ChatMessage = {
      id: 'user-1',
      role: 'user',
      content: 'What is this image?',
      images: [
        {
          name: 'photo.png',
          mimeType: 'image/png',
          data: 'base64data',
        },
      ],
    };

    const assistantMsg: ChatMessage = {
      id: 'assist-1',
      role: 'assistant',
      content: '',
      status: 'loading',
    };

    render(
      <MessageBubble
        msg={assistantMsg}
        previousMsg={userMsg}
        index={1}
        isLast={true}
        isStreaming={true}
        {...defaultHandlers}
      />
    );

    // Analyzing image icon must appear
    const analyzingIcon = screen.getByLabelText('Analyzing image');
    expect(analyzingIcon).toBeInTheDocument();

    // The container title indicates image analysis
    const container = screen.getByTitle('Analyzing image...');
    expect(container).toBeInTheDocument();
  });

  it('displays AnalyzingImage icon when user message contains image in attachments', () => {
    const userMsg: ChatMessage = {
      id: 'user-2',
      role: 'user',
      content: 'Explain this diagram',
      attachments: [
        {
          name: 'architecture.jpeg',
          size: 1024,
          type: 'image/jpeg',
          mimeType: 'image/jpeg',
        },
      ],
    };

    const assistantMsg: ChatMessage = {
      id: 'assist-2',
      role: 'assistant',
      content: '',
      status: 'loading',
    };

    render(
      <MessageBubble
        msg={assistantMsg}
        previousMsg={userMsg}
        index={1}
        isLast={true}
        isStreaming={true}
        {...defaultHandlers}
      />
    );

    expect(screen.getByLabelText('Analyzing image')).toBeInTheDocument();
  });

  it('displays normal TwinOrbit loader when user message does NOT contain any images', () => {
    const userMsg: ChatMessage = {
      id: 'user-3',
      role: 'user',
      content: 'Hello, can you help me with math?',
    };

    const assistantMsg: ChatMessage = {
      id: 'assist-3',
      role: 'assistant',
      content: '',
      status: 'loading',
    };

    render(
      <MessageBubble
        msg={assistantMsg}
        previousMsg={userMsg}
        index={1}
        isLast={true}
        isStreaming={true}
        {...defaultHandlers}
      />
    );

    // AnalyzingImage must NOT be present
    expect(screen.queryByLabelText('Analyzing image')).not.toBeInTheDocument();

    // The normal loader should be present (screen reader text "Loading" for TwinOrbit)
    expect(screen.getByText('Loading')).toBeInTheDocument();
    expect(screen.getByTitle('Generating...')).toBeInTheDocument();
  });

  it('switches to normal TwinOrbit loader while generating response after image has been analysed', () => {
    const userMsg: ChatMessage = {
      id: 'user-4',
      role: 'user',
      content: 'Analyze this screenshot',
      images: [
        {
          name: 'screenshot.png',
          mimeType: 'image/png',
          data: 'base64data',
        },
      ],
    };

    const assistantMsg: ChatMessage = {
      id: 'assist-4',
      role: 'assistant',
      content: 'The screenshot displays a system dashboard with CPU metrics...',
      status: 'loading',
    };

    render(
      <MessageBubble
        msg={assistantMsg}
        previousMsg={userMsg}
        index={1}
        isLast={true}
        isStreaming={true}
        {...defaultHandlers}
      />
    );

    // AnalyzingImage icon should no longer be rendered because the image has been analysed
    expect(screen.queryByLabelText('Analyzing image')).not.toBeInTheDocument();

    // Instead, the normal TwinOrbit orbit loader is shown in the avatar position while streaming
    expect(screen.getByText('Loading')).toBeInTheDocument();
    expect(screen.getByTitle('Generating...')).toBeInTheDocument();
  });

  it('shows DuckyIcon once generation completes for an image prompt', () => {
    const userMsg: ChatMessage = {
      id: 'user-5',
      role: 'user',
      content: 'Analyze this photo',
      images: [
        {
          name: 'photo.png',
          mimeType: 'image/png',
          data: 'base64data',
        },
      ],
    };

    const assistantMsg: ChatMessage = {
      id: 'assist-5',
      role: 'assistant',
      content: 'This photo shows a mountain at sunset.',
      status: 'success',
    };

    render(
      <MessageBubble
        msg={assistantMsg}
        previousMsg={userMsg}
        index={1}
        isLast={true}
        isStreaming={false}
        {...defaultHandlers}
      />
    );

    // Neither AnalyzingImage nor TwinOrbit should be visible
    expect(screen.queryByLabelText('Analyzing image')).not.toBeInTheDocument();
    expect(screen.queryByText('Loading')).not.toBeInTheDocument();

    // DuckyIcon container with NYX title is present
    expect(screen.getAllByTitle(/NYX/i).length).toBeGreaterThan(0);
  });
});
