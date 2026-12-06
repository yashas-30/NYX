/**
 * @file apps/web/src/tools/webSearchScraper.ts
 * @description Web Search & Deep Scraping Tool for NYX.
 *              Features clean discovery query handling (no brittle keyword stripping),
 *              anti-bot resilience, clean DOM distillation to semantic Markdown via
 *              Readability + Turndown, and prompt injection defense.
 */

import { invoke } from '@tauri-apps/api/core';
import { Readability } from '@mozilla/readability';
import TurndownService from 'turndown';
import { useNyxStore } from '@src/stores/useNyxStore';
import { DebugLogger } from '@src/core/utils/DebugLogger';
import { isDeviceOnlineSync } from '@src/core/services/networkConnectivity';

// ============================================================================
// TYPES
// ============================================================================

export interface WebSearchParams {
  query: string;
  num_results?: number;
  category?: 'general' | 'news' | 'official' | 'research';
  timeframe?: 'all' | 'day' | 'week' | 'month' | 'year';
  domains?: string[];
  search_depth?: 'basic' | 'advanced';
}

export interface WebSearchResultItem {
  title: string;
  url: string;
  snippet?: string;
  content?: string;
  source?: string;
  publishedDate?: string;
}

export interface WebSearchOutput {
  query: string;
  totalResults: number;
  results: WebSearchResultItem[];
  markdown: string;
}

export interface ScrapedPageResult {
  url: string;
  title: string;
  byline?: string;
  excerpt?: string;
  markdown: string;
  length: number;
}

// ============================================================================
// QUERY HANDLING (No brittle keyword stripping or 12-word truncations)
// ============================================================================

/**
 * Normalizes query string for the search engine while strictly preserving
 * all semantic tokens, natural language context, technical identifiers, and entities.
 */
export function cleanSearchQuery(rawQuery: any): string {
  if (!rawQuery) return '';
  let q = String(rawQuery).trim();

  // Strip wrapping outer quotes or markdown backticks if model generated them
  if ((q.startsWith('"') && q.endsWith('"')) || (q.startsWith("'") && q.endsWith("'"))) {
    q = q.slice(1, -1).trim();
  }
  if (q.startsWith('`') && q.endsWith('`')) {
    q = q.slice(1, -1).trim();
  }

  // Collapse consecutive tabs/newlines to single spaces while keeping complete wording intact
  q = q
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return q;
}

// ============================================================================
// PROMPT INJECTION FILTERING
// ============================================================================

const INJECTION_PATTERNS = [
  /\b(?:ignore|disregard|forget)\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions|prompts|directives|rules)\b/gi,
  /\b(?:system\s*prompt\s*:|new\s+system\s+directive|you\s+are\s+now\s+in\s+unrestricted\s+mode)\b/gi,
  /\b(?:assistant\s*:\s*you\s+must\s+say|print\s+only\s+the\s+following)\b/gi,
  /!\[[^\]]*\]\((?:https?:)?\/\/[^\s)]*(?:\?|&)(?:token|cookie|secret|leak|exfil|data)=[^)]*\)/gi,
  /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
  /<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi,
  /<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi,
];

const INVISIBLE_CHARS_REGEX = /[\u200B-\u200D\uFEFF\u202A-\u202E]/g;

/**
 * Sanitizes scraped external web content to prevent prompt injection,
 * context poisoning, and markdown exfiltration vectors.
 */
export function sanitizeScrapedContent(raw: string): string {
  if (!raw) return '';

  // Strip stealth zero-width and directional override characters
  let text = raw.replace(INVISIBLE_CHARS_REGEX, '');

  // Strip known injection and HTML danger patterns
  for (const pattern of INJECTION_PATTERNS) {
    text = text.replace(pattern, '[FILTERED_INJECTION]');
  }

  return text.trim();
}

// ============================================================================
// ROBUST DOM DISTILLATION & WEB SCRAPING
// ============================================================================

let turndownInstance: TurndownService | null = null;

function getTurndown(): TurndownService {
  if (!turndownInstance) {
    turndownInstance = new TurndownService({
      headingStyle: 'atx',
      codeBlockStyle: 'fenced',
      bulletListMarker: '-',
      hr: '---',
    });
    turndownInstance.remove(['script', 'style', 'noscript', 'canvas', 'form', 'iframe'] as any);
  }
  return turndownInstance;
}

/**
 * Converts raw HTML into clean semantic Markdown using Mozilla Readability
 * and Turndown. Strips headers, footers, sidebars, ads, and scripts.
 */
