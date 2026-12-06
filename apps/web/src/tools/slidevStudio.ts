/**
 * @file apps/web/src/tools/slidevStudio.ts
 * @description Slidev Presentation Studio for NYX.
 *              Features structured Slidev grammar parsing (YAML headmatter,
 *              layouts: cover, two-cols with ::right:: slot, fact, quote, section,
 *              presenter notes) and interactive presentation deck playback.
 */

import { parseSync } from '@slidev/parser';

// ============================================================================
// TYPES & GRAMMAR CONTRACT
// ============================================================================

export type SlideLayout =
  | 'cover'
  | 'two-cols'
  | 'fact'
  | 'quote'
  | 'section'
  | 'end'
  | 'default';

export interface SlideInfo {
  index: number;
  title: string;
  raw: string;
  content: string;
  leftContent?: string;
  rightContent?: string;
  layout: SlideLayout;
  frontmatter: Record<string, any>;
  notes: string;
}

export interface SlidevDeck {
  title: string;
  theme: string;
  headmatter: Record<string, any>;
  slides: SlideInfo[];
  raw: string;
}

// ============================================================================
// STRUCTURED SLIDEV GRAMMAR PARSER
// ============================================================================

/**
 * Parses simple YAML key-value pairs without external heavy YAML dependencies.
 */
function parseYamlBlock(yamlStr: string): Record<string, any> {
  const result: Record<string, any> = {};
  const lines = yamlStr.split('\n');

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const colonIdx = trimmed.indexOf(':');
    if (colonIdx === -1) continue;

    const key = trimmed.slice(0, colonIdx).trim();
    let val: any = trimmed.slice(colonIdx + 1).trim();

    // Strip wrapping quotes
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    } else if (val === 'true') {
      val = true;
    } else if (val === 'false') {
      val = false;
    } else if (!isNaN(Number(val)) && val !== '') {
      val = Number(val);
    }

    if (key) {
      result[key] = val;
    }
  }

  return result;
}

/**
 * Checks if a text block is purely YAML key-value pairs rather than slide content.
 */
export function isYamlBlock(str: string): boolean {
  const trimmed = str.trim();
  if (!trimmed) return false;
  const lines = trimmed.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return false;

  let hasKeyValue = false;

  for (const line of lines) {
    // YAML comments must be skipped before checking markdown syntax
    if (line.startsWith('#')) continue;

    // Markdown headers, quotes, tables, code blocks, ordered lists, links
    if (/^#{1,6}\s+/.test(line)) return false;
    if (line.startsWith('> ') || line.startsWith('|') || line.startsWith('```')) return false;
    if (/^\d+\.\s+/.test(line)) return false;
    if (line.startsWith('![') || line.startsWith('[')) return false;

    // YAML key: value or array item
    if (/^[a-zA-Z0-9_-]+:\s*/.test(line)) {
      hasKeyValue = true;
      continue;
    }
    if (/^-\s+[a-zA-Z0-9_-]+/.test(line)) {
      continue;
    }

    // Any line that does not look like simple YAML
    return false;
  }

  return hasKeyValue;
}

/**
 * Extracts presenter notes from a slide body (e.g. <!-- note: ... --> or <!--\n...\n-->).
 */
export function extractPresenterNotes(content: string): { cleanContent: string; notes: string } {
  let notes = '';
  const noteRegex = /<!--\s*(?:note:)?\s*([\s\S]*?)-->/gi;
  let match: RegExpExecArray | null;

  while ((match = noteRegex.exec(content)) !== null) {
    const text = match[1].trim();
    if (text) {
      notes = notes ? `${notes}\n${text}` : text;
    }
  }

  const cleanContent = content.replace(noteRegex, '').trim();
  return { cleanContent, notes };
}

/**
 * Extracts leading frontmatter (key-value pairs or --- yaml ---) from a slide block.
 */
export function extractSlideFrontmatter(block: string): {
  frontmatter: Record<string, any>;
  content: string;
} {
  let text = block.trim();
  if (!text) return { frontmatter: {}, content: '' };

  // Case 1: Block starts with --- (explicit YAML block)
  if (text.startsWith('---')) {
    const endFm = text.indexOf('\n---', 3);
    if (endFm !== -1) {
      const yamlStr = text.slice(3, endFm).trim();
      const fm = parseYamlBlock(yamlStr);
      const rest = text.slice(endFm + 4).trim();
      return { frontmatter: fm, content: rest };
    }
  }

  // Case 2: Block starts with leading YAML lines directly (e.g. layout: two-cols\ntitle: ...)
  const lines = text.split('\n');
  const yamlLines: string[] = [];
  let contentStartIndex = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) {
      if (yamlLines.length > 0) {
        contentStartIndex = i + 1;
        break;
      }
      continue;
    }

    if (line === '---') {
      contentStartIndex = i + 1;
      break;
    }

    if (line.startsWith('#')) {
      yamlLines.push(line);
      continue;
    }

    if (/^[a-zA-Z0-9_-]+:\s*/.test(line)) {
      yamlLines.push(line);
      contentStartIndex = i + 1;
      continue;
    }

    // Reached markdown content
    break;
  }

  const hasKeyValues = yamlLines.some((l) => /^[a-zA-Z0-9_-]+:\s*/.test(l));
  if (hasKeyValues) {
    const fm = parseYamlBlock(yamlLines.join('\n'));
    const rest = lines.slice(contentStartIndex).join('\n').trim();
    return { frontmatter: fm, content: rest };
  }

  return { frontmatter: {}, content: text };
}

