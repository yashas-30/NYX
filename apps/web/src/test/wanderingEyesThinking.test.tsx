import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { WanderingEyes } from '../components/loading-ui/wandering-eyes';
import { ThinkingBlock } from '../features/chat/components/ThinkingBlock';
import { MessageBubble } from '../features/chat/components/MessageBubble';
import { ChatMessage } from '@src/infrastructure/types';

describe('WanderingEyes Component', () => {
  it('renders with role="status" and accessibility label', () => {
    render(<WanderingEyes className="h-4 w-9" />);
    const el = screen.getByLabelText('Thinking');
    expect(el).toBeInTheDocument();
    expect(el).toHaveAttribute('role', 'status');
    expect(el.classList.contains('h-4')).toBe(true);
    expect(el.classList.contains('w-9')).toBe(true);
  });
});

describe('ThinkingBlock Integration', () => {
  it('renders ThinkingOrb (not WanderingEyes) when reasoning is active (isComplete=false)', async () => {
    render(
      <ThinkingBlock
        content="Analyzing the architecture and calculating token budgets..."
        isComplete={false}
      />
    );

    // WanderingEyes must NOT be in the thinking card
    expect(screen.queryByLabelText('Thinking')).not.toBeInTheDocument();
    expect(screen.getByText('Thinking....')).toBeInTheDocument();
    await waitFor(
      () => {
        expect(screen.getByText(/Analyzing the architecture/)).toBeInTheDocument();
      },
      { timeout: 4000 }
    );
  });

  it('unmounts active state and displays duration when reasoning completes (isComplete=true)', () => {
    render(
      <ThinkingBlock content="Analyzed the architecture." isComplete={true} thinkingTimeMs={1500} />
    );

    // WanderingEyes should not be in ThinkingBlock
    expect(screen.queryByLabelText('Thinking')).not.toBeInTheDocument();
    expect(screen.getByText('Thought for 1.5s')).toBeInTheDocument();
  });

  it('toggles expansion when clicking the thinking pill', async () => {
    render(
      <ThinkingBlock
        content="Analyzed the architecture in detail."
        isComplete={true}
        thinkingTimeMs={2000}
      />
    );

    const button = screen.getByRole('button');
    expect(screen.queryByText('Analyzed the architecture in detail.')).not.toBeInTheDocument();

    fireEvent.click(button);
    expect(screen.getByText('Analyzed the architecture in detail.')).toBeInTheDocument();

    fireEvent.click(button);
    await waitFor(
      () => {
        expect(screen.queryByText('Analyzed the architecture in detail.')).not.toBeInTheDocument();
      },
      { timeout: 4000 }
    );
  });
});

