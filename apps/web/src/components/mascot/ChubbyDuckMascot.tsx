import React, { useEffect, useRef, useState, useCallback, memo } from 'react';
import type { CSSProperties } from 'react';
import duckDirectionsUrl from '@src/assets/mascots/duck-directions.webp';
import duckReactionsUrl from '@src/assets/mascots/duck-reactions.webp';

export const DIRECTIONS = [
  'up-left',
  'up',
  'up-right',
  'left',
  'center',
  'right',
  'down-left',
  'down',
  'down-right',
] as const;

export const REACTIONS = [
  'blink',
  'heart',
  'sparkle',
  'surprised',
  'wink',
  'bashful',
  'sleepy',
  'dizzy',
  'delighted',
] as const;

export type MascotDirection = (typeof DIRECTIONS)[number];
export type MascotReaction = (typeof REACTIONS)[number];

// Clockwise from right: 0 = right, 1 = down-right, 2 = down, etc.
const CLOCKWISE: MascotDirection[] = [
  'right',
  'down-right',
  'down',
  'down-left',
  'left',
  'up-left',
  'up',
  'up-right',
];

const SECTOR = (Math.PI * 2) / CLOCKWISE.length;
const HYSTERESIS = 0.12;

const PAYOFFS: MascotReaction[] = ['heart', 'sparkle', 'delighted', 'wink', 'bashful'];
const BOOP_PAYOFF = 120;
const BOOP_END = 600;
const SQUASH_MS = 420;
const DIZZY_AFTER = 4;
const DIZZY_WINDOW = 1600;
const DIZZY_END = 1100;

const SQUASH: Keyframe[] = [
  { transform: 'scale(1, 1)', easing: 'ease-in' },
  { transform: 'scale(1.10, 0.86)', offset: 0.18, easing: 'ease-out' },
  { transform: 'scale(0.95, 1.08)', offset: 0.45, easing: 'ease-in-out' },
  { transform: 'scale(1.03, 0.97)', offset: 0.72, easing: 'ease-in-out' },
  { transform: 'scale(1, 1)' },
];

function cell(index: number): CSSProperties {
  return {
    backgroundPosition: `${(index % 3) * 50}% ${Math.floor(index / 3) * 50}%`,
  };
}

function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

const layerStyle: CSSProperties = {
  position: 'absolute',
  inset: 0,
  backgroundSize: '300% 300%',
  backgroundRepeat: 'no-repeat',
};

export interface ChubbyDuckMascotProps {
  /** The 3x3 sheet of head directions. Defaults to built duck atlas. */
  directions?: string;
  /** The 3x3 sheet of expressions. Defaults to built duck atlas. */
  reactions?: string;
  /** Rendered width/height in px. */
  size?: number;
  /** Additional CSS class names. */
  className?: string;
  /** Accessible label. */
  label?: string;
  /** Custom title for tooltip. */
  title?: string;
  /** Dead zone radius in pixels where duck looks straight ahead. */
  deadZone?: number;
  /** Enable or disable cursor tracking & boop. */
  interactive?: boolean;
  /** Optional onClick handler. */
  onClick?: () => void;
}

const buttonRegistry = new Map<
  HTMLButtonElement,
  {
    deadZone: number;
    sector: number;
    lastDirection: MascotDirection;
    isVisible: boolean;
    dirLayer: HTMLSpanElement | null;
  }
>();

let lastPointer: { x: number; y: number } | null = null;
let sharedObserver: IntersectionObserver | null = null;
let listenersAttached = false;

function updateRegisteredMascots() {
  if (!lastPointer || buttonRegistry.size === 0) return;
  const px = lastPointer.x;
  const py = lastPointer.y;

  // Batch DOM layout reads BEFORE mutating styles/attributes to prevent forced reflow
  const measurements: Array<{
    button: HTMLButtonElement;
    entry: NonNullable<ReturnType<typeof buttonRegistry.get>>;
    dx: number;
    dy: number;
  }> = [];

  for (const [button, entry] of buttonRegistry.entries()) {
    if (!entry.isVisible) continue;
    const box = button.getBoundingClientRect();
    measurements.push({
      button,
      entry,
      dx: px - (box.left + box.width / 2),
      dy: py - (box.top + box.height / 2),
    });
  }

  for (const { button, entry, dx, dy } of measurements) {
    let nextDirection: MascotDirection | null = null;

    if (Math.hypot(dx, dy) < entry.deadZone) {
      entry.sector = -1;
      nextDirection = 'center';
    } else {
      const angle = Math.atan2(dy, dx);
      if (
        entry.sector !== -1 &&
        Math.abs(wrapAngle(angle - entry.sector * SECTOR)) < SECTOR / 2 + HYSTERESIS
      ) {
        continue;
      }
      entry.sector = (Math.round(angle / SECTOR) + CLOCKWISE.length) % CLOCKWISE.length;
      nextDirection = CLOCKWISE[entry.sector];
    }

    if (nextDirection && nextDirection !== entry.lastDirection) {
      entry.lastDirection = nextDirection;
      button.setAttribute('data-direction', nextDirection);
      if (entry.dirLayer) {
        const dirIndex = DIRECTIONS.indexOf(nextDirection);
        const idx = dirIndex >= 0 ? dirIndex : 4;
        entry.dirLayer.style.backgroundPosition = `${(idx % 3) * 50}% ${Math.floor(idx / 3) * 50}%`;
      }
    }
  }
}

function onGlobalPointerMove(event: PointerEvent) {
  lastPointer = { x: event.clientX, y: event.clientY };
  updateRegisteredMascots();
}