/**
 * Normalizes loose slide frontmatter so that unclosed `---` frontmatter blocks
 * conform to standard Slidev delimiter contracts prior to AST parsing.
 */
function normalizeSlidevSource(source: string): string {
  let s = source.trim();
  const fenceMatch = s.match(/^```(?:slidev|slides|markdown)?\s*\n([\s\S]*?)\n```$/i);
  if (fenceMatch) {
    s = fenceMatch[1].trim();
  }

  const lines = s.split('\n');
  const normalized: string[] = [];
  let inFm = false;
  let hasFmKeys = false;
  let sawEmptyAfterKeys = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed === '---') {
      inFm = !inFm;
      hasFmKeys = false;
      sawEmptyAfterKeys = false;
      normalized.push(line);
      continue;
    }

    if (inFm) {
      if (!trimmed) {
        if (hasFmKeys) sawEmptyAfterKeys = true;
      } else if (trimmed.startsWith('#')) {
        if (sawEmptyAfterKeys) {
          normalized.push('---');
          inFm = false;
          hasFmKeys = false;
          sawEmptyAfterKeys = false;
        }
      } else if (trimmed.startsWith('::right::')) {
        normalized.push('---');
        inFm = false;
        hasFmKeys = false;
        sawEmptyAfterKeys = false;
      } else if (/^[a-zA-Z0-9_-]+:\s*/.test(trimmed)) {
        hasFmKeys = true;
        sawEmptyAfterKeys = false;
      } else if (hasFmKeys && sawEmptyAfterKeys) {
        normalized.push('---');
        inFm = false;
        hasFmKeys = false;
        sawEmptyAfterKeys = false;
      }
    }

    normalized.push(line);
  }

  return normalized.join('\n');
}

/**
 * Official Slidev Grammar AST Parser powered by @slidev/parser.
 * Handles YAML headmatter, per-slide YAML frontmatter, layout directives,
 * two-column slot partitioning (::right::), and presenter notes.
 */
