import React, { useEffect, useRef, memo, useState, useCallback } from 'react';
import type { AnimationItem } from 'lottie-web';

export type DuckyVariant = 'default' | 'quota-exceeded' | 'rate-limit' | 'stopped';

export interface DuckyIconProps {
  className?: string;
  loop?: boolean;
  autoplay?: boolean;
  speed?: number;
  interactive?: boolean;
  variant?: DuckyVariant;
}

const animationDataCache = new Map<DuckyVariant, Promise<any>>();
function loadVariantAnimationData(variant: DuckyVariant): Promise<any> {
  const cached = animationDataCache.get(variant);
  if (cached) return cached;

  const loader = (() => {
    switch (variant) {
      case 'quota-exceeded':
        return import('@src/assets/ducky-quota-exceeded.json').then((m) => m.default || m);
      case 'rate-limit':
        return import('@src/assets/ducky-rate-limit.json').then((m) => m.default || m);
      case 'stopped':
        return import('@src/assets/ducky-stopped.json').then((m) => m.default || m);
      default:
        return import('@src/assets/ducky.json').then((m) => m.default || m);
    }
  })();

  animationDataCache.set(variant, loader);
  return loader;
}

// Global cached promise for lottie-web module to avoid re-import overhead
let lottieModulePromise: Promise<any> | null = null;
function loadLottieModule() {
  if (!lottieModulePromise) {
    lottieModulePromise = import('lottie-web').then((m) => m.default || m);
  }
  return lottieModulePromise;
}

