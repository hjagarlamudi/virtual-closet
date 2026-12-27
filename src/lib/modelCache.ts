const MODEL_CACHE_NAME = 'imgly-model-cache-v1';
const IMGLY_CDN_ORIGIN = 'https://staticimgly.com';

let fetchInstalled = false;

function isImglyAssetUrl(input: RequestInfo | URL): string | null {
  try {
    const raw =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const parsed = new URL(raw, self.location?.href);
    if (parsed.origin === IMGLY_CDN_ORIGIN) {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Installs a scoped Cache API wrapper on globalThis.fetch exclusively for
 * https://staticimgly.com/ model and WASM runtime assets so isnet_quint8
 * persists across reloads and mobile tab evictions.
 *
 * Gracefully degrades to normal network/HTTP fetch in private browsing,
 * browsers without Cache API, or when storage quota is exceeded.
 */
export function installImglyModelCache(): void {
  if (fetchInstalled) return;
  if (typeof globalThis.fetch !== 'function') return;
  if (typeof globalThis.caches === 'undefined') return;

  fetchInstalled = true;
  const nativeFetch = globalThis.fetch.bind(globalThis);

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const assetUrl = method === 'GET' ? isImglyAssetUrl(input) : null;
    if (!assetUrl) {
      return nativeFetch(input, init);
    }

    // Try reading from Cache API first (skip cache for resources.json metadata?
    // Safe to cache too since URLs are version-pinned by package version).
    let cache: Cache | null = null;
    try {
      cache = await globalThis.caches.open(MODEL_CACHE_NAME);
      const cached = await cache.match(assetUrl);
      if (cached && cached.ok && cached.status === 200) {
        return cached;
      }
    } catch {
      cache = null;
    }

    const response = await nativeFetch(input, init);

    if (cache && response.ok && response.status === 200) {
      const toCache = response.clone();
      // Best-effort write: never fail inference on quota or Safari private-mode errors
      void cache.put(assetUrl, toCache).catch(() => {
        // Ignore QuotaExceededError / SecurityError
      });
    }

    return response;
  };
}
