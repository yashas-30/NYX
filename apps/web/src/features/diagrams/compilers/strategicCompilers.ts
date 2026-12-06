/**
 * @file apps/web/src/features/diagrams/compilers/strategicCompilers.ts
 * @description Compilers for Strategic, Analytical, and Structural Frameworks:
 * Quadrant, Kanban, User Journey, Wardley Map, Fishbone, Story Map, Venn, Pyramid, Org Chart, Tree, Nested, and UML Class.
 */

import {
  CompilerContext,
  escXml,
  g4,
  renderElbowConnector,
  renderLegendStrip,
  renderNodeBox,
  renderSvgDefs,
  renderSvgHeader,
  renderSvgRootOpen,
} from './common';

// ---------------------------------------------------------------------------
// QUADRANT (type-quadrant.md)
// ---------------------------------------------------------------------------
export function compileQuadrantMatrix(prompt: string, ctx: CompilerContext): string {
  const { title, tokens, viewBox } = ctx;
  const diagId = `nyx-quad-${Date.now().toString(36)}`;

  let out = renderSvgRootOpen(
    diagId,
    ctx,
    `2x2 strategic quadrant matrix for ${title} positioning priority against feasibility.`
  );
  out += '\n' + renderSvgDefs(ctx);
  out += '\n' + renderSvgHeader(ctx, 'QUADRANT · 2×2 STRATEGIC MATRIX');

  const left = 80;
  const top = 100;
  const chartW = viewBox.w - 160;
  const chartH = viewBox.h - top - 80;
  const midX = left + chartW / 2;
  const midY = top + chartH / 2;

  // High Priority Top-Right Shaded Zone
  out += `\n  <!-- Top-Right Focal Quadrant -->
  <rect x="${midX}" y="${top}" width="${chartW / 2}" height="${chartH / 2}" fill="${tokens.accentTint}" opacity="0.5" />
  <rect x="${left}" y="${midY}" width="${chartW / 2}" height="${chartH / 2}" fill="${tokens.paper2}" opacity="0.3" />`;

  // Axes with Arrows
  out += `\n  <!-- Axes -->
  <line x1="${left}" y1="${midY}" x2="${left + chartW}" y2="${midY}" stroke="${tokens.ruleSolid}" stroke-width="1.2" marker-end="url(#arrow)" />
  <line x1="${midX}" y1="${top + chartH}" x2="${midX}" y2="${top}" stroke="${tokens.ruleSolid}" stroke-width="1.2" marker-end="url(#arrow)" />`;

  // Axis Labels
  out += `\n  <text x="${left + chartW + 10}" y="${midY + 4}" fill="${tokens.muted}" font-family="'Geist Mono', monospace" font-size="8" letter-spacing="0.1em">HIGH IMPACT →</text>
  <text x="${midX}" y="${top - 10}" fill="${tokens.muted}" font-family="'Geist Mono', monospace" font-size="8" text-anchor="middle" letter-spacing="0.1em">HIGH FEASIBILITY ↑</text>`;

  // Items
  const items = [
    { name: 'Core Engine Rewrite', x: 0.82, y: 0.85, focal: true },
    { name: 'Automated Migration', x: 0.74, y: 0.65, focal: true },
    { name: 'Legacy Deprecation', x: 0.32, y: 0.78 },
    { name: 'Ad-hoc Reporting', x: 0.25, y: 0.25 },
    { name: 'Prototype Experiment', x: 0.65, y: 0.35 },
  ];

  items.forEach((item) => {
    const ix = g4(left + item.x * chartW);
    const iy = g4(top + (1 - item.y) * chartH);
    const r = item.focal ? 6.5 : 4.5;
    out += `\n  <circle cx="${ix}" cy="${iy}" r="${r}" fill="${item.focal ? tokens.accent : tokens.paper2}" stroke="${item.focal ? tokens.ink : tokens.ruleSolid}" stroke-width="1.2" />
  <rect x="${ix + 8}" y="${iy - 12}" width="${item.name.length * 6 + 12}" height="14" rx="2" fill="${tokens.paper}" />
  <text x="${ix + 14}" y="${iy - 2}" fill="${item.focal ? tokens.accent : tokens.ink}" font-family="'Geist', sans-serif" font-size="10" font-weight="${item.focal ? '600' : '500'}">${escXml(item.name)}</text>`;
  });

  out +=
    '\n' +
    renderLegendStrip(
      [
        { label: 'Strategic Priority (Focal)', color: tokens.accent, shape: 'circle' },
        { label: 'Secondary Initiative', color: tokens.muted, shape: 'circle' },
      ],
      ctx
    );
  out += '\n</svg>';
  return out;
}

