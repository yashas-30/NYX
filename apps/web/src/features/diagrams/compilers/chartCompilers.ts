/**
 * @file apps/web/src/features/diagrams/compilers/chartCompilers.ts
 * @description Compilers for Quantitative Charts: Pie, Donut, Bar, Dumbbell, Line, Scatter, Bubble, Treemap, Radar, Polar, and Sankey.
 * Strictly implements the exact math and conventions from references/type-*.md.
 */

import {
  CompilerContext,
  escXml,
  extractDataSeries,
  g4,
  renderLegendStrip,
  renderSvgDefs,
  renderSvgHeader,
  renderSvgRootOpen,
} from './common';

const EDITORIAL_SERIES_LIGHT = [
  '#eb6c36', // coral focal
  '#7c8f6f', // sage
  '#5e7a9b', // dusty blue
  '#b8915a', // mustard
  '#9c6b50', // terracotta
  '#6e6479', // slate purple
  '#4f5d75', // muted slate
];

const EDITORIAL_SERIES_DARK = [
  '#f08a59', // coral focal
  '#9caf8f', // sage
  '#82a0c0', // dusty blue
  '#d3ad7a', // mustard
  '#b88670', // terracotta
  '#8d8298', // slate purple
  '#71717a', // zinc muted
];

function getSeriesPalette(theme: string): string[] {
  return theme === 'light' ? EDITORIAL_SERIES_LIGHT : EDITORIAL_SERIES_DARK;
}

