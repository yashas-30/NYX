/**
 * @file apps/web/src/features/diagrams/compilers/modelCompilers.ts
 * @description Compilers for Data & Schema Engineering: ER Diagrams, Database Schema, Data Flow, DP Integration, and Security Matrix.
 */

import {
  CompilerContext,
  escXml,
  extractEntityList,
  g4,
  renderElbowConnector,
  renderLegendStrip,
  renderSvgDefs,
  renderSvgHeader,
  renderSvgRootOpen,
} from './common';

// ---------------------------------------------------------------------------
// ER & DATABASE SCHEMA (type-er.md, type-db-schema.md)
// ---------------------------------------------------------------------------
export function compileDataModelSchema(
  prompt: string,
  ctx: CompilerContext,
  isPhysical = false
): string {
  const { title, tokens, viewBox } = ctx;
  const diagId = `nyx-model-${Date.now().toString(36)}`;

  let out = renderSvgRootOpen(
    diagId,
    ctx,
    `${isPhysical ? 'Database physical schema' : 'Entity relationship model'} for ${title} illustrating entities, keys, and foreign cardinality.`
  );
  out += '\n' + renderSvgDefs(ctx);
  out +=
    '\n' +
    renderSvgHeader(
      ctx,
      isPhysical ? 'DATABASE SCHEMA · PHYSICAL TABLES' : 'ER MODEL · DOMAIN ENTITIES'
    );

  const rawEntities = extractEntityList(prompt, ['users', 'orders', 'order_items']);
  const entNames = (
    rawEntities.length >= 2 ? rawEntities : ['users', 'orders', 'order_items']
  ).slice(0, 3);
  const entities = entNames.map((name, i) => ({
    name: name.toLowerCase().replace(/\s+/g, '_'),
    tag: isPhysical ? 'TABLE' : 'ENTITY',
    x: 60 + i * 300,
    y: 120,
    fields: [
      { name: '# id', type: 'UUID PK' },
      ...(i > 0
        ? [
            {
              name: `→ ${entNames[i - 1].toLowerCase().replace(/s$/, '').replace(/\s+/g, '_')}_id`,
              type: 'UUID FK',
            },
          ]
        : []),
      {
        name: i === 0 ? 'email' : i === 1 ? 'total_cents' : 'quantity',
        type: i === 1 || i === 2 ? 'INT' : 'VARCHAR(255)',
      },
      { name: i === 0 ? 'created_at' : 'status', type: i === 0 ? 'TIMESTAMP' : 'VARCHAR(32)' },
    ],
    focal: i === 0,
  }));

  const tableW = 220;

  // Render Table / Entity boxes (Two-section pattern per type-er.md)
  entities.forEach((ent) => {
    const rowH = 22;
    const headerH = 34;
    const bodyH = ent.fields.length * rowH + 12;
    const totalH = headerH + bodyH;

    const fill = ent.focal ? tokens.accentTint : tokens.paper2;
    const stroke = ent.focal ? tokens.accent : tokens.ruleSolid;

    out += `\n  <!-- Entity: ${ent.name} -->
  <g id="entity-${ent.name}">
    <rect x="${ent.x}" y="${ent.y}" width="${tableW}" height="${totalH}" rx="6" fill="${tokens.paper}" />
    <rect x="${ent.x}" y="${ent.y}" width="${tableW}" height="${totalH}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="1" />
    <!-- Header -->
    <rect x="${ent.x + 8}" y="${ent.y + 8}" width="40" height="12" rx="2" fill="transparent" stroke="${ent.focal ? tokens.accent : tokens.muted}" stroke-width="0.8" />
    <text x="${ent.x + 28}" y="${ent.y + 17}" fill="${ent.focal ? tokens.accent : tokens.muted}" font-family="'Geist Mono', monospace" font-size="7" font-weight="600" text-anchor="middle">${ent.tag}</text>
    <text x="${ent.x + 56}" y="${ent.y + 20}" fill="${tokens.ink}" font-family="'Geist', sans-serif" font-size="12" font-weight="600">${escXml(ent.name)}</text>
    <line x1="${ent.x}" y1="${ent.y + headerH}" x2="${ent.x + tableW}" y2="${ent.y + headerH}" stroke="${tokens.rule}" stroke-width="0.8" />
    <!-- Fields -->`;

    ent.fields.forEach((f, fi) => {
      const fy = ent.y + headerH + 18 + fi * rowH;
      out += `\n    <text x="${ent.x + 12}" y="${fy}" fill="${tokens.ink}" font-family="'Geist Mono', monospace" font-size="9">${escXml(f.name)}</text>
    <text x="${ent.x + tableW - 12}" y="${fy}" fill="${tokens.muted}" font-family="'Geist Mono', monospace" font-size="8" text-anchor="end">${escXml(f.type)}</text>`;
    });

    out += '\n  </g>';
  });

  // Relationships with cardinality notation (1, N) per type-er.md
  out += '\n  <!-- Entity Relationships -->';
  for (let i = 0; i < entities.length - 1; i++) {
    const e1 = entities[i];
    const e2 = entities[i + 1];
    out +=
      '\n' +
      renderElbowConnector(
        e1.x + tableW,
        e1.y + 60,
        e2.x,
        e2.y + 60,
        { label: i === 0 ? 'PLACES' : 'CONTAINS', focal: i === 0 },
        ctx
      );
    out += `\n  <text x="${e1.x + tableW + 12}" y="${e1.y + 54}" fill="${tokens.muted}" font-family="'Geist Mono', monospace" font-size="8">1</text>
  <text x="${e2.x - 14}" y="${e2.y + 54}" fill="${tokens.muted}" font-family="'Geist Mono', monospace" font-size="8">N</text>`;
  }

  out +=
    '\n' +
    renderLegendStrip(
      [
        { label: 'Aggregate Root Entity', color: tokens.accent },
        { label: 'Foreign Key Relation', color: tokens.muted, shape: 'line' },
      ],
      ctx
    );
  out += '\n</svg>';
  return out;
}

