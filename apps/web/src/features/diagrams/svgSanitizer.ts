/**
 * @file apps/web/src/features/diagrams/svgSanitizer.ts
 * @description Robust SVG extraction, responsive dimension fitting, and secure DOMPurify sanitization
 * for technical and editorial diagrams.
 */

import DOMPurify from 'dompurify';

export const DIAGRAM_SANITIZE_CONFIG = {
  USE_PROFILES: { svg: true, svgFilters: true },
  ADD_TAGS: [
    'style',
    'defs',
    'marker',
    'pattern',
    'clipPath',
    'mask',
    'linearGradient',
    'radialGradient',
    'stop',
    'symbol',
    'use',
    'g',
    'path',
    'rect',
    'circle',
    'ellipse',
    'line',
    'polyline',
    'polygon',
    'text',
    'tspan',
    'title',
    'desc',
    'filter',
    'feDropShadow',
    'feTurbulence',
    'feDisplacementMap',
    'feGaussianBlur',
  ],
  ADD_ATTR: [
    'viewBox',
    'preserveAspectRatio',
    'markerWidth',
    'markerHeight',
    'refX',
    'refY',
    'orient',
    'marker-end',
    'marker-start',
    'marker-mid',
    'patternUnits',
    'maskUnits',
    'gradientUnits',
    'gradientTransform',
    'offset',
    'stop-color',
    'stop-opacity',
    'rx',
    'ry',
    'letter-spacing',
    'text-anchor',
    'stroke-dasharray',
    'stroke-dashoffset',
    'stroke-linecap',
    'stroke-linejoin',
    'stroke-width',
    'stroke-opacity',
    'fill-opacity',
    'font-family',
    'font-size',
    'font-weight',
    'role',
    'aria-labelledby',
    'aria-hidden',
    'opacity',
    'fill',
    'stroke',
    'd',
    'x',
    'y',
    'cx',
    'cy',
    'r',
    'x1',
    'y1',
    'x2',
    'y2',
    'width',
    'height',
    'xmlns',
    'xmlns:xlink',
    'transform',
    'id',
    'class',
    'points',
    'href',
    'xlink:href',
    'clip-path',
    'clip-rule',
    'fill-rule',
    'vector-effect',
    'mask',
    'type',
    'baseFrequency',
    'numOctaves',
    'result',
    'in',
    'in2',
    'scale',
    'xChannelSelector',
    'yChannelSelector',
  ],
};

/**
 * Cleanly extracts an SVG element from markdown code fences, HTML boilerplates, or raw text,
 * preserving embedded style rules, defs, and namespaces.
 */