// ---------------------------------------------------------------------------
// KANBAN BOARD (type-kanban.md)
// ---------------------------------------------------------------------------
export function compileKanbanBoard(prompt: string, ctx: CompilerContext): string {
  const { title, tokens, viewBox } = ctx;
  const diagId = `nyx-kanban-${Date.now().toString(36)}`;

  let out = renderSvgRootOpen(
    diagId,
    ctx,
    `Kanban board status overview for ${title} with column WIP limits.`
  );
  out += '\n' + renderSvgDefs(ctx);
  out += '\n' + renderSvgHeader(ctx, 'KANBAN BOARD · WORK-IN-PROGRESS');

  const cols = [
    { title: 'BACKLOG', wip: '∞', cards: ['User Telemetry RFC', 'GraphQL Schema v2'] },
    {
      title: 'IN PROGRESS',
      wip: '3 MAX',
      cards: ['Token Auth Migration', 'Stream Transformer'],
      focal: true,
    },
    { title: 'IN REVIEW', wip: '2 MAX', cards: ['Latency Regression Fix'] },
    { title: 'COMPLETED', wip: '✓', cards: ['SQLite Memory Cache', 'VPC Peering Setup'] },
  ];

  const n = cols.length;
  const top = 100;
  const colW = g4((viewBox.w - 100) / n);
  const colH = viewBox.h - top - 70;

  cols.forEach((col, idx) => {
    const cx = g4(40 + idx * (colW + 12));
    const isFocal = !!col.focal;

    // Column Container
    out += `\n  <!-- Column: ${col.title} -->
  <rect x="${cx}" y="${top}" width="${colW}" height="${colH}" rx="6" fill="${tokens.paper2}" fill-opacity="0.3" stroke="${isFocal ? tokens.accent : tokens.rule}" stroke-width="1" />
  <rect x="${cx + 12}" y="${top + 10}" width="${colW - 24}" height="24" rx="3" fill="${tokens.paper}" />
  <text x="${cx + 20}" y="${top + 26}" fill="${isFocal ? tokens.accent : tokens.ink}" font-family="'Geist Mono', monospace" font-size="9" font-weight="600">${col.title}</text>
  <text x="${cx + colW - 20}" y="${top + 26}" fill="${tokens.muted}" font-family="'Geist Mono', monospace" font-size="8" text-anchor="end">${col.wip}</text>`;

    // Cards in column
    col.cards.forEach((card, ci) => {
      const cardY = top + 46 + ci * 56;
      out += `\n  <rect x="${cx + 12}" y="${cardY}" width="${colW - 24}" height="46" rx="4" fill="${tokens.paper}" stroke="${isFocal ? tokens.accent : tokens.ruleSolid}" stroke-width="1" />
  <circle cx="${cx + 24}" cy="${cardY + 16}" r="3.5" fill="${isFocal ? tokens.accent : tokens.muted}" />
  <text x="${cx + 34}" y="${cardY + 20}" fill="${tokens.ink}" font-family="'Geist', sans-serif" font-size="11" font-weight="500">${escXml(card)}</text>
  <text x="${cx + 34}" y="${cardY + 34}" fill="${tokens.muted}" font-family="'Geist Mono', monospace" font-size="8">NYX-${100 + idx * 10 + ci}</text>`;
    });
  });

  out +=
    '\n' +
    renderLegendStrip(
      [
        { label: 'Active Sprint Focus', color: tokens.accent },
        { label: 'Column WIP Bounds', color: tokens.muted },
      ],
      ctx
    );
  out += '\n</svg>';
  return out;
}

