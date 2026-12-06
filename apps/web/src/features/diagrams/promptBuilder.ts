/**
 * @file apps/web/src/features/diagrams/promptBuilder.ts
 * @description Constructs high-fidelity editorial system prompt directives for Diagram Design
 * based on the diagram-design design system specification.
 */

import {
  DiagramAudience,
  DiagramDetailLevel,
  DiagramPromptOptions,
  DiagramSizePreset,
  DiagramTheme,
  DiagramType,
  DIAGRAM_SIZE_PRESETS,
  DIAGRAM_TOKENS_DARK,
  DIAGRAM_TOKENS_LIGHT,
  DIAGRAM_TOKENS_TERMINAL,
} from './types';

/**
 * Parses user prompt text to infer optimal diagram options (theme, size, type, detail, audience).
 */
export function parseDiagramOptions(prompt: string): DiagramPromptOptions {
  if (!prompt || typeof prompt !== 'string') {
    return { theme: 'dark', size: 'doc-inline', detail: 'balanced', audience: 'mixed' };
  }

  const p = prompt.toLowerCase();

  // 1. Theme Detection
  let theme: DiagramTheme = 'dark'; // NYX default is True Black / dark
  if (/\b(?:terminal|cli[- ]style|command[- ]line)\b/i.test(p)) {
    theme = 'terminal';
  } else if (/\b(?:light\s*mode|light\s*theme|white\s*mode|on\s*light|white\s*paper)\b/i.test(p)) {
    theme = 'light';
  } else if (/\b(?:dark\s*mode|dark\s*theme|dark)\b/i.test(p)) {
    theme = 'dark';
  }

  // 2. Size Preset Detection
  let size: DiagramSizePreset = 'doc-inline';
  if (/\b(?:slide|slides|presentation|keynote|powerpoint|deck|16:9|16x9)\b/i.test(p)) {
    size = 'slide-16x9';
  } else if (/\b(?:4:3|4x3)\b/i.test(p)) {
    size = 'slide-4x3';
  } else if (/\b(?:doc[- ]wide|full[- ]width|wide\s*canvas|wide)\b/i.test(p)) {
    size = 'doc-wide';
  } else if (/\b(?:social[- ]og|og\s*card|twitter\s*card|link\s*preview|open\s*graph)\b/i.test(p)) {
    size = 'social-og';
  } else if (/\b(?:social[- ]square|instagram|square\s*canvas|square)\b/i.test(p)) {
    size = 'social-square';
  } else if (/\b(?:print[- ]a4|a4\s*landscape|a4)\b/i.test(p)) {
    size = 'print-a4-landscape';
  } else if (/\b(?:print[- ]letter|letter\s*landscape)\b/i.test(p)) {
    size = 'print-letter-landscape';
  }

  // 3. Detail Level Detection
  let detail: DiagramDetailLevel = 'balanced';
  if (/\b(?:faithful|detailed|complete|comprehensive|full|in[- ]depth)\b/i.test(p)) {
    detail = 'faithful';
  } else if (/\b(?:simple|simplified|minimal|high[- ]level|overview|summary)\b/i.test(p)) {
    detail = 'simplified';
  }

  // 4. Audience Detection
  let audience: DiagramAudience = 'mixed';
  if (/\b(?:engineers?|developers?|programmers?|technical|devops|backend|sre)\b/i.test(p)) {
    audience = 'engineer';
  } else if (
    /\b(?:executives?|leadership|c-level|ceo|cto|cio|investors?|stakeholders?)\b/i.test(p)
  ) {
    audience = 'executive';
  }

  // 5. Visual Type Detection
  let type: DiagramType | undefined;
  if (/\b(?:sequence\s*diagram|sequence|request[- ]response\s*flow)\b/i.test(p)) {
    type = 'sequence';
  } else if (/\b(?:flow\s*chart|flowchart|decision\s*tree|decision\s*flow)\b/i.test(p)) {
    type = 'flowchart';
  } else if (/\b(?:db\s*schema|database\s*schema|sql\s*schema|tables\s*schema)\b/i.test(p)) {
    type = 'db-schema';
  } else if (/\b(?:er\s*diagram|entity\s*relationship|data\s*model|domain\s*model)\b/i.test(p)) {
    type = 'er';
  } else if (/\b(?:state\s*machine|state\s*diagram|fsm|lifecycle)\b/i.test(p)) {
    type = 'state';
  } else if (/\b(?:timeline|roadmap|chronology|milestone)\b/i.test(p)) {
    type = 'timeline';
  } else if (/\b(?:swimlane|cross[- ]functional)\b/i.test(p)) {
    type = 'swimlane';
  } else if (/\b(?:quadrant|2x2|matrix)\b/i.test(p)) {
    type = 'quadrant';
  } else if (/\b(?:radar|spider)\b/i.test(p)) {
    type = 'radar';
  } else if (/\b(?:polar)\b/i.test(p)) {
    type = 'polar';
  } else if (/\b(?:loop|flywheel)\b/i.test(p)) {
    type = 'loop';
  } else if (/\b(?:nested|containment)\b/i.test(p)) {
    type = 'nested';
  } else if (/\b(?:tree|hierarchy)\b/i.test(p)) {
    type = 'tree';
  } else if (/\b(?:org[- ]chart|organization\s*chart)\b/i.test(p)) {
    type = 'org-chart';
  } else if (/\b(?:layer\s*stack|layers|stack)\b/i.test(p)) {
    type = 'layers';
  } else if (/\b(?:venn)\b/i.test(p)) {
    type = 'venn';
  } else if (/\b(?:pyramid|funnel)\b/i.test(p)) {
    type = 'pyramid';
  } else if (/\b(?:pie\s*chart|piechart|donut\s*chart|donut|doughnut)\b/i.test(p)) {
    type = 'pie';
  } else if (
    /\b(?:bar\s*chart|bar\s*graph|sales|revenue|units|deliveries|volume|profit|earnings|market\s*share|ranking|top\s*\d+|comparison|benchmark)\b/i.test(
      p
    )
  ) {
    type = 'bar';
  } else if (/\b(?:treemap)\b/i.test(p)) {
    type = 'treemap';
  } else if (/\b(?:line\s*chart|line\s*graph|trend)\b/i.test(p)) {
    type = 'line';
  } else if (/\b(?:gantt)\b/i.test(p)) {
    type = 'gantt';
  } else if (/\b(?:scatter\s*plot|scatter)\b/i.test(p)) {
    type = 'scatter';
  } else if (/\b(?:medallion|data\s*lakehouse)\b/i.test(p)) {
    type = 'medallion';
  } else if (/\b(?:data\s*flow|dfd|pipeline)\b/i.test(p)) {
    type = 'data-flow';
  } else if (/\b(?:sankey)\b/i.test(p)) {
    type = 'sankey';
  } else if (/\b(?:fishbone|ishikawa|cause[- ]and[- ]effect)\b/i.test(p)) {
    type = 'fishbone';
  } else if (/\b(?:wardley)\b/i.test(p)) {
    type = 'wardley';
  } else if (/\b(?:kanban)\b/i.test(p)) {
    type = 'kanban';
  } else if (/\b(?:user\s*journey|customer\s*journey)\b/i.test(p)) {
    type = 'journey';
  } else if (/\b(?:deployment|infrastructure|k8s|kubernetes|cloud\s*topology)\b/i.test(p)) {
    type = 'deployment';
  } else if (/\b(?:dependency\s*graph|dependencies)\b/i.test(p)) {
    type = 'dependency';
  } else if (/\b(?:uml\s*class|class\s*diagram)\b/i.test(p)) {
    type = 'uml-class';
  } else if (/\b(?:story\s*map)\b/i.test(p)) {
    type = 'story-map';
  } else if (/\b(?:architecture|system\s*architecture|c4|microservice)\b/i.test(p)) {
    type = 'architecture';
  }

  return { type, theme, size, detail, audience };
}

