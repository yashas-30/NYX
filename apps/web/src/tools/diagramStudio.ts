/**
 * @file apps/web/src/tools/diagramStudio.ts
 * @description Diagram Studio Tool & Engine for NYX.
 *              Eliminates the anti-pattern of embedding giant SVGs in JSON parameters,
 *              supports streaming via markdown code fences, provides an editorial
 *              Mermaid layout engine fallback, and handles interactive canvas exports.
 */

import {
  cleanAndExtractSvg,
  sanitizeDiagramSvg,
  validateDiagramContract,
  compileEditorialDiagram,
  escXml,
  DIAGRAM_TOKENS_DARK,
  DIAGRAM_TOKENS_LIGHT,
  DIAGRAM_TOKENS_TERMINAL,
  DIAGRAM_SIZE_PRESETS,
  DiagramTheme,
  DiagramSizePreset,
} from '@src/features/diagrams';
import { toast } from '@src/shared/components/ui/sonner';

export { validateDiagramContract, compileEditorialDiagram };

// ============================================================================
// TYPES
// ============================================================================

export interface DiagramStudioParams {
  title: string;
  prompt?: string;
  svg?: string;
  mermaid?: string;
  type?: string;
  theme?: 'light' | 'dark' | 'terminal';
  size?:
    | 'doc-inline'
    | 'doc-wide'
    | 'slide-16x9'
    | 'slide-4x3'
    | 'social-og'
    | 'social-square'
    | 'print-a4-landscape'
    | 'print-letter-landscape'
    | 'fit';
  detail?: 'faithful' | 'balanced' | 'simplified';
  audience?: 'engineer' | 'mixed' | 'executive';
  web_research?: string;
  sources?: string[];
  search_query?: string;
}

export interface DiagramExecutionResult {
  status: 'success' | 'error';
  error?: string;
  message?: string;
  title: string;
  prompt: string;
  type: string;
  theme: string;
  size: string;
  detail: string;
  audience: string;
  diagram: string;
  svg: string;
  content: string;
  webResearch?: string;
  sources?: string[];
}

// ============================================================================
// STREAM & CODE-FENCE EXTRACTION
// ============================================================================

/**
 * Extracts diagram code from streamed LLM text, supporting ```diagram-design,
 * ```svg, ```mermaid, or direct <svg>...</svg> blocks.
 */
export function extractDiagramFromMarkdown(text: string): {
  type: 'svg' | 'mermaid';
  code: string;
  title?: string;
} | null {
  if (!text || typeof text !== 'string') return null;

  // 1. Check for ```diagram-design code block (complete or streaming)
  const ddMatch = text.match(/```(?:diagram-design|diagram_design)[^\n]*\r?\n([\s\S]*?)(?:```|$)/i);
  if (ddMatch && ddMatch[1].trim()) {
    const raw = ddMatch[1].trim();
    if (/<svg\b/i.test(raw)) {
      return { type: 'svg', code: cleanAndExtractSvg(raw) || raw };
    }
    return { type: 'mermaid', code: raw };
  }

  // 2. Check for ```svg code block (complete or streaming)
  const svgMatch = text.match(/```svg[^\n]*\r?\n([\s\S]*?)(?:```|$)/i);
  if (svgMatch && svgMatch[1].trim()) {
    return { type: 'svg', code: cleanAndExtractSvg(svgMatch[1]) || svgMatch[1].trim() };
  }

  // 3. Check for ```mermaid code block (complete or streaming)
  const mermaidMatch = text.match(/```mermaid[^\n]*\r?\n([\s\S]*?)(?:```|$)/i);
  if (mermaidMatch && mermaidMatch[1].trim()) {
    return { type: 'mermaid', code: mermaidMatch[1].trim() };
  }

  // 4. Check for inline raw <svg>...</svg>
  if (/<svg\b[\s\S]*?<\/svg>/i.test(text)) {
    const extracted = cleanAndExtractSvg(text);
    if (extracted) return { type: 'svg', code: extracted };
  }

  // 5. Check for unfenced Mermaid syntax (e.g. flowchart LR, graph TD, sequenceDiagram)
  if (/^\s*(?:flowchart|graph|sequenceDiagram|classDiagram|erDiagram|stateDiagram)\b/m.test(text)) {
    return { type: 'mermaid', code: text.trim() };
  }

  return null;
}

// ============================================================================
// MERMAID LAYOUT ENGINE FALLBACK (Editorial SVG Synthesis)
// ============================================================================

interface ParsedMermaidNode {
  id: string;
  label: string;
  shape: 'box' | 'rounded' | 'database' | 'circle';
  tag?: string;
  sublabel?: string;
}

interface ParsedMermaidLink {
  from: string;
  to: string;
  label?: string;
  dashed?: boolean;
}

/**
 * Infers semantic role, type tag, and technical sublabel from node metadata.
 */