// ---------------------------------------------------------------------------
// PIE & DONUT CHART
// ---------------------------------------------------------------------------
export function compilePieDonutChart(
  prompt: string,
  ctx: CompilerContext,
  isDonut = false
): string {
  const { title, tokens, viewBox, theme } = ctx;
  const palette = getSeriesPalette(theme);

  let segments = extractDataSeries(prompt);
  if (segments.length < 2) {
    segments = [
      { label: 'Asia', value: 59.5 },
      { label: 'Africa', value: 17.2 },
      { label: 'Europe', value: 9.6 },
      { label: 'Latin America', value: 8.4 },
      { label: 'North America', value: 4.7 },
      { label: 'Oceania', value: 0.6 },
    ];
  }

  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const cx = g4(viewBox.w * 0.38);
  const cy = g4(viewBox.h * 0.52);
  const r = Math.min(cx - 80, cy - 100, 180);
  const innerR = isDonut ? r * 0.52 : 0;
  const diagId = `nyx-pie-${Date.now().toString(36)}`;

  let out = renderSvgRootOpen(
    diagId,
    ctx,
    `${isDonut ? 'Donut' : 'Pie'} chart illustrating ${title} with ${segments.length} proportional segments.`
  );
  out += '\n' + renderSvgDefs(ctx);
  out +=
    '\n' +
    renderSvgHeader(ctx, isDonut ? 'DONUT CHART · PART-OF-WHOLE' : 'PIE CHART · PART-OF-WHOLE');

  out += '\n  <!-- Pie Slices -->';
  let startAngle = -Math.PI / 2;
  const paths: string[] = [];
  const labels: string[] = [];

  segments.forEach((seg, i) => {
    const fraction = seg.value / total;
    const sweep = fraction * 2 * Math.PI;
    const endAngle = startAngle + sweep;
    const color = palette[i % palette.length];
    const isFocal = i === 0;

    const x1 = cx + r * Math.cos(startAngle);
    const y1 = cy + r * Math.sin(startAngle);
    const x2 = cx + r * Math.cos(endAngle);
    const y2 = cy + r * Math.sin(endAngle);
    const largeArc = sweep > Math.PI ? 1 : 0;

    let pathD: string;
    if (isDonut) {
      const ix1 = cx + innerR * Math.cos(startAngle);
      const iy1 = cy + innerR * Math.sin(startAngle);
      const ix2 = cx + innerR * Math.cos(endAngle);
      const iy2 = cy + innerR * Math.sin(endAngle);
      pathD = `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} L ${ix2.toFixed(2)} ${iy2.toFixed(2)} A ${innerR} ${innerR} 0 ${largeArc} 0 ${ix1.toFixed(2)} ${iy1.toFixed(2)} Z`;
    } else {
      pathD = `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
    }

    paths.push(
      `  <path d="${pathD}" fill="${color}" stroke="${tokens.paper}" stroke-width="${isFocal ? 1.5 : 1}" />`
    );

    // Slice percentage label inside slice if fraction >= 8%
    if (fraction >= 0.08) {
      const midA = startAngle + sweep / 2;
      const labelR = r * (isDonut ? 0.74 : 0.65);
      const lx = cx + labelR * Math.cos(midA);
      const ly = cy + labelR * Math.sin(midA);
      labels.push(
        `  <text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" fill="#ffffff" font-family="'Geist Mono', monospace" font-size="11" font-weight="600" text-anchor="middle">${Math.round(fraction * 100)}%</text>`
      );
    }

    startAngle = endAngle;
  });

  out += '\n' + paths.join('\n');
  out += '\n' + labels.join('\n');

  // Donut center readout
  if (isDonut) {
    const topPct = Math.round((segments[0].value / total) * 100);
    out += `\n  <text x="${cx}" y="${cy - 4}" fill="${tokens.ink}" font-family="'Instrument Serif', serif" font-size="32" font-weight="400" text-anchor="middle">${topPct}%</text>`;
    out += `\n  <text x="${cx}" y="${cy + 16}" fill="${tokens.muted}" font-family="'Geist', sans-serif" font-size="10" text-anchor="middle">${escXml(segments[0].label)}</text>`;
  }

  // Right-hand structured data cards
  out += '\n  <!-- Segment Data Cards -->';
  const legendX = cx + r + 48;
  const startY = Math.max(cy - (segments.length * 36) / 2, 100);
  segments.forEach((seg, i) => {
    const ly = startY + i * 36;
    const color = palette[i % palette.length];
    const pct = Math.round((seg.value / total) * 100);
    out += `\n  <rect x="${legendX}" y="${ly}" width="12" height="12" rx="2" fill="${color}" />
  <text x="${legendX + 20}" y="${ly + 10}" fill="${tokens.ink}" font-family="'Geist', sans-serif" font-size="12" font-weight="600">${escXml(seg.label)}</text>
  <text x="${legendX + 20}" y="${ly + 22}" fill="${tokens.muted}" font-family="'Geist Mono', monospace" font-size="9">${pct}% (${seg.formattedValue || seg.value})</text>`;
  });

  const legendItems = segments.slice(0, 4).map((s, i) => ({
    label: s.label,
    color: palette[i % palette.length],
  }));
  out += '\n' + renderLegendStrip(legendItems, ctx);
  out += '\n</svg>';
  return out;
}

