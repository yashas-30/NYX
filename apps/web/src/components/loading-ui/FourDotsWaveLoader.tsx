import React, { memo } from 'react';
import { TwinOrbit } from './twin-orbit';
import { cn } from '@src/shared/utils';

export interface FourDotsWaveLoaderProps {
  label?: string;
  className?: string;
  sizeClass?: string;
  state?: any;
  size?: any;
  dotSizeClass?: string;
}

export const FourDotsWaveLoader: React.FC<FourDotsWaveLoaderProps> = memo(
  ({ label, className = '', sizeClass = 'w-1.5 h-1.5' }) => {
    return (
      <div
        className={cn(
          'inline-flex items-center gap-3 py-1.5 px-3 rounded-full bg-card border border-border backdrop-blur-md shadow-sm select-none my-1.5 text-foreground animate-fade-in',
          className
        )}
      >
        <div className="w-6 h-6 flex items-center justify-center shrink-0">
          <TwinOrbit className={cn(sizeClass, 'text-foreground')} />
        </div>
        {label && (
          <span className="text-xs font-mono font-medium text-muted-foreground tracking-tight">
            {label}
          </span>
        )}
      </div>
    );
  }
);

FourDotsWaveLoader.displayName = 'FourDotsWaveLoader';

export const OrbLoader = FourDotsWaveLoader;
export { TwinOrbit };