describe('Full Multi-Phase Vision and Reasoning Lifecycle', () => {
  const defaultHandlers = {
    onCopy: vi.fn(),
    copiedId: null,
  };

  it('transitions: AnalyzingImage (image analysis) -> WanderingEyes (reasoning) -> TwinOrbit (response generation) -> DuckyIcon (complete)', () => {
    const userMsg: ChatMessage = {
      id: 'user-img-1',
      role: 'user',
      content: 'Describe what you see in detail and deduce the location',
      images: [
        {
          name: 'landscape.jpg',
          mimeType: 'image/jpeg',
          data: 'base64imagedata',
        },
      ],
    };

    // Phase 1: Image is being analysed by local or cloud model
    const assistantPhase1: ChatMessage = {
      id: 'asst-1',
      role: 'assistant',
      content: '',
      status: 'loading',
    };

    const { rerender } = render(
      <MessageBubble
        msg={assistantPhase1}
        previousMsg={userMsg}
        index={1}
        isLast={true}
        isStreaming={true}
        {...defaultHandlers}
      />
    );

    // Shows AnalyzingImage icon during image analysis
    expect(screen.getByLabelText('Analyzing image')).toBeInTheDocument();
    expect(screen.queryByLabelText('Thinking')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Generating...')).not.toBeInTheDocument();

    // Phase 2: Image has been analysed; model is reasoning (reasoning button is ON, reasoning tokens streaming)
    const assistantPhase2: ChatMessage = {
      id: 'asst-1',
      role: 'assistant',
      content: '',
      reasoning:
        'I can see distinctive rock formations typical of Bryce Canyon. Looking closely at the strata...',
      status: 'loading',
    };

    rerender(
      <MessageBubble
        msg={assistantPhase2}
        previousMsg={userMsg}
        index={1}
        isLast={true}
        isStreaming={true}
        {...defaultHandlers}
      />
    );

    // AnalyzingImage icon unmounts; ThinkingBlock renders with WanderingEyes!
    expect(screen.queryByLabelText('Analyzing image')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Thinking')).toBeInTheDocument();
    expect(screen.getByText('Thinking....')).toBeInTheDocument();

    // Phase 3: Model ends reasoning and starts generating the response
    const assistantPhase3: ChatMessage = {
      id: 'asst-1',
      role: 'assistant',
      content:
        'Based on the unique hoodoo formations and geological layers, this photo was taken at Bryce Canyon National Park.',
      reasoning:
        'I can see distinctive rock formations typical of Bryce Canyon. Looking closely at the strata...',
      status: 'loading',
    };

    rerender(
      <MessageBubble
        msg={assistantPhase3}
        previousMsg={userMsg}
        index={1}
        isLast={true}
        isStreaming={true}
        {...defaultHandlers}
      />
    );

    // WanderingEyes unmounts (reasoning ended, thinking is complete)
    expect(screen.queryByLabelText('Thinking')).not.toBeInTheDocument();
    // TwinOrbit loader appears in avatar position while generating response!
    expect(screen.getByTitle('Generating...')).toBeInTheDocument();
    expect(screen.getByText('Loading')).toBeInTheDocument();

    // Phase 4: Response generation complete
    const assistantPhase4: ChatMessage = {
      id: 'asst-1',
      role: 'assistant',
      content:
        'Based on the unique hoodoo formations and geological layers, this photo was taken at Bryce Canyon National Park.',
      reasoning:
        'I can see distinctive rock formations typical of Bryce Canyon. Looking closely at the strata...',
      status: 'success',
      thinkingTimeMs: 2200,
    };

    rerender(
      <MessageBubble
        msg={assistantPhase4}
        previousMsg={userMsg}
        index={1}
        isLast={true}
        isStreaming={false}
        {...defaultHandlers}
      />
    );

    // TwinOrbit unmounts, DuckyIcon avatar appears
    expect(screen.queryByText('Loading')).not.toBeInTheDocument();
    expect(screen.getAllByTitle(/NYX/i).length).toBeGreaterThan(0);
  });

  it('for text-only message: WanderingEyes (reasoning) -> TwinOrbit (response generating) -> DuckyIcon (complete)', () => {
    const userMsg: ChatMessage = {
      id: 'user-txt-1',
      role: 'user',
      content: 'Calculate the factorial of 10 and explain each step',
    };

    // Reasoning phase
    const assistantReasoning: ChatMessage = {
      id: 'asst-2',
      role: 'assistant',
      content: '',
      reasoning: 'Calculating 10! = 10 * 9 * 8 * 7 * 6 * 5 * 4 * 3 * 2 * 1...',
      status: 'loading',
    };

    const { rerender } = render(
      <MessageBubble
        msg={assistantReasoning}
        previousMsg={userMsg}
        index={1}
        isLast={true}
        isStreaming={true}
        {...defaultHandlers}
      />
    );

    // Shows WanderingEyes during thinking
    expect(screen.getByLabelText('Thinking')).toBeInTheDocument();
    expect(screen.getByText('Thinking....')).toBeInTheDocument();

    // Response generation phase
    const assistantGenerating: ChatMessage = {
      id: 'asst-2',
      role: 'assistant',
      content: 'The factorial of 10 is 3,628,800.',
      reasoning: 'Calculating 10! = 10 * 9 * 8 * 7 * 6 * 5 * 4 * 3 * 2 * 1...',
      status: 'loading',
    };

    rerender(
      <MessageBubble
        msg={assistantGenerating}
        previousMsg={userMsg}
        index={1}
        isLast={true}
        isStreaming={true}
        {...defaultHandlers}
      />
    );

    // TwinOrbit appears while generating
    expect(screen.getByTitle('Generating...')).toBeInTheDocument();
    expect(screen.getByText('Loading')).toBeInTheDocument();

    // Completed phase
    const assistantComplete: ChatMessage = {
      id: 'asst-2',
      role: 'assistant',
      content: 'The factorial of 10 is 3,628,800.',
      reasoning: 'Calculating 10! = 10 * 9 * 8 * 7 * 6 * 5 * 4 * 3 * 2 * 1...',
      status: 'success',
      thinkingTimeMs: 1200,
    };

    rerender(
      <MessageBubble
        msg={assistantComplete}
        previousMsg={userMsg}
        index={1}
        isLast={true}
        isStreaming={false}
        {...defaultHandlers}
      />
    );

    expect(screen.queryByText('Loading')).not.toBeInTheDocument();
    expect(screen.getAllByTitle(/NYX/i).length).toBeGreaterThan(0);
  });

  it('automatically closes the thinking block when reasoning finishes (isComplete becomes true or response content arrives)', async () => {
    const { rerender } = render(
      <ThinkingBlock
        content="Deriving mathematical proofs for the user query..."
        isComplete={false}
      />
    );

    // While thinking is active, the block is open
    await waitFor(
      () => {
        expect(screen.getByText(/Deriving mathematical proofs/)).toBeInTheDocument();
      },
      { timeout: 4000 }
    );

    // Reasoning finishes: responseContent starts arriving and isComplete becomes true
    rerender(
      <ThinkingBlock
        content="Deriving mathematical proofs for the user query..."
        responseContent="Here is the step-by-step mathematical proof."
        isComplete={true}
        thinkingTimeMs={1800}
      />
    );

    // The thinking block auto-closes (reasoning content is collapsed)
    await waitFor(
      () => {
        expect(screen.queryByText(/Deriving mathematical proofs/)).not.toBeInTheDocument();
      },
      { timeout: 4000 }
    );

    // Pill displays thought duration and can still be manually expanded by user
    expect(screen.getByText('Thought for 1.8s')).toBeInTheDocument();
    const button = screen.getByRole('button');
    fireEvent.click(button);
    expect(screen.getByText(/Deriving mathematical proofs/)).toBeInTheDocument();
  });

  it('switches from WanderingEyes to TwinOrbit immediately when response begins streaming outside thinking block even if isThinking was previously active', async () => {
    const userMsg: ChatMessage = {
      id: 'user-stream-1',
      role: 'user',
      content: 'Explain quantum entanglement',
    };

    // Phase A: Model is reasoning in thinking block (isThinking: true, content: '')
    const reasoningMsg: ChatMessage = {
      id: 'asst-stream-1',
      role: 'assistant',
      content: '',
      reasoning: 'Entanglement implies non-local correlations between particles...',
      status: 'loading',
      isThinking: true,
    } as any;

    const { rerender } = render(
      <MessageBubble
        msg={reasoningMsg}
        previousMsg={userMsg}
        index={1}
        isLast={true}
        isStreaming={true}
        {...defaultHandlers}
      />
    );

    // Blinking eye (WanderingEyes) shows ONLY while model is reasoning
    expect(screen.getByLabelText('Thinking')).toBeInTheDocument();
    expect(screen.queryByTitle('Generating...')).not.toBeInTheDocument();

    // Phase B: Model begins streaming actual response outside thinking block
    const responseStreamingMsg: ChatMessage = {
      id: 'asst-stream-1',
      role: 'assistant',
      content: 'Quantum entanglement is a phenomenon where particles share quantum states...',
      reasoning: 'Entanglement implies non-local correlations between particles...',
      status: 'loading',
      isThinking: true, // even if residual isThinking flag is present on the stream object
    } as any;

    rerender(
      <MessageBubble
        msg={responseStreamingMsg}
        previousMsg={userMsg}
        index={1}
        isLast={true}
        isStreaming={true}
        {...defaultHandlers}
      />
    );

    // WanderingEyes MUST be unmounted; TwinOrbit MUST be shown with "Generating..."
    expect(screen.queryByLabelText('Thinking')).not.toBeInTheDocument();
    expect(screen.getByTitle('Generating...')).toBeInTheDocument();
    expect(screen.getByText('Loading')).toBeInTheDocument();
    await waitFor(
      () => {
        expect(screen.getByText(/Quantum entanglement/)).toBeInTheDocument();
      },
      { timeout: 4000 }
    );
  });
});