function onGlobalScroll() {
  if (lastPointer) updateRegisteredMascots();
}

function attachSharedListeners() {
  if (listenersAttached || typeof window === 'undefined') return;
  window.addEventListener('pointermove', onGlobalPointerMove, { passive: true });
  window.addEventListener('scroll', onGlobalScroll, { passive: true });
  if ('IntersectionObserver' in window) {
    sharedObserver = new IntersectionObserver(
      (entries) => {
        for (const obsEntry of entries) {
          const item = buttonRegistry.get(obsEntry.target as HTMLButtonElement);
          if (item) {
            item.isVisible = obsEntry.isIntersecting;
          }
        }
      },
      { rootMargin: '120px' }
    );
  }
  listenersAttached = true;
}

function detachSharedListenersIfEmpty() {
  if (!listenersAttached || buttonRegistry.size > 0 || typeof window === 'undefined') return;
  window.removeEventListener('pointermove', onGlobalPointerMove);
  window.removeEventListener('scroll', onGlobalScroll);
  if (sharedObserver) {
    sharedObserver.disconnect();
    sharedObserver = null;
  }
  listenersAttached = false;
}

export const ChubbyDuckMascot: React.FC<ChubbyDuckMascotProps> = memo(
  ({
    directions = duckDirectionsUrl || '/mascots/duck-directions.webp',
    reactions = duckReactionsUrl || '/mascots/duck-reactions.webp',
    size = 56,
    className = '',
    label = 'Chubby Yellow Duck Mascot',
    title = 'NYX Assistant (Hover to track, click to boop)',
    deadZone,
    interactive = true,
    onClick,
  }) => {
    const buttonRef = useRef<HTMLButtonElement>(null);
    const squashRef = useRef<HTMLSpanElement>(null);
    const dirLayerRef = useRef<HTMLSpanElement>(null);
    const timersRef = useRef<number[]>([]);
    const boopsRef = useRef({ count: 0, at: 0 });

    const [reaction, setReaction] = useState<MascotReaction | null>(null);

    const effectiveDeadZone = deadZone ?? Math.max(size * 0.7, 36);

    useEffect(() => {
      if (!interactive || typeof window === 'undefined') return;
      if (window.matchMedia && window.matchMedia('(pointer: coarse) and (hover: none)').matches) {
        return;
      }

      const button = buttonRef.current;
      if (!button) return;

      attachSharedListeners();
      buttonRegistry.set(button, {
        deadZone: effectiveDeadZone,
        sector: -1,
        lastDirection: 'center',
        isVisible: true,
        dirLayer: dirLayerRef.current,
      });
      sharedObserver?.observe(button);

      return () => {
        sharedObserver?.unobserve(button);
        buttonRegistry.delete(button);
        detachSharedListenersIfEmpty();
      };
    }, [interactive, effectiveDeadZone]);

    useEffect(() => {
      return () => {
        timersRef.current.forEach((t) => window.clearTimeout(t));
      };
    }, []);

    const boop = useCallback(() => {
      timersRef.current.forEach((t) => window.clearTimeout(t));
      timersRef.current = [];

      const later = (ms: number, next: MascotReaction | null) => {
        timersRef.current.push(window.setTimeout(() => setReaction(next), ms));
      };

      const now = Date.now();
      const boops = boopsRef.current;
      boops.count = now - boops.at < DIZZY_WINDOW ? boops.count + 1 : 1;
      boops.at = now;

      if (boops.count >= DIZZY_AFTER) {
        boops.count = 0;
        setReaction('dizzy');
        later(DIZZY_END, null);
      } else {
        setReaction('blink');
        later(BOOP_PAYOFF, PAYOFFS[(boops.count - 1) % PAYOFFS.length]);
        later(BOOP_END, null);
      }

      if (
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        onClick?.();
        return;
      }

      if (squashRef.current && typeof squashRef.current.animate === 'function') {
        squashRef.current.animate(SQUASH, { duration: SQUASH_MS, easing: 'linear' });
      }

      onClick?.();
    }, [onClick]);

    const reactIndex = REACTIONS.indexOf(reaction ?? 'blink');

    return (
      <button
        ref={buttonRef}
        type="button"
        onClick={boop}
        aria-label={label}
        title={title}
        className={`inline-flex items-center justify-center shrink-0 select-none overflow-hidden aspect-square cursor-pointer transition-transform focus:outline-none ${className}`}
        style={{
          position: 'relative',
          display: 'inline-block',
          width: size,
          height: size,
          padding: 0,
          border: 0,
          background: 'transparent',
          userSelect: 'none',
        }}
        data-direction="center"
        data-reaction={reaction || 'none'}
      >
        <span
          ref={squashRef}
          style={{
            position: 'relative',
            display: 'block',
            width: '100%',
            height: '100%',
            transformOrigin: '50% 78%',
          }}
        >
          {/* Directions layer — updated directly via DOM ref for zero-lag tracking */}
          <span
            ref={dirLayerRef}
            style={{
              ...layerStyle,
              backgroundImage: `url(${directions})`,
              ...cell(4),
              opacity: reaction ? 0 : 1,
              transition: 'opacity 80ms ease-out',
            }}
          />
          {/* Reactions layer */}
          <span
            style={{
              ...layerStyle,
              backgroundImage: `url(${reactions})`,
              ...cell(reactIndex >= 0 ? reactIndex : 0),
              opacity: reaction ? 1 : 0,
              transition: 'opacity 80ms ease-out',
            }}
          />
        </span>
      </button>
    );
  }
);

ChubbyDuckMascot.displayName = 'ChubbyDuckMascot';
