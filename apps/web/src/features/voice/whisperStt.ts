/**
 * @file src/features/voice/whisperStt.ts
 * @description High-performance, on-device OpenAI Whisper speech-to-text engine
 * powered by @huggingface/transformers (Transformers.js v3) with WebGPU acceleration
 * and WebAssembly CPU fallback.
 */

import { pipeline, env } from '@huggingface/transformers';

// Configure transformers.js environment
env.allowLocalModels = false;

export interface WhisperOptions {
  model?: string;
  onStatusChange?: (status: 'idle' | 'loading-model' | 'recording' | 'transcribing' | 'error') => void;
  onProgress?: (progress: number) => void;
  onResult?: (text: string) => void;
  onError?: (error: string) => void;
}

export class WhisperSpeechToText {
  private static transcriberPromise: Promise<any> | null = null;
  private static transcriberInstance: any = null;

  private mediaStream: MediaStream | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private audioChunks: Blob[] = [];
  private isRecording: boolean = false;
  private isAborted: boolean = false;
  private options: WhisperOptions;

  constructor(options: WhisperOptions = {}) {
    this.options = options;
  }

  /**
   * Check if client supports required Web Audio and MediaDevices APIs
   */
  public isSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      !!navigator.mediaDevices?.getUserMedia &&
      typeof AudioContext !== 'undefined'
    );
  }

  /**
   * Lazily initialize and cache the Whisper pipeline singleton
   */
  public static async getTranscriber(
    modelName: string = 'onnx-community/whisper-tiny.en',
    onProgress?: (progress: number) => void
  ): Promise<any> {
    if (WhisperSpeechToText.transcriberInstance) {
      return WhisperSpeechToText.transcriberInstance;
    }

    if (!WhisperSpeechToText.transcriberPromise) {
      WhisperSpeechToText.transcriberPromise = (async () => {
        // Detect WebGPU support
        let device: 'webgpu' | 'wasm' = 'wasm';
        if (typeof navigator !== 'undefined' && 'gpu' in navigator && (navigator as any).gpu) {
          try {
            const adapter = await (navigator as any).gpu.requestAdapter();
            if (adapter) {
              device = 'webgpu';
            }
          } catch {
            device = 'wasm';
          }
        }

        try {
          const transcriber = await pipeline(
            'automatic-speech-recognition',
            modelName,
            {
              device,
              dtype: device === 'webgpu' ? 'fp32' : 'q8',
              progress_callback: (info: any) => {
                if (info && typeof info.progress === 'number' && onProgress) {
                  onProgress(Math.round(info.progress));
                }
              },
            }
          );
          WhisperSpeechToText.transcriberInstance = transcriber;
          return transcriber;
        } catch (err) {
          console.warn(`Failed to initialize Whisper with ${device}, falling back to wasm:`, err);
          const fallbackTranscriber = await pipeline(
            'automatic-speech-recognition',
            modelName,
            {
              device: 'wasm',
              dtype: 'q8',
              progress_callback: (info: any) => {
                if (info && typeof info.progress === 'number' && onProgress) {
                  onProgress(Math.round(info.progress));
                }
              },
            }
          );
          WhisperSpeechToText.transcriberInstance = fallbackTranscriber;
          return fallbackTranscriber;
        }
      })();
    }

    return WhisperSpeechToText.transcriberPromise;
  }

  /**
   * Start recording microphone audio
   */
  public async start(): Promise<void> {
    if (this.isRecording) return;
    this.isAborted = false;
    this.audioChunks = [];

    if (!this.isSupported()) {
      this.options.onError?.('Audio recording is not supported in this browser.');
      return;
    }

    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      // Prefer audio/webm, fallback to audio/ogg or browser default
      let mimeType = 'audio/webm';
      if (typeof MediaRecorder !== 'undefined' && !MediaRecorder.isTypeSupported('audio/webm')) {
        mimeType = MediaRecorder.isTypeSupported('audio/ogg') ? 'audio/ogg' : '';
      }

      const recorder = mimeType ? new MediaRecorder(this.mediaStream, { mimeType }) : new MediaRecorder(this.mediaStream);
      this.mediaRecorder = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0 && !this.isAborted) {
          this.audioChunks.push(event.data);
        }
      };

      recorder.start(250); // Collect in 250ms chunks
      this.isRecording = true;
      this.options.onStatusChange?.('recording');
    } catch (err: any) {
      console.error('Failed to acquire microphone:', err);
      this.isRecording = false;
      this.cleanupMedia();
      this.options.onError?.(err?.message || 'Failed to open microphone');
    }
  }

  /**
   * Stop recording and transcribe the accumulated audio with Whisper
   */
  public async stop(): Promise<string> {
    if (!this.isRecording && this.audioChunks.length === 0) {
      this.cleanupMedia();
      this.options.onStatusChange?.('idle');
      return '';
    }

    this.isRecording = false;

    // Immediately sever microphone hardware track
    this.cleanupMedia();

    if (this.isAborted || this.audioChunks.length === 0) {
      this.audioChunks = [];
      this.options.onStatusChange?.('idle');
      return '';
    }

    this.options.onStatusChange?.('transcribing');

    try {
      const mimeType = this.mediaRecorder?.mimeType || 'audio/webm';
      const audioBlob = new Blob(this.audioChunks, { type: mimeType });
      this.audioChunks = [];

      // Convert audio blob to 16kHz mono Float32Array expected by Whisper
      const float32Audio = await this.decodeAudioBlobToFloat32(audioBlob);

      if (this.isAborted) {
        this.options.onStatusChange?.('idle');
        return '';
      }

      if (!float32Audio || float32Audio.length < 1600) {
        // Less than 0.1s of audio, safe skip
        this.options.onStatusChange?.('idle');
        return '';
      }

      this.options.onStatusChange?.('loading-model');
      const transcriber = await WhisperSpeechToText.getTranscriber(
        this.options.model || 'onnx-community/whisper-tiny.en',
        this.options.onProgress
      );

      this.options.onStatusChange?.('transcribing');
      const output = await transcriber(float32Audio, {
        chunk_length_s: 30,
        stride_length_s: 5,
        return_timestamps: false,
      });

      const rawText = typeof output === 'string' ? output : output?.text || '';
      const cleaned = rawText.trim();

      if (!this.isAborted && cleaned) {
        this.options.onResult?.(cleaned);
      }

      this.options.onStatusChange?.('idle');
      return cleaned;
    } catch (err: any) {
      console.error('Whisper transcription failed:', err);
      this.options.onStatusChange?.('error');
      this.options.onError?.(err?.message || 'Transcription failed');
      return '';
    }
  }

  /**
   * Immediately abort recording and discard audio without transcribing
   */
  public abort(): void {
    this.isAborted = true;
    this.isRecording = false;
    this.cleanupMedia();
    this.audioChunks = [];
    this.options.onStatusChange?.('idle');
  }

  public destroy(): void {
    this.abort();
  }

  public active(): boolean {
    return this.isRecording;
  }

  /**
   * Helper: Convert Blob audio into 16kHz mono Float32Array
   */
  private async decodeAudioBlobToFloat32(blob: Blob): Promise<Float32Array> {
    const arrayBuffer = await blob.arrayBuffer();
    const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
    const audioCtx = new AudioCtxClass({ sampleRate: 16000 });

    try {
      const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
      // Resampled 16000Hz mono channel
      return audioBuffer.getChannelData(0);
    } finally {
      try {
        await audioCtx.close();
      } catch {
        // ignore
      }
    }
  }

  /**
   * Safely stop and release all microphone media tracks
   */
  private cleanupMedia(): void {
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        // ignore
      }
    }
    this.mediaRecorder = null;

    if (this.mediaStream) {
      try {
        this.mediaStream.getTracks().forEach((track) => {
          track.stop();
          track.enabled = false;
        });
      } catch {
        // ignore
      }
      this.mediaStream = null;
    }
  }
}
