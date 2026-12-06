/**
 * @file apps/web/src/tools/components/DiagramCanvasToolbar.tsx
 * @description Interactive canvas toolbar for Diagram Studio.
 *              Provides pan/zoom controls, SVG clipboard copy,
 *              and vector/bitmap export to SVG and PNG (2x HiDPI).
 */

import React from 'react';
import {
  Copy,
  Download,
  FileCode,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  copySvgToClipboard,
  downloadSvgFile,
  exportSvgToPng,
} from '../diagramStudio';

export interface DiagramCanvasToolbarProps {
  svgCode: string;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  isExpanded?: boolean;
  onToggleExpanded?: () => void;
  filename?: string;
  className?: string;
}

export const DiagramCanvasToolbar: React.FC<DiagramCanvasToolbarProps> = ({
  svgCode,
  zoom,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  isExpanded = false,
  onToggleExpanded,
  filename = 'nyx-diagram',
  className = '',
}) => {
  return (
    <div
      className={`flex items-center gap-1 p-1 rounded-xl bg-[#09090b]/90 backdrop-blur-md border border-white/10 text-zinc-400 select-none shadow-xl ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Zoom Out */}
      <div
        role="button"
        tabIndex={0}
        onClick={onZoomOut}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onZoomOut();
          }
        }}
        className="p-1.5 rounded-lg hover:bg-white/10 hover:text-white transition-colors cursor-pointer outline-none"
        title="Zoom Out (-)"
        aria-label="Zoom Out"
      >
        <ZoomOut className="w-3.5 h-3.5" />
      </div>

      {/* Zoom Level Indicator & Reset */}
      <div
        role="button"
        tabIndex={0}
        onClick={onResetZoom}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onResetZoom();
          }
        }}
        className="px-2 py-1 rounded-lg hover:bg-white/10 hover:text-white font-mono text-[11px] transition-colors cursor-pointer outline-none"
        title="Reset Zoom & Pan to 100% (0)"
        aria-label="Reset Zoom & Pan"
      >
        {Math.round(zoom * 100)}%
      </div>

      {/* Zoom In */}
      <div
        role="button"
        tabIndex={0}
        onClick={onZoomIn}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onZoomIn();
          }
        }}
        className="p-1.5 rounded-lg hover:bg-white/10 hover:text-white transition-colors cursor-pointer outline-none"
        title="Zoom In (+)"
        aria-label="Zoom In"
      >
        <ZoomIn className="w-3.5 h-3.5" />
      </div>

      <div className="w-[1px] h-4 bg-white/10 mx-0.5" />

      {/* Reset */}
      <div
        role="button"
        tabIndex={0}
        onClick={onResetZoom}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onResetZoom();
          }
        }}
        className="p-1.5 rounded-lg hover:bg-white/10 hover:text-white transition-colors cursor-pointer outline-none"
        title="Reset Canvas Position"
        aria-label="Reset Canvas Position"
      >
        <RotateCcw className="w-3.5 h-3.5" />
      </div>

      {/* Copy SVG */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => copySvgToClipboard(svgCode)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            copySvgToClipboard(svgCode);
          }
        }}
        className="p-1.5 rounded-lg hover:bg-white/10 hover:text-white transition-colors cursor-pointer outline-none"
        title="Copy Raw SVG (Ctrl+C)"
        aria-label="Copy Raw SVG"
      >
        <Copy className="w-3.5 h-3.5" />
      </div>

      {/* Export SVG File */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => downloadSvgFile(svgCode, filename)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            downloadSvgFile(svgCode, filename);
          }
        }}
        className="p-1.5 rounded-lg hover:bg-white/10 hover:text-white transition-colors cursor-pointer outline-none"
        title="Download SVG Vector File (Ctrl+S)"
        aria-label="Download SVG Vector File"
      >
        <FileCode className="w-3.5 h-3.5" />
      </div>

      {/* Export PNG (2x HiDPI) */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => exportSvgToPng(svgCode, filename, 2)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            exportSvgToPng(svgCode, filename, 2);
          }
        }}
        className="p-1.5 rounded-lg hover:bg-white/10 hover:text-white transition-colors cursor-pointer outline-none"
        title="Export PNG Image 2x HiDPI (Ctrl+Shift+S)"
        aria-label="Export PNG Image"
      >
        <ImageIcon className="w-3.5 h-3.5" />
      </div>

      {onToggleExpanded && (
        <>
          <div className="w-[1px] h-4 bg-white/10 mx-0.5" />
          <div
            role="button"
            tabIndex={0}
            onClick={onToggleExpanded}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onToggleExpanded();
              }
            }}
            className="p-1.5 rounded-lg hover:bg-white/10 hover:text-white transition-colors cursor-pointer outline-none"
            title={isExpanded ? 'Minimize (Esc)' : 'Expand Fullscreen'}
            aria-label={isExpanded ? 'Minimize' : 'Expand Fullscreen'}
          >
            {isExpanded ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </div>
        </>
      )}
    </div>
  );
};