export function inferNodeRole(node: { id: string; label: string; shape: string }): {
  tag: string;
  sublabel: string;
  isFocal: boolean;
  isStore: boolean;
  isClient: boolean;
} {
  const combined = `${node.id} ${node.label}`.toLowerCase();

  if (
    node.shape === 'database' ||
    /\b(?:db|database|sql|postgres|mysql|redis|cache|mongo|dynamo|s3|storage|store)\b/i.test(
      combined
    )
  ) {
    return {
      tag: 'STORE',
      sublabel: combined.includes('redis')
        ? 'in-memory :6379'
        : combined.includes('sql') || combined.includes('postgres')
          ? 'relational :5432'
          : 'persistence :state',
      isFocal: false,
      isStore: true,
      isClient: false,
    };
  }
  if (/\b(?:client|user|browser|mobile|ios|android|customer|frontend|app|ui)\b/i.test(combined)) {
    return {
      tag: 'CLIENT',
      sublabel: 'https :443',
      isFocal: false,
      isStore: false,
      isClient: true,
    };
  }
  if (/\b(?:gateway|proxy|ingress|router|load[- ]balancer|alb|kong|nginx|api)\b/i.test(combined)) {
    return {
      tag: 'GATEWAY',
      sublabel: 'reverse-proxy :443',
      isFocal: false,
      isStore: false,
      isClient: false,
    };
  }
  if (/\b(?:queue|kafka|rabbit|sqs|event|pubsub|stream)\b/i.test(combined)) {
    return {
      tag: 'QUEUE',
      sublabel: 'event-stream :9092',
      isFocal: false,
      isStore: true,
      isClient: false,
    };
  }
  if (/\b(?:auth|security|jwt|oauth|iam|vault|guard)\b/i.test(combined)) {
    return {
      tag: 'AUTH',
      sublabel: 'token:verify :8443',
      isFocal: true,
      isStore: false,
      isClient: false,
    };
  }
  if (/\b(?:core|engine|manager|orchestrator|processor|analytics|hub)\b/i.test(combined)) {
    return {
      tag: 'CORE',
      sublabel: 'gRPC :50051',
      isFocal: true,
      isStore: false,
      isClient: false,
    };
  }

  if (/\b(?:service|worker|microservice|backend|server|daemon)\b/i.test(combined)) {
    return {
      tag: 'SERVICE',
      sublabel: 'internal :rpc',
      isFocal: false,
      isStore: false,
      isClient: false,
    };
  }
  if (/\b(?:step|task|phase|action|stage)\b/i.test(combined)) {
    return {
      tag: 'STEP',
      sublabel: 'pipeline',
      isFocal: false,
      isStore: false,
      isClient: false,
    };
  }

  return {
    tag: 'NODE',
    sublabel: 'active',
    isFocal: false,
    isStore: false,
    isClient: false,
  };
}