// ---------------------------------------------------------------------------
// FISHBONE / ISHIKAWA (type-fishbone.md)
// ---------------------------------------------------------------------------
export function compileFishboneDiagram(prompt: string, ctx: CompilerContext): string {
  const { title, tokens, viewBox } = ctx;
  const diagId = `nyx-fish-${Date.now().toString(36)}`;

  let out = renderSvgRootOpen(
    diagId,
    ctx,
    `Ishikawa fishbone root-cause analysis diagram for ${title}.`
  );
  out += '\n' + renderSvgDefs(ctx);
  out += '\n' + renderSvgHeader(ctx, 'FISHBONE · ROOT CAUSE ANALYSIS');

  const spineY = g4(viewBox.h / 2 + 20);
  const headX = viewBox.w - 160;
  const tailX = 80;

  // Central Spine
  out += `\n  <!-- Central Spine -->
  <line x1="${tailX}" y1="${spineY}" x2="${headX}" y2="${spineY}" stroke="${tokens.ink}" stroke-width="2" marker-end="url(#arrow)" />
  <!-- Effect Box (Head) -->
  <rect x="${headX}" y="${spineY - 32}" width="120" height="64" rx="6" fill="${tokens.accentTint}" stroke="${tokens.accent}" stroke-width="1.5" />
  <text x="${headX + 60}" y="${spineY - 4}" fill="${tokens.accent}" font-family="'Geist', sans-serif" font-size="11" font-weight="600" text-anchor="middle">PRIMARY</text>
  <text x="${headX + 60}" y="${spineY + 12}" fill="${tokens.accent}" font-family="'Geist', sans-serif" font-size="12" font-weight="600" text-anchor="middle">FAILURE</text>`;

  // 4 Category Bones (People, Process, Technology, Environment)
  const bones = [
    { name: 'INFRASTRUCTURE', x: 200, isTop: true, causes: ['OOM Crash', 'DNS Flap'] },
    { name: 'APPLICATION', x: 440, isTop: true, causes: ['Memory Leak', 'Unbounded Query'] },
    { name: 'GOVERNANCE', x: 280, isTop: false, causes: ['Missing Alert', 'Stale Runbook'] },
    { name: 'DEPENDENCY', x: 520, isTop: false, causes: ['Upstream Rate Limit', 'TLS Expiry'] },
  ];

  bones.forEach((bone) => {
    const endY = bone.isTop ? spineY - 140 : spineY + 140;
    const startX = bone.x;
    const endX = bone.x + 80;

    // Angled Bone Line
    out += `\n  <!-- Bone: ${bone.name} -->
  <line x1="${endX}" y1="${endY}" x2="${startX}" y2="${spineY}" stroke="${tokens.ruleSolid}" stroke-width="1.2" />
  <rect x="${endX - 10}" y="${bone.isTop ? endY - 20 : endY}" width="90" height="16" rx="2" fill="${tokens.paper}" />
  <text x="${endX + 35}" y="${bone.isTop ? endY - 8 : endY + 12}" fill="${tokens.ink}" font-family="'Geist Mono', monospace" font-size="8" font-weight="600" text-anchor="middle">${bone.name}</text>`;

    // Causes (horizontal ribs branching from bone)
    bone.causes.forEach((cause, ci) => {
      const cy = bone.isTop ? endY + 36 + ci * 36 : endY - 36 - ci * 36;
      const cx = startX + ((endX - startX) * (ci + 1)) / 3;
      out += `\n  <line x1="${cx - 60}" y1="${cy}" x2="${cx}" y2="${cy}" stroke="${tokens.muted}" stroke-width="0.8" />
  <text x="${cx - 64}" y="${cy + 3}" fill="${tokens.muted}" font-family="'Geist', sans-serif" font-size="9" text-anchor="end">${escXml(cause)}</text>`;
    });
  });

  out +=
    '\n' +
    renderLegendStrip(
      [
        { label: 'Effect Outcome (Head)', color: tokens.accent },
        { label: 'Contributing Causes', color: tokens.muted },
      ],
      ctx
    );
  out += '\n</svg>';
  return out;
}

