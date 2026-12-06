/**
 * @file apps/web/src/tools/components/SlidevPresentationModal.tsx
 * @description Interactive Slidev Presentation Viewer Modal.
 *              Allows full keyboard navigation (Arrows, Space, F for fullscreen, Escape),
 *              presenter notes drawer, copy/download Slidev markdown, and clean
 *              theme-compliant True Black minimalist styling.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { SlidevDeck } from '../slidevStudio';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Presentation,
  StickyNote,
  X,
  Maximize2,
  Minimize2,
  Copy,
  Check,
  Printer,
} from 'lucide-react';
import { toast } from '@src/shared/components/ui/sonner';

export interface SlidevPresentationModalProps {
  deck: SlidevDeck;
  isOpen: boolean;
  onClose: () => void;
}

const slideMarkdownComponents = {
  h1: ({ children }: any) => (
    <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight mb-3">{children}</h1>
  ),
  h2: ({ children }: any) => (
    <h2 className="text-xl md:text-2xl font-bold text-white tracking-tight mb-3">{children}</h2>
  ),
  h3: ({ children }: any) => (
    <h3 className="text-base md:text-lg font-semibold text-[#f08a59] mb-2">{children}</h3>
  ),
  p: ({ children }: any) => (
    <p className="text-zinc-300 leading-relaxed mb-3 text-sm md:text-base">{children}</p>
  ),
  ul: ({ children }: any) => <ul className="space-y-2 mb-3 list-none pl-0">{children}</ul>,
  ol: ({ children }: any) => (
    <ol className="list-decimal list-outside ml-5 space-y-1.5 text-zinc-300 text-sm md:text-base mb-3">
      {children}
    </ol>
  ),
  li: ({ children }: any) => (
    <li className="flex items-start gap-2.5 text-zinc-300 text-sm md:text-base leading-relaxed">
      <span className="w-1.5 h-1.5 rounded-full bg-[#f08a59] mt-2 shrink-0" />
      <span className="flex-1">{children}</span>
    </li>
  ),
  strong: ({ children }: any) => <strong className="font-semibold text-white">{children}</strong>,
  em: ({ children }: any) => <em className="italic text-zinc-200">{children}</em>,
  blockquote: ({ children }: any) => (
    <blockquote className="border-l-2 border-[#f08a59] bg-[#121214] pl-4 py-2 my-2 text-zinc-300 italic rounded-r">
      {children}
    </blockquote>
  ),
  code: ({ inline, className, children, ...props }: any) => {
    return inline ? (
      <code
        className="font-mono text-xs bg-white/10 px-1.5 py-0.5 rounded text-[#f08a59]"
        {...props}
      >
        {children}
      </code>
    ) : (
      <pre className="p-3 my-2 rounded-lg bg-[#09090b] border border-white/10 overflow-x-auto font-mono text-xs text-zinc-200">
        <code>{children}</code>
      </pre>
    );
  },
  a: ({ href, children }: any) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[#f08a59] underline hover:text-[#f08a59]/80 transition-colors"
    >
      {children}
    </a>
  ),
};

function renderSlideContent(content: string): React.ReactNode {
  if (!content?.trim()) return null;
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={slideMarkdownComponents}>
      {content}
    </ReactMarkdown>
  );
}

function stripLeadingTitle(content: string, title?: string): string {
  if (!content) return '';
  let cleaned = content.trim();
  if (title) {
    const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    cleaned = cleaned.replace(new RegExp(`^#+\\s*${escaped}\\s*\\n?`, 'i'), '').trim();
  }
  return cleaned.replace(/^#+\s+[^\n]+\n?/, '').trim();
}

export const SlidevPresentationModal: React.FC<SlidevPresentationModalProps> = ({
  deck,
  isOpen,
  onClose,
}) => {
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0);
  const [showNotes, setShowNotes] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const modalContainerRef = useRef<HTMLDivElement>(null);

  const totalSlides = deck.slides.length;
  const currentSlide = deck.slides[currentSlideIndex] || deck.slides[0];

  // Navigation handlers
  const nextSlide = useCallback(() => {
    setCurrentSlideIndex((prev) => Math.min(prev + 1, totalSlides - 1));
  }, [totalSlides]);

  const prevSlide = useCallback(() => {
    setCurrentSlideIndex((prev) => Math.max(prev - 1, 0));
  }, []);

  const firstSlide = useCallback(() => {
    setCurrentSlideIndex(0);
  }, []);

  const lastSlide = useCallback(() => {
    setCurrentSlideIndex(totalSlides - 1);
  }, [totalSlides]);

  // Fullscreen toggle handler
  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      modalContainerRef.current?.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  // Print / Save to PDF handler
  const handlePrintPdf = useCallback(() => {
    window.print();
  }, []);

  // Fullscreen change listener
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Keyboard navigation & controls
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if user is focused inside an input or textarea
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }

      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        nextSlide();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        prevSlide();
      } else if (e.key === 'Home') {
        e.preventDefault();
        firstSlide();
      } else if (e.key === 'End') {
        e.preventDefault();
        lastSlide();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        handlePrintPdf();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isOpen,
    nextSlide,
    prevSlide,
    firstSlide,
    lastSlide,
    onClose,
    toggleFullscreen,
    handlePrintPdf,
  ]);

  // Copy raw Slidev markdown to clipboard
  const handleCopyMd = async () => {
    try {
      await navigator.clipboard.writeText(deck.raw);
      setIsCopied(true);
      toast.success('Slidev Markdown copied to clipboard');
      setTimeout(() => setIsCopied(false), 2000);
    } catch {
      toast.error('Failed to copy markdown to clipboard');
    }
  };

  // Download raw markdown deck (.md)
  const handleDownloadMd = () => {
    const safeTitle = (deck.title || 'nyx-presentation').toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    const blob = new Blob([deck.raw], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeTitle}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success(`Downloaded ${safeTitle}.md`);
  };

  if (!isOpen || !currentSlide) return null;

  return createPortal(
    <div
      ref={modalContainerRef}
      className="fixed inset-0 z-[999999] bg-[#000000]/95 backdrop-blur-md flex flex-col items-center justify-between p-4 md:p-6 select-none animate-in fade-in duration-150"
    >
      {/* Top Header Bar */}
      <div className="w-full max-w-6xl flex items-center justify-between pb-3 border-b border-white/10 text-xs font-mono text-zinc-400 slidev-no-print">
        <div className="flex items-center gap-3">
          <Presentation className="w-4 h-4 text-[#f08a59]" />
          <span className="text-white font-medium truncate max-w-sm">{deck.title}</span>
          <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-zinc-400">
            {String(currentSlideIndex + 1).padStart(2, '0')} /{' '}
            {String(totalSlides).padStart(2, '0')}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Copy Slidev Markdown */}
          <button
            onClick={handleCopyMd}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#121214] hover:bg-[#1c1c1f] text-zinc-200 border border-white/10 transition-colors cursor-pointer"
            title="Copy Slidev Markdown to clipboard"
          >
            {isCopied ? (
              <Check className="w-3.5 h-3.5 text-green-400" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[#f08a59]" />
            )}
            <span>{isCopied ? 'Copied' : 'Copy Slidev'}</span>
          </button>

          {/* Download Raw Slidev Markdown */}
          <button
            onClick={handleDownloadMd}
            className="p-1.5 rounded-lg bg-[#121214] hover:bg-[#1c1c1f] text-zinc-300 border border-white/10 transition-colors cursor-pointer"
            title="Download Slidev Markdown (.md)"
          >
            <Download className="w-4 h-4" />
          </button>

          {/* Export / Print PDF */}
          <button
            onClick={handlePrintPdf}
            className="p-1.5 rounded-lg bg-[#121214] hover:bg-[#1c1c1f] text-zinc-300 border border-white/10 transition-colors cursor-pointer"
            title="Export / Print Deck (PDF)"
          >
            <Printer className="w-4 h-4" />
          </button>

          {/* Fullscreen Toggle */}
          <button
            onClick={toggleFullscreen}
            className="p-1.5 rounded-lg bg-[#121214] hover:bg-[#1c1c1f] text-zinc-300 border border-white/10 transition-colors cursor-pointer"
            title={isFullscreen ? 'Exit Fullscreen (F)' : 'Fullscreen (F)'}
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4 text-[#f08a59]" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
          </button>

          {/* Presenter Notes Toggle */}
          <button
            onClick={() => setShowNotes(!showNotes)}
            className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
              showNotes
                ? 'bg-[#f08a59]/20 text-[#f08a59] border-[#f08a59]/40'
                : 'bg-[#121214] text-zinc-300 border-white/10 hover:bg-[#1c1c1f]'
            }`}
            title="Toggle Presenter Notes"
          >
            <StickyNote className="w-4 h-4" />
          </button>

          {/* Close */}
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-[#121214] hover:bg-red-500/20 text-zinc-300 hover:text-red-400 border border-white/10 transition-colors cursor-pointer"
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Slide Canvas (16:9 Aspect Ratio) */}
      <div className="w-full max-w-5xl my-auto aspect-[16/9] bg-[#09090b] border border-white/10 rounded-2xl p-8 md:p-12 shadow-2xl relative flex flex-col justify-between overflow-hidden slidev-slide-card">
        {/* Layout: Cover */}
        {currentSlide.layout === 'cover' && (
          <div className="my-auto flex flex-col justify-center items-start space-y-4">
            <span className="text-xs font-mono text-[#f08a59] tracking-widest uppercase">
              EXECUTIVE BRIEFING · SLIDEV STUDIO
            </span>
            <h1 className="text-3xl md:text-5xl font-bold text-white tracking-tight leading-tight">
              {currentSlide.title}
            </h1>
            <div className="text-lg md:text-xl text-zinc-400 leading-relaxed max-w-3xl">
              {renderSlideContent(stripLeadingTitle(currentSlide.content, currentSlide.title))}
            </div>
          </div>
        )}

        {/* Layout: Two Columns */}
        {currentSlide.layout === 'two-cols' && (
          <div className="flex flex-col h-full">
            <h2 className="text-2xl md:text-3xl font-bold text-white mb-6 border-b border-white/10 pb-4">
              {currentSlide.title}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 flex-1 min-h-0">
              <div className="p-6 rounded-xl bg-[#121214] border border-white/5 text-zinc-200 text-sm md:text-base leading-relaxed overflow-y-auto">
                {renderSlideContent(
                  stripLeadingTitle(currentSlide.leftContent || 'Column 1', currentSlide.title)
                )}
              </div>
              <div className="p-6 rounded-xl bg-[#121214] border border-white/5 text-zinc-200 text-sm md:text-base leading-relaxed overflow-y-auto">
                {renderSlideContent(stripLeadingTitle(currentSlide.rightContent || 'Column 2'))}
              </div>
            </div>
          </div>
        )}

        {/* Layout: Fact / Metric */}
        {currentSlide.layout === 'fact' && (
          <div className="my-auto flex flex-col justify-center items-center text-center space-y-6">
            <div className="text-6xl md:text-8xl font-black text-[#f08a59] tracking-tight">
              {currentSlide.content.split('\n')[0]?.replace(/^#+\s*/, '') || '99%'}
            </div>
            <div className="text-xl md:text-2xl text-zinc-300 max-w-2xl font-medium">
              {renderSlideContent(
                currentSlide.content.split('\n').slice(1).join('\n') || currentSlide.title
              )}
            </div>
          </div>
        )}

        {/* Layout: Quote */}
        {currentSlide.layout === 'quote' && (
          <div className="my-auto flex flex-col justify-center items-center p-8 border-l-4 border-[#f08a59] bg-[#121214] rounded-r-2xl max-w-3xl mx-auto">
            <blockquote className="text-2xl md:text-3xl font-serif italic text-white leading-snug text-center">
              “
              {currentSlide.content
                .replace(/^#+\s*/, '')
                .replace(/^>\s*/gm, '')
                .trim()}
              ”
            </blockquote>
          </div>
        )}

        {/* Layout: Section */}
        {currentSlide.layout === 'section' && (
          <div className="my-auto flex flex-col justify-center items-center text-center space-y-3">
            <span className="text-xs font-mono text-[#f08a59] uppercase tracking-wider">
              SECTION
            </span>
            <h2 className="text-4xl md:text-5xl font-bold text-white tracking-tight">
              {currentSlide.title}
            </h2>
          </div>
        )}

        {/* Layout: Default & End */}
        {(currentSlide.layout === 'default' || currentSlide.layout === 'end') && (
          <div className="flex flex-col h-full">
            <h2 className="text-2xl md:text-3xl font-bold text-white mb-6 border-b border-white/10 pb-4">
              {currentSlide.title}
            </h2>
            <div className="flex-1 p-6 rounded-xl bg-[#121214] border border-white/5 text-zinc-300 text-base leading-relaxed overflow-y-auto">
              {renderSlideContent(stripLeadingTitle(currentSlide.content, currentSlide.title))}
            </div>
          </div>
        )}

        {/* Slide Bottom Metadata */}
        <div className="pt-4 flex items-center justify-between text-xs font-mono text-zinc-500 border-t border-white/5 mt-auto">
          <span>NYX Slidev Studio</span>
          <span>
            {currentSlideIndex + 1} / {totalSlides}
          </span>
        </div>
      </div>

      {/* Presenter Notes Drawer (Collapsible) */}
      {showNotes && currentSlide.notes && (
        <div className="w-full max-w-5xl mt-3 p-4 rounded-xl bg-[#121214] border border-[#f08a59]/30 text-xs font-mono text-zinc-300 max-h-32 overflow-y-auto slidev-no-print">
          <div className="text-[#f08a59] font-bold mb-1 flex items-center gap-1.5">
            <StickyNote className="w-3.5 h-3.5" />
            <span>Presenter Notes:</span>
          </div>
          <div className="whitespace-pre-line">{currentSlide.notes}</div>
        </div>
      )}

      {/* Bottom Controls Bar */}
      <div className="w-full max-w-5xl flex items-center justify-between pt-3 text-xs font-mono text-zinc-400 slidev-no-print">
        <button
          onClick={prevSlide}
          disabled={currentSlideIndex === 0}
          className="flex items-center gap-1 px-4 py-2 rounded-lg bg-[#121214] hover:bg-[#1c1c1f] text-white border border-white/10 transition-colors disabled:opacity-30 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Previous</span>
        </button>

        <span className="text-zinc-500">
          Keys: <kbd className="text-zinc-400">←</kbd> <kbd className="text-zinc-400">→</kbd> /{' '}
          <kbd className="text-zinc-400">Space</kbd> · <kbd className="text-zinc-400">F</kbd>{' '}
          Fullscreen · <kbd className="text-zinc-400">Esc</kbd> Exit ·{' '}
          <kbd className="text-zinc-400">Ctrl+P</kbd> Print
        </span>

        <button
          onClick={nextSlide}
          disabled={currentSlideIndex === totalSlides - 1}
          className="flex items-center gap-1 px-4 py-2 rounded-lg bg-[#121214] hover:bg-[#1c1c1f] text-white border border-white/10 transition-colors disabled:opacity-30 cursor-pointer"
        >
          <span>Next</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Dedicated Print Stylesheet for Multi-slide PDF Export */}
      <style>{`
        @media print {
          .slidev-no-print { display: none !important; }
          body * { visibility: hidden; }
          .slidev-slide-card, .slidev-slide-card * { visibility: visible; }
          .slidev-slide-card {
            position: fixed !important;
            left: 0 !important;
            top: 0 !important;
            width: 100vw !important;
            height: 100vh !important;
            max-width: 100% !important;
            border: none !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            background: #000000 !important;
            color: #ffffff !important;
            padding: 3rem !important;
          }
        }
      `}</style>
    </div>,
    document.body
  );
};

// Canonical alias for compatibility
export const SlidevViewerModal = SlidevPresentationModal;