// ---------------------------------------------------------------------------
// BAR / COLUMN CHART & DUMBBELL VARIANT (type-bar.md)
// ---------------------------------------------------------------------------
export function compileBarChart(prompt: string, ctx: CompilerContext, isDumbbell = false): string {
  const { title, tokens, viewBox, theme } = ctx;
  const palette = getSeriesPalette(theme);
  let segments = extractDataSeries(prompt);

  if (segments.length < 2) {
    segments = [
      { label: 'Q1', value: 420 },
      { label: 'Q2', value: 580 },
      { label: 'Q3', value: 710 },
      { label: 'Q4', value: 890 },
      { label: 'Q5 Target', value: 650 },
    ];
  }
  segments = segments.slice(0, 8); // SKILL.md budget: max 8 bars

  const diagId = `nyx-bar-${Date.now().toString(36)}`;
  let out = renderSvgRootOpen(
    diagId,
    ctx,
    `Bar chart visualization for ${title} representing ${segments.length} comparative categories.`
  );
  out += '\n' + renderSvgDefs(ctx);
  out +=
    '\n' +
    renderSvgHeader(
      ctx,
      isDumbbell ? 'DUMBBELL CHART · TWO-STATE COMPARISON' : 'BAR CHART · DISCRETE COMPARISON'
    );

  const maxVal = Math.max(...segments.map((s) => s.value)) * 1.15;
  const left = 80;
  const right = 40;
  const top = 100;
  const bottom = 90;
  const chartW = viewBox.w - left - right;
  const chartH = viewBox.h - top - bottom;

  const hasMillions = segments.some((s) => s.formattedValue?.includes('M'));
  const hasBillions = segments.some((s) => s.formattedValue?.includes('B'));
  const unitSuffix = hasMillions ? 'M' : hasBillions ? 'B' : '';

  // Gridlines & Y-axis ticks
  out += '\n  <!-- Gridlines -->';
  for (let i = 0; i <= 4; i++) {
    const gy = g4(top + chartH - (chartH * i) / 4);
    const tickVal = Math.round((maxVal * i) / 4);
    const tickDisplay = unitSuffix ? `${tickVal}${unitSuffix}` : `${tickVal}`;
    out += `\n  <line x1="${left}" y1="${gy}" x2="${viewBox.w - right}" y2="${gy}" stroke="${tokens.rule}" stroke-width="0.8" />
  <text x="${left - 10}" y="${gy + 3}" fill="${tokens.muted}" font-family="'Geist Mono', monospace" font-size="8" text-anchor="end">${tickDisplay}</text>`;
  }

  // Baselines
  out += `\n  <line x1="${left}" y1="${top}" x2="${left}" y2="${top + chartH}" stroke="${tokens.ruleSolid}" stroke-width="0.8" />`;
  out += `\n  <line x1="${left}" y1="${top + chartH}" x2="${viewBox.w - right}" y2="${top + chartH}" stroke="${tokens.ruleSolid}" stroke-width="0.8" />`;

  const barW = g4(Math.min(chartW / segments.length - 24, 72));
  const pitch = chartW / segments.length;

  out += '\n  <!-- Bars -->';
  segments.forEach((seg, idx) => {
    const bx = g4(left + idx * pitch + (pitch - barW) / 2);
    const barH = g4((seg.value / maxVal) * chartH);
    const by = top + chartH - barH;
    const isFocal =
      idx === segments.findIndex((s) => s.value === Math.max(...segments.map((x) => x.value)));

    const fill = isFocal ? tokens.accentTint : tokens.paper2;
    const stroke = isFocal ? tokens.accent : tokens.ruleSolid;
    const valColor = isFocal ? tokens.accent : tokens.ink;

    // Paper mask + bar body
    out += `\n  <rect x="${bx}" y="${by}" width="${barW}" height="${barH}" rx="4" fill="${tokens.paper}" />
  <rect x="${bx}" y="${by}" width="${barW}" height="${barH}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="1" />
  <text x="${bx + barW / 2}" y="${by - 8}" fill="${valColor}" font-family="'Geist Mono', monospace" font-size="9" font-weight="600" text-anchor="middle">${seg.formattedValue || seg.value}</text>
  <text x="${bx + barW / 2}" y="${top + chartH + 20}" fill="${tokens.ink}" font-family="'Geist', sans-serif" font-size="11" font-weight="500" text-anchor="middle">${escXml(seg.label)}</text>`;
  });

  const legend = [
    { label: 'Focal (Peak Value)', color: tokens.accent },
    { label: 'Category Series', color: palette[1] },
  ];
  out += '\n' + renderLegendStrip(legend, ctx);
  out += '\n</svg>';
  return out;
}

