import React, { memo } from 'react';
import { cn } from '@src/shared/utils';

export interface WanderingEyesProps extends React.ComponentProps<'span'> {
  eyeScale?: number;
  gapScale?: number;
  pupilScale?: number;
  blinkScale?: number;
  travelScale?: number;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export const WanderingEyes: React.FC<WanderingEyesProps> = memo(
  ({
    className,
    style,
    eyeScale = 0.62,
    gapScale = 0.09,
    pupilScale = 0.32,
    blinkScale = 0.375,
    travelScale = 0.3125,
    ...props
  }) => {
    const safeEyeScale = clamp(eyeScale, 0.28, 0.7);
    const safeGapScale = clamp(gapScale, 0.04, 0.3);
    const safePupilScale = clamp(pupilScale, 0.12, 0.45);
    const safeBlinkScale = clamp(blinkScale, 0.15, 1);
    const safeTravelScale = clamp(travelScale, 0.08, 0.5);

    const eyesStyle: React.CSSProperties = {
      containerType: 'size',
      ...style,
      '--loading-ui-wandering-eyes-eye': `${(safeEyeScale * 100).toFixed(2)}cqmin`,
      '--loading-ui-wandering-eyes-gap': `${(safeGapScale * 100).toFixed(2)}cqmin`,
      '--loading-ui-wandering-eyes-pupil-scale': `${safePupilScale}`,
      '--loading-ui-wandering-eyes-blink': `${safeBlinkScale}`,
      '--loading-ui-wandering-eyes-travel-scale': `${safeTravelScale}`,
    } as React.CSSProperties;

    return (
      <span
        role="status"
        aria-label="Thinking"
        className={cn(
          'relative inline-flex aspect-[9/4] items-center justify-center align-middle [--eye-color:color-mix(in_srgb,currentColor_20%,transparent)] [--pupil-color:currentColor]',
          className
        )}
        style={eyesStyle}
        {...props}
      >
        <span
          aria-hidden="true"
          className="inline-flex items-center justify-center"
          style={{ gap: 'var(--loading-ui-wandering-eyes-gap)' }}
        >
          {Array.from({ length: 2 }, (_, index) => (
            <span
              key={index}
              className="inline-flex items-center justify-center rounded-full overflow-hidden will-change-transform transform-gpu [backface-visibility:hidden]"
              style={{
                width: 'var(--loading-ui-wandering-eyes-eye)',
                height: 'var(--loading-ui-wandering-eyes-eye)',
                backgroundColor: 'var(--eye-color)',
                transformOrigin: 'center center',
                animation:
                  'loading-ui-wandering-eyes-blink var(--duration, 8s) ease-in-out infinite',
              }}
            >
              <span
                className="block rounded-full will-change-transform transform-gpu [backface-visibility:hidden]"
                style={{
                  width:
                    'calc(var(--loading-ui-wandering-eyes-eye) * var(--loading-ui-wandering-eyes-pupil-scale))',
                  height:
                    'calc(var(--loading-ui-wandering-eyes-eye) * var(--loading-ui-wandering-eyes-pupil-scale))',
                  backgroundColor: 'var(--pupil-color)',
                  animation:
                    'loading-ui-wandering-eyes-move var(--duration, 8s) cubic-bezier(0.45, 0, 0.55, 1) infinite',
                }}
              />
            </span>
          ))}
        </span>
        <span className="sr-only">Thinking</span>
      </span>
    );
  }
);

WanderingEyes.displayName = 'WanderingEyes';
export default WanderingEyes;
