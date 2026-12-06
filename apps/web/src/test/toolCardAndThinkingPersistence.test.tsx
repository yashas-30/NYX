import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import {
  formatToolAction,
  ToolCallCard,
} from '../features/chat/components/message-list/ToolCallCard';
import { ToolCallRenderer } from '../features/chat/components/MessageBubble/ToolCallRenderer';
import { ThinkingBlock } from '../features/chat/components/ThinkingBlock';
import { MessageBubble } from '../features/chat/components/MessageBubble';

describe('ToolCallCard Label Formatting & State Machine', () => {
  describe('diagram_design tool call', () => {
    it('shows "Designing diagram...." when running or pending', () => {
      const { label, orbState } = formatToolAction('diagram_design', '{}', 'running');
      expect(label).toBe('Designing diagram....');
      expect(orbState).toBe('working');
    });

    it('shows "Retrying...." when retrying', () => {
      const { label, orbState } = formatToolAction('diagram_design', '{}', 'retrying');
      expect(label).toBe('Retrying....');
      expect(orbState).toBe('working');
    });

    it('shows "Diagram generated" when completed or successful', () => {
      const { label, orbState } = formatToolAction('diagram_design', '{}', 'completed');
      expect(label).toBe('Diagram generated');
      expect(orbState).toBe('working');

      const successState = formatToolAction('create_diagram', '{}', 'success');
      expect(successState.label).toBe('Diagram generated');
    });

    it('shows "Failed" when error occurs', () => {
      const { label, orbState } = formatToolAction('diagram_design', '{}', 'error');
      expect(label).toBe('Failed');
      expect(orbState).toBe('working');
    });
  });

  describe('web_search tool call', () => {
    it('shows "Searching...." when running or pending', () => {
      const { label, orbState } = formatToolAction('web_search', '{}', 'running');
      expect(label).toBe('Searching....');
      expect(orbState).toBe('searching');
    });

    it('shows "Retrying...." when retrying', () => {
      const { label, orbState } = formatToolAction('web_search', '{}', 'retrying');
      expect(label).toBe('Retrying....');
      expect(orbState).toBe('working');
    });

    it('shows "Search completed" when done', () => {
      const { label, orbState } = formatToolAction('web_search', '{}', 'completed');
      expect(label).toBe('Search completed');
      expect(orbState).toBe('searching');
    });

    it('shows "Failed" when error occurs', () => {
      const { label, orbState } = formatToolAction('web_search', '{}', 'error');
      expect(label).toBe('Failed');
      expect(orbState).toBe('working');
    });
  });

  describe('create_presentation tool call', () => {
    it('shows "Creating presentation...." when running', () => {
      const { label, orbState } = formatToolAction('create_presentation', '{}', 'running');
      expect(label).toBe('Creating presentation....');
      expect(orbState).toBe('working');
    });

    it('shows "Retrying...." when retrying', () => {
      const { label, orbState } = formatToolAction('create_presentation', '{}', 'retrying');
      expect(label).toBe('Retrying....');
      expect(orbState).toBe('working');
    });

    it('shows "Presentation generated" when done', () => {
      const { label, orbState } = formatToolAction('create_presentation', '{}', 'completed');
      expect(label).toBe('Presentation generated');
      expect(orbState).toBe('working');
    });

    it('shows "Failed" when error occurs', () => {
      const { label, orbState } = formatToolAction('create_presentation', '{}', 'error');
      expect(label).toBe('Failed');
      expect(orbState).toBe('working');
    });
  });
});

describe('ToolCallRenderer Single Card Consolidation', () => {
  it('consolidates retried calls into one single card that updates in-place', () => {
    const toolCalls = [
      {
        id: 'call-1',
        function: { name: 'diagram_design', arguments: '{"title":"Architecture"}' },
        status: 'retrying' as const,
      },
      {
        id: 'call-2',
        function: { name: 'diagram_design', arguments: '{"title":"Architecture"}' },
        status: 'completed' as const,
        result: '<svg></svg>',
      },
    ];

    render(<ToolCallRenderer toolCalls={toolCalls as any} isStreaming={false} isLast={false} />);

    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(screen.getByText('Diagram generated')).toBeInTheDocument();
  });

  it('renders "Retrying...." on single consolidated card when retry is active', () => {
    const toolCalls = [
      {
        id: 'call-1',
        function: { name: 'diagram_design', arguments: '{"title":"Architecture"}' },
        status: 'retrying' as const,
      },
    ];

    render(<ToolCallRenderer toolCalls={toolCalls as any} isStreaming={true} isLast={true} />);

    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(screen.getByText('Retrying....')).toBeInTheDocument();
  });
});

describe('ThinkingBlock State Transitions & Persistence', () => {
  it('displays "Thinking...." when isComplete is false during active reasoning', () => {
    render(<ThinkingBlock content="Analyzing layout requirements..." isComplete={false} />);

    expect(screen.getByText('Thinking....')).toBeInTheDocument();
  });

  it('displays "Thought for Xs" when isComplete is true and duration is known', () => {
    render(
      <ThinkingBlock
        content="Analyzed layout requirements."
        isComplete={true}
        thinkingTimeMs={3400}
      />
    );

    expect(screen.getByText('Thought for 3.4s')).toBeInTheDocument();
  });

  it('displays "Thought" when isComplete is true and duration is 0 or unavailable', () => {
    render(
      <ThinkingBlock
        content="Restored reasoning from database."
        isComplete={true}
        thinkingTimeMs={0}
      />
    );

    expect(screen.getByText('Thought')).toBeInTheDocument();
  });
});

