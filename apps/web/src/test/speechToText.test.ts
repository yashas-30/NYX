/**
 * @file apps/web/src/test/speechToText.test.ts
 * @description Comprehensive unit tests for SpeechToTextHelper verifying lifecycle,
 * zombie event suppression, abort behavior, and transcript memory management.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SpeechToTextHelper } from '../features/voice/speechToText';

class MockSpeechRecognition {
  continuous = false;
  interimResults = false;
  lang = '';
  maxAlternatives = 1;

  onstart: (() => void) | null = null;
  onresult: ((e: any) => void) | null = null;
  onerror: ((e: any) => void) | null = null;
  onend: (() => void) | null = null;

  start = vi.fn(() => {
    if (this.onstart) this.onstart();
  });
  stop = vi.fn(() => {
    if (this.onend) this.onend();
  });
  abort = vi.fn(() => {
    if (this.onend) this.onend();
  });
}

describe('SpeechToTextHelper', () => {
  const originalSpeechRecognition = (window as any).SpeechRecognition;
  const originalWebkitSpeechRecognition = (window as any).webkitSpeechRecognition;

  beforeEach(() => {
    (window as any).SpeechRecognition = MockSpeechRecognition;
    (window as any).webkitSpeechRecognition = MockSpeechRecognition;
  });

  afterEach(() => {
    (window as any).SpeechRecognition = originalSpeechRecognition;
    (window as any).webkitSpeechRecognition = originalWebkitSpeechRecognition;
    vi.clearAllMocks();
  });

  it('detects browser support correctly', () => {
    const helper = new SpeechToTextHelper();
    expect(helper.isSupported()).toBe(true);

    delete (window as any).SpeechRecognition;
    delete (window as any).webkitSpeechRecognition;
    const unsupportedHelper = new SpeechToTextHelper();
    expect(unsupportedHelper.isSupported()).toBe(false);
  });

  it('initializes and starts speech recognition session', () => {
    const onResult = vi.fn();
    const helper = new SpeechToTextHelper({ onResult });

    helper.start();
    expect(helper.active()).toBe(true);

    helper.stop();
    expect(helper.active()).toBe(false);
  });

  it('delivers transcribed speech chunks to onResult', () => {
    const onResult = vi.fn();
    const helper = new SpeechToTextHelper({ onResult });

    helper.start();

    // Access the internal recognition instance
    const rec = (helper as any).recognition as MockSpeechRecognition;
    expect(rec).toBeTruthy();

    // Simulate speech event with final transcript
    rec.onresult?.({
      resultIndex: 0,
      results: [
        {
          isFinal: true,
          0: { transcript: 'Hello world' },
          length: 1,
        },
      ],
    });

    expect(onResult).toHaveBeenCalledWith('Hello world', true);
  });

  it('streams interim speech chunks in real time as the user speaks', () => {
    const onResult = vi.fn();
    const helper = new SpeechToTextHelper({ onResult });

    helper.start();
    const rec = (helper as any).recognition as MockSpeechRecognition;

    // Simulate interim word being spoken
    rec.onresult?.({
      resultIndex: 0,
      results: [
        {
          isFinal: false,
          0: { transcript: 'How are you' },
          length: 1,
        },
      ],
    });

    expect(onResult).toHaveBeenCalledWith('How are you', false);

    // Simulate final word completion
    rec.onresult?.({
      resultIndex: 0,
      results: [
        {
          isFinal: true,
          0: { transcript: 'How are you doing today' },
          length: 1,
        },
      ],
    });

    expect(onResult).toHaveBeenCalledWith('How are you doing today', true);
  });

  it('aborts immediately and prevents zombie callbacks from firing', () => {
    const onResult = vi.fn();
    const onEnd = vi.fn();
    const helper = new SpeechToTextHelper({ onResult, onEnd });

    helper.start();
    const rec = (helper as any).recognition as MockSpeechRecognition;

    // Call abort
    helper.abort();
    expect(helper.active()).toBe(false);
    expect(rec.abort).toHaveBeenCalled();

    // Any lingering event on the old recognition instance must not call onResult
    if (rec.onresult) {
      rec.onresult({
        resultIndex: 0,
        results: [
          {
            isFinal: true,
            0: { transcript: 'Zombie text that should be ignored' },
            length: 1,
          },
        ],
      });
    }

    expect(onResult).not.toHaveBeenCalled();
  });

  it('clears transcript buffer between distinct voice sessions', () => {
    const onResult = vi.fn();
    const helper = new SpeechToTextHelper({ onResult });

    // Session 1
    helper.start();
    let rec = (helper as any).recognition as MockSpeechRecognition;
    rec.onresult?.({
      resultIndex: 0,
      results: [
        {
          isFinal: true,
          0: { transcript: 'First session speech' },
          length: 1,
        },
      ],
    });
    expect(onResult).toHaveBeenLastCalledWith('First session speech', true);

    helper.stop();
    expect(helper.active()).toBe(false);

    // Session 2 - must start with clean transcript buffer
    helper.start();
    rec = (helper as any).recognition as MockSpeechRecognition;
    rec.onresult?.({
      resultIndex: 0,
      results: [
        {
          isFinal: true,
          0: { transcript: 'Second session speech' },
          length: 1,
        },
      ],
    });

    // Should NOT contain 'First session speech'
    expect(onResult).toHaveBeenLastCalledWith('Second session speech', true);
  });

  it('does not restart on end after explicit stop or abort', () => {
    const helper = new SpeechToTextHelper();
    helper.start();
    const rec = (helper as any).recognition as MockSpeechRecognition;

    helper.stop();
    expect(helper.active()).toBe(false);

    // Simulating onend trigger
    if (rec.onend) {
      rec.onend();
    }

    // Should still be stopped and not restart
    expect(helper.active()).toBe(false);
  });
});
