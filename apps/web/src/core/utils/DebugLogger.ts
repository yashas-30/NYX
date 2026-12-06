/**
 * NYX Structured Debug Logger
 * Connects to the local ws://localhost:3099 debug console to pipe UI interactions,
 * application workflows, AI generation pipelines, tool calls, Tauri IPC, and network telemetry.
 */

export interface TelemetryPayload {
  type:
    | 'WORKFLOW'
    | 'AI'
    | 'TOOL'
    | 'IPC'
    | 'MODEL'
    | 'DOWNLOAD'
    | 'INTERACTION'
    | 'NETWORK'
    | 'LOG'
    | 'WARN'
    | 'ERROR'
    | 'PERF';
  [key: string]: any;
}

class DebugLoggerService {
  private ws: WebSocket | null = null;
  private queue: TelemetryPayload[] = [];
  private isConnecting = false;
  private isInitialized = false;
  private reconnectAttempts = 0;
  private rawFetch: typeof window.fetch | null = null;

  public init() {
    if (this.isInitialized) return;
    this.isInitialized = true;

    // Retain raw fetch before intercepting
    if (typeof window !== 'undefined') {
      this.rawFetch = window.fetch.bind(window);
    }

    const telemetryEnabled =
      typeof window !== 'undefined' &&
      (window.localStorage?.getItem('nyx_debug_telemetry') === '1' ||
        '__TAURI__' in window ||
        '__TAURI_INTERNALS__' in window) &&
      window.localStorage?.getItem('nyx_debug_telemetry') !== '0';

    if (telemetryEnabled) {
      this.connect();
    }
    this.interceptConsole();
    this.interceptNetwork();
    this.interceptInteractions();
    this.interceptTauriIPC();
    this.interceptTauriEvents();

    if (typeof window !== 'undefined') {
      (window as any).__NYX_DEBUG_LOGGER__ = this;
    }
  }

  private connect() {
    if (this.isConnecting || typeof window === 'undefined') return;
    this.isConnecting = true;

    try {
      // Connect to local debug console (prefer explicit IPv4 loopback)
      const wsUrl = 'ws://127.0.0.1:3099?client=frontend';
      this.ws = new WebSocket(wsUrl);

      this.ws.onopen = () => {
        this.isConnecting = false;
        this.reconnectAttempts = 0;
        // Flush queue
        while (this.queue.length > 0) {
          const msg = this.queue.shift();
          this.ws?.send(JSON.stringify(msg));
        }
      };

      this.ws.onclose = () => {
        this.isConnecting = false;
        this.ws = null;

        // Attempt reconnect with exponential backoff
        this.reconnectAttempts++;
        const delay = Math.min(1500 * Math.pow(1.4, this.reconnectAttempts - 1), 20000);
        setTimeout(() => this.connect(), delay);
      };

      this.ws.onerror = () => {
        this.isConnecting = false;
      };
    } catch {
      this.isConnecting = false;
    }
  }

