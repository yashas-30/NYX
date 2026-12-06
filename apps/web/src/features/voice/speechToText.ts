/**
 * @file src/features/voice/speechToText.ts
 * @description Robust browser SpeechRecognition manager with hard hardware abort,
 * full event detachment on stop, and session-isolated transcript management.
 */

export interface SpeechToTextHelperOptions {
  onResult?: (text: string, isFinal: boolean) => void;
  onEnd?: () => void;
  onError?: (error: string) => void;
  lang?: string;
}

export class SpeechToTextHelper {
  private recognition: any = null;
  private isListening: boolean = false;
  private isExplicitlyStopped: boolean = false;
  private options: SpeechToTextHelperOptions;
  private sessionTranscript: string = '';

  constructor(options: SpeechToTextHelperOptions = {}) {
    this.options = options;
  }

  private initRecognition(): any {
    const SpeechRecognition =
      typeof window !== 'undefined'
        ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
        : null;

    if (!SpeechRecognition) {
      return null;
    }

    const rec = new SpeechRecognition();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = this.options?.lang || 'en-US';

    rec.onstart = () => {
      this.isListening = true;
      this.isExplicitlyStopped = false;
    };

    rec.onresult = (event: any) => {
      if (this.isExplicitlyStopped || !this.isListening) {
        return;
      }

      let finalTranscript = '';
      let interimTranscript = '';

      for (let i = 0; i < event.results.length; ++i) {
        const result = event.results[i];
        if (!result || !result[0]) continue;
        const transcript = result[0].transcript || '';
        if (result.isFinal) {
          finalTranscript += transcript + ' ';
        } else {
          interimTranscript += transcript;
        }
      }

      const combined = (finalTranscript + interimTranscript).trim();

      if (combined && !this.isExplicitlyStopped && this.isListening) {
        this.options.onResult?.(combined, !interimTranscript);
      }
    };

    rec.onerror = (event: any) => {
      if (event.error === 'no-speech') {
        // Natural silence during continuous listening; keep session alive if not stopped
        return;
      }
      if (event.error === 'aborted' || this.isExplicitlyStopped) {
        // Deliberately stopped via abort(); safe no-op
        this.isListening = false;
        return;
      }

      console.error('Speech recognition error:', event.error);
      this.isListening = false;
      let errorMsg = 'Speech recognition error';
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        errorMsg = 'Microphone permission was denied';
      } else if (event.error === 'audio-capture') {
        errorMsg = 'No microphone was found or microphone is busy';
      } else if (event.error === 'network') {
        errorMsg = 'Network error during speech recognition';
      }
      this.options.onError?.(errorMsg);
    };

    rec.onend = () => {
      // If stop was requested or we are no longer listening, NEVER auto-restart!
      if (this.isExplicitlyStopped || !this.isListening) {
        this.isListening = false;
        this.options.onEnd?.();
        return;
      }

      // If the browser closed unexpectedly while actively listening, attempt a single restart
      try {
        if (this.recognition && !this.isExplicitlyStopped) {
          this.recognition.start();
          return;
        }
      } catch (err) {
        console.warn('Speech recognition auto-restart skipped:', err);
      }
      this.isListening = false;
      this.options.onEnd?.();
    };

    return rec;
  }

  public start() {
    // Tear down any previous instance completely
    this.teardownRecognition();

    this.sessionTranscript = '';
    this.isExplicitlyStopped = false;
    this.recognition = this.initRecognition();

    if (!this.recognition) {
      this.options.onError?.('Speech recognition is not supported in this browser.');
      return;
    }

    try {
      this.recognition.start();
      this.isListening = true;
    } catch (err) {
      console.error('Failed to start speech recognition:', err);
      this.isListening = false;
      this.options.onError?.('Failed to start speech recognition');
    }
  }

  public stop() {
    this.isExplicitlyStopped = true;
    this.isListening = false;
    this.teardownRecognition();
    this.sessionTranscript = '';
    this.options.onEnd?.();
  }

  public abort() {
    this.stop();
  }

  public destroy() {
    this.stop();
  }

  public resetTranscript() {
    this.sessionTranscript = '';
  }

  private teardownRecognition() {
    if (this.recognition) {
      const rec = this.recognition;
      this.recognition = null;

      // Immediately detach all event handlers to avoid zombie callbacks
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      rec.onstart = null;

      try {
        rec.abort(); // Immediately halts audio capture and hardware access
      } catch {
        try {
          rec.stop();
        } catch {
          // ignore
        }
      }
    }
  }

  public isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    return !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  }

  public active(): boolean {
    return this.isListening && !this.isExplicitlyStopped;
  }
}