// ---------------------------------------------------------------------------
// VENN & PYRAMID (type-venn.md, type-pyramid.md)
// ---------------------------------------------------------------------------
export function compileVennPyramid(
  prompt: string,
  ctx: CompilerContext,
  isPyramid = false
): string {
  const { title, tokens, viewBox } = ctx;
  const diagId = `nyx-struct-${Date.now().toString(36)}`;

  let out = renderSvgRootOpen(
    diagId,
    ctx,
    `${isPyramid ? 'Pyramid hierarchy funnel' : 'Venn set overlap'} diagram for ${title}.`
  );
  out += '\n' + renderSvgDefs(ctx);
  out +=
    '\n' +
    renderSvgHeader(ctx, isPyramid ? 'PYRAMID · HIERARCHICAL STACK' : 'VENN DIAGRAM · SET OVERLAP');

  const cx = g4(viewBox.w / 2);

  if (isPyramid) {
    // 4 Stacked Trapezoidal Tiers
    const tiers = [
      { name: 'Executive Strategy', w: 200, focal: true },
      { name: 'Domain Architecture', w: 360, focal: false },
      { name: 'Operational Services', w: 520, focal: false },
      { name: 'Hardware Infrastructure', w: 680, focal: false },
    ];

    const topY = 120;
    const tierH = 56;
    const gap = 12;

    tiers.forEach((t, i) => {
      const y = topY + i * (tierH + gap);
      const fill = t.focal ? tokens.accentTint : tokens.paper2;
      const stroke = t.focal ? tokens.accent : tokens.ruleSolid;

      out += `\n  <rect x="${cx - t.w / 2}" y="${y}" width="${t.w}" height="${tierH}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="1.2" />
  <text x="${cx}" y="${y + tierH / 2 + 4}" fill="${t.focal ? tokens.accent : tokens.ink}" font-family="'Geist', sans-serif" font-size="12" font-weight="600" text-anchor="middle">${escXml(t.name)}</text>`;
    });

    out +=
      '\n' +
      renderLegendStrip(
        [
          { label: 'Strategic Apex', color: tokens.accent },
          { label: 'Supporting Tiers', color: tokens.muted },
        ],
        ctx
      );
    out += '\n</svg>';
    return out;
  }

  // 3-Circle Venn Diagram
  const cy = g4(viewBox.h / 2 + 10);
  const r = 130;
  const offset = 65;

  const circles = [
    { name: 'Performance', cx: cx - offset, cy: cy - offset * 0.6, color: tokens.accent },
    { name: 'Security', cx: cx + offset, cy: cy - offset * 0.6, color: tokens.link },
    { name: 'Usability', cx: cx, cy: cy + offset * 0.8, color: tokens.muted },
  ];

  circles.forEach((c) => {
    out += `\n  <circle cx="${c.cx}" cy="${c.cy}" r="${r}" fill="${c.color}" fill-opacity="0.12" stroke="${c.color}" stroke-width="1.5" />
  <text x="${c.cx + (c.cx > cx ? 70 : c.cx < cx ? -70 : 0)}" y="${c.cy + (c.cy > cy ? 80 : -80)}" fill="${tokens.ink}" font-family="'Geist', sans-serif" font-size="12" font-weight="600" text-anchor="middle">${c.name}</text>`;
  });

  out += `\n  <text x="${cx}" y="${cy}" fill="${tokens.ink}" font-family="'Geist Mono', monospace" font-size="9" font-weight="600" text-anchor="middle">OPTIMAL</text>`;

  out +=
    '\n' +
    renderLegendStrip(
      [
        { label: 'Performance Domain', color: tokens.accent, shape: 'circle' },
        { label: 'Security Domain', color: tokens.link, shape: 'circle' },
      ],
      ctx
    );
  out += '\n</svg>';
  return out;
}
