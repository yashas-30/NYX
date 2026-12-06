/**
 * @file message-list/MarkdownContent.tsx
 * @description Processes full message content: strips artifact XML, extracts
 *   code/diagram/slidev artifacts, distributes verified media, and renders
 *   via MemoizedMarkdownBlock.
 */

import React, { useMemo, memo } from 'react';
import { isVideoPrompt } from '@src/core/prompts';
import { CodeBlock } from '../CodeBlock';
import { MemoizedMarkdownBlock } from './MemoizedMarkdownBlock';
import { deduplicateMarkdownMedia, distributeMediaIntoMarkdown } from './MediaDistribution';
import { extractArtifactTitle } from './artifactUtils';
import type { Citation } from '../CitationCard';

export const MarkdownContent: React.FC<{
  content: string;
  blocks?: string[];
  isStreaming?: boolean;
  citations?: Citation[];
  images?: Array<{
    url?: string;
    name?: string;
    engine?: string;
    data?: string;
    mimeType?: string;
    aspectRatio?: string;
  }>;
  videos?: Array<{
    url?: string;
    previewUrl?: string;
    title?: string;
    duration?: number;
    source?: string;
    author?: string;
    authorUrl?: string;
  }>;
  audios?: Array<{
    url?: string;
    title?: string;
    artist?: string;
    duration?: number;
    source?: string;
    tags?: string;
    previewUrl?: string;
  }>;
  artifacts?: Array<any>;
  onOpenLightbox?: (url?: string, prompt?: string, engine?: string) => void;
  onArtifactClick?: (artifact: {
    id: string;
    type: string;
    title: string;
    content: string;
    language?: string;
    isStreaming?: boolean;
  }) => void;
  onOpenCodePanel?: (codeBlock: any) => void;
  onCodeChange?: (oldCode: string, newCode: string, lang?: string) => void;
  onAskAiEdit?: (instruction: string) => void;
  messageId?: string;
  userPrompt?: string;
  hasSupersededArtifact?: boolean;
}> = memo(
  ({
    content,
    blocks,
    isStreaming,
    citations,
    images,
    videos,
    audios,
    artifacts: explicitArtifacts,
    onOpenLightbox,
    onArtifactClick,
    onOpenCodePanel,
    onCodeChange,
    onAskAiEdit,
    messageId,
    userPrompt,
    hasSupersededArtifact,
  }) => {
    // Hide raw XML artifact tags from being rendered in text bubble
    const cleanText = (text: string) => {
      return text.replace(/<nyx_artifact[\s\S]*?(?:<\/nyx_artifact>|$)/g, '');
    };

    const rawCombined = useMemo(() => {
      if (blocks?.length) {
        return blocks.map((b) => cleanText(b)).join('\n\n');
      }
      return cleanText(content);
    }, [blocks, content]);

    // Extract artifact code blocks so conversational response text is ABOVE
    // and the artifact card box is rendered AT THE BOTTOM of the message.
    const { textContent, extractedArtifacts } = useMemo(() => {
      const artifacts: Array<{
        id: string;
        type: string;
        title: string;
        content: string;
        language: string;
        lineCount: number;
      }> = [];

      const nonArtifactLangs = ['markdown', 'md', 'text', 'txt', 'table'];

      // Regex to match code fences:
      // Matches ```lang\ncode\n``` OR open fence ```lang\ncode at end of string (streaming)
      const FENCE_REGEX = /(?:^|\n)```([a-zA-Z0-9_-]*)[ \t]*\r?\n([\s\S]*?)(?:\n```|$)/g;

      // If explicit authoritative artifacts exist (from tool execution or pipeline),
      // avoid promoting inline markdown code fences into duplicate standalone cards.
      const hasExplicitCode = explicitArtifacts?.some(
        (a) => (a.type || 'code') === 'code' && a.content
      );
      const hasExplicitDiagram = explicitArtifacts?.some(
        (a) =>
          a.type === 'diagram' ||
          a.language === 'diagram-design' ||
          a.language === 'diagram_design' ||
          a.language === 'diagram' ||
          a.language === 'svg' ||
          (/<svg\b/i.test(a.content || '') && (isStreaming || /<\/svg>/i.test(a.content || '')))
      );
      const hasExplicitPresentation = explicitArtifacts?.some(
        (a) =>
          a.type === 'slidev' ||
          a.type === 'presentation' ||
          a.language === 'slidev' ||
          a.language === 'presentation' ||
          (typeof a.content === 'string' &&
            a.content.includes('layout:') &&
            a.content.includes('---'))
      );
      const strippedText = rawCombined.replace(FENCE_REGEX, (match, rawLang, rawCode) => {
        const lang = (rawLang || 'html').toLowerCase().trim();
        const code = (rawCode || '').trim();

        // Keep markdown/text fences inline
        if (nonArtifactLangs.includes(lang)) {
          return match;
        }

        // Keep short terminal commands (<= 2 lines) inline
        const isShortCommand =
          ['bash', 'sh', 'shell', 'cmd', 'powershell', 'zsh', 'terminal'].includes(lang) &&
          code.split('\n').length <= 2;
        if (isShortCommand) {
          return match;
        }

        // Don't extract empty code or stub placeholders (< 50 chars), unless diagram/presentation/streaming
        const isPotentialDiagram =
          ['diagram-design', 'diagram_design', 'diagram', 'svg'].includes(lang) ||
          /<svg\b/i.test(code);
        const isPotentialPresentation =
          ['slidev', 'presentation', 'slides'].includes(lang) ||
          (code.includes('layout:') && code.includes('---'));
        if (
          !code ||
          (code.length < 50 && !isStreaming && !isPotentialDiagram && !isPotentialPresentation)
        ) {
          return '';
        }

        const isSvgCode = /<svg\b/i.test(code) && (isStreaming || /<\/svg>/i.test(code));
        const isDiagram =
          ['diagram-design', 'diagram_design', 'diagram', 'svg'].includes(lang) || isSvgCode;
        const isSlidev =
          ['slidev', 'presentation', 'slides'].includes(lang) ||
          (code.includes('layout:') && code.includes('---'));
        const isVisual = isDiagram || isSlidev;

        // If an explicit authoritative visual artifact already exists, do NOT create a second duplicate card!
        if (isDiagram && hasExplicitDiagram) {
          return ''; // Consume from markdown text to avoid duplicate cards
        }
        if (isSlidev && hasExplicitPresentation) {
          return ''; // Consume from markdown text to avoid duplicate cards
        }

        // If explicit code artifact is present or code is small explanatory snippet (< 25 lines),
        // keep it inline within conversational text unless it's a visual diagram or presentation
        const isFullFile =
          code.includes('<!DOCTYPE') ||
          code.includes('<html') ||
          code.includes('import React') ||
          code.includes('export default') ||
          code.split('\n').length >= 25;

        if (!isVisual && (hasExplicitCode || !isFullFile)) {
          return match; // Keep inline in markdown text bubble
        }

        const artTitle = extractArtifactTitle(code, lang, userPrompt);
        const artId = messageId ? `artifact-${messageId}` : `artifact-${lang}-block`;
        const lineCount = code.split('\n').length;
        const artCategory = isDiagram ? 'diagram' : isSlidev ? 'slidev' : 'code';

        artifacts.push({
          id: artId,
          type: artCategory,
          title: artTitle,
          content: code,
          language: isDiagram
            ? !['diagram-design', 'diagram_design', 'diagram', 'svg'].includes(lang)
              ? 'diagram-design'
              : lang
            : isSlidev
              ? 'slidev'
              : lang,
          lineCount,
        });

        // Replace the fence with spacing so adjacent text flows naturally
        return '\n\n';
      });

      let cleanTextOutput = strippedText;

      // Check if a diagram artifact already exists (explicit or from code fence)
      const hasDiagramAlready = hasExplicitDiagram || artifacts.some((a) => a.type === 'diagram');

      if (hasDiagramAlready) {
        // Strip any bare SVGs from conversational text to prevent duplicate unstyled rendering
        cleanTextOutput = cleanTextOutput.replace(/<svg\b[\s\S]*?<\/svg>/gi, '');
      } else {
        // Extract bare SVG into a diagram artifact and remove from conversational text
        cleanTextOutput = cleanTextOutput.replace(/<svg\b[\s\S]*?<\/svg>/i, (rawSvg) => {
          const cleanSvg = rawSvg.trim();
          if (
            cleanSvg.length >= 40 &&
            /<(?:rect|path|g|circle|ellipse|line|polyline|polygon|text)\b/i.test(cleanSvg)
          ) {
            const artTitle = extractArtifactTitle(cleanSvg, 'diagram-design', userPrompt);
            const artId = messageId
              ? `artifact-diagram-${messageId}`
              : `artifact-diagram-${Date.now()}`;
            artifacts.push({
              id: artId,
              type: 'diagram',
              title: artTitle,
              content: cleanSvg,
              language: 'diagram-design',
              lineCount: cleanSvg.split('\n').length,
            });
            return '\n\n';
          }
          return rawSvg;
        });
      }

      // Also include explicit artifacts (e.g. from in-place edits or pipeline)
      if (explicitArtifacts && explicitArtifacts.length > 0) {
        for (const art of explicitArtifacts) {
          if (
            !art?.content?.trim() ||
            (!['diagram', 'slidev', 'presentation'].includes(art.type) &&
              art.language !== 'diagram-design' &&
              art.language !== 'diagram_design' &&
              art.language !== 'slidev' &&
              art.language !== 'presentation' &&
              art.content.length < 50)
          )
            continue;

          const isSvgCode =
            /<svg\b/i.test(art.content) && (isStreaming || /<\/svg>/i.test(art.content));
          const isSlidevCode =
            art.type === 'slidev' ||
            art.type === 'presentation' ||
            art.language === 'slidev' ||
            art.language === 'presentation' ||
            (typeof art.content === 'string' &&
              art.content.includes('layout:') &&
              art.content.includes('---'));

          const artType =
            art.type === 'diagram' ||
            art.language === 'diagram-design' ||
            art.language === 'diagram_design' ||
            art.language === 'diagram' ||
            art.language === 'svg' ||
            isSvgCode
              ? 'diagram'
              : isSlidevCode
                ? 'slidev'
                : 'code';

          if (!artifacts.some((a) => a.id === art.id || a.content === art.content)) {
            const lineCount = art.content.split('\n').length;
            artifacts.push({
              id: art.id || `artifact-${art.language || artType}-${Date.now()}`,
              type: artType,
              title:
                art.title ||
                (artType === 'diagram'
                  ? 'Visual Diagram'
                  : artType === 'slidev'
                    ? 'Slidev Presentation'
                    : 'Code Block'),
              content: art.content,
              language:
                art.language ||
                (artType === 'diagram'
                  ? 'diagram-design'
                  : artType === 'slidev'
                    ? 'slidev'
                    : 'text'),
              lineCount,
            });
          }
        }
      }

      // Deduplicate: ensure at most ONE artifact of each category (code, diagram, slidev) per message
      const deduplicatedArtifacts: typeof artifacts = [];
      for (const art of artifacts) {
        const artCategory =
          art.type === 'slidev'
            ? 'slidev'
            : art.type === 'diagram' || /<svg\b/i.test(art.content)
              ? 'diagram'
              : 'code';
        const existingIdx = deduplicatedArtifacts.findIndex((a) => {
          const cat =
            a.type === 'slidev'
              ? 'slidev'
              : a.type === 'diagram' || /<svg\b/i.test(a.content)
                ? 'diagram'
                : 'code';
          return cat === artCategory;
        });
        if (existingIdx !== -1) {
          // Keep the larger / more complete artifact
          if (art.content.length > deduplicatedArtifacts[existingIdx].content.length) {
            deduplicatedArtifacts[existingIdx] = {
              ...art,
              type: artCategory,
            };
          }
        } else {
          deduplicatedArtifacts.push({
            ...art,
            type: artCategory,
          });
        }
      }

      // Strip SEARCH/REPLACE blocks from conversational text so git-conflict markers don't clutter the chat
      const cleanStrippedText = isStreaming
        ? cleanTextOutput
            .replace(/<<<<<<< SEARCH[\s\S]*?>>>>>>>/g, '')
            .replace(/```(?:diff|patch)?\s*<<<<<<< SEARCH[\s\S]*?>>>>>>>\s*```/g, '')
        : cleanTextOutput
            .replace(/<<<<<<< SEARCH[\s\S]*?>>>>>>>/g, '')
            .replace(/```(?:diff|patch)?\s*<<<<<<< SEARCH[\s\S]*?>>>>>>>\s*```/g, '')
            .trim();

      return {
        textContent: cleanStrippedText,
        extractedArtifacts: deduplicatedArtifacts,
      };
    }, [rawCombined, userPrompt, messageId, explicitArtifacts]);

    // Distribute verified media into markdown cleanly once streaming completes, and deduplicate visual media
    const contentToRender = useMemo(() => {
      const wantsVideo = isVideoPrompt(userPrompt);
      const effectiveVideos = wantsVideo ? videos : undefined;
      if (
        !isStreaming &&
        ((images && images.length > 0) || (effectiveVideos && effectiveVideos.length > 0))
      ) {
        return distributeMediaIntoMarkdown(textContent, images, effectiveVideos, audios);
      }
      return deduplicateMarkdownMedia(textContent);
    }, [textContent, images, videos, audios, isStreaming, userPrompt]);

    return (
      <div className="prose-nyx w-full">
        {/* Conversational response rendered with continuous smooth typewriter */}
        {contentToRender.length > 0 && (
          <MemoizedMarkdownBlock
            content={contentToRender}
            isStreaming={isStreaming}
            citations={citations}
            onOpenLightbox={onOpenLightbox}
            onArtifactClick={onArtifactClick}
            onOpenCodePanel={onOpenCodePanel}
            onCodeChange={onCodeChange}
            onAskAiEdit={onAskAiEdit}
            messageId={messageId}
            userPrompt={userPrompt}
          />
        )}

        {/* Render actual rich CodeBlocks directly */}
        {extractedArtifacts.map((art) => (
          <CodeBlock
            key={art.id}
            code={art.content}
            language={art.language}
            filename={art.title}
            isStreaming={isStreaming}
            isEditable={!isStreaming}
            onCodeChange={(newCode) => onCodeChange?.(art.content, newCode, art.language)}
            onAskAiEdit={onAskAiEdit}
            onVisualClick={(vis) => onArtifactClick?.(vis as any)}
            onArtifactClick={onArtifactClick}
            onOpenCodePanel={onOpenCodePanel}
          />
        ))}
      </div>
    );
  },
  (prevProps, nextProps) => {
    if (prevProps.content !== nextProps.content) return false;
    if (prevProps.isStreaming !== nextProps.isStreaming) return false;
    if (prevProps.hasSupersededArtifact !== nextProps.hasSupersededArtifact) return false;
    if (prevProps.blocks?.length !== nextProps.blocks?.length) return false;
    if (prevProps.messageId !== nextProps.messageId) return false;
    if (prevProps.userPrompt !== nextProps.userPrompt) return false;
    if ((prevProps.citations?.length || 0) !== (nextProps.citations?.length || 0)) return false;
    if ((prevProps.images?.length || 0) !== (nextProps.images?.length || 0)) return false;
    if ((prevProps.videos?.length || 0) !== (nextProps.videos?.length || 0)) return false;
    if (prevProps.artifacts !== nextProps.artifacts) {
      if ((prevProps.artifacts?.length || 0) !== (nextProps.artifacts?.length || 0)) return false;
      const prevArts = prevProps.artifacts || [];
      const nextArts = nextProps.artifacts || [];
      for (let i = 0; i < prevArts.length; i++) {
        if (
          prevArts[i]?.id !== nextArts[i]?.id ||
          prevArts[i]?.content !== nextArts[i]?.content ||
          prevArts[i]?.language !== nextArts[i]?.language ||
          prevArts[i]?.type !== nextArts[i]?.type
        ) {
          return false;
        }
      }
    }
    return true;
  }
);
MarkdownContent.displayName = 'MarkdownContent';
