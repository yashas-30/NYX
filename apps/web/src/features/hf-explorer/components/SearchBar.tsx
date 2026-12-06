import React, { useRef } from 'react';
import { MagnifyingGlass, XCircle, Desktop, Cloud, Cube } from '@phosphor-icons/react';
import { SORT_OPTIONS } from '../constants/sort';
import type { SortMode } from '../types';

export type ExplorerTab = 'hf' | 'on-device' | 'cloud';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  sortMode: SortMode;
  onSortChange: (sort: SortMode) => void;
  isLoading: boolean;
  onClear: () => void;
  hasActiveQuery: boolean;
  activeTab: ExplorerTab;
  onTabChange: (tab: ExplorerTab) => void;
  onDeviceCount?: number;
  sidebarOpen?: boolean;
}

export function SearchBar({
  value,
  onChange,
  sortMode,
  onSortChange,
  onClear,
  hasActiveQuery,
  activeTab,
  onTabChange,
  onDeviceCount = 0,
  sidebarOpen = true,
}: SearchBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const getPlaceholder = () => {
    switch (activeTab) {
      case 'on-device':
        return 'Filter downloaded on-device models...';
      case 'cloud':
        return 'Filter cloud models...';
      case 'hf':
      default:
        return 'Search Hugging Face models...';
    }
  };

  return (
    <div className="flex flex-col gap-0 select-none">
      {/* Search input row (matches 44px / h-11 header bar height) */}
      <div className={`relative h-11 flex items-center transition-all duration-200 ${!sidebarOpen ? 'pl-12' : 'pl-3'} pr-3 bg-background`}>
        <MagnifyingGlass
          size={14}
          className="text-muted-foreground shrink-0 mr-2 pointer-events-none"
        />
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={getPlaceholder()}
          className="flex-1 min-w-0 bg-transparent border-0 text-xs py-2 pr-6 outline-none text-foreground placeholder:text-muted-foreground"
          aria-label="Search models"
        />
        {(value || hasActiveQuery) && (
          <button
            onClick={onClear}
            className="text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
            aria-label="Clear search"
          >
            <XCircle size={14} weight="fill" />
          </button>
        )}
      </div>

      {/* Segmented Mode Tabs + Sort */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-card border-t border-border">
        <div
          role="tablist"
          aria-label="Model sources"
          className="inline-flex items-center gap-0.5 bg-background p-0.5 rounded-md border border-border"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'hf'}
            onClick={() => onTabChange('hf')}
            title="Hugging Face Online Library"
            className={`px-2 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'hf'
                ? 'bg-muted text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Cube size={13} />
            <span>Hub</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'on-device'}
            onClick={() => onTabChange('on-device')}
            title="Downloaded On-Device Models"
            className={`px-2 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'on-device'
                ? 'bg-muted text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Desktop size={13} />
            <span>Local</span>
            {onDeviceCount > 0 && (
              <span className="text-[11px] font-mono text-muted-foreground">
                {onDeviceCount}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'cloud'}
            onClick={() => onTabChange('cloud')}
            title="Cloud Models"
            className={`px-2 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'cloud'
                ? 'bg-muted text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Cloud size={13} />
            <span>Cloud</span>
          </button>
        </div>

        {/* Sort selector (only in HF explorer mode) */}
        {activeTab === 'hf' && (
          <div className="relative">
            <select
              value={sortMode}
              onChange={(e) => onSortChange(e.target.value as SortMode)}
              className="appearance-none bg-background border border-border rounded-md text-[11px] font-medium py-1 pl-2 pr-5 outline-none text-foreground cursor-pointer hover:border-border-strong transition-colors"
              aria-label="Sort models"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value} className="bg-popover text-foreground">
                  {opt.label}
                </option>
              ))}
            </select>
            <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground pointer-events-none">
              ▾
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