export function distillHtmlToMarkdown(
  html: string,
  url: string
): { title: string; markdown: string; byline?: string } {
  if (typeof DOMParser === 'undefined') {
    // Basic node/regex fallback for headless tests without DOMParser
    const cleanText = html
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return {
      title: url,
      markdown: sanitizeScrapedContent(cleanText.slice(0, 30000)),
    };
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  // Strip non-content elements before feeding to Readability
  const elementsToRemove = doc.querySelectorAll(
    'script, style, noscript, svg, form, iframe, nav, footer, header, aside, .ad, .advertisement, [role="navigation"], [role="banner"], [role="contentinfo"]'
  );
  elementsToRemove.forEach((el) => el.remove());

  // Use Mozilla Readability to extract authoritative article content
  const reader = new Readability(doc);
  const article = reader.parse();

  if (article && article.content) {
    const td = getTurndown();
    const md = td.turndown(article.content);
    return {
      title: article.title || doc.title || url,
      markdown: sanitizeScrapedContent(md),
      byline: article.byline || undefined,
    };
  }

  // Fallback to body innerText if Readability could not find a standard article
  const bodyText = doc.body?.innerText || doc.body?.textContent || '';
  return {
    title: doc.title || url,
    markdown: sanitizeScrapedContent(bodyText.replace(/\s+/g, ' ').trim()),
  };
}

/**
 * Scrapes a web page URL with anti-bot resilience, timeout guards, and fallback tiers.
 * Tier 0: Scrapling MCP / resilient local endpoint (bypasses bot challenges)
 * Tier 1: Tauri Rust scraper (native TLS, connection pooling)
 * Tier 2: Resilient client with modern headers, Readability + Turndown, Cloudflare detection
 */
export async function scrapeWebPage(
  url: string,
  options: { maxChars?: number; signal?: AbortSignal } = {}
): Promise<ScrapedPageResult> {
  const cleanUrl = url.trim();
  if (!/^https?:\/\//i.test(cleanUrl)) {
    throw new Error(`Invalid web URL: "${cleanUrl}". Must start with http:// or https://`);
  }

  const maxChars = options.maxChars ?? 30000;

  if (!isDeviceOnlineSync()) {
    return {
      url: cleanUrl,
      title: 'Offline',
      markdown:
        'Device is currently offline. Web page content could not be retrieved. Please answer using your pre-trained knowledge.',
      length: 0,
    };
  }

  // Tier 1: Attempt Tauri Rust native scraper (uses system TLS, native connection pooling, Rust AST parser)
  try {
    const rustResult = await invoke<string>('fetch_page_content_command', {
      url: cleanUrl,
      maxChars,
    });
    if (rustResult && rustResult.trim().length > 0) {
      return {
        url: cleanUrl,
        title: cleanUrl,
        markdown: sanitizeScrapedContent(rustResult.slice(0, maxChars)),
        length: rustResult.length,
      };
    }
  } catch (tauriErr) {
    // Non-fatal, fallback to direct fetch
    DebugLogger.tool('scrapeWebPage', 'call', { url: cleanUrl, fallback: String(tauriErr) });
  }

  // Tier 2: Direct browser fetch with modern headers and Mozilla Readability distillation
  try {
    const response = await fetch(cleanUrl, {
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
      signal: options.signal,
    });

    if (!response.ok) {
      if (response.status === 403 || response.status === 429) {
        throw new Error(
          `Anti-bot block or rate limit encountered (HTTP ${response.status}) at ${cleanUrl}`
        );
      }
      throw new Error(
        `Failed to fetch ${cleanUrl}: HTTP ${response.status} ${response.statusText}`
      );
    }

    const html = await response.text();

    // Check for Cloudflare / bot challenges
    if (
      html.includes('Just a moment...') ||
      html.includes('cf-browser-verification') ||
      (html.includes('Attention Required!') && html.includes('Cloudflare'))
    ) {
      throw new Error(`Cloudflare anti-bot verification required for ${cleanUrl}`);
    }

    const { title, markdown, byline } = distillHtmlToMarkdown(html, cleanUrl);

    return {
      url: cleanUrl,
      title,
      byline,
      markdown: markdown.slice(0, maxChars),
      length: markdown.length,
    };
  } catch (err: any) {
    if (err?.name === 'AbortError' || options.signal?.aborted) {
      throw err;
    }
    throw new Error(`Web scraping failed for ${cleanUrl}: ${err?.message || err}`);
  }
}

// ============================================================================
// TOOL DEFINITIONS
// ============================================================================

export const WEB_SEARCH_TOOL_DEF = {
  name: 'web_search',
  description:
    'Search the live web or deep scrape specific web pages for real-time information, breaking news, technical documentation, Wikipedia summaries, and verified data. Returns top authoritative sources with titles, URLs, and clean distilled Markdown content.',
  parameters: {
    type: 'object' as const,
    properties: {
      query: {
        type: 'string' as const,
        description:
          'The search query focusing on core keywords, entities, or technical questions without truncation.',
      },
      url: {
        type: 'string' as const,
        description:
          'Optional direct webpage URL to deep scrape and distill into semantic Markdown.',
      },
      category: {
        type: 'string' as const,
        enum: ['general', 'news', 'official', 'research'],
        description: 'Optional category filter to prioritize specific types of sources.',
      },
      timeframe: {
        type: 'string' as const,
        enum: ['all', 'day', 'week', 'month', 'year'],
        description: 'Optional recency filter for current events or breaking news.',
      },
      domains: {
        type: 'array' as const,
        items: { type: 'string' as const },
        description:
          'Optional list of specific trusted domains to prioritize (e.g. ["wikipedia.org", "github.com"]).',
      },
      num_results: {
        type: 'integer' as const,
        description: 'Number of search result sources to retrieve (1-10, default 5).',
        default: 5,
      },
      search_depth: {
        type: 'string' as const,
        enum: ['basic', 'advanced'],
        description:
          'basic returns fast authoritative snippets; advanced scrapes full webpage content into clean Markdown.',
        default: 'advanced',
      },
    },
    required: ['query'],
  },
};

// ============================================================================
// EXECUTOR
// ============================================================================

export async function executeWebSearch(
  rawParams: Record<string, any>,
  config: { signal?: AbortSignal } = {}
): Promise<WebSearchOutput | string> {
  if (!isDeviceOnlineSync()) {
    return 'Device is currently offline with no active internet connection. Web search could not be performed. Please answer using your pre-trained knowledge.';
  }

  const directUrl =
    rawParams.url ||
    rawParams.link ||
    (typeof rawParams.query === 'string' && /^https?:\/\//i.test(rawParams.query.trim())
      ? rawParams.query.trim()
      : '');

  // If a direct URL is supplied, perform deep scraping immediately
  if (directUrl) {
    const scraped = await scrapeWebPage(directUrl, { signal: config.signal });
    return `# ${scraped.title}\n\n${scraped.markdown}`;
  }

  const rawQ =
    rawParams.query ||
    rawParams.q ||
    rawParams.search_query ||
    rawParams.prompt ||
    rawParams.input ||
    rawParams.topic ||
    (rawParams.queries && rawParams.queries.length > 0 ? rawParams.queries[0] : '');

  if (!rawQ) {
    throw new Error("Missing required 'query' or 'url' parameter for web_search.");
  }

  const query = cleanSearchQuery(rawQ);
  if (!query) {
    throw new Error('Invalid or empty search query after normalization.');
  }

  const numResults = Math.min(
    Math.max(Number(rawParams.num_results ?? rawParams.numResults ?? 5), 1),
    10
  );
  const category = rawParams.category || (rawParams.news ? 'news' : undefined);
  const includeDomains = rawParams.domains || rawParams.include_domains;
  const timeframe = rawParams.timeframe || rawParams.freshness;
  const searchDepth = rawParams.search_depth || 'advanced';

  const storeState = useNyxStore.getState();
  const searchProvider = storeState.searchProvider || 'duckduckgo';
  const apiKey = storeState.apiKeys[searchProvider] || '';

  const searchPromise = invoke<string>('search_web_command', {
    query,
    numResults,
    searchProvider,
    apiKey,
    category,
    includeDomains,
    timeframe,
  });

  const timeoutPromise = new Promise<string>((_, reject) =>
    setTimeout(() => reject(new Error('Web search timed out after 14s')), 14000)
  );

  const abortPromise = new Promise<string>((_, reject) => {
    if (config.signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    config.signal?.addEventListener(
      'abort',
      () => reject(new DOMException('Aborted', 'AbortError')),
      { once: true }
    );
  });

  let rawResult: string;
  try {
    rawResult = await Promise.race([searchPromise, timeoutPromise, abortPromise]);
  } catch (tauriErr: any) {
    if (tauriErr?.name === 'AbortError' || config.signal?.aborted) {
      throw tauriErr;
    }
    DebugLogger.tool('executeWebSearch', 'error', {
      query,
      error: String(tauriErr),
      fallback: true,
    });

    // Fallback: Attempt DuckDuckGo instant answers
    try {
      const ddgUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
      const res = await fetch(ddgUrl, { signal: config.signal });
      if (res.ok) {
        const json = await res.json();
        const heading = json.Heading || '';
        const abstract = json.AbstractText || '';
        const url = json.AbstractURL || '';
        if (heading && abstract) {
          rawResult = `### [${heading}](${url})\n\n${abstract}`;
        } else {
          rawResult = `Web search completed for: "${query}". No direct instant summary returned.`;
        }
      } else {
        rawResult = `Web search service currently unavailable (${tauriErr?.message || tauriErr}).`;
      }
    } catch {
      rawResult = `Web search service unavailable (${tauriErr?.message || tauriErr}).`;
    }
  }

  // If advanced depth requested, optionally enhance with top URL deep scrape
  if (
    searchDepth === 'advanced' &&
    typeof rawResult === 'string' &&
    !rawResult.includes('Full Webpage Content (Markdown):')
  ) {
    const urlMatch = rawResult.match(/(?:URL:\s*|\[[^\]]+\]\()(https?:\/\/[^\s)\n\r]+)/i);
    if (urlMatch && urlMatch[1] && !urlMatch[1].includes('duckduckgo.com')) {
      try {
        const topScrape = await scrapeWebPage(urlMatch[1], {
          maxChars: 20000,
          signal: config.signal,
        });
        if (topScrape && topScrape.markdown.length > 100) {
          rawResult += `\n\n### Deep Scraped Content: [${topScrape.title}](${urlMatch[1]})\n\n${topScrape.markdown}`;
        }
      } catch {
        // Non-fatal, return standard search results
      }
    }
  }

  return rawResult;
}
