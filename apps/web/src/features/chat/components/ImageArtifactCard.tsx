/**
 * @file apps/web/src/features/chat/components/ImageArtifactCard.tsx
 * @description Renders web, generated, and attachment images in a True Black Minimalist container,
 * with resilient dual-proxying (bypasses hotlink protection & CORS), double-click expand to fullscreen,
 * and robust non-vanishing fallback cards on loading errors.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { invoke, convertFileSrc } from '@tauri-apps/api/core';
import { ImageIcon, ExternalLink, RotateCw } from 'lucide-react';

export interface ImageArtifactCardProps {
  imageUrl: string;
  prompt?: string;
  provider?: string;
  engine?: string;
  altText?: string;
  aspectRatio?: string;
  className?: string;
  onOpenLightbox?: (url?: string, prompt?: string, engine?: string) => void;
  onReroll?: (prompt: string, aspectRatio?: string) => void;
}

/**
 * Normalizes input URL strings into a safe, valid source string.
 * Unwraps nested wrapper endpoints (e.g. Next.js `_next/image?url=...`).
 */
function normalizeImageSource(src: string): string {
  if (!src || typeof src !== 'string') return '';
  let cleaned = src.trim().replace(/^<|>$/g, '');

  // Unwrap nested image query params like /_next/image?url=https%3A%2F%2F...
  if (cleaned.includes('_next/image') || cleaned.includes('proxy?') || cleaned.includes('image?')) {
    const match = cleaned.match(/[?&](?:url|src|img|u)=([^&]+)/i);
    if (match && match[1]) {
      try {
        const decoded = decodeURIComponent(match[1]);
        if (decoded.startsWith('http://') || decoded.startsWith('https://')) {
          cleaned = decoded;
        }
      } catch {}
    }
  }

  if (cleaned.startsWith('//')) {
    cleaned = `https:${cleaned}`;
  }
  if (cleaned.startsWith('data:') || cleaned.startsWith('blob:') || cleaned.startsWith('asset:')) {
    return cleaned;
  }
  if (cleaned.startsWith('/uploads/') || cleaned.startsWith('/api/')) {
    return `${(window as Record<string, any>).__NYX_BACKEND_URL__ || ''}${cleaned}`;
  }
  if (
    cleaned.startsWith('file://') ||
    cleaned.startsWith('C:') ||
    cleaned.startsWith('D:') ||
    (cleaned.startsWith('/') && !cleaned.startsWith('/assets'))
  ) {
    try {
      const cleanPath = cleaned.replace(/^file:\/\/\/?/, '');
      return convertFileSrc(cleanPath);
    } catch {
      return cleaned;
    }
  }
  return cleaned;
}

/**
 * Derives a search query from the image title or URL filename.
 */
function deriveSearchQuery(url: string, title?: string): string {
  const cleanTitle = (title || '').trim();
  if (
    cleanTitle &&
    cleanTitle !== 'Visual Reference' &&
    cleanTitle !== 'Verified Image' &&
    cleanTitle !== 'Attached image' &&
    cleanTitle.length >= 2
  ) {
    return cleanTitle;
  }
  try {
    const parsed = new URL(url);
    const pathname = parsed.pathname;
    const filename = pathname.split('/').pop() || '';
    const nameWithoutExt = filename.replace(/\.[a-zA-Z0-9]+$/, '');
    const clean = nameWithoutExt
      .replace(/[-_+]/g, ' ')
      .replace(/\b[0-9a-f]{8,}\b/gi, '')
      .trim();
    if (clean.length >= 3) {
      return clean;
    }
  } catch {
    // fallback
  }
  return cleanTitle || '';
}

/**
 * Searches for a replacement verified image when the original URL fails or is invalid.
 */
