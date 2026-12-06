import React, { memo, useState, useMemo } from 'react';
import { ThinkingOrb } from 'thinking-orbs';
import { SvgDiagramCard } from '@src/features/diagrams';
import { Presentation } from 'lucide-react';
import { SlidevPresentationModal, parseSlidevMarkdown } from '@src/tools';

export interface VisualAttachment {
  id: string;
  type: 'diagram' | 'presentation' | string;
  title: string;
  content: string;
  language?: string;
}

interface VisualAttachmentRendererProps {
  /** Completed visuals from msg.artifacts */
  artifacts: VisualAttachment[];
  /** In-flight placeholders detected during streaming */
  streamingArtifacts: VisualAttachment[];
  onVisualClick?: (visual: { type: 'diagram' | 'slidev'; title: string; content: string }) => void;
}

const PresentationArtifactCard: React.FC<{ visual: VisualAttachment }> = ({ visual }) => {
  const [isOpen, setIsOpen] = useState(false);
  const deck = useMemo(() => parseSlidevMarkdown(visual.content), [visual.content]);

  return (
    <>
      <div
        onClick={() => setIsOpen(true)}
        className="my-2 p-3.5 rounded-xl border border-white/10 bg-[#09090b] hover:bg-[#121214] flex items-center justify-between transition-colors cursor-pointer group select-none shadow-sm"
        title="Click to launch interactive presentation deck"
      >
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#121214] group-hover:bg-[#18181b] border border-white/10 flex items-center justify-center text-[#f08a59] transition-colors">
            <Presentation className="w-5 h-5" />
          </div>
          <div className="flex flex-col">
            <span className="text-xs font-medium text-white group-hover:text-[#f08a59] transition-colors">
              {visual.title || deck.title || 'Slidev Presentation Deck'}
            </span>
            <span className="text-[10px] text-zinc-500 font-mono">
              {deck.slides.length} slides · Interactive Deck · Slidev Engine
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 pr-1">
          <div className="flex items-center gap-1 text-xs font-medium text-[#f08a59] group-hover:text-white transition-colors">
            <span>Launch</span>
            <span>→</span>
          </div>
        </div>
      </div>

      {isOpen && (
        <SlidevPresentationModal deck={deck} isOpen={isOpen} onClose={() => setIsOpen(false)} />
      )}
    </>
  );
};

/**
 * Renders editorial Diagram-Design visuals and Slidev presentation decks.
 */
export const ArtifactRenderer: React.FC<VisualAttachmentRendererProps> = memo(
  ({ artifacts, streamingArtifacts }) => {
    const validVisuals = [...artifacts, ...streamingArtifacts].filter((art) => {
      if (art.id === 'streaming-artifact') return true;
      const isDiagram =
        art.type === 'diagram' ||
        art.language === 'diagram' ||
        art.language === 'diagram-design' ||
        (typeof art.content === 'string' &&
          (/<svg\b/i.test(art.content) || /class="[^"]*diagram/i.test(art.content)));
      const isPresentation =
        art.type === 'presentation' ||
        art.language === 'slidev' ||
        art.language === 'presentation' ||
        (typeof art.content === 'string' &&
          art.content.includes('layout:') &&
          art.content.includes('---'));
      return isDiagram || isPresentation;
    });

    if (validVisuals.length === 0) return null;

    return (
      <div className="space-y-2 mt-3">
        {validVisuals.map((visual, i) => {
          if (visual.id === 'streaming-artifact') {
            return (
              <div
                key={`streaming-${i}`}
                className="my-1.5 flex items-center gap-2.5 px-4 py-2 rounded-full w-fit bg-card border border-border select-none shadow-sm"
              >
                <ThinkingOrb
                  state="working"
                  size={20}
                  theme="dark"
                  className="shrink-0 scale-125"
                />
                <span className="text-[14px] font-normal text-foreground tracking-tight">
                  Designing visual artifact....
                </span>
              </div>
            );
          }

          if (!visual.content?.trim()) return null;

          const isPres =
            visual.type === 'presentation' ||
            visual.language === 'slidev' ||
            visual.language === 'presentation';

          if (isPres) {
            return <PresentationArtifactCard key={visual.id || i} visual={visual} />;
          }

          return (
            <SvgDiagramCard
              key={visual.id || i}
              svgCode={visual.content}
              title={(visual as any).title}
              sources={(visual as any).sources}
              theme={(visual as any).theme}
            />
          );
        })}
      </div>
    );
  }
);
ArtifactRenderer.displayName = 'ArtifactRenderer';
