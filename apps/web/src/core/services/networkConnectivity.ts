/**
 * networkConnectivity.ts
 *
 * Ultra-fast, non-blocking internet connectivity verification service.
 * Employs navigator.onLine fast-path, active lightweight probe with 1200ms timeout,
 * and an in-memory TTL cache to eliminate redundant network overhead across turns.
 */

let cachedStatus: { isOnline: boolean; timestamp: number } | null = null;
const CACHE_TTL_MS = 15000; // 15 seconds

/**
 * Synchronous, instantaneous check based on navigator.onLine.
 * Returns false immediately if the browser or OS reports no network interface.
 */
export function isDeviceOnlineSync(): boolean {
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return navigator.onLine;
  }
  return true;
}

/**
 * Probes active internet connectivity with a fast timeout.
 * If navigator.onLine is false, returns false immediately without network overhead.
 * If within TTL cache, returns cached status immediately.
 */
export async function checkInternetAccess(forceCheck = false): Promise<boolean> {
  // Fast path 1: Browser / OS reports disconnected
  if (!isDeviceOnlineSync()) {
    cachedStatus = { isOnline: false, timestamp: Date.now() };
    return false;
  }

  // Fast path 2: Return cached status if still valid
  const now = Date.now();
  if (!forceCheck && cachedStatus && now - cachedStatus.timestamp < CACHE_TTL_MS) {
    return cachedStatus.isOnline;
  }

  // Active probe: Lightweight HTTP HEAD/GET with strict 1200ms timeout
  const probeEndpoints = [
    'https://1.1.1.1/cdn-cgi/trace',
    'https://dns.google/resolve?name=example.com',
  ];

  for (const url of probeEndpoints) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 1200);

      const response = await fetch(url, {
        method: 'HEAD',
        mode: 'no-cors',
        cache: 'no-store',
        signal: controller.signal,
      }).catch(async () => {
        // Fallback to GET if HEAD rejected by CORS/server
        return await fetch(url, {
          method: 'GET',
          mode: 'no-cors',
          cache: 'no-store',
          signal: controller.signal,
        });
      });

      clearTimeout(timeoutId);

      // In 'no-cors' mode, an opaque response (type: 'opaque') indicates successful network connectivity
      if (response && (response.status > 0 || response.type === 'opaque')) {
        cachedStatus = { isOnline: true, timestamp: Date.now() };
        return true;
      }
    } catch {
      // Try next endpoint if this one timed out or was aborted
      continue;
    }
  }

  // If all probes failed while navigator.onLine is true, assume offline
  cachedStatus = { isOnline: false, timestamp: Date.now() };
  return false;
}

/**
 * Testing & reset helper to clear the cache.
 */
export function resetConnectivityCache(): void {
  cachedStatus = null;
}
