import { useState, useEffect, useRef } from 'react';

/**
 * Slices a string safely without splitting UTF-16 surrogate pairs (e.g. emojis or astral plane symbols).
 */
export function safeSlice(str: string, length: number): string {
  if (length <= 0) return '';
  if (length >= str.length) return str;
  // If the character immediately preceding the boundary is a high surrogate (0xD800-0xDBFF),
  // advance by 1 to include the trailing low surrogate (0xDC00-0xDFFF).
  const lastCode = str.charCodeAt(length - 1);
  if (lastCode >= 0xd800 && lastCode <= 0xdbff && length < str.length) {
    return str.slice(0, length + 1);
  }
  return str.slice(0, length);
}

/**
 * Balance unclosed markdown code fences so ReactMarkdown / syntax highlighters
 * don't crash, flicker, or shift layout mid-stream.
 */
export function balanceCodeFences(str: string): string {
  const backtickFences = str.match(/```/g);
  if (backtickFences && backtickFences.length % 2 !== 0) {
    return str.endsWith('\n') ? str + '```' : str + '\n```';
  }
  const tildeFences = str.match(/~~~/g);
  if (tildeFences && tildeFences.length % 2 !== 0) {
    return str.endsWith('\n') ? str + '~~~' : str + '\n~~~';
  }
  return str;
}

/**
 * Splits markdown content into completed blocks (paragraphs/code-fences) and an active trailing block.
 * Blocks are separated by double newlines outside of unclosed code fences or by closed code fence boundaries.
 */
export function splitMarkdownBlocks(markdown: string): {
  completedBlocks: string[];
  activeBlock: string;
} {
  if (!markdown) {
    return { completedBlocks: [], activeBlock: '' };
  }

  const lines = markdown.split(/\r?\n/);
  const blocks: string[] = [];
  let currentLines: string[] = [];
  let inCodeFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trimStart();

    if (inCodeFence) {
      currentLines.push(line);
      if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
        inCodeFence = false;
        blocks.push(currentLines.join('\n'));
        currentLines = [];
      }
      continue;
    }

    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      if (currentLines.length > 0) {
        blocks.push(currentLines.join('\n'));
        currentLines = [];
      }
      inCodeFence = true;
      currentLines.push(line);
      continue;
    }

    if (trimmed === '') {
      if (currentLines.length > 0) {
        blocks.push(currentLines.join('\n'));
        currentLines = [];
      }
    } else {
      currentLines.push(line);
    }
  }

  if (currentLines.length > 0) {
    blocks.push(currentLines.join('\n'));
  }

  if (blocks.length === 0) {
    return { completedBlocks: [], activeBlock: '' };
  }

  const endsWithClosedFence =
    !inCodeFence && /(?:```|~~~)[ \t]*\r?\n?$/.test(markdown.trimEnd());
  const endsWithBlankLine = !inCodeFence && /\n[ \t]*\r?\n$/.test(markdown);

  if (endsWithClosedFence || endsWithBlankLine) {
    return {
      completedBlocks: blocks,
      activeBlock: '',
    };
  }

  if (blocks.length === 1) {
    return { completedBlocks: [], activeBlock: blocks[0] };
  }

  return {
    completedBlocks: blocks.slice(0, -1),
    activeBlock: blocks[blocks.length - 1],
  };
}

/**
 * Calculate adaptive interval per character in milliseconds based on buffer backlog.
 *
 * Pacing curve:
 * - Tiny backlog (1-5 chars): ~24ms per char (~42 chars/sec) to bridge inter-token arrival gaps smoothly.
 * - Small backlog (6-20 chars): smoothly ramps from ~24ms down to ~18ms (~55 chars/sec).
 * - Moderate backlog (21-50 chars): ramps from ~18ms down to ~12ms (~80 chars/sec).
 * - Large backlog (51-80 chars): ramps from ~12ms down to ~6ms (~160 chars/sec).
 * - Massive backlog (>80 chars): ramps from ~6ms down to 2-3ms (~300-500 chars/sec).
 */
function getCharIntervalMs(backlog: number): number {
  if (backlog <= 5) {
    return 20;
  }
  if (backlog <= 20) {
    return 20 - (backlog - 5) * 0.4;
  }
  if (backlog <= 50) {
    return 14 - (backlog - 20) * 0.2;
  }
  if (backlog <= 80) {
    return 8 - (backlog - 50) * 0.15;
  }
  if (backlog <= 150) {
    return Math.max(2, 4 - (backlog - 80) * 0.03);
  }
  return 1;
}