  public send(payload: TelemetryPayload) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(payload));
        return;
      } catch {
        // Fall through to queue
      }
    }

    this.queue.push(payload);
    if (this.queue.length > 200) this.queue.shift();

    // Only attempt HTTP telemetry relay if explicitly enabled by local flag
    const httpRelayEnabled =
      typeof window !== 'undefined' && window.localStorage?.getItem('nyx_debug_telemetry') === '1';
    if (httpRelayEnabled && this.rawFetch) {
      this.rawFetch('http://127.0.0.1:3099/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        mode: 'cors',
      }).catch(() => {});
    }
  }

  // ── Public Workflow Telemetry API ──────────────────────────────────────────

  public workflow(
    name: string,
    stage: 'start' | 'step' | 'complete' | 'error',
    details?: any,
    latency?: number
  ) {
    this.send({
      type: 'WORKFLOW',
      name,
      stage,
      details,
      latency,
    });
  }

  public ai(action: string, details?: any, latency?: number, model?: string) {
    this.send({
      type: 'AI',
      action,
      details,
      latency,
      model,
    });
  }

  public tool(tool: string, stage: 'call' | 'success' | 'error', details?: any, latency?: number) {
    this.send({
      type: 'TOOL',
      tool,
      stage,
      details,
      latency,
    });
  }

  public ipc(
    cmd: string,
    args?: any,
    latency?: number,
    status: 'ok' | 'error' = 'ok',
    error?: string
  ) {
    this.send({
      type: 'IPC',
      cmd,
      args: this.sanitizePayload(args),
      latency,
      status,
      error,
    });
  }

  public model(action: string, modelName: string, details?: any) {
    this.send({
      type: 'MODEL',
      action,
      modelName,
      details,
    });
  }

  public download(target: string, progress?: number, speed?: string) {
    this.send({
      type: 'DOWNLOAD',
      target,
      progress,
      speed,
    });
  }

  // ── Sanitization Helper ───────────────────────────────────────────────────

  private sanitizePayload(data: any): any {
    if (!data) return data;
    if (typeof data !== 'object') return data;

    const SENSITIVE_KEYS = [
      'key',
      'apikey',
      'api_key',
      'token',
      'password',
      'secret',
      'auth',
      'credential',
    ];

    try {
      const sanitized: Record<string, any> = Array.isArray(data) ? [] : {};
      for (const [k, v] of Object.entries(data)) {
        const lowerKey = k.toLowerCase();
        if (
          lowerKey.includes('password') ||
          lowerKey.includes('secret') ||
          lowerKey.includes('auth')
        ) {
          sanitized[k] = '***';
        } else if (SENSITIVE_KEYS.some((sk) => lowerKey.includes(sk))) {
          sanitized[k] = typeof v === 'string' && v.length > 8 ? `${v.slice(0, 4)}...***` : '***';
        } else if (typeof v === 'string' && v.length > 200) {
          sanitized[k] = `${v.substring(0, 200)}... (${v.length} chars)`;
        } else if (v && typeof v === 'object') {
          sanitized[k] = this.sanitizePayload(v);
        } else {
          sanitized[k] = v;
        }
      }
      return sanitized;
    } catch {
      return '[Complex Payload]';
    }
  }

  // ── Interceptors ──────────────────────────────────────────────────────────

  private interceptTauriIPC() {
    const hookInternals = () => {
      try {
        if (typeof window === 'undefined') return;
        const internals = (window as any).__TAURI_INTERNALS__;
        if (!internals || internals._nyx_intercepted) return;

        const originalInvoke = internals.invoke;
        if (typeof originalInvoke !== 'function') return;

        const interceptedInvoke = async (cmd: string, args?: any, options?: any) => {
          const startTime = performance.now();
          try {
            const result = await originalInvoke.call(internals, cmd, args, options);
            const latency = Math.round(performance.now() - startTime);
            this.ipc(cmd, args, latency, 'ok');
            return result;
          } catch (error: any) {
            const latency = Math.round(performance.now() - startTime);
            this.ipc(cmd, args, latency, 'error', error?.message || String(error));
            throw error;
          }
        };

        // Tauri 2 freezes window.__TAURI_INTERNALS__.
        // Direct property mutation throws TypeError: Cannot assign to read only property 'invoke'.
        // We safely wrap it in a delegating Proxy around an unfrozen object.
        const proxy = new Proxy(
          { _nyx_intercepted: true },
          {
            get(dummy, prop, receiver) {
              if (prop === 'invoke') return interceptedInvoke;
              if (prop === '_nyx_intercepted') return true;
              const val = Reflect.get(internals, prop);
              return typeof val === 'function' ? val.bind(internals) : val;
            },
            has(dummy, prop) {
              return prop in internals || prop === '_nyx_intercepted';
            },
          }
        );

        try {
          (window as any).__TAURI_INTERNALS__ = proxy;
        } catch {
          Object.defineProperty(window, '__TAURI_INTERNALS__', {
            value: proxy,
            configurable: true,
            writable: true,
          });
        }
      } catch {
        // Fail-safe: never bubble any error into React tree
      }
    };

    hookInternals();
    if (typeof window !== 'undefined') {
      window.addEventListener('DOMContentLoaded', hookInternals);
      setTimeout(hookInternals, 100);
      setTimeout(hookInternals, 500);
      setTimeout(hookInternals, 1500);
    }
  }

  private async interceptTauriEvents() {
    if (
      typeof window === 'undefined' ||
      (!('__TAURI__' in window) && !('__TAURI_INTERNALS__' in window))
    ) {
      return;
    }

    try {
      const { listen } = await import('@tauri-apps/api/event');

      const coreEvents: {
        event: string;
        type: 'MODEL' | 'DOWNLOAD' | 'WORKFLOW';
        action: string;
      }[] = [
        { event: 'llm-server-loading', type: 'MODEL', action: 'Server Loading' },
        { event: 'llm-server-loading-progress', type: 'MODEL', action: 'Loading Progress' },
        { event: 'llm-server-ready', type: 'MODEL', action: 'Server Ready' },
        { event: 'llm-server-stopped', type: 'MODEL', action: 'Server Stopped' },
        { event: 'local-model-unloaded', type: 'MODEL', action: 'Model Unloaded' },
        { event: 'vram-decision', type: 'MODEL', action: 'VRAM Decision' },
        { event: 'llm-download-progress', type: 'DOWNLOAD', action: 'Local LLM Download' },
        { event: 'llm-download-complete', type: 'DOWNLOAD', action: 'Local LLM Download Complete' },
        { event: 'hf-download-progress', type: 'DOWNLOAD', action: 'HF Model Download' },
        { event: 'hf-download-complete', type: 'DOWNLOAD', action: 'HF Model Download Complete' },
        { event: 'hf-download-error', type: 'DOWNLOAD', action: 'HF Download Error' },
      ];

      for (const item of coreEvents) {
        listen(item.event, (eventData: any) => {
          if (item.type === 'DOWNLOAD') {
            const payload = eventData?.payload || {};
            this.download(
              item.action,
              payload.progress ?? payload.pct,
              payload.speed ?? payload.status
            );
          } else {
            this.model(item.action, item.event, eventData?.payload);
          }
        }).catch(() => {});
      }
    } catch {
      // Non-tauri context fallback
    }
  }

  private interceptConsole() {
    const originalLog = console.log;
    const originalWarn = console.warn;
    const originalError = console.error;

    console.log = (...args: any[]) => {
      originalLog.apply(console, args);
      this.send({
        type: 'LOG',
        message: args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' '),
      });
    };

    console.warn = (...args: any[]) => {
      originalWarn.apply(console, args);
      this.send({
        type: 'WARN',
        message: args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' '),
      });
    };

    console.error = (...args: any[]) => {
      originalError.apply(console, args);
      const errorStr = args
        .map((a) => {
          if (a instanceof Error) return a.stack || a.message;
          if (typeof a === 'object') return JSON.stringify(a);
          return String(a);
        })
        .join(' ');
      this.send({ type: 'ERROR', message: errorStr });
    };
  }

  private interceptNetwork() {
    const originalFetch = window.fetch;
    window.fetch = async (...args) => {
      const startTime = performance.now();
      let url = 'unknown';
      if (typeof args[0] === 'string') {
        url = args[0];
      } else if (args[0] instanceof URL) {
        url = args[0].href;
      } else if (args[0] && typeof args[0] === 'object' && 'url' in args[0]) {
        url = (args[0] as any).url;
      } else if (args[0]) {
        url = String(args[0]);
      }

      // Avoid infinite recursion on our own debug console endpoint
      if (url.includes(':3099/log')) {
        return originalFetch(...args);
      }

      const method = (args[1]?.method || 'GET').toUpperCase();

      try {
        const response = await originalFetch(...args);
        const endTime = performance.now();
        this.send({
          type: 'NETWORK',
          method,
          url,
          status: response.status,
          latency: Math.round(endTime - startTime),
        });
        return response;
      } catch (error: any) {
        const endTime = performance.now();
        this.send({
          type: 'NETWORK',
          method,
          url,
          error: error.message,
          latency: Math.round(endTime - startTime),
        });
        throw error;
      }
    };
  }

  private interceptInteractions() {
    document.addEventListener(
      'click',
      (e) => {
        const target = e.target as HTMLElement;
        const meaningfulTarget = target.closest(
          'button, a, [role="button"], [role="menuitem"], [role="tab"], label'
        ) as HTMLElement | null;
        const element = meaningfulTarget || target;

        if (!meaningfulTarget && element.tagName === 'DIV' && !element.className) return;

        const startTime = performance.now();

        let identifier =
          element.getAttribute('aria-label') ||
          element.getAttribute('title') ||
          element.innerText?.trim();
        if (!identifier && element.tagName === 'INPUT')
          identifier =
            (element as HTMLInputElement).placeholder || (element as HTMLInputElement).name;
        if (!identifier)
          identifier =
            element.id || (typeof element.className === 'string' ? element.className : '');

        if (identifier) {
          if (identifier.length > 50) identifier = identifier.substring(0, 50) + '...';

          setTimeout(() => {
            const latency = Math.round(performance.now() - startTime);
            this.send({
              type: 'INTERACTION',
              action: 'Click',
              target: `<${element.tagName.toLowerCase()}> "${identifier.replace(/\n/g, ' ')}"`,
              latency,
            });
          }, 0);
        }
      },
      { capture: true, passive: true }
    );

    document.addEventListener(
      'submit',
      (e) => {
        const target = e.target as HTMLFormElement;
        this.send({
          type: 'INTERACTION',
          action: 'Submit',
          target: `<form> ${target.id || target.className || 'unnamed'}`,
        });
      },
      { capture: true }
    );
  }
}

export const DebugLogger = new DebugLoggerService();