export const DuckyIcon: React.FC<DuckyIconProps> = memo(
  ({
    className = 'w-14 h-14',
    loop = true,
    autoplay = true,
    speed = 1,
    interactive = true,
    variant = 'default',
  }) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const animRef = useRef<AnimationItem | null>(null);
    const [loadError, setLoadError] = useState(false);
    const isPlayingRef = useRef(false);

    const effectiveLoop = loop;
    const effectiveAutoplay = autoplay;

    // Play a single celebration cycle and return to rest
    const playCycle = useCallback(() => {
      if (!animRef.current) return;
      try {
        isPlayingRef.current = true;
        animRef.current.goToAndPlay(0, true);
      } catch {
        // Ignore playback errors
      }
    }, []);

    const handleMouseEnter = useCallback(() => {
      if (!interactive) return;
      playCycle();
    }, [interactive, playCycle]);

    const handleClick = useCallback(() => {
      if (!interactive) return;
      playCycle();
    }, [interactive, playCycle]);

    useEffect(() => {
      if (!containerRef.current || typeof window === 'undefined') return;

      let isMounted = true;
      let observer: IntersectionObserver | null = null;
      let handleVisibilityChange: (() => void) | null = null;

      Promise.all([loadLottieModule(), loadVariantAnimationData(variant)])
        .then(([lottie, targetAnimationData]) => {
          if (!isMounted || !containerRef.current) return;

          try {
            // If previous animation exists, destroy it before creating new one
            if (animRef.current) {
              animRef.current.destroy();
              animRef.current = null;
            }

            const anim = lottie.loadAnimation({
              container: containerRef.current,
              renderer: 'svg',
              loop: effectiveLoop,
              autoplay: effectiveAutoplay,
              animationData: targetAnimationData,
              rendererSettings: {
                preserveAspectRatio: 'xMidYMid meet',
                progressiveLoad: true,
                hideOnTransparent: true,
              },
            });

            // Enable full 60fps/120fps subframe interpolation for fluid motion
            if (typeof anim.setSubframe === 'function') {
              anim.setSubframe(true);
            }

            // Tightly frame the duck:
            // For default: tightly frame the duck (X: 230-1110, Y: 40-920) so it fills the container
            // For status variants: original canvas is already 512x512 square
            const adjustViewBox = () => {
              if (containerRef.current) {
                const svg = containerRef.current.querySelector('svg');
                if (svg) {
                  if (variant === 'default') {
                    svg.setAttribute('viewBox', '230 40 880 880');
                  } else {
                    svg.setAttribute('viewBox', '0 0 512 512');
                  }
                }
              }
            };
            anim.addEventListener('DOMLoaded', adjustViewBox);
            adjustViewBox();

            anim.setSpeed(speed);
            animRef.current = anim;

            // If autoplay is false, immediately render frame 0 and freeze at rest
            if (!effectiveAutoplay) {
              anim.goToAndStop(0, true);
              isPlayingRef.current = false;
            } else {
              isPlayingRef.current = true;
            }

            // When the cycle completes, halt cleanly
            anim.addEventListener('complete', () => {
              isPlayingRef.current = false;
              if (!effectiveLoop && animRef.current) {
                if (variant === 'default') {
                  animRef.current.goToAndStop(0, true);
                } else {
                  animRef.current.goToAndStop(animRef.current.totalFrames - 1, true);
                }
              }
            });

            // 1. Viewport Culling: Pause animation whenever icon scrolls off-screen
            if ('IntersectionObserver' in window && containerRef.current) {
              observer = new IntersectionObserver(
                (entries) => {
                  for (const entry of entries) {
                    if (!animRef.current) continue;
                    if (!entry.isIntersecting) {
                      animRef.current.pause();
                    } else if (isPlayingRef.current || effectiveLoop) {
                      animRef.current.play();
                    }
                  }
                },
                { threshold: 0.05 }
              );
              observer.observe(containerRef.current);
            }

            // 2. Tab/Window Background Culling: Freeze animation when app is minimized or hidden
            handleVisibilityChange = () => {
              if (!animRef.current) return;
              if (document.hidden) {
                animRef.current.pause();
              } else if (isPlayingRef.current || effectiveLoop) {
                animRef.current.play();
              }
            };

            document.addEventListener('visibilitychange', handleVisibilityChange);
          } catch {
            if (isMounted) setLoadError(true);
          }
        })
        .catch(() => {
          if (isMounted) setLoadError(true);
        });

      return () => {
        isMounted = false;
        if (handleVisibilityChange) {
          document.removeEventListener('visibilitychange', handleVisibilityChange);
          handleVisibilityChange = null;
        }
        if (observer) {
          observer.disconnect();
          observer = null;
        }
        try {
          animRef.current?.destroy();
        } catch {
          // Ignore cleanup errors
        }
        animRef.current = null;
        isPlayingRef.current = false;
      };
    }, [effectiveLoop, effectiveAutoplay, speed, variant]);

    if (loadError) {
      return (
        <div className={`inline-flex items-center justify-center shrink-0 ${className}`}>
          <span className="text-base select-none leading-none" role="img" aria-label="Ducky">
            🦆
          </span>
        </div>
      );
    }

    const getTitle = () => {
      switch (variant) {
        case 'quota-exceeded':
          return 'Daily Quota Exceeded';
        case 'rate-limit':
          return 'Rate Limit Exceeded';
        case 'stopped':
          return 'Generation Stopped';
        default:
          return 'NYX Assistant (Hover to animate)';
      }
    };

    const getAriaLabel = () => {
      switch (variant) {
        case 'quota-exceeded':
          return 'Daily Quota Exceeded Icon';
        case 'rate-limit':
          return 'Rate Limit Exceeded Icon';
        case 'stopped':
          return 'Generation Stopped Icon';
        default:
          return 'NYX Response Icon';
      }
    };

    return (
      <div
        ref={containerRef}
        onClick={handleClick}
        onMouseEnter={handleMouseEnter}
        className={`inline-flex items-center justify-center shrink-0 select-none overflow-hidden aspect-square [&_svg]:w-full [&_svg]:h-full [&_svg]:max-w-full [&_svg]:max-h-full [&_svg]:block [&_svg]:transform-gpu will-change-transform cursor-pointer ${className}`}
        title={getTitle()}
        aria-label={getAriaLabel()}
      />
    );
  }
);

DuckyIcon.displayName = 'DuckyIcon';
