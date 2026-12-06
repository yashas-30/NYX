/**
 * @file apps/web/src/features/diagrams/validator.ts
 * @description Native TypeScript implementation of the diagram-design self_check contract.
 * Mirrors the upstream self_check.py specification for single-file safety,
 * accessible-SVG structure, and motion semantics.
 */

export interface DiagramValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  details: {
    hasSvg: boolean;
    hasViewBox: boolean;
    hasTitle: boolean;
    hasA11y: boolean;
    isMotion: boolean;
    unsafeTagsFound: string[];
    executableAttrsFound: string[];
  };
}

const FORBIDDEN_TAGS = ['base', 'embed', 'object', 'iframe'];
const EXECUTABLE_ATTR_REGEX = /\son[a-z]+\s*=/i;
const SRCDOC_ATTR_REGEX = /\ssrcdoc\s*=/i;

/**
 * Validates a diagram HTML or SVG string against the diagram-design contract.
 * Equivalent to running scripts/self_check.py.
 */
export function validateDiagramContract(content: string): DiagramValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const details = {
    hasSvg: false,
    hasViewBox: false,
    hasTitle: false,
    hasA11y: false,
    isMotion: false,
    unsafeTagsFound: [] as string[],
    executableAttrsFound: [] as string[],
  };

  if (!content || typeof content !== 'string' || !content.trim()) {
    return {
      valid: false,
      errors: ['Diagram content is empty or not a string.'],
      warnings: [],
      details,
    };
  }

  const str = content.trim();

  // 1. Check for SVG root or presence
  details.hasSvg = /<svg\b/i.test(str);
  if (!details.hasSvg) {
    errors.push('No <svg> element found in diagram markup.');
    return { valid: false, errors, warnings, details };
  }

  // 2. Single-File Safety: Forbidden tags
  for (const tag of FORBIDDEN_TAGS) {
    const tagRegex = new RegExp(`<${tag}\\b`, 'i');
    if (tagRegex.test(str)) {
      details.unsafeTagsFound.push(tag);
      errors.push(`Security violation: <${tag}> tag is forbidden in diagram files.`);
    }
  }

  // 3. Executable attributes (onclick, onload, onerror, etc.)
  if (EXECUTABLE_ATTR_REGEX.test(str)) {
    const match = str.match(/\s(on[a-z]+)\s*=/i);
    const attrName = match ? match[1] : 'executable attribute';
    details.executableAttrsFound.push(attrName);
    errors.push(`Security violation: Executable event handler '${attrName}' is not allowed.`);
  }

  if (SRCDOC_ATTR_REGEX.test(str)) {
    errors.push("Security violation: 'srcdoc' attribute is not allowed.");
  }

  // 4. Remote resources check (only google fonts allowed)
  const hrefMatches = str.matchAll(/(?:href|src|xlink:href)=["']([^"']+)["']/gi);
  for (const match of hrefMatches) {
    const val = match[1].trim();
    if (
      val.startsWith('#') ||
      val.startsWith('data:image/svg+xml') ||
      val.startsWith('data:font/')
    ) {
      continue;
    }
    if (/^https?:\/\//i.test(val)) {
      try {
        const parsed = new URL(val);
        if (
          parsed.hostname.toLowerCase() === 'fonts.googleapis.com' &&
          parsed.pathname === '/css2'
        ) {
          // Approved Google Fonts stylesheet
          continue;
        }
      } catch {
        // Invalid URL, will be flagged
      }
      errors.push(
        `Security violation: Remote reference '${val}' is not allowed. Only approved Google Fonts are permitted.`
      );
    }
  }

  // 5. Accessible-SVG Contract
  const svgOpenTagMatch = str.match(/<svg\b([^>]*)>/i);
  const svgAttrs = svgOpenTagMatch ? svgOpenTagMatch[1] : '';

  details.hasViewBox = /viewBox\s*=/i.test(svgAttrs);
  if (!details.hasViewBox) {
    warnings.push(
      'The <svg> element should specify a viewBox attribute for responsiveness (e.g. viewBox="0 0 1200 675").'
    );
  }

  const hasTitleTag = /<title\b[^>]*>[\s\S]*?<\/title>/i.test(str);
  const hasAriaLabel = /aria-label(?:ledby)?\s*=/i.test(svgAttrs);
  const hasRoleImg = /role=["']img["']/i.test(svgAttrs);

  details.hasTitle = hasTitleTag;
  details.hasA11y = hasTitleTag || hasAriaLabel || hasRoleImg;

  if (!details.hasA11y) {
    warnings.push(
      'Accessible SVG contract: Diagram should include a <title> element or aria-label/role="img" for screen reader support.'
    );
  }

  // 6. Motion Contract (if motion data attributes exist)
  if (/data-motion-root\b/i.test(str)) {
    details.isMotion = true;
    const modeMatch = str.match(/data-motion-mode=["']([^"']+)["']/i);
    const mode = modeMatch ? modeMatch[1] : '';
    const validModes = ['none', 'reveal', 'step', 'loop'];
    if (mode && !validModes.includes(mode)) {
      errors.push(`Invalid motion mode '${mode}'. Allowed modes: ${validModes.join(', ')}.`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    details,
  };
}