describe('MessageBubble Right-Side Rail Layout Order: Thinking Block First, Tool Cards Below', () => {
  it('renders thinking block first at the top of the side rail, and tool cards below it', () => {
    const msg = {
      id: 'msg-order-1',
      role: 'assistant' as const,
      content: 'Here is the final generated response.',
      reasoning: 'Analyzing web search results and extracting key information.',
      toolCalls: [
        {
          id: 'call-web-1',
          function: { name: 'web_search', arguments: '{"query":"Latest AI benchmarks"}' },
          status: 'completed' as const,
          result: 'Search results returned',
        },
      ],
      timestamp: Date.now(),
    };

    const { container } = render(
      <MessageBubble
        msg={msg as any}
        index={0}
        isLast={false}
        isStreaming={false}
        onCopy={() => {}}
        copiedId={null}
      />
    );

    // Verify side rail container exists
    const sideRail = screen.getByTestId('message-side-rail');
    expect(sideRail).toBeInTheDocument();

    // Verify thinking block wrapper and tools wrapper inside the side rail
    const thinkingWrapper = screen.getByTestId('side-rail-thinking');
    const toolsWrapper = screen.getByTestId('side-rail-tools');

    expect(sideRail).toContainElement(thinkingWrapper);
    expect(sideRail).toContainElement(toolsWrapper);

    // Verify both tool call card and thinking block content are present
    const searchCard = screen.getByText('Search completed');
    expect(searchCard).toBeInTheDocument();

    const thoughtSummary = screen.getByText('Thought');
    expect(thoughtSummary).toBeInTheDocument();

    // Verify DOM node order: Thinking block MUST come FIRST, and Tool cards come AFTER it
    // DOCUMENT_POSITION_FOLLOWING (4) means toolsWrapper comes AFTER thinkingWrapper
    const position = thinkingWrapper.compareDocumentPosition(toolsWrapper);
    expect(Boolean(position & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);

    // Verify central response text is rendered cleanly outside the side rail
    const responseText = screen.getByText('Here is the final generated response.');
    expect(responseText).toBeInTheDocument();
    expect(sideRail).not.toContainElement(responseText);
  });

  it('renders thinking block centered in the middle until response starts, then moves it to the right side rail', async () => {
    const userMsg = {
      id: 'user-msg-1',
      role: 'user' as const,
      content: 'Explain quantum superposition in detail',
    };

    // Phase 1: Reasoning active, response has not started yet (content: '')
    const msgBeforeResponse = {
      id: 'msg-reasoning-1',
      role: 'assistant' as const,
      content: '',
      reasoning: 'Deconstructing quantum superposition equations and state vectors...',
      status: 'loading' as const,
      timestamp: Date.now(),
    };

    const { rerender } = render(
      <MessageBubble
        msg={msgBeforeResponse as any}
        previousMsg={userMsg as any}
        index={1}
        isLast={true}
        isStreaming={true}
        onCopy={() => {}}
        copiedId={null}
      />
    );

    // Centered thinking block must be in the middle of the response
    const centeredThinking = screen.getByTestId('centered-thinking');
    expect(centeredThinking).toBeInTheDocument();
    expect(centeredThinking).toHaveTextContent('Thinking....');

    // Right-side rail must NOT contain thinking block during reasoning before response starts
    expect(screen.queryByTestId('side-rail-thinking')).not.toBeInTheDocument();

    // Phase 2: Response generation begins (content arrives)
    const msgAfterResponseStarted = {
      id: 'msg-reasoning-1',
      role: 'assistant' as const,
      content: 'Quantum superposition is a fundamental principle of quantum mechanics.',
      reasoning: 'Deconstructing quantum superposition equations and state vectors...',
      status: 'loading' as const,
      timestamp: Date.now(),
    };

    rerender(
      <MessageBubble
        msg={msgAfterResponseStarted as any}
        previousMsg={userMsg as any}
        index={1}
        isLast={true}
        isStreaming={true}
        onCopy={() => {}}
        copiedId={null}
      />
    );

    // Centered thinking block is unmounted
    await waitFor(
      () => {
        expect(screen.queryByTestId('centered-thinking')).not.toBeInTheDocument();
      },
      { timeout: 4000 }
    );

    // Thinking block is now in the right-side rail!
    const sideRailThinking = screen.getByTestId('side-rail-thinking');
    expect(sideRailThinking).toBeInTheDocument();
    expect(screen.getByTestId('message-side-rail')).toContainElement(sideRailThinking);

    // Central response area contains the markdown content
    await waitFor(
      () => {
        expect(screen.getByText(/Quantum/)).toBeInTheDocument();
      },
      { timeout: 4000 }
    );
  });
});
