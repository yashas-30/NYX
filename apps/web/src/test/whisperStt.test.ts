/**
 * @file apps/web/src/test/whisperStt.test.ts
 * @description Unit tests for WhisperSpeechToText lifecycle, audio cleanup,
 * hardware media track termination, and transcription handling.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { WhisperSpeechToText } from '../features/voice/whisperStt';

// Mock @huggingface/transformers pipeline
vi.mock('@huggingface/transformers', () => ({
  pipeline: vi.fn().mockImplementation(() => {
    return vi.fn().mockResolvedValue({ text: 'Hello from Whisper AI' });
  }),
  env: { allowLocalModels: false },
}));

class MockMediaTrack {
  enabled = true;
  stop = vi.fn();
}

class MockMediaStream {
  private tracks: MockMediaTrack[] = [new MockMediaTrack()];
  getTracks() {
    return this.tracks;
  }
}

class MockMediaRecorder {
  state: 'inactive' | 'recording' | 'paused' = 'recording';
  mimeType = 'audio/webm';
  ondataavailable: ((e: any) => void) | null = null;
  start = vi.fn();
  stop = vi.fn(() => {
    this.state = 'inactive';
  });
  static isTypeSupported = vi.fn().mockReturnValue(true);
}

class MockAudioContext {
  sampleRate = 16000;
  decodeAudioData = vi.fn().mockResolvedValue({
    getChannelData: () => new Float32Array(3200), // 0.2s of audio
  });
  close = vi.fn().mockResolvedValue(undefined);
}

describe('WhisperSpeechToText', () => {
  const originalMediaDevices = navigator.mediaDevices;
  const originalMediaRecorder = (window as any).MediaRecorder;
  const originalAudioContext = (window as any).AudioContext;

  beforeEach(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn().mockResolvedValue(new MockMediaStream()),
      },
      configurable: true,
    });
    (window as any).MediaRecorder = MockMediaRecorder;
    (window as any).AudioContext = MockAudioContext;
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: originalMediaDevices,
      configurable: true,
    });
    (window as any).MediaRecorder = originalMediaRecorder;
    (window as any).AudioContext = originalAudioContext;
    vi.clearAllMocks();
  });

  it('detects client media support correctly', () => {
    const whisper = new WhisperSpeechToText();
    expect(whisper.isSupported()).toBe(true);

    delete (window as any).AudioContext;
    const unsupported = new WhisperSpeechToText();
    expect(unsupported.isSupported()).toBe(false);
  });

  it('starts microphone recording and updates status', async () => {
    const onStatusChange = vi.fn();
    const whisper = new WhisperSpeechToText({ onStatusChange });

    await whisper.start();
    expect(whisper.active()).toBe(true);
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalled();
    expect(onStatusChange).toHaveBeenCalledWith('recording');

    whisper.abort();
    expect(whisper.active()).toBe(false);
  });

  it('stops recording, severs media tracks, and transcribes audio', async () => {
    const onResult = vi.fn();
    const onStatusChange = vi.fn();
    const whisper = new WhisperSpeechToText({ onResult, onStatusChange });

    await whisper.start();
    const stream = (whisper as any).mediaStream as MockMediaStream;
    const track = stream.getTracks()[0];

    // Simulate audio data collected
    const recorder = (whisper as any).mediaRecorder as MockMediaRecorder;
    recorder.ondataavailable?.({
      data: new Blob(['audio-sample'], { type: 'audio/webm' }),
    });

    const text = await whisper.stop();

    expect(track.stop).toHaveBeenCalled();
    expect(track.enabled).toBe(false);
    expect(whisper.active()).toBe(false);
    expect(text).toBe('Hello from Whisper AI');
    expect(onResult).toHaveBeenCalledWith('Hello from Whisper AI');
    expect(onStatusChange).toHaveBeenCalledWith('idle');
  });

  it('aborts immediately without firing onResult and kills media tracks', async () => {
    const onResult = vi.fn();
    const onStatusChange = vi.fn();
    const whisper = new WhisperSpeechToText({ onResult, onStatusChange });

    await whisper.start();
    const stream = (whisper as any).mediaStream as MockMediaStream;
    const track = stream.getTracks()[0];

    whisper.abort();

    expect(track.stop).toHaveBeenCalled();
    expect(track.enabled).toBe(false);
    expect(whisper.active()).toBe(false);
    expect(onResult).not.toHaveBeenCalled();
    expect(onStatusChange).toHaveBeenCalledWith('idle');
  });
});