export function parseSlidevMarkdown(rawMarkdown: string): SlidevDeck {
  const cleanInput = rawMarkdown.trim();
  const normalized = normalizeSlidevSource(cleanInput);

  // 1. Primary path: Official @slidev/parser AST parsing
  try {
    const parsed = parseSync(normalized, 'slides.md');
    if (parsed && Array.isArray(parsed.slides) && parsed.slides.length > 0) {
      const headmatter: Record<string, any> = { ...(parsed.slides[0]?.frontmatter || {}) };
      const slides: SlideInfo[] = [];

      parsed.slides.forEach((slide, idx) => {
        const slideFm = { ...(slide.frontmatter || {}) };
        if (idx === 0 && headmatter.layout && !slideFm.layout) {
          slideFm.layout = headmatter.layout;
        }

        const rawContent = slide.content || '';
        const { cleanContent, notes: extractedNotes } = extractPresenterNotes(rawContent);
        const finalNotes = (slide.note || extractedNotes || '').replace(/^note:\s*/i, '').trim();

        let layout: SlideLayout = (slideFm.layout as SlideLayout) || 'default';
        if (!slideFm.layout && idx === 0) {
          layout = 'cover';
        }

        let leftContent: string | undefined;
        let rightContent: string | undefined;

        if (layout === 'two-cols' || cleanContent.includes('::right::')) {
          layout = 'two-cols';
          const parts = cleanContent.split(/::right::/i);
          leftContent = parts[0]?.trim();
          rightContent = parts[1]?.trim();
        }

        const titleMatch = cleanContent.match(/^#+\s+(.+)$/m);
        const slideTitle =
          slideFm.title ||
          slide.title ||
          (titleMatch ? titleMatch[1].trim() : `Slide ${idx + 1}`);

        slides.push({
          index: idx + 1,
          title: slideTitle,
          raw: slide.raw || '',
          content: cleanContent,
          leftContent,
          rightContent,
          layout,
          frontmatter: slideFm,
          notes: finalNotes,
        });
      });

      const deckTitle =
        headmatter.title ||
        slides[0]?.title ||
        'Slidev Presentation';
      const theme = headmatter.theme || 'seriph';

      return {
        title: deckTitle,
        theme,
        headmatter,
        slides,
        raw: rawMarkdown,
      };
    }
  } catch (err) {
    // Fallback to resilient parser if AST encounter errors
  }

  // 2. Fallback path: Resilient block parser
  let text = cleanInput;
  const fenceMatch = text.match(/^```(?:slidev|slides|markdown)?\s*\n([\s\S]*?)\n```$/i);
  if (fenceMatch) {
    text = fenceMatch[1].trim();
  }

  let headmatter: Record<string, any> = {};
  let body = text;

  if (body.startsWith('---')) {
    const endHeadmatter = body.indexOf('\n---', 3);
    if (endHeadmatter !== -1) {
      const possibleYaml = body.slice(3, endHeadmatter).trim();
      if (isYamlBlock(possibleYaml)) {
        headmatter = parseYamlBlock(possibleYaml);
        body = body.slice(endHeadmatter + 4).trim();
      } else {
        body = body.slice(3).trim();
      }
    }
  }

  const rawBlocks: string[] = [];
  const lines = body.split('\n');
  let currentBlockLines: string[] = [];
  let inCodeBlock = false;

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      inCodeBlock = !inCodeBlock;
    }

    if (!inCodeBlock && line.trim() === '---') {
      if (currentBlockLines.length > 0) {
        rawBlocks.push(currentBlockLines.join('\n').trim());
        currentBlockLines = [];
      }
    } else {
      currentBlockLines.push(line);
    }
  }

  if (currentBlockLines.length > 0) {
    rawBlocks.push(currentBlockLines.join('\n').trim());
  }

  interface RawSlide {
    raw: string;
    content: string;
    frontmatter: Record<string, any>;
  }

  const rawSlides: RawSlide[] = [];
  let pendingFrontmatter: Record<string, any> = {};

  for (let i = 0; i < rawBlocks.length; i++) {
    const block = rawBlocks[i];
    if (!block) continue;

    if (i < rawBlocks.length - 1 && isYamlBlock(block)) {
      const parsed = parseYamlBlock(block);
      pendingFrontmatter = { ...pendingFrontmatter, ...parsed };
      continue;
    }

    const { frontmatter: blockFm, content: blockContent } = extractSlideFrontmatter(block);

    rawSlides.push({
      raw: block,
      content: blockContent,
      frontmatter: { ...pendingFrontmatter, ...blockFm },
    });
    pendingFrontmatter = {};
  }

  if (rawSlides.length === 0 && (Object.keys(headmatter).length > 0 || Object.keys(pendingFrontmatter).length > 0)) {
    rawSlides.push({
      raw: '',
      content: `# ${headmatter.title || pendingFrontmatter.title || 'Presentation'}`,
      frontmatter: pendingFrontmatter,
    });
  }

  const slides: SlideInfo[] = [];

  rawSlides.forEach((rawSlide, idx) => {
    const slideFm = { ...rawSlide.frontmatter };
    let slideContent = rawSlide.content;

    if (idx === 0 && headmatter.layout && !slideFm.layout) {
      slideFm.layout = headmatter.layout;
    }

    const { cleanContent, notes } = extractPresenterNotes(slideContent);
    const titleMatch = cleanContent.match(/^#+\s+(.+)$/m);
    const slideTitle =
      slideFm.title || (titleMatch ? titleMatch[1].trim() : `Slide ${idx + 1}`);

    let layout: SlideLayout = (slideFm.layout as SlideLayout) || 'default';
    if (!slideFm.layout && idx === 0) {
      layout = 'cover';
    }

    let leftContent: string | undefined;
    let rightContent: string | undefined;

    if (layout === 'two-cols' || cleanContent.includes('::right::')) {
      layout = 'two-cols';
      const parts = cleanContent.split(/::right::/i);
      leftContent = parts[0]?.trim();
      rightContent = parts[1]?.trim();
    }

    slides.push({
      index: idx + 1,
      title: slideTitle,
      raw: rawSlide.raw,
      content: cleanContent,
      leftContent,
      rightContent,
      layout,
      frontmatter: slideFm,
      notes,
    });
  });

  const deckTitle = headmatter.title || slides[0]?.title || 'Slidev Presentation';
  const theme = headmatter.theme || 'seriph';

  return {
    title: deckTitle,
    theme,
    headmatter,
    slides,
    raw: rawMarkdown,
  };
}

