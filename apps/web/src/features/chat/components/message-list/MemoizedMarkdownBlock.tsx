// fallow-ignore-file code-duplication
/**
 * @file message-list/MemoizedMarkdownBlock.tsx
 * @description RAF-paced typewriter markdown renderer with citation support,
 *   inline media cards, and adaptive streaming pacing.
 */

import React, { useRef, useEffect, useMemo, memo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkBreaks from 'remark-breaks';
import rehypeKatex from 'rehype-katex';
import rehypeRaw from 'rehype-raw';
import 'katex/dist/katex.min.css';
import {
  CopyIcon as Copy,
  CheckIcon as Check,
} from '@animateicons/react/lucide';
import { isYouTubeUrl, extractYouTubeVideoId } from '@src/core/services/mediaEngine';
import { splitMarkdownBlocks, useSmoothTypewriter } from '../../hooks/useSmoothTypewriter';
import { CodeBlock } from '../CodeBlock';
import { CitationCard } from '../CitationCard';
import { ImageArtifactCard } from '../ImageArtifactCard';
import { VideoArtifactCard } from '../VideoArtifactCard';
import { AudioArtifactCard } from '../AudioArtifactCard';
import { YouTubePlayerCard } from '../YouTubePlayerCard';
import { extractArtifactTitle } from './artifactUtils';
import { InlineSourceAvatar, ImageAttachment } from './MessageAttachments';
import { StreamingCursor, deduplicateMarkdownMedia } from './MediaDistribution';
import type { Citation } from '../CitationCard';

// ---------------------------------------------------------------------------
// InlineCommandBlock — Short terminal command with copy button
// ---------------------------------------------------------------------------

const InlineCommandBlock: React.FC<{ code: string }> = memo(({ code }) => {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = React.useCallback(() => {
    navigator.clipboard.writeText(code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  }, [code]);

  return (
    <div className="my-2 px-3 py-2 rounded-lg bg-muted/50 border border-border font-mono text-xs text-foreground overflow-x-auto flex items-center justify-between gap-3 group/cmd">
      <code className="flex-1 select-all">{code}</code>
      <button
        onClick={handleCopy}
        title={copied ? 'Copied!' : 'Copy command'}
        className="shrink-0 flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-sans font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-all cursor-pointer opacity-0 group-hover/cmd:opacity-100 focus:opacity-100"
      >
        {copied ? (
          <>
            <Check size={10} className="text-emerald-400" />
            <span className="text-emerald-400">Copied</span>
          </>
        ) : (
          <>
            <Copy size={10} />
            <span>Copy</span>
          </>
        )}
      </button>
    </div>
  );
});
InlineCommandBlock.displayName = 'InlineCommandBlock';

// ---------------------------------------------------------------------------
// Static Plugin Arrays (Preserves unified pipeline instances across renders)
// ---------------------------------------------------------------------------

const REMARK_PLUGINS = [remarkGfm, remarkMath, remarkBreaks];
const REHYPE_PLUGINS = [rehypeRaw, rehypeKatex];
const FAST_REMARK_PLUGINS = [remarkGfm, remarkBreaks];
const FAST_REHYPE_PLUGINS = [rehypeRaw];

// ---------------------------------------------------------------------------
// PreBlockContext — signals to nested code that it is inside a <pre> block
// ---------------------------------------------------------------------------

export const PreBlockContext = React.createContext<boolean>(false);

// ---------------------------------------------------------------------------
// MemoizedMarkdownBlock
// ---------------------------------------------------------------------------

const StaticMarkdownSegment: React.FC<{
  markdown: string;
  remarkPlugins: any[];
  rehypePlugins: any[];
  components: Record<string, any>;
}> = memo(
  ({ markdown, remarkPlugins, rehypePlugins, components }) => (
    <ReactMarkdown
      remarkPlugins={remarkPlugins}
      rehypePlugins={rehypePlugins}
      components={components}
    >
      {markdown}
    </ReactMarkdown>
  ),
  (prev, next) =>
    prev.markdown === next.markdown &&
    prev.components === next.components &&
    prev.remarkPlugins === next.remarkPlugins
);
StaticMarkdownSegment.displayName = 'StaticMarkdownSegment';

export const MemoizedMarkdownBlock: React.FC<{
  content: string;
  isStreaming?: boolean;
  citations?: Citation[];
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
}> = memo(
  ({
    content,
    isStreaming,
    citations,
    onOpenLightbox,
    onArtifactClick,
    onOpenCodePanel,
    onCodeChange,
    onAskAiEdit,
    messageId,
    userPrompt,
  }) => {
    // useSmoothTypewriter drives the RAF-paced reveal — no useDeferredValue on top (double-buffer overhead)
    const smoothContent = useSmoothTypewriter(content, isStreaming || false);

    // Keep a ref so the components object can read the latest citations
    // without being recreated every time citations changes (e.g. every stream chunk).
    const citationsRef = useRef<Citation[] | undefined>(citations);
    useEffect(() => {
      citationsRef.current = citations;
    }, [citations]);

    // Keep isStreaming in a ref so the components object can read it without
    // being in the dep array — avoids recreating all markdown renderers at stream end.
    const isStreamingRef = useRef(isStreaming);
    useEffect(() => {
      isStreamingRef.current = isStreaming;
    }, [isStreaming]);

    // Determine if content contains math syntax to avoid running heavy KaTeX parsers on plain text
    const hasMath = useMemo(() => {
      return (
        content.includes('$') ||
        content.includes('\\(') ||
        content.includes('\\[')
      );
    }, [content]);

    const activeRemarkPlugins = hasMath ? REMARK_PLUGINS : FAST_REMARK_PLUGINS;
    const activeRehypePlugins = hasMath ? REHYPE_PLUGINS : FAST_REHYPE_PLUGINS;

    // ── Content processing ─────────────────────────────────────────────────────
    const processedContent = useMemo(() => {
      let out = smoothContent;

      // ── Always: Strip trailing sources/references sections if outside code blocks ──
      // Citations are already rendered inline in the prose where they are cited;
      // redundant trailing source dumps create duplicate badges and UI clutter.
      const inCodeBlock = (out.match(/```/g) || []).length % 2 === 1;
      if (!inCodeBlock) {
        out = out
          .replace(
            /(?:\r?\n|^)\s*(?:#{1,6}\s*(?:Verified\s+)?(?:Sources|References|Citations|Bibliography)(?:\s*(?:&|and)\s*(?:References|Sources))?|(?:\*{1,2}|_{1,2})(?:Sources|References|Citations|Verified Sources):?(?:\*{1,2}|_{1,2})?:?)\s*[\r\n]+[\s\S]*$/i,
            ''
          )
          .trimEnd();
      }

      // ── Always: Convert standalone bold lines into structured subheadings ──
      if (!inCodeBlock) {
        out = out.replace(/(?:^|\n)\*\*([A-Z0-9][^*\n]{2,100}?)\*\*:?(?=\r?\n)/g, '\n\n### $1\n\n');
      }

      // ── Always: Citation badge replacement ────────────────────────────────
      if (out.includes('[')) {
        if (citations && citations.length > 0) {
          out = out.replace(
            /\[(?:Source\s*)?(\d+(?:\s*,\s*(?:Source\s*)?\d+)*)\](?!\()(?:\s*[:—–-]?\s*(?:\[[^\]]*\]\((?:https?:\/\/[^\s)]+)\)|https?:\/\/\S+))?/gi,
            (_match, group) => {
              const ids = group.match(/\d+/g) || [];
              const links = ids
                .map((id: string) => {
                  const cite = citations.find((c) => c.id === id || String(c.index) === id);
                  if (cite && cite.url) {
                    let domain = '';
                    try {
                      domain = new URL(cite.url).hostname.replace(/^www\./, '');
                    } catch {
                      domain = cite.title || `Source ${id}`;
                    }
                    return `[${domain}](${cite.url})`;
                  }
                  return '';
                })
                .filter(Boolean);
              return links.length > 0 ? ` ${links.join(' ')}` : '';
            }
          );
        }
        // Strip leftover unlinked [Source N] brackets that had no matching citation
        out = out.replace(/\s*\[(?:Source\s*)?\d+(?:\s*,\s*(?:Source\s*)?\d+)*\](?!\()/gi, '');

        // Clean up stray whitespace between citation links and following punctuation
        out = out.replace(/\s*(\[[^\]]+\]\((?:[^()\s]+|\([^()\s]*\))+\))\s*([.,;:!?\)])/g, ' $1$2');
        out = out.replace(/\s{2,}(\[[^\]]+\]\()/g, ' $1');

        // Deduplicate immediately adjacent identical markdown links
        out = out.replace(
          /(\[[^\]]+\]\((https?:\/\/[^\s)]+)\))(?:\s*,\s*|\s+)(?:\[[^\]]+\]\(\2\))/g,
          '$1'
        );
      }

      // ── Always: Escape bare dollar signs to prevent KaTeX math mode glitch ──
      if (out.includes('$')) {
        out = out.replace(/(\$(\d+(?:,\d{3})*(?:\.\d+)?))/g, (_, num) => `\\$${num}`);
      }

      // ── Post-stream only: heavy transforms ───────────────────────────────────
      if (!isStreaming) {
        // Convert bare reference list entries into proper markdown links
        out = out
          .split('\n')
          .map((line) => {
            const trimmed = line.trim();
            if (/^\[.*?\]\(https?:\/\//.test(trimmed) || /^!\[.*?\]\(https?:\/\//.test(trimmed))
              return line;
            const refMatch = trimmed.match(/^\[(\d+)\](?::\s*|\s+[-—–]?\s*)(https?:\/\/\S+)(.*)$/);
            if (refMatch) {
              const num = refMatch[1];
              const url = refMatch[2].replace(/[).,;]+$/, '');
              const rest = refMatch[3]?.trim();
              let label = '';
              try {
                label = new URL(url).hostname.replace(/^www\./, '');
              } catch {
                label = `Source ${num}`;
              }
              return line.replace(trimmed, `[${label}](${url})${rest ? ` ${rest}` : ''}`);
            }
            const numRefMatch = trimmed.match(
              /^(\d+)\.\s+(?:[^h][^\n]*?\s+)?(https?:\/\/\S+)(.*)$/
            );
            if (numRefMatch) {
              const url = numRefMatch[2].replace(/[).,;]+$/, '');
              let label = '';
              try {
                label = new URL(url).hostname.replace(/^www\./, '');
              } catch {
                label = url;
              }
              return line.replace(url, `[${label}](${url})`);
            }
            const bareUrl = trimmed.match(/^(https?:\/\/\S+)$/);
            if (bareUrl) {
              const url = bareUrl[1].replace(/[).,;]+$/, '');
              let label = '';
              try {
                label = new URL(url).hostname.replace(/^www\./, '');
              } catch {
                label = url;
              }
              return line.replace(trimmed, `[${label}](${url})`);
            }
            return line;
          })
          .join('\n');

        // Clean stray leaked bare image URL fragments (not in markdown image/link syntax)
        out = out
          .split('\n')
          .map((line) => {
            if (/!\[[^\]]*\]\(https?:\/\//.test(line) || /\[[^\]]*\]\(https?:\/\//.test(line))
              return line;
            return line.replace(
              /(?<!\()\bhttps?:\/\/\S+\.(?:jpg|jpeg|png|webp|gif|svg)(?:\?\S*)?\b/gi,
              ''
            );
          })
          .join('\n');
        // Ensure headings have surrounding newlines
        out = out.replace(/([^\n])\s*(#{1,6}\s+[^\n]+)/g, '$1\n\n$2\n\n');

        // Fix accidentally-bracketed markdown headings
        out = out.replace(/\[\s*(#{1,6}\s+[^\]]+)\]/g, '$1');

        // Clean up any remaining duplicate adjacent citation links
        out = out.replace(
          /(\[[^\]]+\]\((https?:\/\/[^\s)]+)\))(?:\s*,\s*|\s+)(?:\[[^\]]+\]\(\2\))/g,
          '$1'
        );
      }

      return !isStreaming ? deduplicateMarkdownMedia(out) : out;
    }, [smoothContent, citations, isStreaming]);

    const components = useMemo(
      () => ({
        pre({ children }: any) {
          return (
            <PreBlockContext.Provider value={true}>
              <div className="my-2 overflow-x-auto">{children}</div>
            </PreBlockContext.Provider>
          );
        },
        code({ node, inline, className, children, ...props }: any) {
          const isInsidePre = React.useContext(PreBlockContext);
          const match = /language-(\w+)/.exec(className || '');
          const rawCode = String(children || '').replace(/\n$/, '');
          const isMultiline = rawCode.includes('\n');
          const hasLang = Boolean(match) || (typeof className === 'string' && className.includes('language-'));
          const isBlock = typeof inline === 'boolean' ? !inline : (isInsidePre || hasLang || isMultiline);

          if (isBlock) {
            const lang =
              (match ? match[1] : className?.replace(/^language-/, '') || '').toLowerCase() ||
              'code';

            // 1. If markdown/text was enclosed in a code fence, render it cleanly as markdown
            if (
              ['markdown', 'md', 'text', 'txt', 'table'].includes(lang) &&
              !rawCode.includes('function') &&
              !rawCode.includes('const ') &&
              !rawCode.includes('class ')
            ) {
              return (
                <ReactMarkdown
                  remarkPlugins={FAST_REMARK_PLUGINS}
                  rehypePlugins={FAST_REHYPE_PLUGINS}
                  components={components}
                >
                  {rawCode}
                </ReactMarkdown>
              );
            }

            const isShortCommand =
              ['bash', 'sh', 'shell', 'cmd', 'powershell', 'zsh', 'terminal'].includes(lang) &&
              rawCode.split('\n').length <= 2;

            if (isShortCommand) {
              return <InlineCommandBlock code={rawCode} />;
            }

            const artTitle = extractArtifactTitle(rawCode, lang, userPrompt);

            return (
              <CodeBlock
                code={rawCode}
                language={lang}
                filename={artTitle}
                isStreaming={isStreaming}
                isEditable={!isStreaming}
                onCodeChange={(newCode) => onCodeChange?.(rawCode, newCode, lang)}
                onAskAiEdit={onAskAiEdit}
                onVisualClick={(vis) => onArtifactClick?.(vis as any)}
                onArtifactClick={onArtifactClick}
                onOpenCodePanel={onOpenCodePanel}
              />
            );
          }

          const textChild = String(children || '').trim();
          if (textChild.includes('![') && textChild.includes('](')) {
            const imgMatch = /!\[([^\]]*)\]\(([^)]+)\)/.exec(textChild);
            if (imgMatch) {
              return <ImageAttachment src={imgMatch[2]} alt={imgMatch[1]} />;
            }
          }
          return (
            <code
              className="px-1.5 py-0.5 mx-0.5 rounded-md bg-muted/60 border border-border/60 text-primary text-[13px] font-mono"
              {...props}
            >
              {children}
            </code>
          );
        },
        h1: ({ children }: any) => (
          <h1
            className={`text-2xl md:text-[26px] font-bold tracking-tight text-foreground mt-8 mb-4 pb-2 border-b border-border/60 ${!isStreamingRef.current ? 'animate-smooth-reveal' : ''}`}
          >
            {children}
          </h1>
        ),
        h2: ({ children }: any) => (
          <h2
            className={`text-xl md:text-[22px] font-semibold tracking-tight text-foreground mt-7 mb-3 pb-1.5 border-b border-border/40 ${!isStreamingRef.current ? 'animate-smooth-reveal' : ''}`}
          >
            {children}
          </h2>
        ),
        h3: ({ children }: any) => (
          <h3
            className={`text-lg md:text-[19px] font-semibold tracking-tight text-foreground/95 mt-6 mb-2.5 ${!isStreamingRef.current ? 'animate-smooth-reveal' : ''}`}
          >
            {children}
          </h3>
        ),
        h4: ({ children }: any) => (
          <h4 className="text-base md:text-[17px] font-semibold tracking-tight text-foreground/90 mt-5 mb-2">
            {children}
          </h4>
        ),
        p: ({ children }: any) => (
          <div
            className={`text-[15px] md:text-[15.5px] antialiased leading-[1.7] tracking-normal text-foreground/90 my-3.5 select-text ${!isStreamingRef.current ? 'animate-smooth-reveal' : ''}`}
          >
            {children}
          </div>
        ),
        ul: ({ children }: any) => (
          <ul
            className={`list-disc pl-6 space-y-2 my-3 text-[15px] md:text-[15.5px] antialiased leading-[1.7] text-foreground/90 ${!isStreamingRef.current ? 'animate-smooth-reveal' : ''}`}
          >
            {children}
          </ul>
        ),
        ol: ({ children }: any) => (
          <ol
            className={`list-decimal pl-6 space-y-2 my-3 text-[15px] md:text-[15.5px] antialiased leading-[1.7] text-foreground/90 ${!isStreamingRef.current ? 'animate-smooth-reveal' : ''}`}
          >
            {children}
          </ol>
        ),
        li: ({ children }: any) => <li className="leading-[1.7] pl-1">{children}</li>,
        strong: ({ children }: any) => (
          <strong className="font-semibold text-foreground">{children}</strong>
        ),
        em: ({ children }: any) => <em className="italic text-foreground/90">{children}</em>,
        blockquote: ({ children }: any) => (
          <blockquote
            className={`my-4 py-2.5 px-4 bg-muted/30 border-l-2 border-primary/70 rounded-r-lg text-[14px] italic text-zinc-300 shadow-xs ${!isStreamingRef.current ? 'animate-smooth-reveal' : ''}`}
          >
            {children}
          </blockquote>
        ),
        hr: () => (
          <div className="my-3 h-px w-full bg-gradient-to-r from-transparent via-border to-transparent" />
        ),
        a: ({ href, children }: any) => {
          if (href?.startsWith('#cite-')) {
            const id = href.replace('#cite-', '');
            const cite = citationsRef.current?.find((c) => c.id === id || String(c.index) === id);
            if (cite) {
              return <CitationCard citation={cite} />;
            }
            return (
              <a
                href="#"
                onClick={(e) => e.preventDefault()}
                className="inline-flex items-center justify-center min-w-[16px] h-4 ml-0.5 px-1 text-[9px] font-bold text-primary bg-primary/10 rounded-md hover:bg-primary/20 hover:scale-110 transition-all align-super no-underline cursor-pointer"
              >
                {id}
              </a>
            );
          }
          if (href && isYouTubeUrl(href)) {
            const videoId = extractYouTubeVideoId(href);
            if (videoId) {
              let rawTitle = '';
              if (typeof children === 'string') {
                rawTitle = children;
              } else if (Array.isArray(children)) {
                rawTitle = children
                  .map((c: any) =>
                    typeof c === 'string'
                      ? c
                      : c?.props?.alt || c?.props?.title || ''
                  )
                  .join('');
              } else if (children && typeof children === 'object') {
                rawTitle = (children as any)?.props?.alt || (children as any)?.props?.title || '';
              }
              const cleanTitle = rawTitle.replace(/^YouTube\s*Video:\s*/i, '').trim();
              return (
                <YouTubePlayerCard videoId={videoId} title={cleanTitle || undefined} url={href} />
              );
            }
          }
          if (href?.startsWith('http://') || href?.startsWith('https://')) {
            return <InlineSourceAvatar href={href}>{children}</InlineSourceAvatar>;
          }
          return (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary font-semibold hover:underline underline-offset-4 decoration-primary/40"
            >
              {children}
            </a>
          );
        },
        table: ({ children }: any) => (
          <div className="my-4 overflow-x-auto rounded-xl border border-border/80 bg-card/40 shadow-xs">
            <table className="w-full text-sm border-collapse">{children}</table>
          </div>
        ),
        thead: ({ children }: any) => (
          <thead className="bg-muted/70 border-b border-border">{children}</thead>
        ),
        th: ({ children }: any) => (
          <th className="px-4 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            {children}
          </th>
        ),
        td: ({ children }: any) => (
          <td className="px-4 py-2.5 text-foreground/90 border-b border-border/40 hover:bg-muted/20 transition-colors">
            {children}
          </td>
        ),
        img: ({ src, alt }: any) => {
          if (!src) return null;
          if (isYouTubeUrl(src)) {
            const videoId = extractYouTubeVideoId(src);
            if (videoId) {
              return <YouTubePlayerCard videoId={videoId} title={alt || undefined} url={src} />;
            }
          }
          return (
            <ImageArtifactCard
              imageUrl={src}
              prompt={alt || 'Visual Reference'}
              altText={alt}
              engine="Verified Media"
              onOpenLightbox={onOpenLightbox}
            />
          );
        },
        video: ({ src, title, poster }: any) => {
          if (!src) return null;
          return (
            <div className="my-3.5 max-w-2xl">
              <VideoArtifactCard
                videoUrl={src}
                previewUrl={poster || ''}
                title={title || 'HD Video Reference'}
                aspectRatio="16:9"
              />
            </div>
          );
        },
        audio: ({ src, title, artist }: any) => {
          if (!src) return null;
          return (
            <div className="my-3.5 max-w-xl">
              <AudioArtifactCard
                audioUrl={src}
                title={title || 'Atmospheric Chapter Soundtrack'}
                artist={artist || 'Audio Soundtrack'}
              />
            </div>
          );
        },
      }),
      // isStreaming intentionally excluded — read via isStreamingRef.current to avoid rebuilding
      // all markdown component functions at stream-end (the highest-latency moment).
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [onOpenLightbox, onArtifactClick, onCodeChange, onAskAiEdit, userPrompt]
    );

    const streamingBlocks = useMemo(() => {
      if (!isStreaming) return null;
      return splitMarkdownBlocks(processedContent);
    }, [isStreaming, processedContent]);

    return (
      <div className="w-full leading-relaxed select-text space-y-1">
        {isStreaming && streamingBlocks && streamingBlocks.completedBlocks.length > 0 ? (
          <>
            {streamingBlocks.completedBlocks.map((block, idx) => (
              <StaticMarkdownSegment
                key={idx}
                markdown={block}
                remarkPlugins={activeRemarkPlugins}
                rehypePlugins={activeRehypePlugins}
                components={components}
              />
            ))}
            {streamingBlocks.activeBlock && (
              <ReactMarkdown
                remarkPlugins={activeRemarkPlugins}
                rehypePlugins={activeRehypePlugins}
                components={components}
              >
                {streamingBlocks.activeBlock}
              </ReactMarkdown>
            )}
          </>
        ) : (
          <ReactMarkdown
            remarkPlugins={activeRemarkPlugins}
            rehypePlugins={activeRehypePlugins}
            components={components}
          >
            {processedContent}
          </ReactMarkdown>
        )}
        {isStreaming && <StreamingCursor />}
      </div>
    );
  },
  (prevProps, nextProps) => {
    if (prevProps.content !== nextProps.content) return false;
    if (prevProps.isStreaming !== nextProps.isStreaming) return false;
    const prevCits = prevProps.citations;
    const nextCits = nextProps.citations;
    if ((prevCits?.length || 0) !== (nextCits?.length || 0)) return false;
    if (prevCits && nextCits) {
      for (let i = 0; i < prevCits.length; i++) {
        if (prevCits[i]?.url !== nextCits[i]?.url || prevCits[i]?.id !== nextCits[i]?.id) return false;
      }
    }
    return true;
  }
);
MemoizedMarkdownBlock.displayName = 'MemoizedMarkdownBlock';
