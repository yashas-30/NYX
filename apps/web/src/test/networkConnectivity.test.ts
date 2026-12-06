import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  checkInternetAccess,
  isDeviceOnlineSync,
  resetConnectivityCache,
} from '../core/services/networkConnectivity';

describe('Network Connectivity Service', () => {
  beforeEach(() => {
    resetConnectivityCache();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    resetConnectivityCache();
    vi.restoreAllMocks();
  });

  it('reports offline immediately when navigator.onLine is false', async () => {
    const originalNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: false },
      configurable: true,
    });

    expect(isDeviceOnlineSync()).toBe(false);
    const online = await checkInternetAccess();
    expect(online).toBe(false);

    Object.defineProperty(globalThis, 'navigator', {
      value: originalNavigator,
      configurable: true,
    });
  });

  it('detects online status when fetch probe succeeds', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: true },
      configurable: true,
    });

    globalThis.fetch = vi.fn().mockResolvedValue({
      status: 200,
      type: 'basic',
    } as any);

    const online = await checkInternetAccess(true);
    expect(online).toBe(true);
    expect(globalThis.fetch).toHaveBeenCalled();
  });

  it('caches online status within TTL without redundant fetch calls', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: true },
      configurable: true,
    });

    globalThis.fetch = vi.fn().mockResolvedValue({
      status: 200,
      type: 'basic',
    } as any);

    const firstCheck = await checkInternetAccess(true);
    expect(firstCheck).toBe(true);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    // Immediate second check should use cache
    const secondCheck = await checkInternetAccess(false);
    expect(secondCheck).toBe(true);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('falls back to offline when all probes fail', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: true },
      configurable: true,
    });

    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Network unreachable'));

    const online = await checkInternetAccess(true);
    expect(online).toBe(false);
  });
});