// ============================================================================
// SYSTEM PROMPT BUILDER
// ============================================================================

/**
 * Builds system prompt instructions for executive Slidev presentation generation
 * with mandatory real-time web research grounding.
 */
export function buildPresentationSystemPrompt(topic?: string): string {
  return [
    '[Slidev Presentation Studio Guidelines]:',
    'You are an executive presentation designer and domain researcher creating high-impact Slidev presentations.',
    '',
    '1. Mandatory Real-Time Web Research & Fact Grounding:',
    '  - Presentations must NEVER be generic placeholders, fictional filler, or rely on stale cutoff knowledge.',
    '  - Every deck MUST be grounded in real-time web data: live facts, verified statistics, up-to-date market developments, accurate dates, and real company/project benchmarks.',
    '  - If web search results are provided in context, synthesize the slide narrative, bullet points, metrics, and comparisons directly from those verified findings.',
    '  - If tool-calling is available and live data/facts are needed, invoke the `web_search` tool first to retrieve authoritative sources before creating the presentation.',
    '  - When invoking `create_presentation`, include `web_research` with key verified facts and `sources` with the grounding URLs.',
    '',
    '2. Slidev Grammar & Structure Contract:',
    '  - Documents MUST start with YAML frontmatter delimited by `---` (e.g. theme: seriph, title: ...).',
    '  - Individual slides are separated by `---` surrounded by blank newlines.',
    '  - Layout directives: `layout: cover`, `layout: two-cols`, `layout: fact`, `layout: quote`, `layout: section`, `layout: default`, `layout: end`.',
    '  - Slot syntax: Use `::right::` to cleanly divide columns in `layout: two-cols`.',
    '  - Presenter notes: Include `<!-- note: ... -->` at the bottom of key slides containing talking points and source citations.',
    '  - Deck length: Produce a comprehensive, high-value deck (typically 5 to 10 structured slides). Never truncate mid-presentation.',
    '',
    '3. Mandatory Presentation Delivery & Generative Rules:',
    '  - Presentations are generative deliverables that YOU must author with rich, detailed multi-slide content. The `create_presentation` tool DOES NOT generate slides out of thin air.',
    '  - When calling `create_presentation`, you MUST author and provide the complete presentation containing at least 5-10 slides in the `slides_content` parameter.',
    '  - Alternatively, you may stream the complete presentation directly in your response inside a ```slidev markdown code block.',
    '  - Include real data, metrics, percentages, and cited sources in the slides.',
    '  - NEVER output empty presentations, placeholder decks, or conversational summaries instead of the full slide deck.',
  ].join('\n');
}

// ============================================================================
// TOOL DEFINITIONS
// ============================================================================