/**
 * High-performance, adaptive RAF typewriter hook for LLM streaming.
 *
 * Smoothly interpolates text chunk arrivals into a fluid, character-by-character stream:
 * - True typewriter cadence: types single letters continuously without chunky bursts
 * - High-precision accumulator: preserves millisecond fractions across frames for jitter-free cadence
 * - Continuous playback: incoming token chunks feed into the active loop without canceling or resetting RAF
 * - Dynamic pacing interpolation: adapts character interval based on backlog to eliminate inter-token pauses
 * - Zero lag accumulation: automatically accelerates if backlog grows (e.g. fast token bursts or prefill)
 * - Auto fence-balancing: ensures unclosed ``` blocks don't tear the markdown parser mid-stream
 * - Instant completion: immediately reveals all text when streaming finishes
 */
export function useSmoothTypewriter(text: string, isStreaming: boolean): string {
  const [displayedLength, setDisplayedLength] = useState(() =>
    isStreaming ? 0 : text?.length || 0
  );

  const textRef = useRef(text);
  textRef.current = text;

  const displayedLengthRef = useRef(displayedLength);
  displayedLengthRef.current = displayedLength;

  const lastFrameTimeRef = useRef<number>(0);
  const accumulatorRef = useRef<number>(0);
  const rafIdRef = useRef<number | null>(null);

  useEffect(() => {
    // 1. If not streaming, immediately reveal all text with zero delay
    if (!isStreaming) {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      lastFrameTimeRef.current = 0;
      accumulatorRef.current = 0;
      setDisplayedLength(text?.length || 0);
      return;
    }

    // 2. Empty text handling
    if (!text) {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      lastFrameTimeRef.current = 0;
      accumulatorRef.current = 0;
      setDisplayedLength(0);
      return;
    }

    // 3. If text was shortened or reset (e.g. new message / branch change)
    if (displayedLengthRef.current > text.length) {
      displayedLengthRef.current = text.length;
      setDisplayedLength(text.length);
      accumulatorRef.current = 0;
      return;
    }

    // 4. Animation loop: reads continuously from textRef.current
    const animate = (timestamp: number) => {
      const currentTarget = textRef.current || '';
      const targetLen = currentTarget.length;
      let currentLen = displayedLengthRef.current;

      if (currentLen >= targetLen) {
        rafIdRef.current = null;
        lastFrameTimeRef.current = 0;
        accumulatorRef.current = 0;
        return;
      }

      const now = timestamp || performance.now();
      const lastTime = lastFrameTimeRef.current || now;
      // Clamp elapsed time to 100ms to prevent huge runaway catchup if tab was backgrounded
      const elapsed = Math.min(100, Math.max(0, now - lastTime));
      lastFrameTimeRef.current = now;

      let accumulator = accumulatorRef.current + elapsed;
      const backlog = targetLen - currentLen;
      const charIntervalMs = getCharIntervalMs(backlog);

      let charsToAdvance = 0;
      // Adaptive dynamic scaling: smoothly accelerates when backlog grows
      // so streaming never lags behind fast local/cloud models.
      const stepSize =
        backlog > 160
          ? Math.max(8, Math.floor(backlog / 8))
          : backlog > 80
            ? Math.max(3, Math.floor(backlog / 25))
            : backlog > 50
              ? 2
              : 1;

      // Consume accumulator time by advancing character-by-character
      while (accumulator >= charIntervalMs && currentLen + charsToAdvance < targetLen) {
        accumulator -= charIntervalMs;
        charsToAdvance += stepSize;
      }

      // If just starting out from 0 with backlog, immediately show the first "word" (~8 chars)
      // for a snappy response feel — comparable to Claude's first-token UX.
      if (charsToAdvance === 0 && currentLen === 0 && targetLen > 0) {
        charsToAdvance = Math.min(8, targetLen);
        accumulator = 0;
      }

      if (charsToAdvance > 0) {
        const nextLen = Math.min(targetLen, currentLen + charsToAdvance);
        displayedLengthRef.current = nextLen;
        setDisplayedLength(nextLen);
        currentLen = nextLen;
      }

      accumulatorRef.current = accumulator;

      if (currentLen < targetLen) {
        rafIdRef.current = requestAnimationFrame(animate);
      } else {
        rafIdRef.current = null;
        lastFrameTimeRef.current = 0;
        accumulatorRef.current = 0;
      }
    };

    // 5. If loop is not currently active, launch it; if already running, let it continue seamlessly
    if (rafIdRef.current === null && displayedLengthRef.current < text.length) {
      lastFrameTimeRef.current = performance.now();
      rafIdRef.current = requestAnimationFrame(animate);
    }
  }, [text, isStreaming]);

  // Clean up RAF on unmount
  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, []);

  if (!isStreaming || !text) {
    return text || '';
  }

  const sliced = safeSlice(text, displayedLength);
  return balanceCodeFences(sliced);
}