function parseMermaidNodeToken(token: string): ParsedMermaidNode | null {
  const trimmed = token.trim();
  if (!trimmed) return null;

  // Cylinder / Database: ID[(Label)]
  const dbMatch = trimmed.match(/^([a-zA-Z0-9_.\s-]+)\[\((.*?)\)\]$/);
  if (dbMatch) {
    const id = dbMatch[1].trim();
    const label = dbMatch[2].replace(/^["']|["']$/g, '').trim() || id;
    return { id, label, shape: 'database' };
  }

  // Stadium: ID([Label])
  const stadiumMatch = trimmed.match(/^([a-zA-Z0-9_.\s-]+)\(\[(.*?)\]\)$/);
  if (stadiumMatch) {
    const id = stadiumMatch[1].trim();
    const label = stadiumMatch[2].replace(/^["']|["']$/g, '').trim() || id;
    return { id, label, shape: 'rounded' };
  }

  // Rounded: ID(Label)
  const roundMatch = trimmed.match(/^([a-zA-Z0-9_.\s-]+)\((.*?)\)$/);
  if (roundMatch) {
    const id = roundMatch[1].trim();
    const label = roundMatch[2].replace(/^["']|["']$/g, '').trim() || id;
    return { id, label, shape: 'rounded' };
  }

  // Box: ID[Label] or Rhombus: ID{Label}
  const boxMatch = trimmed.match(/^([a-zA-Z0-9_.\s-]+)(?:\[(.*?)\]|\{(.*?)\})$/);
  if (boxMatch) {
    const id = boxMatch[1].trim();
    const rawLabel = boxMatch[2] ?? boxMatch[3] ?? '';
    const label = rawLabel.replace(/^["']|["']$/g, '').trim() || id;
    return { id, label, shape: 'box' };
  }

  // Plain identifier: A or "PlayStation 2"
  const cleanId = trimmed.replace(/^["']|["']$/g, '').trim();
  return { id: cleanId, label: cleanId, shape: 'box' };
}

/**
 * Parses basic Mermaid flowchart/graph syntax and compiles it into an
 * editorial SVG adhering strictly to the True Black 4px grid system and
 * diagram-design specifications (orthogonal r=8 elbows, 4-layer node pattern,
 * type tags, sublabels, and bottom legend strip).
 */
export function compileMermaidToEditorialSvg(
  mermaidCode: string,
  options: { title?: string; theme?: 'light' | 'dark' | 'terminal'; type?: string } = {}
): string {
  const theme = options.theme || 'dark';
  const rawTokens =
    theme === 'light'
      ? DIAGRAM_TOKENS_LIGHT
      : theme === 'terminal'
        ? DIAGRAM_TOKENS_TERMINAL
        : DIAGRAM_TOKENS_DARK;

  const bg = 'page' in rawTokens ? rawTokens.page : rawTokens.paper;
  const surface = 'paper2' in rawTokens ? rawTokens.paper2 : (rawTokens as any).paper;
  const border = 'ruleSolid' in rawTokens ? rawTokens.ruleSolid : (rawTokens as any).border;
  const text = rawTokens.ink;
  const subtle = rawTokens.muted;
  const accent = rawTokens.accent;
  const accentTint = rawTokens.accentTint;

  const lines = mermaidCode
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('%%'));

  const nodesMap = new Map<string, ParsedMermaidNode>();
  const links: ParsedMermaidLink[] = [];

  const isTD = lines.some((l) => /flowchart\s+TD|flowchart\s+TB|graph\s+TD|graph\s+TB/i.test(l));
  const linkPattern = /\s*(?:(-->|---|==>|-\.->)\s*(?:\|([^|]*)\|)?|--\s*([^-\n]+?)\s*-->)\s*/g;

  for (const line of lines) {
    if (/^(flowchart|graph|sequenceDiagram|classDiagram|stateDiagram|subgraph|end\b)/i.test(line)) {
      continue;
    }

    linkPattern.lastIndex = 0;
    let lastIndex = 0;
    const segments: { rawNode: string; linkLabel?: string; dashed?: boolean }[] = [];
    let match: RegExpExecArray | null;

    while ((match = linkPattern.exec(line)) !== null) {
      const rawNode = line.slice(lastIndex, match.index).trim();
      const arrow = match[1] || '-->';
      const label = (match[2] !== undefined ? match[2] : match[3])?.trim();
      const dashed = arrow.includes('.');

      if (rawNode) {
        segments.push({
          rawNode,
          linkLabel: label || undefined,
          dashed,
        });
      }
      lastIndex = linkPattern.lastIndex;
    }

    if (segments.length > 0) {
      const lastNodeRaw = line.slice(lastIndex).trim();
      const parsedLast = lastNodeRaw ? parseMermaidNodeToken(lastNodeRaw) : null;
      if (parsedLast && !nodesMap.has(parsedLast.id)) {
        nodesMap.set(parsedLast.id, parsedLast);
      }

      for (let i = 0; i < segments.length; i++) {
        const currentParsed = parseMermaidNodeToken(segments[i].rawNode);
        const nextParsed =
          i === segments.length - 1 ? parsedLast : parseMermaidNodeToken(segments[i + 1].rawNode);

        if (currentParsed && nextParsed) {
          if (!nodesMap.has(currentParsed.id)) {
            nodesMap.set(currentParsed.id, currentParsed);
          }
          if (!nodesMap.has(nextParsed.id)) {
            nodesMap.set(nextParsed.id, nextParsed);
          }

          links.push({
            from: currentParsed.id,
            to: nextParsed.id,
            label: segments[i].linkLabel,
            dashed: segments[i].dashed,
          });
        }
      }
      continue;
    }

    // Match standalone nodes: A[Label]
    const singleNodeMatch = parseMermaidNodeToken(line);
    if (singleNodeMatch && singleNodeMatch.id) {
      if (!nodesMap.has(singleNodeMatch.id)) {
        nodesMap.set(singleNodeMatch.id, singleNodeMatch);
      }
    }
  }

  const nodes = Array.from(nodesMap.values());
  if (nodes.length === 0) {
    nodes.push({ id: 'N1', label: options.title || 'Architecture Overview', shape: 'rounded' });
  }

  // Multi-tier topological ranking:
  // Calculate in-degree for each node to determine architectural layers
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();
  nodes.forEach((n) => {
    inDegree.set(n.id, 0);
    adjacency.set(n.id, []);
  });
  links.forEach((l) => {
    if (inDegree.has(l.to)) {
      inDegree.set(l.to, (inDegree.get(l.to) || 0) + 1);
    }
    if (adjacency.has(l.from)) {
      adjacency.get(l.from)!.push(l.to);
    }
  });

  // Assign ranks (tiers)
  const nodeRank = new Map<string, number>();
  const visited = new Set<string>();

  // Tier 0: roots (in-degree 0) or first node if cycle
  const queue: { id: string; rank: number }[] = [];
  nodes.forEach((n) => {
    if ((inDegree.get(n.id) || 0) === 0) {
      queue.push({ id: n.id, rank: 0 });
      nodeRank.set(n.id, 0);
      visited.add(n.id);
    }
  });

  if (queue.length === 0 && nodes.length > 0) {
    queue.push({ id: nodes[0].id, rank: 0 });
    nodeRank.set(nodes[0].id, 0);
    visited.add(nodes[0].id);
  }

  while (queue.length > 0) {
    const { id, rank } = queue.shift()!;
    const neighbors = adjacency.get(id) || [];
    for (const neighbor of neighbors) {
      const currentRank = nodeRank.get(neighbor) ?? -1;
      const nextRank = rank + 1;
      if (nextRank > currentRank) {
        nodeRank.set(neighbor, nextRank);
        if (!visited.has(neighbor) || nextRank < 6) {
          visited.add(neighbor);
          queue.push({ id: neighbor, rank: nextRank });
        }
      }
    }
  }

  // Ensure any unvisited nodes get assigned an incremental rank
  nodes.forEach((n, idx) => {
    if (!nodeRank.has(n.id)) {
      nodeRank.set(n.id, idx % 3);
    }
  });

  // Group nodes by rank
  const rankGroups = new Map<number, ParsedMermaidNode[]>();
  nodes.forEach((n) => {
    const r = nodeRank.get(n.id) || 0;
    if (!rankGroups.has(r)) rankGroups.set(r, []);
    rankGroups.get(r)!.push(n);
  });

  const sortedRanks = Array.from(rankGroups.keys()).sort((a, b) => a - b);

  // Layout calculations on a strict 4px grid
  const NODE_W = 184; // divisible by 4
  const NODE_H = 64; // divisible by 4
  const GAP_X = isTD ? 56 : 88;
  const GAP_Y = isTD ? 80 : 48;
  const START_X = 48;
  const START_Y = 104;

  const positions = new Map<string, { x: number; y: number }>();

  if (isTD) {
    // Top-down layout: ranks progress vertically (y), siblings span horizontally (x)
    sortedRanks.forEach((r, rIdx) => {
      const group = rankGroups.get(r)!;
      const totalWidth = group.length * NODE_W + (group.length - 1) * GAP_X;
      const startXForRank = Math.max(START_X, START_X + (560 - totalWidth) / 2);
      group.forEach((node, idxInRank) => {
        const x = Math.round((startXForRank + idxInRank * (NODE_W + GAP_X)) / 4) * 4;
        const y = Math.round((START_Y + rIdx * (NODE_H + GAP_Y)) / 4) * 4;
        positions.set(node.id, { x, y });
      });
    });
  } else {
    // Left-to-right layout: ranks progress horizontally (x), siblings stack vertically (y)
    sortedRanks.forEach((r, rIdx) => {
      const group = rankGroups.get(r)!;
      const totalHeight = group.length * NODE_H + (group.length - 1) * GAP_Y;
      const startYForRank = Math.max(START_Y, START_Y + (240 - totalHeight) / 2);
      group.forEach((node, idxInRank) => {
        const x = Math.round((START_X + rIdx * (NODE_W + GAP_X)) / 4) * 4;
        const y = Math.round((startYForRank + idxInRank * (NODE_H + GAP_Y)) / 4) * 4;
        positions.set(node.id, { x, y });
      });
    });
  }

  const maxX = Math.max(...Array.from(positions.values()).map((p) => p.x + NODE_W), 720);
  const maxY = Math.max(...Array.from(positions.values()).map((p) => p.y + NODE_H), 360);

  const canvasWidth = Math.ceil((maxX + 48) / 4) * 4;
  const canvasHeight = Math.ceil((maxY + 80) / 4) * 4; // extra 80px for bottom legend strip

  // Build accessible SVG adhering to diagram-design contract
  const diagId = `nyx-diag-${Date.now().toString(36)}`;
  const titleText = options.title || 'Technical Architecture Specification';
  const descText = `Technical architecture diagram representing ${nodes.length} components and ${links.length} interactions adhering to the 4px grid system.`;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${canvasWidth} ${canvasHeight}" role="img" aria-labelledby="${diagId}-title ${diagId}-desc" style="background-color: ${bg};">\n`;
  svg += `  <title id="${diagId}-title">${escXml(titleText)}</title>\n`;
  svg += `  <desc id="${diagId}-desc">${escXml(descText)}</desc>\n`;
  svg += `  <defs>\n`;
  svg += `    <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">\n`;
  svg += `      <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="${accent}" />\n`;
  svg += `    </marker>\n`;
  svg += `    <marker id="arrow-accent" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">\n`;
  svg += `      <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="${accent}" />\n`;
  svg += `    </marker>\n`;
  svg += `    <marker id="arrow-link" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">\n`;
  svg += `      <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="${accent}" />\n`;
  svg += `    </marker>\n`;
  svg += `    <marker id="arrow-muted" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">\n`;
  svg += `      <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="${subtle}" />\n`;
  svg += `    </marker>\n`;
  svg += `    <marker id="arrow-open" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">\n`;
  svg += `      <path d="M 1 2 L 8 5 L 1 8" fill="none" stroke="${subtle}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />\n`;
  svg += `    </marker>\n`;
  svg += `  </defs>\n\n`;

  // Dynamic Header Section (Instrument Serif + Geist Mono eyebrow)
  const resolvedCategory = options.type
    ? options.type.toUpperCase()
    : /sequence/i.test(mermaidCode)
      ? 'SEQUENCE FLOW'
      : /state/i.test(mermaidCode)
        ? 'STATE MACHINE'
        : /class/i.test(mermaidCode)
          ? 'CLASS DIAGRAM'
          : 'ARCHITECTURE & FLOW';
  const eyebrow = `EDITORIAL DIAGRAM ENGINE · ${resolvedCategory}`;

  svg += `  <!-- Header -->\n`;
  svg += `  <text x="40" y="44" fill="${subtle}" font-family="Geist Mono, monospace" font-size="8" font-weight="500" letter-spacing="0.16em">${escXml(eyebrow)}</text>\n`;
  svg += `  <text x="40" y="72" fill="${text}" font-family="Instrument Serif, -apple-system, serif" font-size="28" font-weight="400" letter-spacing="-0.01em">${escXml(titleText)}</text>\n\n`;

  // Connectors: Drawn BEFORE boxes so lines cleanly stay in the background
  svg += `  <!-- Connectors -->\n`;
  for (const link of links) {
    const fromPos = positions.get(link.from);
    const toPos = positions.get(link.to);
    if (!fromPos || !toPos) continue;

    let startX: number, startY: number, endX: number, endY: number;
    let pathD = '';

    if (!isTD) {
      // LR layout: exit right edge, enter left edge
      startX = fromPos.x + NODE_W;
      startY = fromPos.y + NODE_H / 2;
      endX = toPos.x;
      endY = toPos.y + NODE_H / 2;

      const midX = Math.round((startX + endX) / 2);
      if (Math.abs(startY - endY) > 4) {
        // Rounded orthogonal elbow path with r=8
        const sign = endY > startY ? 1 : -1;
        pathD = `M ${startX} ${startY} H ${midX - 8} Q ${midX} ${startY} ${midX} ${startY + sign * 8} V ${endY - sign * 8} Q ${midX} ${endY} ${midX + 8} ${endY} H ${endX}`;
      } else {
        pathD = `M ${startX} ${startY} H ${endX}`;
      }
    } else {
      // TD layout: exit bottom edge, enter top edge
      startX = fromPos.x + NODE_W / 2;
      startY = fromPos.y + NODE_H;
      endX = toPos.x + NODE_W / 2;
      endY = toPos.y;

      const midY = Math.round((startY + endY) / 2);
      if (Math.abs(startX - endX) > 4) {
        const sign = endX > startX ? 1 : -1;
        pathD = `M ${startX} ${startY} V ${midY - 8} Q ${startX} ${midY} ${startX + sign * 8} ${midY} H ${endX - sign * 8} Q ${endX} ${midY} ${endX} ${midY + 8} V ${endY}`;
      } else {
        pathD = `M ${startX} ${startY} V ${endY}`;
      }
    }

    const strokeDash = link.dashed ? `stroke-dasharray="4 4"` : '';
    svg += `  <path d="${pathD}" stroke="${accent}" stroke-width="1.2" fill="none" marker-end="url(#arrow)" ${strokeDash} />\n`;

    // Connector label with opaque mask rect and 6-10px visible gap
    if (link.label) {
      const midX = Math.round((startX + endX) / 2);
      const midY = Math.round((startY + endY) / 2);
      const labelW = Math.max(link.label.length * 6 + 12, 32);
      svg += `  <rect x="${midX - labelW / 2}" y="${midY - 15}" width="${labelW}" height="12" rx="2" fill="${bg}" />\n`;
      svg += `  <text x="${midX}" y="${midY - 6}" fill="${subtle}" font-family="Geist Mono, monospace" font-size="8" text-anchor="middle" letter-spacing="0.04em">${escXml(link.label)}</text>\n`;
    }
  }

  // Nodes: Rendered using the 4-layer editorial pattern
  svg += `\n  <!-- Nodes -->\n`;
  let focalCount = 0;
  for (const node of nodes) {
    const pos = positions.get(node.id);
    if (!pos) continue;

    const role = inferNodeRole(node);
    let isFocal = role.isFocal;
    if (isFocal && focalCount >= 2) isFocal = false;
    if (isFocal) focalCount++;

    const nodeFill = isFocal
      ? accentTint
      : role.isStore
        ? theme === 'dark'
          ? 'rgba(245,245,245,0.05)'
          : 'rgba(45,49,66,0.05)'
        : surface;
    const nodeStroke = isFocal ? accent : role.isStore ? subtle : border;
    const rx = node.shape === 'rounded' ? '10' : node.shape === 'database' ? '4' : '6';

    svg += `  <g id="node-${node.id}">\n`;
    // 1. Opaque paper mask
    svg += `    <rect x="${pos.x}" y="${pos.y}" width="${NODE_W}" height="${NODE_H}" rx="${rx}" fill="${bg}" />\n`;
    // 2. Styled body box
    svg += `    <rect x="${pos.x}" y="${pos.y}" width="${NODE_W}" height="${NODE_H}" rx="${rx}" fill="${nodeFill}" stroke="${nodeStroke}" stroke-width="1" />\n`;
    // 3. Rectangular Type Tag Chip (top-left)
    svg += `    <rect x="${pos.x + 8}" y="${pos.y + 6}" width="34" height="12" rx="2" fill="transparent" stroke="${isFocal ? accent : subtle}" stroke-opacity="0.4" stroke-width="0.8" />\n`;
    svg += `    <text x="${pos.x + 25}" y="${pos.y + 15}" fill="${isFocal ? accent : subtle}" font-family="Geist Mono, monospace" font-size="7" font-weight="500" text-anchor="middle" letter-spacing="0.08em">${escXml(role.tag)}</text>\n`;
    // 4. Human-readable name (Geist sans 12px 600)
    svg += `    <text x="${pos.x + NODE_W / 2}" y="${pos.y + 36}" fill="${text}" font-family="Geist, -apple-system, sans-serif" font-size="12" font-weight="600" text-anchor="middle">${escXml(node.label)}</text>\n`;
    // 5. Technical sublabel (Geist Mono 8px)
    svg += `    <text x="${pos.x + NODE_W / 2}" y="${pos.y + 51}" fill="${subtle}" font-family="Geist Mono, monospace" font-size="8" text-anchor="middle">${escXml(role.sublabel)}</text>\n`;
    svg += `  </g>\n`;
  }

  // Bottom Legend Strip (SKILL.md Section 6)
  const legendY = canvasHeight - 32;
  svg += `\n  <!-- Bottom Legend Strip -->\n`;
  svg += `  <line x1="40" y1="${legendY - 16}" x2="${canvasWidth - 40}" y2="${legendY - 16}" stroke="${border}" stroke-width="0.8" />\n`;
  svg += `  <text x="40" y="${legendY}" fill="${subtle}" font-family="Geist Mono, monospace" font-size="8" letter-spacing="0.14em">LEGEND</text>\n`;

  // Swatches: Focal, Service, Store, Connector
  svg += `  <rect x="140" y="${legendY - 7}" width="8" height="8" rx="2" fill="${accentTint}" stroke="${accent}" stroke-width="1" />\n`;
  svg += `  <text x="156" y="${legendY}" fill="${subtle}" font-family="Geist Mono, monospace" font-size="8">Focal</text>\n`;

  svg += `  <rect x="220" y="${legendY - 7}" width="8" height="8" rx="2" fill="${surface}" stroke="${border}" stroke-width="1" />\n`;
  svg += `  <text x="236" y="${legendY}" fill="${subtle}" font-family="Geist Mono, monospace" font-size="8">Service</text>\n`;

  svg += `  <rect x="300" y="${legendY - 7}" width="8" height="8" rx="2" fill="rgba(245,245,245,0.05)" stroke="${subtle}" stroke-width="1" />\n`;
  svg += `  <text x="316" y="${legendY}" fill="${subtle}" font-family="Geist Mono, monospace" font-size="8">Store / Queue</text>\n`;

  svg += `  <line x1="400" y1="${legendY - 3}" x2="420" y2="${legendY - 3}" stroke="${accent}" stroke-width="1.2" marker-end="url(#arrow)" />\n`;
  svg += `  <text x="428" y="${legendY}" fill="${subtle}" font-family="Geist Mono, monospace" font-size="8">Flow / Call</text>\n`;

  svg += `</svg>`;
  return svg;
}

// ============================================================================
// CANVAS EXPORT UTILITIES
// ============================================================================

/**
 * Copies SVG code to clipboard with visual toast feedback.
 */
export async function copySvgToClipboard(svgCode: string): Promise<boolean> {
  try {
    const clean = sanitizeDiagramSvg(svgCode, false);
    await navigator.clipboard.writeText(clean);
    toast.success('SVG copied to clipboard');
    return true;
  } catch (e: any) {
    toast.error('Failed to copy SVG: ' + (e?.message || e));
    return false;
  }
}

/**
 * Downloads the diagram as a standalone .svg vector file.
 */
export function downloadSvgFile(svgCode: string, filename = 'nyx-diagram'): void {
  try {
    const clean = sanitizeDiagramSvg(svgCode, false);
    const blob = new Blob([clean], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename.toLowerCase().replace(/[^a-z0-9_-]/g, '-')}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success('Downloaded SVG file');
  } catch (e: any) {
    toast.error('Failed to download SVG: ' + (e?.message || e));
  }
}

/**
 * Exports the SVG to a high-resolution PNG using HTML5 canvas.
 */
export function exportSvgToPng(
  svgCode: string,
  filename = 'nyx-diagram',
  scale = 2
): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const clean = sanitizeDiagramSvg(svgCode, false);
      const img = new Image();
      const svgBlob = new Blob([clean], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);

      img.onload = () => {
        const width = (img.naturalWidth || 800) * scale;
        const height = (img.naturalHeight || 600) * scale;

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          toast.error('Canvas 2D context unavailable for PNG export');
          reject(new Error('Canvas context unavailable'));
          return;
        }

        // Detect background fill (e.g. light paper #f5f5f5, terminal #0a0a0a, or True Black #000000)
        let bgColor = '#000000';
        const bgStyleMatch = clean.match(/style=["'][^"']*background(?:-color)?:\s*([^;"']+)/i);
        const bgRectMatch = clean.match(
          /<rect\b[^>]*width=["']100%["'][^>]*height=["']100%["'][^>]*fill=["']([^"']+)["']/i
        );
        if (bgStyleMatch && !bgStyleMatch[1].startsWith('url')) {
          bgColor = bgStyleMatch[1].trim();
        } else if (bgRectMatch && !bgRectMatch[1].startsWith('url') && bgRectMatch[1] !== 'none') {
          bgColor = bgRectMatch[1].trim();
        }

        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        URL.revokeObjectURL(url);

        canvas.toBlob(
          (pngBlob) => {
            if (!pngBlob) {
              toast.error('Failed to generate PNG blob');
              reject(new Error('PNG blob creation failed'));
              return;
            }

            const pngUrl = URL.createObjectURL(pngBlob);
            const a = document.createElement('a');
            a.href = pngUrl;
            a.download = `${filename.toLowerCase().replace(/[^a-z0-9_-]/g, '-')}.png`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(pngUrl);
            toast.success('Downloaded PNG (2x HiDPI)');
            resolve();
          },
          'image/png',
          1.0
        );
      };

      img.onerror = (err) => {
        URL.revokeObjectURL(url);
        toast.error('Failed to rasterize SVG to PNG');
        reject(err);
      };

      img.src = url;
    } catch (err: any) {
      toast.error('Export PNG failed: ' + (err?.message || err));
      reject(err);
    }
  });
}

// ============================================================================
// TOOL DEFINITIONS
// ============================================================================

export const DIAGRAM_DESIGN_TOOL_DEF = {
  name: 'diagram_design',
  description:
    'Generate a publication-ready editorial SVG diagram. Provide `type` (diagram type) and `prompt` (the user request with all data, labels, and values). The tool generates the complete SVG — you do NOT write SVG markup. Supports 39 types: architecture, flowchart, sequence, state, er, timeline, swimlane, quadrant, radar, polar, loop, nested, tree, layers, venn, pyramid, bar, treemap, line, gantt, scatter, pie, donut, sankey, fishbone, wardley, kanban, journey, deployment, dependency, uml-class, story-map, db-schema, process, data-flow, medallion, dp-integration, dp-security-matrix, high-level.',
  parameters: {
    type: 'object' as const,
    properties: {
      title: {
        type: 'string' as const,
        description: 'Short descriptive title for the diagram (≤60 characters).',
      },
      prompt: {
        type: 'string' as const,
        description:
          'Full description of what to visualize — include all entities, labels, values, percentages, relationships, and any user-provided data. The tool parses this to generate the diagram.',
      },
      type: {
        type: 'string' as const,
        description:
          'Diagram visual type. Choose the best fit: "architecture" | "flowchart" | "sequence" | "state" | "er" | "timeline" | "swimlane" | "quadrant" | "radar" | "polar" | "loop" | "nested" | "tree" | "layers" | "venn" | "pyramid" | "bar" | "treemap" | "line" | "gantt" | "scatter" | "pie" | "donut" | "sankey" | "fishbone" | "wardley" | "kanban" | "journey" | "deployment" | "dependency" | "uml-class" | "story-map" | "db-schema" | "process" | "data-flow" | "medallion" | "high-level".',
      },
      theme: {
        type: 'string' as const,
        enum: ['light', 'dark', 'terminal'],
        description: 'Color theme. Default: "dark".',
      },
      size: {
        type: 'string' as const,
        enum: [
          'doc-inline',
          'doc-wide',
          'slide-16x9',
          'slide-4x3',
          'social-og',
          'social-square',
          'print-a4-landscape',
          'print-letter-landscape',
          'fit',
        ],
        description: 'Canvas size preset. Default: "doc-inline".',
      },
      detail: {
        type: 'string' as const,
        enum: ['faithful', 'balanced', 'simplified'],
        description: 'Complexity level. Default: "balanced".',
      },
      audience: {
        type: 'string' as const,
        enum: ['engineer', 'mixed', 'executive'],
        description: 'Target audience tone. Default: "mixed".',
      },
      svg: {
        type: 'string' as const,
        description:
          'Optional: if you have hand-crafted SVG markup to pass directly, include it here. Otherwise omit — the tool generates SVG from type+prompt.',
      },
      mermaid: {
        type: 'string' as const,
        description:
          'Mermaid flowchart/sequence/graph markup (e.g. `flowchart LR\\n  A[Client] --> B[API Gateway] --> C[(Database)]`) specifying the exact nodes and connections for this diagram.',
      },
      web_research: {
        type: 'string' as const,
        description: 'Optional: verified live facts grounding diagram nodes and labels.',
      },
      sources: {
        type: 'array' as const,
        items: { type: 'string' as const },
        description: 'Optional: source URLs grounding the diagram.',
      },
      search_query: {
        type: 'string' as const,
        description:
          'Optional: web search query to retrieve real-time domain facts before generating.',
      },
    },
    required: ['title'],
  },
};

// ============================================================================
// MODULAR COMPILERS DELEGATION
// All 39 visual types and 4 dials are compiled via @src/features/diagrams/compilers
// ============================================================================

// ============================================================================
// EXECUTOR — Routes by type to the correct generator
// ============================================================================

export async function executeDiagramDesign(
  params: Record<string, any>
): Promise<DiagramExecutionResult> {
  const hasInput = !!(
    params.title ||
    params.name ||
    params.prompt ||
    params.description ||
    params.svg ||
    params.svgCode ||
    params.svg_code ||
    params.code ||
    params.diagram ||
    params.mermaid
  );

  if (!hasInput) {
    const errorMsg =
      'Missing or incomplete diagram markup: please provide visual specification, prompt, or SVG/Mermaid content.';
    return {
      status: 'error',
      error: errorMsg,
      message: errorMsg,
      title: '',
      prompt: '',
      type: 'architecture',
      theme: 'dark',
      size: 'doc-inline',
      detail: 'balanced',
      audience: 'mixed',
      diagram: '',
      svg: '',
      content: '',
    };
  }

  const title = (params.title || params.name || 'Visual Diagram').slice(0, 80);
  const promptText = params.prompt || params.description || '';
  const webResearch = (params.web_research || params.webResearch || params.research || '').trim();
  const sources = Array.isArray(params.sources)
    ? params.sources
    : typeof params.sources === 'string'
      ? [params.sources]
      : [];
  const theme: 'light' | 'dark' | 'terminal' =
    params.theme === 'light' ? 'light' : params.theme === 'terminal' ? 'terminal' : 'dark';
  const reqType = ((params.type as string) || 'architecture').toLowerCase().trim();
  const fullText = `${title} ${promptText} ${webResearch}`.toLowerCase();
  const isExplicitChart = [
    'bar',
    'treemap',
    'pie',
    'donut',
    'line',
    'radar',
    'gantt',
    'sankey',
    'scatter',
  ].includes(reqType);
  const isQuantitativeIntent =
    /\b(sales|revenue|units|deliveries|volume|profit|earnings|market share|ranking|top \d+|comparison|benchmark|lifetime sales)\b/i.test(
      fullText
    );

  // If model passed actual SVG markup, use it directly
  let rawSvg = (
    params.svg ||
    params.svgCode ||
    params.svg_code ||
    params.code ||
    params.diagram ||
    (typeof params.prompt === 'string' && /\<svg\b/i.test(params.prompt) ? params.prompt : '') ||
    ''
  ).trim();

  // If input is quantitative (sales, rankings, comparisons), prioritize editorial chart generation
  // rather than forcing quantitative metrics into a system topology flowchart
  if ((isExplicitChart || isQuantitativeIntent) && (!rawSvg || !/<svg\b/i.test(rawSvg))) {
    const fullPrompt = [title, promptText, webResearch].filter(Boolean).join(' · ');
    rawSvg = compileEditorialDiagram({
      type: isExplicitChart ? reqType : 'bar',
      title,
      prompt: fullPrompt,
      theme,
      size: params.size,
      detail: params.detail,
      audience: params.audience,
    });
  }

  // If raw input contains a Mermaid or diagram-design fence, extract it
  if (!rawSvg || !/<svg\b/i.test(rawSvg)) {
    const extracted = extractDiagramFromMarkdown(rawSvg || promptText);
    if (extracted) {
      if (extracted.type === 'svg') {
        rawSvg = extracted.code;
      } else if (extracted.type === 'mermaid') {
        rawSvg = compileMermaidToEditorialSvg(extracted.code, { title, theme, type: reqType });
      }
    } else if (params.mermaid) {
      rawSvg = compileMermaidToEditorialSvg(params.mermaid, { title, theme, type: reqType });
    }
  }

  // If still no SVG, route to the modular editorial diagram compilers
  if (!rawSvg || !/<svg\b/i.test(rawSvg)) {
    const fullPrompt = [title, promptText, webResearch].filter(Boolean).join(' · ');
    rawSvg = compileEditorialDiagram({
      type: reqType,
      title,
      prompt: fullPrompt,
      theme,
      size: params.size,
      detail: params.detail,
      audience: params.audience,
    });
  }

  const cleanSvg = cleanAndExtractSvg(rawSvg) || rawSvg;

  if (!cleanSvg || !/<svg\b/i.test(cleanSvg)) {
    const errorMsg =
      'Diagram generation failed: could not produce valid SVG for the given type and prompt.';
    return {
      status: 'error',
      error: errorMsg,
      message: errorMsg,
      title,
      prompt: promptText,
      type: reqType,
      theme,
      size: params.size || 'doc-inline',
      detail: params.detail || 'balanced',
      audience: params.audience || 'mixed',
      diagram: '',
      svg: '',
      content: '',
      webResearch: webResearch || undefined,
      sources: sources.length > 0 ? sources : undefined,
    };
  }

  return {
    status: 'success',
    title,
    prompt: promptText,
    type: reqType,
    theme,
    size: params.size || 'doc-inline',
    detail: params.detail || 'balanced',
    audience: params.audience || 'mixed',
    diagram: cleanSvg,
    svg: cleanSvg,
    content: cleanSvg,
    webResearch: webResearch || undefined,
    sources: sources.length > 0 ? sources : undefined,
  };
}
