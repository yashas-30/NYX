import React, { memo } from 'react';
import { cn } from '@src/shared/utils';

export const TwinOrbit: React.FC<React.ComponentProps<'span'>> = memo(({ className, ...props }) => {
  return (
    <span
      role="status"
      className={cn(
        'relative inline-block aspect-square rounded-full bg-current transform-gpu',
        className
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className="absolute inset-0 rounded-full bg-current will-change-transform transform-gpu"
        style={{
          transform: 'rotate(0deg) translate3d(155%, 0, 0)',
          animation: 'loading-ui-twin-orbit-rotate var(--duration, 1s) ease infinite',
        }}
      />
      <span
        aria-hidden="true"
        className="absolute inset-0 rounded-full bg-current will-change-transform transform-gpu"
        style={{
          transform: 'rotate(0deg) translate3d(155%, 0, 0)',
          animation: 'loading-ui-twin-orbit-rotate var(--duration, 1s) ease infinite',
          animationDelay: 'calc(var(--duration, 1s) / 2)',
        }}
      />
      <span className="sr-only">Loading</span>
    </span>
  );
});

TwinOrbit.displayName = 'TwinOrbit';
export default TwinOrbit;