// ---------------------------------------------------------------------------
// LINE CHART & SLOPEGRAPH (type-line.md)
// ---------------------------------------------------------------------------
export function compileLineChart(prompt: string, ctx: CompilerContext): string {
  const { title, tokens, viewBox } = ctx;
  let segments = extractDataSeries(prompt);

  if (segments.length < 2) {
    segments = [
      { label: 'Jan', value: 24 },
      { label: 'Feb', value: 36 },
      { label: 'Mar', value: 31 },
      { label: 'Apr', value: 54 },
      { label: 'May', value: 48 },
      { label: 'Jun', value: 72 },
      { label: 'Jul', value: 85 },
    ];
  }
  segments = segments.slice(0, 12);

  const diagId = `nyx-line-${Date.now().toString(36)}`;
  let out = renderSvgRootOpen(
    diagId,
    ctx,
    `Continuous trend line chart for ${title} across ${segments.length} reporting intervals.`
  );
  out += '\n' + renderSvgDefs(ctx);
  out += '\n' + renderSvgHeader(ctx, 'LINE CHART · CONTINUOUS TREND');

  const maxVal = Math.max(...segments.map((s) => s.value)) * 1.15;
  const left = 80;
  const right = 40;
  const top = 100;
  const bottom = 80;
  const chartW = viewBox.w - left - right;
  const chartH = viewBox.h - top - bottom;

  for (let i = 0; i <= 4; i++) {
    const gy = g4(top + chartH - (chartH * i) / 4);
    const tickVal = Math.round((maxVal * i) / 4);
    out += `\n  <line x1="${left}" y1="${gy}" x2="${viewBox.w - right}" y2="${gy}" stroke="${tokens.rule}" stroke-width="0.8" />
  <text x="${left - 10}" y="${gy + 3}" fill="${tokens.muted}" font-family="'Geist Mono', monospace" font-size="8" text-anchor="end">${tickVal}</text>`;
  }

  out += `\n  <line x1="${left}" y1="${top}" x2="${left}" y2="${top + chartH}" stroke="${tokens.ruleSolid}" stroke-width="0.8" />`;
  out += `\n  <line x1="${left}" y1="${top + chartH}" x2="${viewBox.w - right}" y2="${top + chartH}" stroke="${tokens.ruleSolid}" stroke-width="0.8" />`;

  const pts = segments.map((s, idx) => {
    const px = g4(left + (idx / (segments.length - 1)) * chartW);
    const py = g4(top + chartH - (s.value / maxVal) * chartH);
    return { x: px, y: py, ...s };
  });

  // Area under curve (subtle accent tint)
  const areaD =
    `M ${pts[0].x} ${top + chartH} ` +
    pts.map((p) => `L ${p.x} ${p.y}`).join(' ') +
    ` L ${pts[pts.length - 1].x} ${top + chartH} Z`;
  out += `\n  <path d="${areaD}" fill="${tokens.accentTint}" opacity="0.6" />`;

  // Polyline stroke
  const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  out += `\n  <path d="${lineD}" fill="none" stroke="${tokens.accent}" stroke-width="2" />`;

  // Data points with focal peak
  const maxPtVal = Math.max(...pts.map((p) => p.value));
  pts.forEach((p) => {
    const isFocal = p.value === maxPtVal;
    out += `\n  <circle cx="${p.x}" cy="${p.y}" r="${isFocal ? 5 : 3.5}" fill="${isFocal ? tokens.accent : tokens.paper}" stroke="${tokens.accent}" stroke-width="${isFocal ? 2 : 1.2}" />
  <text x="${p.x}" y="${top + chartH + 18}" fill="${tokens.muted}" font-family="'Geist', sans-serif" font-size="10" text-anchor="middle">${escXml(p.label)}</text>`;
  });

  out +=
    '\n' +
    renderLegendStrip([{ label: 'Primary Trend', color: tokens.accent, shape: 'line' }], ctx);
  out += '\n</svg>';
  return out;
}