/**
 * Builds the comprehensive editorial system prompt instructions for Diagram Design.
 */
export function buildDiagramSystemPrompt(options?: DiagramPromptOptions): string {
  const theme = options?.theme || 'dark';
  const sizePreset = options?.size || 'doc-inline';
  const detail = options?.detail || 'balanced';
  const type = options?.type;
  const sizeConfig = DIAGRAM_SIZE_PRESETS[sizePreset] || DIAGRAM_SIZE_PRESETS['doc-inline'];

  // 1. Theme-specific tokens
  let tokenSection = '';
  if (theme === 'terminal') {
    const t = DIAGRAM_TOKENS_TERMINAL;
    tokenSection = [
      '2. Terminal Color Palette (CLI Register):',
      `  - page background: ${t.page} (behind window)`,
      `  - paper: ${t.paper} (window body and node fills)`,
      `  - window titlebar: ${t.bar}`,
      `  - window border / hairlines: ${t.border}`,
      `  - ink: ${t.ink} (primary text / boundary strokes)`,
      `  - muted: ${t.muted} (secondary text, connector arrows)`,
      `  - soft: ${t.soft} (tertiary labels, inactive marks)`,
      `  - accent: ${t.accent} (the 1 focal station / active command)`,
      `  - accent-tint: ${t.accentTint}`,
    ].join('\n');
  } else if (theme === 'light') {
    const t = DIAGRAM_TOKENS_LIGHT;
    tokenSection = [
      '2. Semantic Color Palette & Node Treatments (Light Editorial):',
      `  - paper: ${t.paper} (canvas and node fills)`,
      `  - paper-2: ${t.paper2} (zoned container background)`,
      `  - ink: ${t.ink} (primary text and boundary strokes)`,
      `  - muted: ${t.muted} (secondary text, default arrows, sublabels)`,
      `  - soft: ${t.soft} (boundary labels, annotations)`,
      `  - rule: ${t.rule} (hairlines and separators)`,
      `  - accent: ${t.accent} (strictly 1–2 focal elements max)`,
      `  - accent-tint: ${t.accentTint} (fill for focal boxes)`,
      `  - link: ${t.link} (external API/HTTP arrows)`,
      '  - Node Treatments:',
      `    * Focal (1-2 max): fill="${t.accentTint}" stroke="${t.accent}" rx="6"`,
      `    * Backend / Service: fill="#ffffff" stroke="${t.ink}" rx="6"`,
      `    * Store / State: fill="rgba(45,49,66,0.05)" stroke="${t.muted}" rx="6"`,
      `    * External / Cloud: fill="rgba(45,49,66,0.03)" stroke="rgba(45,49,66,0.30)" rx="6"`,
      `    * Input / User: fill="rgba(79,93,117,0.10)" stroke="${t.soft}" rx="6"`,
      `    * Security Boundary: fill="rgba(235,108,54,0.05)" stroke="rgba(235,108,54,0.50)" stroke-dasharray="4,4" rx="8"`,
    ].join('\n');
  } else {
    // Default dark theme
    const t = DIAGRAM_TOKENS_DARK;
    tokenSection = [
      '2. Semantic Color Palette & Node Treatments (Dark Editorial):',
      `  - paper: ${t.paper} (canvas and node fills)`,
      `  - paper-2: ${t.paper2} (zoned container background)`,
      `  - ink: ${t.ink} (primary text and boundary strokes)`,
      `  - muted: ${t.muted} (secondary text, default arrows, sublabels)`,
      `  - soft: ${t.soft} (boundary labels, annotations)`,
      `  - rule: ${t.rule} (hairlines and separators)`,
      `  - accent: ${t.accent} (strictly 1–2 focal elements max)`,
      `  - accent-tint: ${t.accentTint} (fill for focal boxes)`,
      `  - link: ${t.link} (external API/HTTP arrows)`,
      '  - Node Treatments:',
      `    * Focal (1-2 max): fill="${t.accentTint}" stroke="${t.accent}" rx="6"`,
      `    * Backend / Service: fill="#1e2230" stroke="${t.ink}" rx="6"`,
      `    * Store / State: fill="rgba(245,245,245,0.05)" stroke="${t.muted}" rx="6"`,
      `    * External / Cloud: fill="rgba(245,245,245,0.03)" stroke="rgba(245,245,245,0.30)" rx="6"`,
      `    * Input / User: fill="rgba(191,192,192,0.10)" stroke="${t.soft}" rx="6"`,
      `    * Security Boundary: fill="rgba(240,138,89,0.08)" stroke="rgba(240,138,89,0.50)" stroke-dasharray="4,4" rx="8"`,
    ].join('\n');
  }

  // 2. Type Ramp based on Size Preset
  let typeRampSection = '';
  if (sizeConfig.typeRamp === 'presentation') {
    typeRampSection = [
      `4. Typography Hierarchy (Presentation Ramp for ${sizePreset}):`,
      '  - Title: Instrument Serif, 40px, font-weight="400".',
      '  - Node Names: Geist (sans), 16px, font-weight="600" for human-readable labels.',
      '  - Technical Sublabels: Geist Mono, 12px for ports, protocols, URLs.',
      '  - Arrow Labels: Geist Mono, 12px, centered above connector with opaque mask.',
      '  - Eyebrows & Tags: Geist Mono, 8px, uppercase, letter-spacing="0.18em".',
      `  - Box Dimensions: min height ${sizeConfig.minBoxHeight}px, min node gap ${sizeConfig.minGap}px.`,
    ].join('\n');
  } else if (sizeConfig.typeRamp === 'print') {
    typeRampSection = [
      `4. Typography Hierarchy (Print Ramp for ${sizePreset}):`,
      '  - Title: Instrument Serif, 32px, font-weight="400".',
      '  - Node Names: Geist (sans), 12px, font-weight="600".',
      '  - Technical Sublabels: Geist Mono, 9px.',
      '  - Arrow Labels: Geist Mono, 8px.',
      '  - Eyebrows & Tags: Geist Mono, 8px, uppercase.',
      `  - Box Dimensions: min height ${sizeConfig.minBoxHeight}px, min node gap ${sizeConfig.minGap}px.`,
    ].join('\n');
  } else {
    typeRampSection = [
      `4. Typography Hierarchy (Standard Ramp for ${sizePreset}):`,
      '  - Title: Instrument Serif, 28px, font-weight="400".',
      '  - Node Names: Geist (sans), 12px, font-weight="600" for human-readable labels (never monospace for names).',
      '  - Technical Sublabels: Geist Mono, 9px for ports, protocols, URLs, field types.',
      '  - Arrow Labels: Geist Mono, 8px, centered with opaque mask.',
      '  - Eyebrows & Tags: Geist Mono, 8px, uppercase, letter-spacing="0.12em".',
      `  - Box Dimensions: min height ${sizeConfig.minBoxHeight}px, min node gap ${sizeConfig.minGap}px.`,
    ].join('\n');
  }

  // 3. Complexity budget
  const maxNodes = detail === 'faithful' ? 24 : detail === 'simplified' ? 7 : 12;
  const zoningRule =
    detail === 'faithful'
      ? '  - Detail is FAITHFUL: up to 24 nodes allowed, BUT zoning is mandatory (group nodes into labeled zones with hairline borders).'
      : `  - Detail is ${detail.toUpperCase()}: limit diagram to ≤${maxNodes} nodes and ≤16 connectors. If more, group or remove redundant nodes.`;

  // 4. Type-specific layout guidance (derived from references/diagram-design/references/type-*.md)
  let typeSection = '';
  if (type === 'sequence') {
    typeSection = [
      '',
      '5. Specialized Grammar for SEQUENCE Diagrams:',
      '  - Actors: boxes arranged in a horizontal row at the top.',
      '  - Lifelines: dashed vertical lines (stroke-dasharray="4,4") descending from each actor to the bottom.',
      '  - Activation Bars: narrow rectangles (w=8, fill="muted", stroke-width="0.8") on lifelines showing active control intervals.',
      '  - Synchronous Calls: solid horizontal arrow (marker-end="url(#arrow)").',
      '  - Return Messages: dashed horizontal arrow with FILLED arrowhead (never solid stroke for returns).',
      '  - Asynchronous Messages: dashed horizontal arrow with OPEN arrowhead (<marker id="arrow-open"> with polyline fill="none").',
      '  - Combined Fragments: use bounded rectangular frames for alt / opt / loop with an uppercase operator tab at top-left.',
      '  - Max 5 lifelines and max 1-2 alt fragments.',
    ].join('\n');
  } else if (type === 'flowchart') {
    typeSection = [
      '',
      '5. Specialized Grammar for FLOWCHART Diagrams:',
      '  - Shapes carry type: Oval (rx=20) for Start/End, Rectangle (rx=6) for Action/Step, Diamond for Decisions (≤3 exits).',
      '  - Branch Merge Point: small filled dot (circle r=4) where divergent paths rejoin.',
      '  - Exits: always label branches (e.g. YES / NO) with opaque masked rects.',
      '  - Accent: reserve accent for the primary happy path or the single most critical decision.',
    ].join('\n');
  } else if (type === 'er') {
    typeSection = [
      '',
      '5. Specialized Grammar for ER / DATA MODEL Diagrams:',
      '  - Two-section entity boxes: Header with ENTITY tag + Entity Name in Geist; Body with fields in Geist Mono.',
      '  - Prefix PK fields with "#", FK fields with "→".',
      '  - Relationships: lines with cardinality labels ("1", "N", "0..1", "1..*") in Geist Mono 8px, placed 10–12px from box edges.',
      '  - Accent on the aggregate root / core domain entity only.',
    ].join('\n');
  } else if (type === 'db-schema') {
    typeSection = [
      '',
      '5. Specialized Grammar for DATABASE SCHEMA Diagrams:',
      '  - Physical tables: table header with name, columns with exact SQL types (INT, VARCHAR, TIMESTAMP, UUID).',
      '  - Constraint badges: PK chip (accent), FK chip (link-blue), UNIQUE/INDEX chips in mono.',
      '  - Connectors: anchor exactly column-to-column between foreign key and primary key.',
    ].join('\n');
  } else if (type === 'state') {
    typeSection = [
      '',
      '5. Specialized Grammar for STATE MACHINE Diagrams:',
      '  - Initial State: small filled black/ink circle (r=8).',
      '  - Final State: bullseye circle (inner filled r=6, outer ring r=10).',
      '  - States: rounded rectangles (rx=8) with state name and optional entry/exit actions.',
      '  - Transitions: directed arrows labeled with event [guard] / action.',
    ].join('\n');
  } else if (type === 'timeline') {
    typeSection = [
      '',
      '5. Specialized Grammar for TIMELINE Diagrams:',
      '  - Horizontal axis baseline with discrete time markers / ticks.',
      '  - Alternating milestone cards above and below the baseline to prevent collision.',
      '  - Category eyebrow chips in Geist Mono.',
    ].join('\n');
  } else if (type === 'medallion') {
    typeSection = [
      '',
      '5. Specialized Grammar for MEDALLION Architecture:',
      '  - Three sequential storage zones: Bronze (Raw / Ingestion), Silver (Cleaned / Conformed), Gold (Curated / Business-ready).',
      '  - Upstream data sources fanning into Bronze; downstream analytics / ML consumers reading from Gold.',
    ].join('\n');
  } else if (type === 'kanban') {
    typeSection = [
      '',
      '5. Specialized Grammar for KANBAN Diagrams:',
      '  - Columns: Backlog, Ready, In Progress (with WIP limit badge), Review, Done.',
      '  - Cards: varied card heights, task titles in Geist, priority dot, assignee badge in Geist Mono.',
    ].join('\n');
  } else if (type === 'architecture' || !type) {
    typeSection = [
      '',
      '5. Specialized Grammar for ARCHITECTURE Diagrams:',
      '  - Multi-Tier Organization: Group components into distinct vertical or horizontal tiers (e.g. Ingress/Client Tier -> API Gateway / Orchestration -> Microservices / Business Logic -> Persistence / Data Tier).',
      '  - Labeled Zone Boundaries: Use dashed/hairline boundary rects (rx="8", fill="rgba(245,245,245,0.02)" / fill="rgba(45,49,66,0.02)") for VPCs, Kubernetes clusters, or trust zones with an uppercase mono eyebrow chip at top-left.',
      '  - Zone Header Margin: Leave ≥16px between the bottom of the zone label and the top of the first enclosed node.',
      '  - Crossing Paths: Apply the arc bridge/hop primitive (<path d="... a 8,8 0 0,1 16,0 ..."/>) on the crossing line.',
      '  - 1–2 Coral Focal Elements: Highlight strictly the central gateway or core data pipeline node.',
    ].join('\n');
  } else if (type === 'data-flow') {
    typeSection = [
      '',
      '5. Specialized Grammar for DATA FLOW Diagrams:',
      '  - Swimlanes / Roles: 2–4 horizontal lanes (e.g. Sources, Ingestion Engine, Analytics Workers, Consumers).',
      '  - Sequential Columns: 3–5 ordered processing steps (e.g. Ingest, Normalize, Transform, Store, Expose).',
      '  - Typed Payload Chips: Annotate data packets with small mono chips (e.g. [JSON], [PARQUET], [SQL], [EVENT]).',
      '  - Trigger vs Data Streams: Solid arrows for data streams; dashed arrows for control/event triggers.',
    ].join('\n');
  } else if (type === 'process') {
    typeSection = [
      '',
      '5. Specialized Grammar for PROCESS Diagrams:',
      '  - Ordered Stage Framework: 3–6 distinct stages with sequential number chips (01, 02, 03...).',
      '  - Semantic Slots: Each stage contains consistent slots (e.g. Input, Governance/Policy, Transformation, Output).',
      '  - Explicit empty/skipped slots marked with a clean dash "—" instead of missing alignment.',
      '  - Stage handoffs use clean horizontal orthogonal connectors.',
    ].join('\n');
  } else if (type === 'pie') {
    typeSection = [
      '',
      '5. Specialized Grammar for PIE / DONUT CHARTS:',
      '  - SVG ARC PATHS are mandatory. Use <path d="M cx,cy L x1,y1 A r,r 0 large-arc-flag,1 x2,y2 Z" /> for each slice.',
      '  - Compute slice angles from data percentages: angle = (value / total) * 2π. Convert to SVG arc with cos/sin.',
      '  - SVG arc math: for a slice from angle startA to endA, radius r, center (cx, cy):',
      '    * x1 = cx + r*cos(startA), y1 = cy + r*sin(startA)',
      '    * x2 = cx + r*cos(endA), y2 = cy + r*sin(endA)',
      '    * large-arc-flag = 1 if (endA - startA) > π, else 0',
      '    * Path: M cx,cy L x1,y1 A r,r 0 <flag>,1 x2,y2 Z',
      '  - Donut variant: Use two concentric arcs (outer r and inner r*0.5) with a clip region instead of drawing to center.',
      '  - Palette: assign each slice a distinct editorial color from this set (hex): #f08a59, #3b82f6, #22c55e, #a855f7, #eab308, #64748b, #ec4899, #14b8a6.',
      '  - Focal slice (largest or most important): Use accent #f08a59, stroke-width="1.5", stroke accent. Others use palette colors at fill-opacity="0.9".',
      '  - Labels: for each slice, place percentage label (Geist Mono 10px) at the midpoint angle, r*0.7 from center. If slice < 8% do not place label inside — draw a short callout line and label externally.',
      '  - Legend strip at bottom: colored rect (12×12 rx=2) + label name (Geist 11px) + percentage value (Geist Mono 10px muted), spaced 160px apart.',
      '  - ViewBox: "0 0 640 480". Pie center: cx=280, cy=220, r=160. Legend area: y=420 to y=460.',
      '  - NEVER use Python, matplotlib, or any external library. Output complete SVG <path> elements only.',
    ].join('\n');
  } else if (type === 'bar') {
    typeSection = [
      '',
      '5. Specialized Grammar for BAR / COLUMN CHARTS:',
      '  - Plot Margins: left 80px (y-axis labels), bottom 60px (x-axis categories), top 40px, right 40px inside viewBox.',
      '  - 4–8 bars maximum. Bar width ≥50% of column pitch (pitch ~110px, bar ~72px).',
      '  - 4–6 faint horizontal gridlines across the plot width with right-aligned numeric tick labels at x=72.',
      '  - Never truncate the value axis (baseline must start at zero for honest comparison).',
      '  - Value labels centered above each bar in Geist Mono 8px. 1 focal bar in accent fill/stroke.',
      '  - Dumbbell Variant: For two-state comparisons (target vs actual, before vs after), horizontal rows with a connector line joining a hollow reference circle to a solid focal circle on a shared scale.',
    ].join('\n');
  } else if (type === 'line') {
    typeSection = [
      '',
      '5. Specialized Grammar for LINE CHARTS & SLOPEGRAPHS:',
      '  - Plot Margins: left 80px, bottom 60px, top 40px, right 40px inside viewBox.',
      '  - 4–12 points per series. Polyline with stroke-linejoin="round". Focal series stroke-width="1.8"; others "1.2".',
      '  - Vertex dots (r=4) on the focal series only to avoid visual clutter. 4–6 faint horizontal gridlines.',
      '  - Slopegraph Variant: Exactly two vertical axis rules (e.g. x=320 and x=680) comparing change between two states across 4–10 series. Both axes must share the exact same scale and unit.',
    ].join('\n');
  } else if (type === 'quadrant') {
    typeSection = [
      '',
      '5. Specialized Grammar for QUADRANT / 2x2 MATRIX Diagrams:',
      '  - Two perpendicular bisecting axes intersecting at canvas center with double-ended arrowheads.',
      '  - Axis Labels: Centered at extremities in Geist Mono 9px uppercase (e.g. LOW COMPLEXITY vs HIGH COMPLEXITY).',
      '  - 4 Named Scenario Quadrant Cards: Subtle card backgrounds with titles at the outer corners.',
      '  - Data items plotted as distinct points or cards within quadrants; 1 focal item in accent.',
    ].join('\n');
  } else if (type === 'loop') {
    typeSection = [
      '',
      '5. Specialized Grammar for LOOP / FLYWHEEL Diagrams:',
      '  - Reinforcing cycle where the final step feeds back into the first.',
      '  - Shared Central State Hub: Central node accumulating flywheel momentum/state.',
      '  - Circular or 4-corner orthogonal curved connectors (quarter-arc r=16 bends) forming a closed loop.',
    ].join('\n');
  } else if (type === 'layers') {
    typeSection = [
      '',
      '5. Specialized Grammar for LAYER STACK Diagrams:',
      '  - Stacked horizontal rectangular slabs arranged from foundational (bottom) to presentation/client (top).',
      '  - Distinct hairline separators between tiers with vertical bidirectional integration arrows.',
      '  - Internal sub-cards inside each layer showing specific modules or protocols.',
    ].join('\n');
  } else if (type === 'treemap') {
    typeSection = [
      '',
      '5. Specialized Grammar for TREEMAP Diagrams:',
      '  - 2D area partitioning where rectangle area is proportional to metric value.',
      '  - 4–8 cells arranged in a clean grid layout. Exact 4px borders between cells.',
      '  - 1 focal cell in accent-tint fill with accent border; others in subtle neutral wash.',
    ].join('\n');
  } else if (type === 'sankey') {
    typeSection = [
      '',
      '5. Specialized Grammar for SANKEY Diagrams:',
      '  - 3 sequential stages (e.g. Ingestion -> Allocation -> Consumption).',
      '  - Node columns at left, center, right. Connecting bands with smooth bezier ribbon paths (fill-opacity="0.25") whose height matches quantity.',
    ].join('\n');
  } else if (type === 'fishbone') {
    typeSection = [
      '',
      '5. Specialized Grammar for FISHBONE (ISHIKAWA) Diagrams:',
      '  - Central horizontal spine pointing rightward to the problem/effect box.',
      '  - 4–6 angled main category bones (e.g. Methods, Machines, People, Materials, Environment).',
      '  - Horizontal rib branches off each main bone listing specific root causes.',
    ].join('\n');
  } else if (type === 'wardley') {
    typeSection = [
      '',
      '5. Specialized Grammar for WARDLEY MAPS:',
      '  - Vertical Y-axis: Value Chain (High: Visible to User -> Low: Invisible Infrastructure).',
      '  - Horizontal X-axis: Evolution (Genesis -> Custom-Built -> Product/Rental -> Commodity/Utility).',
      '  - Component nodes placed at (evolution, value); movement vectors indicated by dashed arrows with open arrowheads.',
    ].join('\n');
  } else if (type === 'journey') {
    typeSection = [
      '',
      '5. Specialized Grammar for USER JOURNEY Diagrams:',
      '  - Horizontal chronological phase columns (Discovery, Onboarding, Core Usage, Retention).',
      '  - Rows: User Action, Touchpoint/Channel, Emotional Arc (polyline fluctuating high/low), Pain Points.',
    ].join('\n');
  } else if (type === 'deployment') {
    typeSection = [
      '',
      '5. Specialized Grammar for DEPLOYMENT & TOPOLOGY Diagrams:',
      '  - Physical or cloud host boundaries (AWS Region, VPC, Kubernetes Cluster, Worker Node).',
      '  - Pods, containers, replicas (indicated with [x3] badge), ingress controllers, and ports in Geist Mono.',
    ].join('\n');
  } else if (type === 'uml-class') {
    typeSection = [
      '',
      '5. Specialized Grammar for UML CLASS Diagrams:',
      '  - Three-compartment boxes: Class Name (Geist sans 12px 600) / Attributes / Methods (Geist Mono 9px).',
      '  - Inheritance arrows (triangle marker with fill="none"), composition (filled diamond), aggregation (hollow diamond).',
    ].join('\n');
  }

  return [
    '[Diagram Design System & Visual Architecture Guidelines]:',
    'You are an expert visual diagram designer implementing the Diagram Design editorial system.',
    'When generating diagrams, architecture maps, flowcharts, schemas, or technical visualizations:',
    '',
    '1. Visual Grammar & Core Philosophy:',
    '  - Target density: 4/10. Clean, editorial, technically precise without visual clutter.',
    '  - The highest-quality move is deletion: remove redundant lines, merge nodes that always travel together.',
    '  - Accent (Coral #eb6c36 light / #f08a59 dark / #ff5a36 terminal) is strictly EDITORIAL: max 1–2 focal elements per diagram. Never use accent on 4+ elements.',
    '  - 4px Grid Rule: ALL numerical values (viewBox width/height, coordinates x/y, width, height, gaps, padding, font sizes) must be strictly divisible by 4. Non-negotiable.',
    '  - Complexity Budget:',
    zoningRule,
    '  - No AI-Slop: NEVER generate a simplistic 2-box or 1-line diagram floating in vast empty space. Every diagram must feature authentic architectural depth: tiers/zones, component nodes with type tags, technical sublabels, and orthogonal elbow connectors. No cyan/purple glow, no drop shadows, no vertical text.',
    '',
    tokenSection,
    '',
    '3. Mandatory Structural Anatomy of an Editorial Diagram:',
    '  - Header Section: Eyebrow tag in Geist Mono (8px uppercase tracked 0.18em), Page Title in Instrument Serif (28px standard, 40px slide), optional subtitle.',
    '  - Tiers & Zone Containers: Group related components into structural zones (e.g. "INGRESS / CLIENTS", "CORE PLATFORM", "PERSISTENCE TIER"). Zones use rx="8", subtle wash fill (2-4%), hairline border, and a top-left mono uppercase label with an opaque background mask.',
    '  - 4-Layer Node Box Pattern:',
    '    1. Opaque paper mask: <rect x="X" y="Y" width="W" height="H" rx="6" fill="paper"/> (prevents arrows bleeding through).',
    '    2. Styled box: <rect x="X" y="Y" width="W" height="H" rx="6" fill="FILL" stroke="STROKE" stroke-width="1"/>.',
    '    3. Rectangular Type Tag Chip: <rect x="X+8" y="Y+6" width="28" height="12" rx="2" fill="transparent" stroke="STROKE@0.4" stroke-width="0.8"/> with text in Geist Mono 7-8px uppercase (e.g. "API", "SVC", "STORE", "QUEUE", "EXT", "CLIENT").',
    '    4. Human-Readable Node Name: In Geist sans 12px (or 16px for slides), font-weight 600.',
    '    5. Technical Sublabel: In Geist Mono 9px (or 12px for slides) for ports, protocols, or schemas (e.g. ":443 · HTTPS", "PostgreSQL · :5432", "gRPC / Protobuf").',
    '  - Bottom Legend Strip: A horizontal hairline separator <line> across the canvas at y = viewBox_height - 56, with "LEGEND" in Geist Mono 8px and item swatches spaced ~160px apart.',
    '',
    '4. Mandatory Connector Rules (The 6 Non-Negotiable Rules):',
    '  - Rule 1: Rounded right-angle (orthogonal) elbow connectors with r=8 are mandatory for all off-axis connections. NEVER use straight diagonal slants. Formula for right+down: "M x1,y1 H mid-8 Q mid,y1 mid,y1+8 V y2-8 Q mid,y2 mid+8,y2 H x2". Use straight <line> only when endpoints share identical x or y coordinates.',
    '  - Rule 2: Label-to-connector margin: 6–10px visible gap between label mask rect and arrow stroke. Place label centered above (or beside) the line with an opaque mask rect and minimum 6px gap so the connector remains traceable.',
    '  - Rule 3: No overlapping connectors. Two connectors must never share a stroke path. When orthogonal paths cross, apply the bridge/hop arc primitive on the less important line: <path d="... a 8,8 0 0,1 16,0 ..."/>.',
    '  - Rule 4: Shared edge attach points: When multiple connectors enter/exit a box edge, fan them out with distinct attach points (≥12px apart). Never connect multiple arrows to the exact same point on a box.',
    '  - Rule 5: Connectors must not pass behind non-endpoint boxes except when geometrically unavoidable (in which case the stroke must be dashed stroke-dasharray="4,3" and label placed at the visible end).',
    '  - Rule 6: Label mask must not overlap subsequent nodes painted after it. Position labels on open canvas segments.',
    '  - Always draw arrows BEFORE boxes so lines remain in the background behind nodes.',
    '',
    typeRampSection,
    typeSection,
    '',
    '6. Real-Time Web Research & Technical Grounding:',
    '  - Domain Precision & Zero-Hallucination: Never invent fictional system components, obsolete API methods, or deprecated cloud primitives from stale pre-training data.',
    '  - When visualising real-world systems, cloud architectures (AWS/GCP/Azure), open-source frameworks, database schemas, or company products, strictly ground the diagram in verified real-time technical specifications and live web research.',
    '  - If live web research context is supplied in the prompt, your nodes, connections, versions, and protocol labels MUST reflect those verified findings.',
    '  - If tool execution is active and you require up-to-date architecture facts, component versions, or domain specifics, invoke the `web_search` tool first before drafting the final diagram.',
    '  - When invoking `diagram_design`, pass `web_research` with the key facts and `sources` with the URLs grounding the visual structure.',
    '',
    '7. Accessible SVG Contract:',
    `  - Root <svg> must have: role="img", aria-labelledby="[prefix]-title [prefix]-desc", xmlns="http://www.w3.org/2000/svg", and responsive viewBox="${sizeConfig.viewBox}" (width="100%" height="auto" preserveAspectRatio="xMidYMid meet").`,
    '  - <title id="[prefix]-title"> and <desc id="[prefix]-desc"> must be the very first children inside <svg> before <defs>. IDs must be diagram-prefixed (never bare "title" or "desc").',
    '  - Always define marker defs (<marker id="arrow" ...>) before using marker-end="url(#arrow)".',
    '',
    '8. Delivery & Output Rules (Mandatory):',
    '  - PRIMARY DELIVERABLE: Call the `diagram_design` tool with `type`, `title`, `prompt`, and `mermaid` (or `svg`).',
    '  - Supply `mermaid` syntax (e.g. flowchart LR, sequenceDiagram, erDiagram) or detailed prompt arrow chains specifying the exact domain entities, services, databases, and relationships requested.',
    '  - Pass all relevant data in `prompt` — labels, values, percentages, entities, relationships.',
    "  - Do NOT call `diagram_design` with only a title and empty prompt. Include the user's full data/description and custom mermaid/flow graph.",
    '  - STRICTLY FORBIDDEN: Never output Python or matplotlib scripts. Call the `diagram_design` tool directly (or output within a ```diagram-design block if tool calling is unavailable). Never output a text description instead of calling the tool.',
    '  - Never output conversational meta-commentary, apologies, or tool announcements. Call the tool directly.',
  ]
    .filter(Boolean)
    .join('\n');
}