export function cleanAndExtractSvg(rawInput: string): string {
  if (!rawInput || typeof rawInput !== 'string') return '';

  let text = rawInput.trim();

  // 1. Strip outer or contained markdown fences if present
  const fenceMatch = text.match(
    /```(?:diagram-design|diagram_design|diagram|svg|html|xml|json)?\s*\r?\n([\s\S]*?)(?:\r?\n```|```|$)/i
  );
  if (fenceMatch) {
    text = fenceMatch[1].trim();
  }

  // 1b. If the content is wrapped in JSON or contains JSON fields (e.g. {"svg": "<svg..."}), extract the SVG string
  if (text.startsWith('{') || text.includes('"svg"') || text.includes('"diagram"')) {
    try {
      const parsed = JSON.parse(text);
      const possibleSvg =
        parsed.svg ||
        parsed.svgCode ||
        parsed.svg_code ||
        parsed.diagram ||
        parsed.content ||
        parsed.code;
      if (typeof possibleSvg === 'string' && possibleSvg.trim()) {
        text = possibleSvg.trim();
      }
    } catch {
      const jsonSvgMatch = text.match(
        /"(?:svg|diagram|content|code|svgCode)":\s*"([\s\S]*?)"(?:\s*,\s*"|\s*})/
      );
      if (jsonSvgMatch) {
        try {
          const unescaped = JSON.parse(`"${jsonSvgMatch[1]}"`);
          if (unescaped && typeof unescaped === 'string') {
            text = unescaped.trim();
          }
        } catch {
          // keep text as is
        }
      }
    }
  }

  // 1c. Check if there is an embedded <style> block in HTML outside <svg>
  const styleMatch = rawInput.match(/<style\b[^>]*>([\s\S]*?)<\/style>/i);
  const embeddedCss = styleMatch ? styleMatch[1].trim() : '';

  // 2. Extract the complete <svg ...>...</svg> block if wrapped in HTML or prose
  const startIdx = text.search(/<svg\b/i);
  const lastEnd = text.toLowerCase().lastIndexOf('</svg>');
  if (startIdx !== -1 && lastEnd !== -1 && lastEnd > startIdx) {
    text = text.slice(startIdx, lastEnd + 6).trim();
  } else {
    // If only opening <svg ...> is present (e.g. streaming or truncated)
    const svgOpenMatch = text.match(/<svg\b[\s\S]*/i);
    if (svgOpenMatch) {
      text = svgOpenMatch[0].trim();
      if (!/<\/svg>\s*$/i.test(text)) {
        if (!/>\s*$/i.test(text)) {
          text += '>';
        }
        text += '</svg>';
      }
    } else {
      // No SVG element present
      return '';
    }
  }

  // 3. If external <style> was extracted from HTML and not already inside <svg>, inject it into <defs>
  if (embeddedCss && !text.includes(embeddedCss)) {
    if (/<defs>/i.test(text)) {
      text = text.replace(/<defs>/i, `<defs><style>${embeddedCss}</style>`);
    } else if (/<svg\b[^>]*>/i.test(text)) {
      text = text.replace(/(<svg\b[^>]*>)/i, `$1<defs><style>${embeddedCss}</style></defs>`);
    }
  }

  // 4. Ensure xmlns="http://www.w3.org/2000/svg" is present on root <svg>
  if (/<svg\b/i.test(text) && !/<svg\b[^>]*\bxmlns=/i.test(text)) {
    text = text.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  return text;
}

/**
 * Automatically fits and scales an SVG so it occupies 100% of its container
 * with a responsive viewBox and meet aspect ratio.
 */
export function fitSvgToResponseWidth(svgCode: string): string {
  const extracted = cleanAndExtractSvg(svgCode);
  if (!extracted) return '';

  let result = extracted;

  // 1. Extract original dimensions and viewBox before modifying attributes
  // Supports comma-separated or whitespace-separated viewBox coords
  const origWidthMatch = result.match(/<svg\b[^>]*\bwidth=["']([0-9.]+)(?:px)?["']/i);
  const origHeightMatch = result.match(/<svg\b[^>]*\bheight=["']([0-9.]+)(?:px)?["']/i);
  const vbMatch = result.match(
    /\bviewBox=["']\s*([0-9.-]+)[\s,]+([0-9.-]+)[\s,]+([0-9.-]+)[\s,]+([0-9.-]+)\s*["']/i
  );

  let minX = 0;
  let minY = 0;
  let vbWidth = 0;
  let vbHeight = 0;

  if (vbMatch) {
    minX = parseFloat(vbMatch[1]);
    minY = parseFloat(vbMatch[2]);
    vbWidth = parseFloat(vbMatch[3]);
    vbHeight = parseFloat(vbMatch[4]);
  } else if (origWidthMatch && origHeightMatch) {
    vbWidth = parseFloat(origWidthMatch[1]);
    vbHeight = parseFloat(origHeightMatch[1]);
  }

  // 2. Ensure root <svg> has viewBox, width="100%", height="auto", preserveAspectRatio
  result = result.replace(/<svg\b([^>]*)>/i, (_, attrs) => {
    let cleanAttrs = attrs
      .replace(/\bwidth=["'][^"']*["']/gi, '')
      .replace(/\bheight=["'][^"']*["']/gi, '')
      .trim();

    if (/\bviewBox=["']/i.test(cleanAttrs) && vbWidth > 0 && vbHeight > 0) {
      cleanAttrs = cleanAttrs.replace(
        /\bviewBox=["']\s*([0-9.-]+)[\s,]+([0-9.-]+)[\s,]+([0-9.-]+)[\s,]+([0-9.-]+)\s*["']/i,
        `viewBox="${minX} ${minY} ${vbWidth} ${vbHeight}"`
      );
    } else if (!/\bviewBox=["']/i.test(cleanAttrs) && vbWidth > 0 && vbHeight > 0) {
      cleanAttrs += ` viewBox="${minX} ${minY} ${vbWidth} ${vbHeight}"`;
    }

    if (!/\bpreserveAspectRatio=["']/i.test(cleanAttrs)) {
      cleanAttrs += ' preserveAspectRatio="xMidYMid meet"';
    }

    if (!/\bxmlns=["']/i.test(cleanAttrs)) {
      cleanAttrs += ' xmlns="http://www.w3.org/2000/svg"';
    }

    return `<svg ${cleanAttrs} width="100%" height="auto">`;
  });

  return result;
}

/**
 * Sanitizes diagram SVG for safe browser execution while retaining
 * editorial markers, defs, patterns, icons, filters, and styling.
 */
export function sanitizeDiagramSvg(svgCode: string, isExpanded = false): string {
  if (!svgCode?.trim()) return '';

  let fitted = fitSvgToResponseWidth(svgCode);
  if (!fitted || !/<svg\b/i.test(fitted)) return '';

  if (isExpanded) {
    // In expanded fullscreen mode, ensure SVG scales uniformly to screen bounds
    fitted = fitted.replace(/<svg\b([^>]*)>/i, (_, attrs) => {
      const clean = attrs
        .replace(/\bwidth=["'][^"']*["']/gi, '')
        .replace(/\bheight=["'][^"']*["']/gi, '')
        .replace(/\bpreserveAspectRatio=["'][^"']*["']/gi, '')
        .trim();
      return `<svg ${clean} width="100%" height="100%" preserveAspectRatio="xMidYMid meet">`;
    });
  }

  return String(DOMPurify.sanitize(fitted, DIAGRAM_SANITIZE_CONFIG as any));
}