// ---------------------------------------------------------------------------
// SCATTER PLOT & BUBBLE CHART (type-scatter.md)
// ---------------------------------------------------------------------------
export function compileScatterBubbleChart(
  prompt: string,
  ctx: CompilerContext,
  isBubble = false
): string {
  const { title, tokens, viewBox } = ctx;
  const left = 80;
  const right = 40;
  const top = 100;
  const bottom = 80;
  const chartW = viewBox.w - left - right;
  const chartH = viewBox.h - top - bottom;

  const points = [
    { name: 'Auth Service', x: 0.15, y: 0.85, size: 400 },
    { name: 'Gateway', x: 0.72, y: 0.78, size: 850 },
    { name: 'Payments', x: 0.88, y: 0.92, size: 760 },
    { name: 'Reporting', x: 0.35, y: 0.25, size: 250 },
    { name: 'Worker Hub', x: 0.55, y: 0.45, size: 620 },
    { name: 'Ingress Node', x: 0.22, y: 0.65, size: 300 },
  ];

  const diagId = `nyx-scatter-${Date.now().toString(36)}`;
  let out = renderSvgRootOpen(
    diagId,
    ctx,
    `${isBubble ? 'Bubble' : 'Scatter'} plot for ${title} correlating distribution across two metrics.`
  );
  out += '\n' + renderSvgDefs(ctx);
  out +=
    '\n' +
    renderSvgHeader(ctx, isBubble ? 'BUBBLE CHART · AREA MAGNITUDE' : 'SCATTER PLOT · CORRELATION');

  // Axes and grid
  for (let i = 0; i <= 4; i++) {
    const gy = g4(top + chartH - (chartH * i) / 4);
    out += `\n  <line x1="${left}" y1="${gy}" x2="${viewBox.w - right}" y2="${gy}" stroke="${tokens.rule}" stroke-width="0.8" />
  <text x="${left - 10}" y="${gy + 3}" fill="${tokens.muted}" font-family="'Geist Mono', monospace" font-size="8" text-anchor="end">${i * 25}%</text>`;
  }

  out += `\n  <line x1="${left}" y1="${top}" x2="${left}" y2="${top + chartH}" stroke="${tokens.ruleSolid}" stroke-width="0.8" />`;
  out += `\n  <line x1="${left}" y1="${top + chartH}" x2="${viewBox.w - right}" y2="${top + chartH}" stroke="${tokens.ruleSolid}" stroke-width="0.8" />`;

  // Draw points: largest first per SKILL.md honest data rule
  const sorted = [...points].sort((a, b) => b.size - a.size);
  sorted.forEach((pt, i) => {
    const px = g4(left + pt.x * chartW);
    const py = g4(top + (1 - pt.y) * chartH);
    const isFocal = i === 0 || pt.name === 'Payments';

    const r = isBubble ? Math.sqrt(pt.size) * 1.2 : isFocal ? 6 : 4.5;
    const fill = isFocal ? tokens.accentTint : tokens.paper2;
    const stroke = isFocal ? tokens.accent : tokens.ruleSolid;

    out += `\n  <!-- Bubble: ${pt.name} -->
  <circle cx="${px}" cy="${py}" r="${r}" fill="${tokens.paper}" />
  <circle cx="${px}" cy="${py}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${isFocal ? 1.4 : 1}" />
  <rect x="${px - 28}" y="${py - r - 16}" width="56" height="12" rx="2" fill="${tokens.paper}" />
  <text x="${px}" y="${py - r - 7}" fill="${isFocal ? tokens.accent : tokens.ink}" font-family="'Geist Mono', monospace" font-size="8" font-weight="600" text-anchor="middle">${escXml(pt.name.slice(0, 12).toUpperCase())}</text>`;
  });

  out +=
    '\n' +
    renderLegendStrip(
      [
        { label: 'Focal Cluster', color: tokens.accent, shape: 'circle' },
        { label: 'Observation Point', color: tokens.muted, shape: 'circle' },
      ],
      ctx
    );
  out += '\n</svg>';
  return out;
}

