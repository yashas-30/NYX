import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  useSmoothTypewriter,
  safeSlice,
  balanceCodeFences,
  splitMarkdownBlocks,
} from '../features/chat/hooks/useSmoothTypewriter';

describe('useSmoothTypewriter hook', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('immediately returns full text when isStreaming is false', () => {
    const text = 'Hello world, this is a complete message.';
    const { result } = renderHook(() => useSmoothTypewriter(text, false));

    expect(result.current).toBe(text);
  });

  it('immediately reveals full text when isStreaming transitions from true to false', () => {
    let streaming = true;
    let text = 'Streaming model response';

    const { result, rerender } = renderHook(({ t, s }) => useSmoothTypewriter(t, s), {
      initialProps: { t: text, s: streaming },
    });

    // Mid-stream it starts at 0 or small length
    expect(result.current.length).toBeLessThanOrEqual(text.length);

    // End streaming
    streaming = false;
    rerender({ t: text, s: streaming });

    expect(result.current).toBe(text);
  });

  it('types out character-by-character smoothly during streaming', () => {
    const text = 'Hello';
    const { result } = renderHook(() => useSmoothTypewriter(text, true));

    expect(result.current).toBe('');

    // Advance by 30ms (first character interval)
    act(() => {
      vi.advanceTimersByTime(30);
    });

    expect(result.current.length).toBeGreaterThanOrEqual(1);
    expect(text.startsWith(result.current)).toBe(true);

    // Advance enough time to complete all 5 characters
    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(result.current).toBe('Hello');
  });

  it('types each single character without jumping 3 to 4 words at once', () => {
    const text = 'The quick brown fox jumps over the lazy dog';
    const { result } = renderHook(() => useSmoothTypewriter(text, true));

    const lengths: number[] = [];
    // Sample every 25ms over 300ms
    for (let i = 0; i < 12; i++) {
      act(() => {
        vi.advanceTimersByTime(25);
      });
      lengths.push(result.current.length);
    }

    // Verify lengths increase steadily without jumping by > 10 characters in a single 25ms tick
    for (let i = 1; i < lengths.length; i++) {
      const delta = lengths[i] - lengths[i - 1];
      expect(delta).toBeLessThanOrEqual(3);
    }
  });

  it('smoothly accepts new token deltas without jerky jumps or pauses', () => {
    let text = 'Quantum';
    const { result, rerender } = renderHook(({ t, s }) => useSmoothTypewriter(t, s), {
      initialProps: { t: text, s: true },
    });

    // Advance 60ms to type initial letters
    act(() => {
      vi.advanceTimersByTime(60);
    });
    const midLength = result.current.length;
    expect(midLength).toBeGreaterThan(0);
    expect(midLength).toBeLessThanOrEqual(text.length);

    // Next token chunk arrives from the model
    text = 'Quantum computing is';
    rerender({ t: text, s: true });

    // Advance time - should continue seamlessly typing single characters
    act(() => {
      vi.advanceTimersByTime(100);
    });

    expect(result.current.length).toBeGreaterThan(midLength);
    expect(text.startsWith(result.current)).toBe(true);

    // Advance enough time to finish full text
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(result.current).toBe('Quantum computing is');
  });

  it('accelerates gracefully for large backlogs to prevent lag accumulation', () => {
    const longText = 'A'.repeat(200);
    const { result } = renderHook(() => useSmoothTypewriter(longText, true));

    // Advance 300ms - large backlog should accelerate and clear in < 500ms
    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(result.current.length).toBeGreaterThan(30);

    act(() => {
      vi.advanceTimersByTime(1200);
    });

    expect(result.current.length).toBe(200);
  });

  it('properly balances unclosed markdown code fences mid-stream', () => {
    const textWithCode = '```typescript\nconst x = 10;';
    const { result } = renderHook(() => useSmoothTypewriter(textWithCode, true));

    // Fast-forward until part of the code block is typed
    act(() => {
      vi.advanceTimersByTime(500);
    });

    // Unclosed fence should be balanced with \n```
    if (result.current.includes('```')) {
      const fences = result.current.match(/```/g);
      expect(fences!.length % 2).toBe(0);
    }
  });

  it('handles empty or null text gracefully', () => {
    const { result } = renderHook(() => useSmoothTypewriter('', true));
    expect(result.current).toBe('');
  });

  it('handles text reset or shortening immediately', () => {
    let text = 'A long piece of text that gets cleared or replaced';
    const { result, rerender } = renderHook(({ t, s }) => useSmoothTypewriter(t, s), {
      initialProps: { t: text, s: true },
    });

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current.length).toBeGreaterThan(0);

    // Shorten text
    text = 'Short';
    rerender({ t: text, s: true });

    expect(result.current.length).toBeLessThanOrEqual('Short'.length);
  });
});

describe('safeSlice utility', () => {
  it('returns empty string for non-positive lengths', () => {
    expect(safeSlice('hello', 0)).toBe('');
    expect(safeSlice('hello', -5)).toBe('');
  });

  it('returns full string if length is greater than or equal to string length', () => {
    expect(safeSlice('hello', 5)).toBe('hello');
    expect(safeSlice('hello', 10)).toBe('hello');
  });

  it('slices normal ASCII text without alteration', () => {
    expect(safeSlice('hello world', 5)).toBe('hello');
  });

  it('preserves UTF-16 surrogate pairs (e.g. emojis) without tearing into replacement characters', () => {
    // 🚀 is 2 code units: \uD83D \uDE80
    const str = 'Hi 🚀!';
    // 'Hi ' has length 3.
    // Index 3 is \uD83D (high surrogate), index 4 is \uDE80 (low surrogate).
    // Slicing at length 4 lands on the high surrogate:
    const sliced = safeSlice(str, 4);
    // safeSlice must advance by 1 to include the low surrogate, yielding 'Hi 🚀' (length 5)
    expect(sliced).toBe('Hi 🚀');
    expect(sliced.length).toBe(5);
  });
});

describe('balanceCodeFences utility', () => {
  it('returns original string when code fences are even or absent', () => {
    expect(balanceCodeFences('hello world')).toBe('hello world');
    expect(balanceCodeFences('```ts\nconst a = 1;\n```')).toBe('```ts\nconst a = 1;\n```');
  });

  it('closes unclosed code fence with newline when ending without newline', () => {
    expect(balanceCodeFences('```python\nprint("hi")')).toBe('```python\nprint("hi")\n```');
  });

  it('closes unclosed code fence without extra newline when ending with newline', () => {
    expect(balanceCodeFences('```python\nprint("hi")\n')).toBe('```python\nprint("hi")\n```');
  });

  it('balances unclosed tilde code fences (~)', () => {
    expect(balanceCodeFences('~~~javascript\nconst a = 1;')).toBe(
      '~~~javascript\nconst a = 1;\n~~~'
    );
    expect(balanceCodeFences('~~~javascript\nconst a = 1;\n')).toBe(
      '~~~javascript\nconst a = 1;\n~~~'
    );
  });
});

describe('splitMarkdownBlocks utility', () => {
  it('returns empty completed and active blocks for empty input', () => {
    expect(splitMarkdownBlocks('')).toEqual({ completedBlocks: [], activeBlock: '' });
  });

  it('returns single block as activeBlock when still streaming and no double newline', () => {
    const text = 'This is paragraph one still being typed';
    expect(splitMarkdownBlocks(text)).toEqual({
      completedBlocks: [],
      activeBlock: text,
    });
  });

  it('splits completed paragraphs and keeps trailing paragraph active', () => {
    const text = 'Paragraph 1\n\nParagraph 2\n\nParagraph 3 is typing';
    const result = splitMarkdownBlocks(text);
    expect(result.completedBlocks).toEqual(['Paragraph 1', 'Paragraph 2']);
    expect(result.activeBlock).toBe('Paragraph 3 is typing');
  });

  it('treats all blocks as completed when ending with double newline', () => {
    const text = 'Paragraph 1\n\nParagraph 2\n\n';
    const result = splitMarkdownBlocks(text);
    expect(result.completedBlocks).toEqual(['Paragraph 1', 'Paragraph 2']);
    expect(result.activeBlock).toBe('');
  });

  it('does NOT prematurely complete paragraph on a single trailing newline', () => {
    const text = 'Paragraph 1\n';
    const result = splitMarkdownBlocks(text);
    expect(result.completedBlocks).toEqual([]);
    expect(result.activeBlock).toBe('Paragraph 1');
  });

  it('does NOT split paragraphs inside unclosed or closed code fences', () => {
    const text =
      'Introduction text\n\n```python\ndef foo():\n\n    # blank line inside code\n    return 42\n```\n\nConclusion text typing';
    const result = splitMarkdownBlocks(text);
    expect(result.completedBlocks).toEqual([
      'Introduction text',
      '```python\ndef foo():\n\n    # blank line inside code\n    return 42\n```',
    ]);
    expect(result.activeBlock).toBe('Conclusion text typing');
  });

  it('keeps code fence inside activeBlock if code fence is unclosed and streaming', () => {
    const text = 'Intro\n\n```typescript\nconst a = 1;\n\nconst b = 2;';
    const result = splitMarkdownBlocks(text);
    expect(result.completedBlocks).toEqual(['Intro']);
    expect(result.activeBlock).toBe('```typescript\nconst a = 1;\n\nconst b = 2;');
  });

  it('isolates closed code block into completedBlocks even without double newline preceding next paragraph', () => {
    const text = 'Intro\n\n```python\nprint(1)\n```\nNext paragraph is active';
    const result = splitMarkdownBlocks(text);
    expect(result.completedBlocks).toEqual(['Intro', '```python\nprint(1)\n```']);
    expect(result.activeBlock).toBe('Next paragraph is active');
  });

  it('correctly handles tilde (~~~) code blocks', () => {
    const text = 'Intro\n\n~~~json\n{"a": 1}\n~~~\nActive line';
    const result = splitMarkdownBlocks(text);
    expect(result.completedBlocks).toEqual(['Intro', '~~~json\n{"a": 1}\n~~~']);
    expect(result.activeBlock).toBe('Active line');
  });
});