async function attemptImageRecovery(query: string, excludeUrl?: string): Promise<string | null> {
  if (!query?.trim()) return null;
  try {
    const cleanQ = query.trim().replace(/['"“”#]/g, '');
    const rustJson = await invoke<string>('search_images_command', {
      query: cleanQ,
      limit: 4,
    });
    if (rustJson) {
      const items = JSON.parse(rustJson);
      if (Array.isArray(items)) {
        for (const item of items) {
          const candidate = item.thumbnail_url || item.url;
          if (candidate && candidate.startsWith('http') && candidate !== excludeUrl) {
            return candidate;
          }
        }
      }
    }
  } catch (err) {
    console.warn('[ImageArtifactCard] Auto-recovery search failed:', err);
  }
  return null;
}

/**
 * Proxies external image URLs through the Rust backend.
 * Bypasses hotlink protection, Referer restrictions, and CORS blocks on external CDNs.
 */
async function proxyImageUrl(url: string): Promise<string | null> {
  const normalized = normalizeImageSource(url);
  if (!normalized) return null;
  if (!normalized.startsWith('http')) return normalized;

  // 1. Primary: fetch_image_data_url_command (fast direct data URI with browser headers & host referer)
  try {
    const dataUrl = await invoke<string>('fetch_image_data_url_command', {
      url: normalized,
    });
    if (dataUrl && dataUrl.startsWith('data:image/')) {
      return dataUrl;
    }
  } catch {
    // Attempt secondary fallback
  }

  // 2. Secondary fallback: fetch_image_base64
  try {
    const result = await invoke<{ base64: string; mime_type: string }>('fetch_image_base64', {
      url: normalized,
    });
    if (result?.base64) {
      return `data:${result.mime_type || 'image/jpeg'};base64,${result.base64}`;
    }
  } catch {
    // Both proxies failed
  }

  return null;
}

export const ImageArtifactCard: React.FC<ImageArtifactCardProps> = ({
  imageUrl,
  prompt,
  altText,
  engine,
  className,
  onOpenLightbox,
}) => {
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(null);
  const [hasError, setHasError] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const abortRef = useRef(false);
  const hasRecoveredRef = useRef(false);

  const displayTitle = altText || prompt || 'Visual Reference';

  const loadSource = useCallback(
    async (url: string) => {
      if (!url) return;
      abortRef.current = false;
      hasRecoveredRef.current = false;
      setResolvedSrc(null);
      setHasError(false);

      // 1. If it's already a local data URL, blob, or file asset, use it directly
      if (
        url.startsWith('data:') ||
        url.startsWith('blob:') ||
        url.startsWith('asset:') ||
        url.startsWith('tauri:')
      ) {
        setResolvedSrc(url);
        return;
      }

      const normalized = normalizeImageSource(url);
      let resolved: string | null = null;

      // 2. Try proxying via Rust backend to bypass webview CORS and hotlink blocks
      resolved = await proxyImageUrl(normalized);

      // 3. If direct URL is already a trusted public CDN (e.g. Bing CDN, Wikimedia, GitHub)
      if (
        !resolved &&
        (normalized.includes('bing.net') ||
          normalized.includes('wikimedia.org') ||
          normalized.includes('githubusercontent.com'))
      ) {
        resolved = normalized;
      }

      // 4. Intelligent auto-recovery search fallback if proxying failed
      if (!resolved) {
        const recoveryQuery = deriveSearchQuery(normalized, displayTitle);
        if (recoveryQuery) {
          hasRecoveredRef.current = true;
          const recovered = await attemptImageRecovery(recoveryQuery, normalized);
          if (recovered) {
            resolved = recovered;
          }
        }
      }

      // 5. Final fallback to normalized direct URL
      if (!resolved) {
        resolved = normalized;
      }

      if (!abortRef.current) {
        if (resolved) {
          setResolvedSrc(resolved);
        } else {
          setHasError(true);
        }
      }
    },
    [displayTitle]
  );

  useEffect(() => {
    loadSource(imageUrl);
    return () => {
      abortRef.current = true;
    };
  }, [imageUrl, retryCount, loadSource]);

  // Close on Escape key when expanded and lock body scroll
  useEffect(() => {
    if (!isExpanded) return;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsExpanded(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isExpanded]);

  const handleDoubleClick = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    setIsExpanded((prev) => !prev);
  }, []);

  const handleClick = useCallback(() => {
    if (onOpenLightbox) {
      onOpenLightbox(resolvedSrc || imageUrl, displayTitle, engine);
    }
  }, [onOpenLightbox, resolvedSrc, imageUrl, displayTitle, engine]);

  const handleRetry = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    hasRecoveredRef.current = false;
    setHasError(false);
    setResolvedSrc(null);
    setRetryCount((prev) => prev + 1);
  }, []);

  const handleImageError = useCallback(async () => {
    if (hasRecoveredRef.current) {
      setHasError(true);
      return;
    }
    hasRecoveredRef.current = true;

    // 1. If we haven't tried proxying yet, try proxying the raw image
    const rawDirect = normalizeImageSource(imageUrl);
    if (resolvedSrc && !resolvedSrc.startsWith('data:')) {
      const proxied = await proxyImageUrl(rawDirect);
      if (proxied && proxied !== resolvedSrc) {
        setResolvedSrc(proxied);
        setHasError(false);
        return;
      }
    }

    // 2. Attempt intelligent auto-recovery search on render error
    const recoveryQuery = deriveSearchQuery(imageUrl, displayTitle);
    if (recoveryQuery) {
      const recovered = await attemptImageRecovery(recoveryQuery, resolvedSrc || imageUrl);
      if (recovered && recovered !== resolvedSrc) {
        setResolvedSrc(recovered);
        setHasError(false);
        return;
      }
    }

    setHasError(true);
  }, [displayTitle, imageUrl, resolvedSrc]);

  if (!imageUrl) return null;

  // Graceful error fallback — never vanish or collapse to null!
  if (hasError) {
    const rawDirectUrl = normalizeImageSource(imageUrl);
    return (
      <div
        className={`my-3 w-full max-w-2xl rounded-xl border border-white/10 bg-[#09090b] p-3.5 flex items-center justify-between gap-3 text-xs ${className || ''}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-zinc-900 border border-white/5 flex items-center justify-center shrink-0">
            <ImageIcon className="w-4 h-4 text-zinc-400" />
          </div>
          <div className="min-w-0">
            <p className="truncate font-medium text-zinc-200">{displayTitle}</p>
            <p className="text-[11px] text-zinc-500 truncate">Image preview unavailable</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-700/80 text-zinc-300 border border-white/10 transition-colors"
            title="Retry loading image"
          >
            <RotateCw className="w-3 h-3" />
            <span>Retry</span>
          </button>
          {rawDirectUrl.startsWith('http') && (
            <a
              href={rawDirectUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-700/80 text-zinc-300 border border-white/10 transition-colors"
              title="Open original image in external browser"
            >
              <span>Open</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>
    );
  }

  if (!resolvedSrc) {
    // Clean subtle dark placeholder while resolving/proxying
    return (
      <div className="my-3 w-full max-w-2xl rounded-xl border border-white/10 bg-[#09090b] p-8 flex items-center justify-center animate-pulse">
        <div className="w-10 h-10 rounded-full bg-zinc-800/50 flex items-center justify-center">
          <ImageIcon className="w-5 h-5 text-zinc-500" />
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Normal in-chat card — True Black Minimalist window */}
      <div
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
        title={
          onOpenLightbox
            ? 'Click to preview, double-click for fullscreen'
            : 'Double-click to expand'
        }
        className={`my-3 w-full max-w-2xl rounded-xl border border-white/10 bg-[#09090b] overflow-hidden flex items-center justify-center cursor-pointer select-none transition-all duration-150 hover:border-white/20 active:scale-[0.995] ${className || ''}`}
      >
        <img
          src={resolvedSrc}
          alt={displayTitle}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={handleImageError}
          className="w-full h-auto max-h-[440px] object-contain block rounded-xl bg-black"
        />
      </div>

      {/* Fullscreen expanded overlay — double-click to minimize */}
      {isExpanded &&
        createPortal(
          <div
            onDoubleClick={handleDoubleClick}
            title="Double-click to minimize (or press Escape)"
            className="fixed inset-0 z-[99999] bg-[#000000]/95 backdrop-blur-xl flex items-center justify-center p-4 md:p-8 cursor-pointer select-none animate-in fade-in duration-150"
          >
            <img
              src={resolvedSrc}
              alt={displayTitle}
              decoding="async"
              referrerPolicy="no-referrer"
              className="w-full h-full max-w-[96vw] max-h-[96vh] object-contain block rounded-lg shadow-2xl"
            />
          </div>,
          document.body
        )}
    </>
  );
};