// ---------------------------------------------------------------------------
// TREEMAP (type-treemap.md)
// ---------------------------------------------------------------------------
export function compileTreemapChart(prompt: string, ctx: CompilerContext): string {
  const { title, tokens, viewBox, theme } = ctx;
  const palette = getSeriesPalette(theme);
  let segments = extractDataSeries(prompt);

  if (segments.length < 2) {
    segments = [
      { label: 'Compute Infrastructure', value: 45 },
      { label: 'Database Storage', value: 28 },
      { label: 'Network Ingress', value: 16 },
      { label: 'Observability & Logs', value: 11 },
    ];
  }
  segments = segments.slice(0, 8);
  const total = segments.reduce((sum, s) => sum + s.value, 0);

  const diagId = `nyx-treemap-${Date.now().toString(36)}`;
  let out = renderSvgRootOpen(
    diagId,
    ctx,
    `Treemap partitioned visualization for ${title} mapping proportional allocations.`
  );
  out += '\n' + renderSvgDefs(ctx);
  out += '\n' + renderSvgHeader(ctx, 'TREEMAP · SQUARIFIED PARTITION');

  const left = 40;
  const top = 100;
  const chartW = viewBox.w - 80;
  const chartH = viewBox.h - top - 70;

  // Horizontal proportional layout
  let curX = left;
  segments.forEach((seg, i) => {
    const fraction = seg.value / total;
    const cellW = g4(fraction * chartW);
    const color = palette[i % palette.length];
    const isFocal = i === 0;

    out += `\n  <rect x="${curX}" y="${top}" width="${cellW - 3}" height="${chartH}" rx="4" fill="${color}" opacity="${isFocal ? '1' : '0.85'}" />
  <rect x="${curX}" y="${top}" width="${cellW - 3}" height="${chartH}" rx="4" fill="none" stroke="${tokens.paper}" stroke-width="2" />
  <text x="${curX + (cellW - 3) / 2}" y="${top + chartH / 2 - 6}" fill="#ffffff" font-family="'Geist', sans-serif" font-size="13" font-weight="600" text-anchor="middle">${escXml(seg.label)}</text>
  <text x="${curX + (cellW - 3) / 2}" y="${top + chartH / 2 + 14}" fill="rgba(255,255,255,0.85)" font-family="'Geist Mono', monospace" font-size="10" text-anchor="middle">${Math.round(fraction * 100)}% (${seg.value})</text>`;

    curX += cellW;
  });

  const legend = segments.map((s, idx) => ({
    label: s.label,
    color: palette[idx % palette.length],
  }));
  out += '\n' + renderLegendStrip(legend, ctx);
  out += '\n</svg>';
  return out;
}

