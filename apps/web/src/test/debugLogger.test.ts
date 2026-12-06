import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DebugLogger } from '../core/utils/DebugLogger';

describe('DebugLogger Telemetry Service', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('correctly constructs and dispatches WORKFLOW events', () => {
    const sendSpy = vi.spyOn(DebugLogger, 'send');
    DebugLogger.workflow('Chat Pipeline', 'start', { model: 'llama-3.2-3b' }, 10);

    expect(sendSpy).toHaveBeenCalledWith({
      type: 'WORKFLOW',
      name: 'Chat Pipeline',
      stage: 'start',
      details: { model: 'llama-3.2-3b' },
      latency: 10,
    });
  });

  it('correctly constructs and dispatches TOOL events', () => {
    const sendSpy = vi.spyOn(DebugLogger, 'send');
    DebugLogger.tool('run_command', 'success', { cmd: 'cargo check' }, 120);

    expect(sendSpy).toHaveBeenCalledWith({
      type: 'TOOL',
      tool: 'run_command',
      stage: 'success',
      details: { cmd: 'cargo check' },
      latency: 120,
    });
  });

  it('correctly constructs and dispatches AI inference events', () => {
    const sendSpy = vi.spyOn(DebugLogger, 'send');
    DebugLogger.ai('first_token', { ttftMs: 140 }, 140, 'deepseek-r1');

    expect(sendSpy).toHaveBeenCalledWith({
      type: 'AI',
      action: 'first_token',
      details: { ttftMs: 140 },
      latency: 140,
      model: 'deepseek-r1',
    });
  });

  it('correctly sanitizes sensitive keys in IPC payloads', () => {
    const sendSpy = vi.spyOn(DebugLogger, 'send');
    DebugLogger.ipc(
      'vault:store-key',
      {
        provider: 'openai',
        apiKey: 'sk-proj-secret1234567890',
        password: 'supersecretpassword',
      },
      15,
      'ok'
    );

    expect(sendSpy).toHaveBeenCalled();
    const payload = sendSpy.mock.calls[0][0];
    expect(payload.type).toBe('IPC');
    expect(payload.cmd).toBe('vault:store-key');
    expect(payload.args.apiKey).toContain('***');
    expect(payload.args.password).toBe('***');
  });
});
