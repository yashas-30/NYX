/**
 * YouTubePlayerCard.tsx
 *
 * True Black Minimalist plain window YouTube video player.
 * Supports double-click to expand to full screen and double-click to minimize (matching SvgDiagramCard & ImageArtifactCard).
 */

import React, { useState, useEffect, useCallback, memo } from 'react';
import { createPortal } from 'react-dom';
import { Play } from 'lucide-react';

export interface YouTubePlayerCardProps {
  videoId?: string;
  title?: string;
  channel?: string;
  duration?: string | number;
  url?: string;
  className?: string;
}

function extractIdFromUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const match = url.match(
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/
  );
  return match ? match[1] : undefined;
}

export const YouTubePlayerCard: React.FC<YouTubePlayerCardProps> = memo(
  ({ videoId: propVideoId, title, channel: _channel, duration, url, className }) => {
    const [isPlaying, setIsPlaying] = useState(false);
    const [isExpanded, setIsExpanded] = useState(false);
    const [thumbnailError, setThumbnailError] = useState(false);

    const videoId = propVideoId || extractIdFromUrl(url);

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

    if (!videoId) return null;

    const embedUrl = `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&modestbranding=1`;
    const thumbnailUrl = thumbnailError
      ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`
      : `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`;

    const formattedDuration =
      typeof duration === 'number'
        ? `${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, '0')}`
        : duration || '';

    const displayTitle = title || 'YouTube Video';

    return (
      <>
        {/* Normal in-chat card — plain window */}
        <div
          onDoubleClick={handleDoubleClick}
          title="Double-click to expand"
          className={`my-3 w-full max-w-2xl rounded-xl border border-border bg-card overflow-hidden select-none transition-transform duration-150 active:scale-[0.995] cursor-pointer ${className || ''}`}
        >
          {isPlaying ? (
            <div className="relative w-full aspect-video bg-black">
              <iframe
                src={embedUrl}
                title={displayTitle}
                className="w-full h-full border-0 block"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            </div>
          ) : (
            <div
              className="relative w-full aspect-video cursor-pointer select-none overflow-hidden group/yt"
              onClick={() => setIsPlaying(true)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setIsPlaying(true);
                }
              }}
              aria-label={`Play: ${displayTitle}`}
            >
              <img
                src={thumbnailUrl}
                alt={displayTitle}
                onError={() => setThumbnailError(true)}
                className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover/yt:scale-105"
                loading="lazy"
              />

              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

              {/* Minimal Center Play Button */}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="w-13 h-13 rounded-full bg-white/10 border border-white/20 backdrop-blur-md text-white flex items-center justify-center transition-transform duration-200 group-hover/yt:scale-110 group-hover/yt:bg-white/20">
                  <Play size={20} className="ml-0.5 fill-white text-white" />
                </div>
              </div>

              {/* Bottom Title & Duration */}
              <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
                <span className="text-xs font-medium text-white/90 truncate drop-shadow">
                  {displayTitle}
                </span>
                {formattedDuration && (
                  <span className="shrink-0 px-1.5 py-0.5 rounded bg-black/70 border border-white/10 text-[10px] font-mono text-white/80 backdrop-blur-sm">
                    {formattedDuration}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Fullscreen expanded overlay — double-click to minimize */}
        {isExpanded &&
          createPortal(
            <div
              onDoubleClick={handleDoubleClick}
              title="Double-click to minimize"
              className="fixed inset-0 z-[99999] bg-[#000000]/95 backdrop-blur-xl flex items-center justify-center p-4 md:p-8 cursor-pointer select-none animate-in fade-in duration-150"
            >
              <div
                className="w-full h-full max-w-[96vw] max-h-[96vh] aspect-video rounded-xl border border-white/10 bg-black overflow-hidden shadow-2xl flex items-center justify-center"
                onClick={(e) => e.stopPropagation()}
                onDoubleClick={handleDoubleClick}
              >
                <iframe
                  src={embedUrl}
                  title={displayTitle}
                  className="w-full h-full border-0 block"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                />
              </div>
            </div>,
            document.body
          )}
      </>
    );
  }
);

YouTubePlayerCard.displayName = 'YouTubePlayerCard';