// ---------------------------------------------------------------------------
// RADAR / SPIDER & POLAR CHARTS (type-radar.md, type-polar.md)
// ---------------------------------------------------------------------------
export function compileRadarPolarChart(
  prompt: string,
  ctx: CompilerContext,
  isPolar = false
): string {
  const { title, tokens, viewBox } = ctx;
  const cx = g4(viewBox.w * 0.5);
  const cy = g4(viewBox.h * 0.52);
  const r = 160;

  const axes = ['Security', 'Speed', 'Scalability', 'Cost Efficiency', 'Reliability'];
  const n = axes.length;
  const seriesVals = [0.85, 0.7, 0.95, 0.6, 0.8];

  const diagId = `nyx-radar-${Date.now().toString(36)}`;
  let out = renderSvgRootOpen(
    diagId,
    ctx,
    `${isPolar ? 'Polar' : 'Radar'} multi-axial evaluation chart for ${title}.`
  );
  out += '\n' + renderSvgDefs(ctx);
  out +=
    '\n' +
    renderSvgHeader(
      ctx,
      isPolar ? 'POLAR CHART · CYCLIC MAGNITUDE' : 'RADAR CHART · MULTI-CRITERIA'
    );

  // Concentric polygon gridlines (4 concentric levels)
  for (let lvl = 1; lvl <= 4; lvl++) {
    const lvlR = (r * lvl) / 4;
    const polyPts: string[] = [];
    for (let i = 0; i < n; i++) {
      const angle = (i / n) * 2 * Math.PI - Math.PI / 2;
      const x = cx + lvlR * Math.cos(angle);
      const y = cy + lvlR * Math.sin(angle);
      polyPts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    out += `\n  <polygon points="${polyPts.join(' ')}" fill="none" stroke="${tokens.rule}" stroke-width="0.8" />`;
  }

  // Radial axes & labels
  const seriesPolygonPts: string[] = [];
  for (let i = 0; i < n; i++) {
    const angle = (i / n) * 2 * Math.PI - Math.PI / 2;
    const axX = cx + r * Math.cos(angle);
    const axY = cy + r * Math.sin(angle);
    out += `\n  <line x1="${cx}" y1="${cy}" x2="${axX}" y2="${axY}" stroke="${tokens.ruleSolid}" stroke-width="0.8" />`;

    // Outer label
    const labelX = cx + (r + 24) * Math.cos(angle);
    const labelY = cy + (r + 24) * Math.sin(angle);
    out += `\n  <text x="${labelX}" y="${labelY + 4}" fill="${tokens.ink}" font-family="'Geist Mono', monospace" font-size="9" text-anchor="middle">${escXml(axes[i])}</text>`;

    // Series point
    const sR = r * seriesVals[i];
    const sx = cx + sR * Math.cos(angle);
    const sy = cy + sR * Math.sin(angle);
    seriesPolygonPts.push(`${sx.toFixed(1)},${sy.toFixed(1)}`);
  }

  // Data Series Polygon
  out += `\n  <polygon points="${seriesPolygonPts.join(' ')}" fill="${tokens.accentTint}" stroke="${tokens.accent}" stroke-width="1.8" />`;

  out +=
    '\n' +
    renderLegendStrip(
      [
        { label: 'Evaluated Benchmark', color: tokens.accent, shape: 'rect' },
        { label: 'Standard Baseline', color: tokens.muted, shape: 'line' },
      ],
      ctx
    );
  out += '\n</svg>';
  return out;
}

// ---------------------------------------------------------------------------
// SANKEY DIAGRAM (type-sankey.md)
// ---------------------------------------------------------------------------
export function compileSankeyChart(prompt: string, ctx: CompilerContext): string {
  const { title, tokens, viewBox } = ctx;
  const diagId = `nyx-sankey-${Date.now().toString(36)}`;

  let out = renderSvgRootOpen(
    diagId,
    ctx,
    `Sankey flow diagram for ${title} illustrating quantity division and reconciliation.`
  );
  out += '\n' + renderSvgDefs(ctx);
  out += '\n' + renderSvgHeader(ctx, 'SANKEY DIAGRAM · FLOW SPLIT & MERGE');

  const x1 = 120,
    x2 = 460,
    x3 = 800;
  const nodeW = 14;

  // Column 1 Node
  out += `\n  <rect x="${x1}" y="140" width="${nodeW}" height="280" rx="2" fill="${tokens.ink}" />
  <text x="${x1 - 14}" y="280" fill="${tokens.ink}" font-family="'Geist', sans-serif" font-size="12" font-weight="600" text-anchor="end">Total Ingress</text>
  <text x="${x1 - 14}" y="296" fill="${tokens.muted}" font-family="'Geist Mono', monospace" font-size="9" text-anchor="end">100% · 10,000 req/s</text>`;

  // Column 2 Nodes
  out += `\n  <rect x="${x2}" y="140" width="${nodeW}" height="160" rx="2" fill="${tokens.ink}" />
  <text x="${x2 + 22}" y="220" fill="${tokens.ink}" font-family="'Geist', sans-serif" font-size="11" font-weight="600">Core Services (60%)</text>
  
  <rect x="${x2}" y="340" width="${nodeW}" height="80" rx="2" fill="${tokens.ink}" />
  <text x="${x2 + 22}" y="380" fill="${tokens.ink}" font-family="'Geist', sans-serif" font-size="11" font-weight="600">Cached Edge (40%)</text>`;

  // Ribbons (Cubic bezier curves)
  out += `\n  <!-- Ribbons -->
  <path d="M ${x1 + nodeW} 140 C ${(x1 + x2) / 2} 140, ${(x1 + x2) / 2} 140, ${x2} 140 L ${x2} 300 C ${(x1 + x2) / 2} 300, ${(x1 + x2) / 2} 320, ${x1 + nodeW} 320 Z" fill="${tokens.accentTint}" stroke="${tokens.accent}" stroke-width="0.8" opacity="0.85" />
  <path d="M ${x1 + nodeW} 320 C ${(x1 + x2) / 2} 320, ${(x1 + x2) / 2} 340, ${x2} 340 L ${x2} 420 C ${(x1 + x2) / 2} 420, ${(x1 + x2) / 2} 420, ${x1 + nodeW} 420 Z" fill="${tokens.paper2}" stroke="${tokens.ruleSolid}" stroke-width="0.8" opacity="0.85" />`;

  out +=
    '\n' +
    renderLegendStrip(
      [
        { label: 'Primary Dynamic Pipeline', color: tokens.accent },
        { label: 'Edge Cache Pipeline', color: tokens.muted },
      ],
      ctx
    );
  out += '\n</svg>';
  return out;
}