export const CREATE_PRESENTATION_TOOL_DEF = {
  name: 'create_presentation',
  description:
    'Synthesize an executive-grade Slidev presentation deck grounded in real-time web research, current statistics, and verified facts using Slidev grammar (delimiters "---", YAML frontmatter, layout directives: cover, two-cols, fact, quote, section, end, slot syntax "::right::", and presenter notes "<!-- note: ... -->"). You must author the complete presentation containing all slides in "slides_content".',
  parameters: {
    type: 'object' as const,
    properties: {
      title: {
        type: 'string' as const,
        description: 'Title of the presentation.',
      },
      topic: {
        type: 'string' as const,
        description: 'The subject or theme of the presentation.',
      },
      web_research: {
        type: 'string' as const,
        description:
          'Real-time web research, verified facts, current statistics, and authoritative references from web search to ground the presentation slides.',
      },
      sources: {
        type: 'array' as const,
        items: { type: 'string' as const },
        description:
          'List of verified URLs or source references used to ground the presentation data.',
      },
      search_query: {
        type: 'string' as const,
        description:
          'Optional web search query to retrieve real-time data and facts before generating the deck.',
      },
      slides_content: {
        type: 'string' as const,
        description:
          'The complete Slidev markdown containing all slides separated by "---", with layout directives (cover, two-cols with ::right::, fact, quote, section, default, end), slide titles, detailed bullet points, and presenter notes (<!-- note: ... -->). You must author the complete 5-10 slide presentation deck.',
      },
    },
    required: ['title', 'slides_content'],
  },
};

// ============================================================================
// EXECUTOR
// ============================================================================

export async function executeCreatePresentation(params: Record<string, any>): Promise<any> {
  const title = params.title || params.topic || 'Slidev Presentation';
  const topic = params.topic || params.subject || title;
  const webResearch = (params.web_research || params.webResearch || params.research || '').trim();
  const sources = Array.isArray(params.sources)
    ? params.sources
    : typeof params.sources === 'string'
      ? [params.sources]
      : [];
  let slidesContent = (
    params.slides_content ||
    params.content ||
    params.slides ||
    params.outline ||
    ''
  ).trim();

  // Strip wrapping code fences if model wrapped slides_content parameter in code blocks
  const fenceMatch = slidesContent.match(/^```(?:slidev|slides|markdown)?\s*\n([\s\S]*?)\n```$/i);
  if (fenceMatch) {
    slidesContent = fenceMatch[1].trim();
  }

  const errorMsg =
    "Missing or incomplete 'slides_content'. You must author the complete Slidev presentation containing at least 5-10 slides separated by '---' with layout directives (cover, two-cols with ::right::, fact, quote, section), slide headings, detailed content, and presenter notes (<!-- note: ... -->), OR stream the complete presentation directly in your response inside a ```slidev code block.";

  // If slides_content is missing, empty, or lacks delimiters, reject immediately
  if (!slidesContent || !slidesContent.includes('---')) {
    return {
      status: 'error',
      error: errorMsg,
      message: errorMsg,
      title,
      topic,
    };
  }

  const rawAuthorDeck = slidesContent.startsWith('---')
    ? slidesContent
    : `---\ntheme: seriph\ntitle: ${title}\nlayout: cover\n---\n\n${slidesContent}`;

  // Validate the author-supplied deck has at least 2 slides BEFORE augmenting with references
  const authorDeck = parseSlidevMarkdown(rawAuthorDeck);
  if (!authorDeck.slides || authorDeck.slides.length < 2) {
    return {
      status: 'error',
      error: errorMsg,
      message: errorMsg,
      title,
      topic,
    };
  }

  // If sources are provided and slidesContent doesn't already reference them,
  // append a dedicated references slide
  let finalDeckContent = rawAuthorDeck;
  if (sources.length > 0 && !finalDeckContent.includes('Sources & References')) {
    const sourcesList = sources.map((s: string) => `- [${s}](${s})`).join('\n');
    finalDeckContent = `${finalDeckContent}\n\n---\nlayout: default\n---\n\n# Sources & References\n\n${sourcesList}\n\n<!-- note: Verified real-time web research sources -->`;
  }

  const formattedDeck = `\`\`\`slidev\n${finalDeckContent}\n\`\`\``;
  const parsedDeck = parseSlidevMarkdown(formattedDeck);

  return {
    status: 'success',
    title,
    topic,
    raw: finalDeckContent,
    slidev: formattedDeck,
    slidevDeck: formattedDeck,
    content: formattedDeck,
    deck: parsedDeck,
    webResearch: webResearch || undefined,
    sources: sources.length > 0 ? sources : undefined,
  };
}
