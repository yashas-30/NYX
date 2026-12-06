/**
 * @file message-list/artifactUtils.ts
 * @description Utilities for artifact title extraction and code block replacement in markdown.
 */

export function extractArtifactTitle(code: string, language: string, userPrompt?: string): string {
  const lang = (language || '').toLowerCase().trim();

  // 1. Try extracting title from YAML frontmatter (Slidev / Markdown)
  if (code.startsWith('---')) {
    const fmMatch = /^---\r?\n[\s\S]*?\btitle:\s*["']?([^"'\r\n]+)["']?/i.exec(code);
    if (fmMatch && fmMatch[1]) {
      const t = fmMatch[1].trim();
      if (t.length >= 2 && t.length <= 60) {
        return t;
      }
    }
  }

  // 2. Try extracting explicit HTML/SVG <title> or <h1> (Diagram Design / HTML templates)
  if (
    ['html', 'htm', 'xhtml', 'svg', 'xml', 'diagram-design', 'diagram'].includes(lang) ||
    /<html\b|<svg\b/i.test(code)
  ) {
    const genericNames = [
      'document',
      'vite app',
      'react app',
      'untitled',
      'new tab',
      'home',
      'index',
      'my app',
      'web application',
      'diagram',
      '[diagram title]',
    ];

    const titleMatch = /<title[^>]*>([^<]+)<\/title>/i.exec(code);
    if (titleMatch && titleMatch[1]) {
      const cleanTitle = titleMatch[1]
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&#39;/g, "'")
        .replace(/&quot;/g, '"')
        .trim();
      if (
        cleanTitle.length >= 2 &&
        cleanTitle.length <= 60 &&
        !genericNames.includes(cleanTitle.toLowerCase())
      ) {
        return cleanTitle;
      }
    }

    // Check for <h1> (standard in Diagram Design templates: <h1>[Diagram Title]</h1>)
    const h1Match = /<h1[^>]*>([^<]+)<\/h1>/i.exec(code);
    if (h1Match && h1Match[1]) {
      const cleanH1 = h1Match[1]
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&#39;/g, "'")
        .replace(/&quot;/g, '"')
        .trim();
      if (
        cleanH1.length >= 2 &&
        cleanH1.length <= 60 &&
        !genericNames.includes(cleanH1.toLowerCase())
      ) {
        return cleanH1;
      }
    }
  }

  // 2. Try extracting from userPrompt
  if (userPrompt && typeof userPrompt === 'string') {
    let p = userPrompt.trim();
    p = p.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

    let candidate = '';

    // Check for "code/app/query for <target>"
    const forMatch =
      /(?:code|script|app(?:lication)?|query|program|component|implementation)\s+for\s+(?:an?|the)?\s*([^.,\n\r!?:;]+)/i.exec(
        p
      );
    if (forMatch && forMatch[1]) {
      candidate = forMatch[1].trim();
    } else {
      // Check for "create/write/build <target>"
      const directMatch =
        /(?:write|create|build|make|generate|code|design|implement|develop|give\s+me|show\s+me)\s+(?:an?|the|some)?\s*(?:simple|interactive|modern|responsive|minimalist|clean|full|complete)?\s*(?:html|css|js|javascript|typescript|ts|python|py|react|web\s+app(?:lication)?|page|script|program)?\s*([^.,\n\r!?:;]+)/i.exec(
          p
        );
      if (directMatch && directMatch[1]) {
        candidate = directMatch[1].trim();
      }
    }

    if (candidate) {
      // Strip trailing qualifiers like "in html", "using react", "with sound effects", "please"
      candidate = candidate
        .replace(/\s+(?:using|in|with|written\s+in)\s+.*$/i, '')
        .replace(/\s+please$/i, '')
        .trim();

      // Strip leading articles/fillers
      candidate = candidate.replace(/^(?:an?|the)\s+/i, '').trim();

      if (candidate.length >= 2 && candidate.length <= 40) {
        return candidate
          .split(/\s+/)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
          .join(' ');
      }
    }
  }

  // 3. Try first line code comment (e.g. // Calculator or # Snake Game)
  const firstLine = code.split('\n')[0]?.trim() || '';
  const commentMatch = /^(?:\/\/|#|\/\*)\s*([^*/\n\r]{2,35})(?:\*\/)?$/i.exec(firstLine);
  if (commentMatch && commentMatch[1]) {
    const cTitle = commentMatch[1].trim();
    if (
      cTitle.length >= 3 &&
      !/^(use\s+strict|pragma|import|from|require|eslint|ts-check)/i.test(cTitle)
    ) {
      return cTitle;
    }
  }

  // 4. Clean, intelligent fallback (domain-agnostic, never raw generic "Web Application")
  if (['html', 'htm', 'xhtml'].includes(lang)) return 'HTML Application';
  if (['jsx', 'tsx', 'react'].includes(lang)) return 'React Component';
  if (['python', 'py'].includes(lang)) return 'Python Script';
  if (['javascript', 'js', 'typescript', 'ts'].includes(lang)) return 'JavaScript Program';
  if (['diagram-design', 'diagram'].includes(lang)) return 'Diagram';
  if (lang === 'svg') return 'Vector Graphic';
  if (lang === 'sql') return 'Database Query';
  if (['bash', 'sh', 'shell', 'zsh'].includes(lang)) return 'Shell Script';
  return 'Code Block';
}

/**
 * Accurately replaces a code block within a markdown document.
 * Works across all languages, indentation levels, and fence styles.
 */
export function replaceCodeBlockInContent(
  fullContent: string,
  oldCode: string,
  newCode: string,
  lang?: string
): string {
  if (!fullContent) return newCode;
  const trimmedOld = oldCode.trim();

  // Pattern matching code block fences: ```[lang]\n[code]\n```
  const fenceRegex = /(^|\r?\n)```([a-zA-Z0-9_-]*)[ \t]*\r?\n([\s\S]*?)(?:\r?\n```|$)/g;

  let replaced = false;
  const replacedContent = fullContent.replace(
    fenceRegex,
    (match, prefix, fenceLang, blockContent) => {
      if (replaced) return match;
      const trimmedBlock = (blockContent || '').trim();
      if (
        trimmedBlock === trimmedOld ||
        (trimmedOld.length > 10 &&
          (trimmedBlock.includes(trimmedOld) || trimmedOld.includes(trimmedBlock)))
      ) {
        replaced = true;
        const cleanLang = lang !== undefined && lang !== '' ? lang : fenceLang || '';
        return `${prefix}\`\`\`${cleanLang}\n${newCode}\n\`\`\``;
      }
      return match;
    }
  );

  if (replaced) {
    return replacedContent;
  }

  // Fallback: If oldCode is present verbatim, replace it
  if (fullContent.includes(trimmedOld)) {
    return fullContent.replace(trimmedOld, newCode);
  }

  return fullContent;
}
