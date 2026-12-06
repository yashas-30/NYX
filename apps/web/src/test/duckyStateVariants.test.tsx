import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

vi.mock('lottie-web', () => ({
  default: {
    loadAnimation: vi.fn(() => ({
      destroy: vi.fn(),
      setSpeed: vi.fn(),
      goToAndStop: vi.fn(),
      goToAndPlay: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      totalFrames: 180,
    })),
  },
}));

beforeEach(() => {
  if (typeof window !== 'undefined') {
    (window as any).IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

import { DuckyIcon } from '../components/loading-ui/DuckyIcon';
import {
  ErrorRenderer,
  classifyErrorMessage,
} from '../features/chat/components/MessageBubble/ErrorRenderer';
import { MessageBubble } from '../features/chat/components/MessageBubble';
import { ChatMessage } from '../infrastructure/types';

describe('classifyErrorMessage', () => {
  it('correctly classifies daily quota errors', () => {
    const geminiDailyQuota =
      "Resource has been exhausted (check quota). Quota exceeded for quota metric 'Generate Content API requests per day'";
    expect(classifyErrorMessage(geminiDailyQuota).isDailyQuota).toBe(true);
    expect(classifyErrorMessage(geminiDailyQuota).isRateLimit).toBe(false);

    const openaiQuota =
      'You exceeded your current quota, please check your plan and billing details';
    expect(classifyErrorMessage(openaiQuota).isDailyQuota).toBe(true);

    const claudeCredits = 'Your credit balance is too low to access the Claude API';
    expect(classifyErrorMessage(claudeCredits).isDailyQuota).toBe(true);

    const genericDailyLimit = 'Daily limit reached for free tier';
    expect(classifyErrorMessage(genericDailyLimit).isDailyQuota).toBe(true);

    const openRouterCredits =
      'Request failed (402): This request requires more credits, or fewer max_tokens. You requested up to 16384 tokens, but can only afford 413. To increase, visit https://openrouter.ai/settings/credits and upgrade to a paid account';
    expect(classifyErrorMessage(openRouterCredits).isDailyQuota).toBe(true);
    expect(classifyErrorMessage(openRouterCredits).isRateLimit).toBe(false);

    const openRouterInsufficient = 'Request failed (402): User has insufficient credits';
    expect(classifyErrorMessage(openRouterInsufficient).isDailyQuota).toBe(true);
    expect(classifyErrorMessage(openRouterInsufficient).isRateLimit).toBe(false);
  });

  it('correctly classifies rate limit (429) errors without daily quota', () => {
    const rateLimit429 = 'Request failed (429): Too many requests. Please retry in 20s.';
    expect(classifyErrorMessage(rateLimit429).isRateLimit).toBe(true);
    expect(classifyErrorMessage(rateLimit429).isDailyQuota).toBe(false);

    const googleStudioRateLimit =
      'Google AI Studio rate limit (429 - RESOURCE_EXHAUSTED): You exceeded your current quota, please check your plan and billing details. Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 20, model: gemini-3.7-flash. Please retry in 9.708689312s.';
    expect(classifyErrorMessage(googleStudioRateLimit).isRateLimit).toBe(true);
    expect(classifyErrorMessage(googleStudioRateLimit).isDailyQuota).toBe(false);

    const highDemand =
      'The server is currently experiencing high demand. Please try again shortly.';
    expect(classifyErrorMessage(highDemand).isRateLimit).toBe(true);

    const generic429 = 'Error: 429 Too Many Requests';
    expect(classifyErrorMessage(generic429).isRateLimit).toBe(true);
  });

  it('correctly classifies model not found errors', () => {
    const notFound = "Request failed (404): Model 'gemini-1.0-ultra' not found";
    const res = classifyErrorMessage(notFound);
    expect(res.isModelNotFound).toBe(true);
    expect(res.isDailyQuota).toBe(false);
    expect(res.isRateLimit).toBe(false);

    const deprecated =
      'This model models/gemini-2.0-flash is no longer available. Please update your code to use models/gemini-3.6-flash';
    const depRes = classifyErrorMessage(deprecated);
    expect(depRes.isModelNotFound).toBe(true);
    expect(depRes.isDailyQuota).toBe(false);
    expect(depRes.isRateLimit).toBe(false);
  });

  it('returns false for all flags on generic errors', () => {
    const generic = 'Network connection lost';
    const res = classifyErrorMessage(generic);
    expect(res.isDailyQuota).toBe(false);
    expect(res.isRateLimit).toBe(false);
    expect(res.isModelNotFound).toBe(false);
  });
});

describe('ErrorRenderer Component', () => {
  it('renders daily quota exceeded state with professional copy', () => {
    render(
      <ErrorRenderer content="Quota exceeded for quota metric 'Generate Content API requests per day'" />
    );

    expect(screen.getByText('Daily Quota Exceeded')).toBeInTheDocument();
    expect(screen.getByText('Quota Exceeded')).toBeInTheDocument();
    expect(
      screen.getByText(
        /Daily quota exceeded\. Please change the provider or switch to an offline local model/i
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Switch provider or choose a local GGUF model to continue/i)
    ).toBeInTheDocument();
  });

  it('renders rate limit exceeded state with professional copy', () => {
    render(
      <ErrorRenderer content="Request failed (429): Rate limit exceeded. Too many requests." />
    );

    expect(screen.getByText('Rate Limit Exceeded')).toBeInTheDocument();
    expect(screen.getByText('Too Many Requests (429)')).toBeInTheDocument();
    expect(
      screen.getByText(
        /Too many requests have been sent in a short period\. Rate limit exceeded\./i
      )
    ).toBeInTheDocument();
    expect(screen.getByText(/Wait a moment or switch to an alternate model/i)).toBeInTheDocument();
  });
});

describe('DuckyIcon Variants', () => {
  it('renders default variant with assistant title and aria label', () => {
    const { container } = render(<DuckyIcon variant="default" className="w-14 h-14" />);
    const div = container.firstChild;
    expect(div).toHaveAttribute('title', 'NYX Assistant (Hover to animate)');
    expect(div).toHaveAttribute('aria-label', 'NYX Response Icon');
  });

  it('renders quota-exceeded variant with quota title and aria label', () => {
    const { container } = render(<DuckyIcon variant="quota-exceeded" className="w-14 h-14" />);
    const div = container.firstChild;
    expect(div).toHaveAttribute('title', 'Daily Quota Exceeded');
    expect(div).toHaveAttribute('aria-label', 'Daily Quota Exceeded Icon');
  });

  it('renders rate-limit variant with rate limit title and aria label', () => {
    const { container } = render(<DuckyIcon variant="rate-limit" className="w-14 h-14" />);
    const div = container.firstChild;
    expect(div).toHaveAttribute('title', 'Rate Limit Exceeded');
    expect(div).toHaveAttribute('aria-label', 'Rate Limit Exceeded Icon');
  });

  it('renders stopped variant with stopped title and aria label', () => {
    const { container } = render(<DuckyIcon variant="stopped" className="w-14 h-14" />);
    const div = container.firstChild;
    expect(div).toHaveAttribute('title', 'Generation Stopped');
    expect(div).toHaveAttribute('aria-label', 'Generation Stopped Icon');
  });
});

describe('MessageBubble Stopped Attribution & Avatar Variants', () => {
  it('displays "You stopped the response generation." when stopped by user', () => {
    const stoppedMsg: ChatMessage = {
      id: 'msg-stopped-user',
      role: 'assistant',
      content: 'Partial generated text...',
      status: 'stopped',
      metadata: { stoppedBy: 'user' },
    };

    render(
      <MessageBubble
        msg={stoppedMsg}
        index={0}
        isLast={true}
        isStreaming={false}
        onCopy={() => {}}
        copiedId={null}
      />
    );

    expect(screen.getByText('You stopped the response generation.')).toBeInTheDocument();
    expect(screen.getAllByTitle('Generation Stopped').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Generation Stopped Icon')).toBeInTheDocument();
  });

  it('displays "Model stopped generation." when stopped by model metadata', () => {
    const stoppedMsg: ChatMessage = {
      id: 'msg-stopped-model',
      role: 'assistant',
      content: 'Partial generated text...',
      status: 'stopped',
      metadata: { stoppedBy: 'model' },
    };

    render(
      <MessageBubble
        msg={stoppedMsg}
        index={0}
        isLast={true}
        isStreaming={false}
        onCopy={() => {}}
        copiedId={null}
      />
    );

    expect(screen.getByText('Model stopped generation.')).toBeInTheDocument();
    expect(screen.getAllByTitle('Generation Stopped').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Generation Stopped Icon')).toBeInTheDocument();
  });

  it('displays "Model stopped generation." when model cutoff or safety filter is in content', () => {
    const stoppedMsg: ChatMessage = {
      id: 'msg-stopped-filter',
      role: 'assistant',
      content: 'Text before cutoff\n\n*(Generation stopped: safety filter triggered)*',
      status: 'stopped',
    };

    render(
      <MessageBubble
        msg={stoppedMsg}
        index={0}
        isLast={true}
        isStreaming={false}
        onCopy={() => {}}
        copiedId={null}
      />
    );

    expect(screen.getByText('Model stopped generation.')).toBeInTheDocument();
    expect(screen.getAllByTitle('Generation Stopped').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Generation Stopped Icon')).toBeInTheDocument();
  });

  it('renders daily quota ducky avatar when message has quota error', () => {
    const quotaMsg: ChatMessage = {
      id: 'msg-quota-error',
      role: 'assistant',
      content: "Quota exceeded for quota metric 'Generate Content API requests per day'",
      status: 'error',
    };

    render(
      <MessageBubble
        msg={quotaMsg}
        index={0}
        isLast={true}
        isStreaming={false}
        onCopy={() => {}}
        copiedId={null}
      />
    );

    expect(screen.getAllByTitle('Daily Quota Exceeded').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Daily Quota Exceeded Icon')).toBeInTheDocument();
    expect(screen.getByText('Daily Quota Exceeded')).toBeInTheDocument();
    expect(
      screen.getByText(
        /Daily quota exceeded\. Please change the provider or switch to an offline local model/i
      )
    ).toBeInTheDocument();
  });

  it('renders rate limit ducky avatar when message has 429 rate limit error', () => {
    const rateLimitMsg: ChatMessage = {
      id: 'msg-rate-limit-error',
      role: 'assistant',
      content: 'Request failed (429): Too many requests in 1 minute.',
      status: 'error',
    };

    render(
      <MessageBubble
        msg={rateLimitMsg}
        index={0}
        isLast={true}
        isStreaming={false}
        onCopy={() => {}}
        copiedId={null}
      />
    );

    expect(screen.getAllByTitle('Rate Limit Exceeded').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Rate Limit Exceeded Icon')).toBeInTheDocument();
    expect(screen.getByText('Rate Limit Exceeded')).toBeInTheDocument();
    expect(
      screen.getByText(
        /Too many requests have been sent in a short period\. Rate limit exceeded\./i
      )
    ).toBeInTheDocument();
  });

  it('renders ChubbyDuckMascot response icon when assistant response is successful', () => {
    const successMsg: ChatMessage = {
      id: 'msg-success-resp',
      role: 'assistant',
      content: 'Here is the completed response to your query.',
      status: 'success',
    };

    render(
      <MessageBubble
        msg={successMsg}
        index={0}
        isLast={true}
        isStreaming={false}
        onCopy={() => {}}
        copiedId={null}
      />
    );

    expect(screen.getByLabelText('Chubby Yellow Duck Mascot')).toBeInTheDocument();
    expect(
      screen.getAllByTitle('NYX Assistant (Hover to track, click to boop)').length
    ).toBeGreaterThan(0);
  });

  it('renders DuckyIcon error avatar when message has an engine execution error', () => {
    const engineErrorMsg: ChatMessage = {
      id: 'msg-engine-error',
      role: 'assistant',
      content: 'Error: Engine execution failed. Unexpected engine termination.',
      status: 'error',
    };

    render(
      <MessageBubble
        msg={engineErrorMsg}
        index={0}
        isLast={true}
        isStreaming={false}
        onCopy={() => {}}
        copiedId={null}
      />
    );

    expect(screen.getByLabelText('NYX Response Icon')).toBeInTheDocument();
    expect(screen.getAllByTitle('Execution Engine Alert').length).toBeGreaterThan(0);
    expect(screen.getByText('Execution Engine Alert')).toBeInTheDocument();
  });
});

describe('Session Persistence: Restored Error & Stopped Messages Across App Restarts', () => {
  it('renders restored error message with quota-exceeded ducky avatar and ErrorRenderer', () => {
    // Simulating message restored from SQLite / localStorage after app restart
    const restoredErrorMsg: ChatMessage = {
      id: 'restored-quota-err',
      role: 'assistant',
      content:
        "Resource has been exhausted (check quota). Quota exceeded for quota metric 'Generate Content API requests per day'",
      status: 'error',
      timestamp: 1726000000000,
    };

    render(
      <MessageBubble
        msg={restoredErrorMsg}
        index={1}
        isLast={true}
        isStreaming={false}
        onCopy={() => {}}
        copiedId={null}
      />
    );

    expect(screen.getAllByTitle('Daily Quota Exceeded').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Daily Quota Exceeded Icon')).toBeInTheDocument();
    expect(screen.getByText('Daily Quota Exceeded')).toBeInTheDocument();
    expect(screen.getByText('Quota Exceeded')).toBeInTheDocument();
  });

  it('renders restored rate-limit error message with rate-limit ducky avatar and ErrorRenderer', () => {
    const restoredRateLimitMsg: ChatMessage = {
      id: 'restored-429-err',
      role: 'assistant',
      content: 'Request failed (429): Rate limit exceeded. Too many requests in 1 minute.',
      status: 'error',
      timestamp: 1726000001000,
    };

    render(
      <MessageBubble
        msg={restoredRateLimitMsg}
        index={1}
        isLast={true}
        isStreaming={false}
        onCopy={() => {}}
        copiedId={null}
      />
    );

    expect(screen.getAllByTitle('Rate Limit Exceeded').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Rate Limit Exceeded Icon')).toBeInTheDocument();
    expect(screen.getByText('Rate Limit Exceeded')).toBeInTheDocument();
    expect(screen.getByText('Too Many Requests (429)')).toBeInTheDocument();
  });

  it('renders restored stopped message with stopped ducky avatar and user stopped notice', () => {
    const restoredStoppedMsg: ChatMessage = {
      id: 'restored-stopped-user',
      role: 'assistant',
      content: 'Partial response content before user stopped...',
      status: 'stopped',
      metadata: { stoppedBy: 'user' },
      timestamp: 1726000002000,
    };

    render(
      <MessageBubble
        msg={restoredStoppedMsg}
        index={1}
        isLast={true}
        isStreaming={false}
        onCopy={() => {}}
        copiedId={null}
      />
    );

    expect(screen.getAllByTitle('Generation Stopped').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Generation Stopped Icon')).toBeInTheDocument();
    expect(screen.getByText('You stopped the response generation.')).toBeInTheDocument();
  });

  it('renders restored stopped message with model stopped notice when stoppedBy is model', () => {
    const restoredStoppedModelMsg: ChatMessage = {
      id: 'restored-stopped-model',
      role: 'assistant',
      content: 'Partial content before model reached token limit...',
      status: 'stopped',
      metadata: { stoppedBy: 'model' },
      timestamp: 1726000003000,
    };

    render(
      <MessageBubble
        msg={restoredStoppedModelMsg}
        index={1}
        isLast={true}
        isStreaming={false}
        onCopy={() => {}}
        copiedId={null}
      />
    );

    expect(screen.getAllByTitle('Generation Stopped').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Generation Stopped Icon')).toBeInTheDocument();
    expect(screen.getByText('Model stopped generation.')).toBeInTheDocument();
  });

  it('fallbacks gracefully for legacy restored error message missing status field', () => {
    // If a message was persisted prior to migration without status field, content classification recovers it
    const legacyErrorMsg: ChatMessage = {
      id: 'legacy-quota-err',
      role: 'assistant',
      content:
        "Error: Resource has been exhausted (check quota). Quota exceeded for quota metric 'Generate Content API requests per day'",
      timestamp: 1726000004000,
    };

    render(
      <MessageBubble
        msg={legacyErrorMsg}
        index={1}
        isLast={true}
        isStreaming={false}
        onCopy={() => {}}
        copiedId={null}
      />
    );

    expect(screen.getAllByTitle('Daily Quota Exceeded').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Daily Quota Exceeded Icon')).toBeInTheDocument();
    expect(screen.getByText('Daily Quota Exceeded')).toBeInTheDocument();
  });
});