// ---------------------------------------------------------------------------
// DATA FLOW & PIPELINE (type-data-flow.md)
// ---------------------------------------------------------------------------
export function compileDataFlowPipeline(prompt: string, ctx: CompilerContext): string {
  const { title, tokens, viewBox } = ctx;
  const diagId = `nyx-dfd-${Date.now().toString(36)}`;

  let out = renderSvgRootOpen(
    diagId,
    ctx,
    `Data flow pipeline specification for ${title} illustrating stage transformations and fan-in bottlenecks.`
  );
  out += '\n' + renderSvgDefs(ctx);
  out += '\n' + renderSvgHeader(ctx, 'DATA FLOW · PIPELINE TRANSFORMATION');

  const stages = [
    { name: 'Raw Event Ingestion', tag: 'STAGE 1', sub: 'Kafka Queue · 10k/s' },
    { name: 'Stream Normalization', tag: 'STAGE 2', sub: 'Flink / Stateful ETL', focal: true },
    { name: 'Feature Store Commit', tag: 'STAGE 3', sub: 'Redis / Feast' },
    { name: 'Downstream Inference', tag: 'STAGE 4', sub: 'Triton Server' },
  ];

  const n = stages.length;
  const colPitch = (viewBox.w - 120) / (n - 1);
  const cardW = 160;
  const cardH = 56;
  const cardY = g4(viewBox.h / 2 - 28);

  stages.forEach((s, idx) => {
    const cx = g4(60 + idx * colPitch);
    out +=
      '\n' +
      `  <!-- Stage ${idx + 1}: ${s.name} -->
  <rect x="${cx - cardW / 2}" y="${cardY}" width="${cardW}" height="${cardH}" rx="6" fill="${tokens.paper}" />
  <rect x="${cx - cardW / 2}" y="${cardY}" width="${cardW}" height="${cardH}" rx="6" fill="${s.focal ? tokens.accentTint : tokens.paper2}" stroke="${s.focal ? tokens.accent : tokens.ruleSolid}" stroke-width="1" />
  <rect x="${cx - cardW / 2 + 8}" y="${cardY + 6}" width="44" height="12" rx="2" fill="transparent" stroke="${s.focal ? tokens.accent : tokens.muted}" stroke-width="0.8" />
  <text x="${cx - cardW / 2 + 30}" y="${cardY + 15}" fill="${s.focal ? tokens.accent : tokens.muted}" font-family="'Geist Mono', monospace" font-size="7" font-weight="600" text-anchor="middle">${s.tag}</text>
  <text x="${cx}" y="${cardY + cardH / 2 + 3}" fill="${tokens.ink}" font-family="'Geist', sans-serif" font-size="11" font-weight="600" text-anchor="middle">${escXml(s.name)}</text>
  <text x="${cx}" y="${cardY + cardH / 2 + 16}" fill="${tokens.muted}" font-family="'Geist Mono', monospace" font-size="8" text-anchor="middle">${escXml(s.sub)}</text>`;

    if (idx < n - 1) {
      const nextCx = g4(60 + (idx + 1) * colPitch);
      out +=
        '\n' +
        renderElbowConnector(
          cx + cardW / 2,
          cardY + cardH / 2,
          nextCx - cardW / 2,
          cardY + cardH / 2,
          { label: 'STREAM', focal: idx === 1 },
          ctx
        );
    }
  });

  out +=
    '\n' +
    renderLegendStrip(
      [
        { label: 'Stateful Stream Processing', color: tokens.accent },
        { label: 'Event Flow Pipeline', color: tokens.muted, shape: 'line' },
      ],
      ctx
    );
  out += '\n</svg>';
  return out;
}
