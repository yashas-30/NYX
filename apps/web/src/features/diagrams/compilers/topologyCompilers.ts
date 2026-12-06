/**
 * @file apps/web/src/features/diagrams/compilers/topologyCompilers.ts
 * @description Compilers for System & Network Topology: Architecture, High-Level, Deployment, Dependency, Layers, Medallion, and IT-State.
 * Strictly enforces 4px grid, 4-layer node boxes, and the 6 connector rules.
 */

import {
  CompilerContext,
  escXml,
  extractTopologyGraph,
  g4,
  renderElbowConnector,
  renderLegendStrip,
  renderNodeBox,
  renderSvgDefs,
  renderSvgHeader,
  renderSvgRootOpen,
} from './common';

export function compileArchitectureTopology(
  prompt: string,
  ctx: CompilerContext,
  kind:
    | 'architecture'
    | 'high-level'
    | 'deployment'
    | 'dependency'
    | 'layers'
    | 'medallion'
    | 'it-state' = 'architecture'
): string {
  const { title, tokens, viewBox, theme } = ctx;
  const diagId = `nyx-topo-${Date.now().toString(36)}`;

  let out = renderSvgRootOpen(
    diagId,
    ctx,
    `${kind.toUpperCase()} diagram for ${title} illustrating system topology, tiers, and interaction pathways.`
  );
  out += '\n' + renderSvgDefs(ctx);
  out += '\n' + renderSvgHeader(ctx, `SYSTEM TOPOLOGY · ${kind.toUpperCase()}`);

  if (kind === 'medallion') {
    // 3 Sequential Tiers: Bronze (Raw) -> Silver (Cleaned) -> Gold (Curated)
    const tierW = g4((viewBox.w - 120) / 3);
    const tierH = g4(viewBox.h - 180);
    const topY = 100;

    const tiers = [
      { name: 'Bronze Zone', sub: 'Raw & Ingestion', x: 40, tag: 'LAKE' },
      { name: 'Silver Zone', sub: 'Cleaned & Conformed', x: 40 + tierW + 20, tag: 'DELTA' },
      {
        name: 'Gold Zone',
        sub: 'Curated & Feature Store',
        x: 40 + (tierW + 20) * 2,
        tag: 'WAREHOUSE',
      },
    ];

    tiers.forEach((t, idx) => {
      const isFocal = idx === 2;
      // Zone boundary
      out += `\n  <!-- Zone: ${t.name} -->
  <rect x="${t.x}" y="${topY}" width="${tierW}" height="${tierH}" rx="8" fill="${isFocal ? tokens.accentTint : tokens.paper2}" stroke="${isFocal ? tokens.accent : tokens.rule}" stroke-width="1" stroke-dasharray="${isFocal ? 'none' : '4 4'}" />
  <rect x="${t.x + 16}" y="${topY - 8}" width="100" height="16" rx="2" fill="${tokens.paper}" />
  <text x="${t.x + 24}" y="${topY + 4}" fill="${isFocal ? tokens.accent : tokens.muted}" font-family="'Geist Mono', monospace" font-size="8" font-weight="600" letter-spacing="0.12em">${escXml(t.name.toUpperCase())}</text>`;

      // Enclosed 4-layer node
      const nodeY = topY + 80;
      out +=
        '\n' +
        renderNodeBox(
          t.x + 24,
          nodeY,
          tierW - 48,
          56,
          {
            tag: t.tag,
            name: t.name,
            sublabel: t.sub,
            isFocal,
          },
          ctx
        );
    });

    // Orthogonal Connectors between zones
    out += '\n  <!-- Cross-Zone Pipeline Connectors -->';
    out +=
      '\n' +
      renderElbowConnector(
        40 + tierW,
        topY + 108,
        40 + tierW + 20,
        topY + 108,
        { label: 'INGEST', focal: false },
        ctx
      );
    out +=
      '\n' +
      renderElbowConnector(
        40 + tierW * 2 + 20,
        topY + 108,
        40 + tierW * 2 + 40,
        topY + 108,
        { label: 'TRANSFORM', focal: true },
        ctx
      );

    out +=
      '\n' +
      renderLegendStrip(
        [
          { label: 'Curated Gold Assets', color: tokens.accent },
          { label: 'Operational Storage', color: tokens.muted },
        ],
        ctx
      );
    out += '\n</svg>';
    return out;
  }

  if (kind === 'layers') {
    // Stacked Horizontal Abstraction Bars
    const layerNames = [
      'Client / Interface Layer',
      'API Gateway & Security',
      'Business Logic & Services',
      'Persistence & Data Store',
    ];
    const n = layerNames.length;
    const barH = 56;
    const gap = 28;
    const startY = 110;
    const barW = viewBox.w - 80;

    layerNames.forEach((name, i) => {
      const y = startY + i * (barH + gap);
      const isFocal = i === 1; // Gateway focal
      out +=
        '\n' +
        renderNodeBox(
          40,
          y,
          barW,
          barH,
          {
            tag: `L${n - i}`,
            name,
            sublabel: `Tier abstraction level ${n - i}`,
            isFocal,
          },
          ctx
        );

      if (i < n - 1) {
        // Vertical connector descending
        out +=
          '\n' +
          renderElbowConnector(
            viewBox.w / 2,
            y + barH,
            viewBox.w / 2,
            y + barH + gap,
            { label: 'INTERACTION', focal: isFocal },
            ctx
          );
      }
    });

    out +=
      '\n' +
      renderLegendStrip(
        [
          { label: 'Focal Orchestration', color: tokens.accent },
          { label: 'Abstraction Layer', color: tokens.muted },
        ],
        ctx
      );
    out += '\n</svg>';
    return out;
  }

  // Dynamic Topology Graph Compiler — Parses actual prompt components
  const { nodes, links, zoneLabel } = extractTopologyGraph(prompt, title);

  const tierY = 112;
  const colW = 160;
  const colH = 56;

  // Group nodes by tier (0: Client/Edge, 1: Gateway, 2: Services, 3: Storage/Queue)
  const tierMap = new Map<number, typeof nodes>();
  nodes.forEach((n) => {
    if (!tierMap.has(n.tier)) tierMap.set(n.tier, []);
    tierMap.get(n.tier)!.push(n);
  });

  const tierXCoords: Record<number, number> = {
    0: 40,
    1: 280,
    2: 520,
    3: 740,
  };

  const nodePositions = new Map<string, { x: number; y: number }>();

  [0, 1, 2, 3].forEach((t) => {
    const tierNodes = tierMap.get(t) || [];
    const count = tierNodes.length;
    const startX = tierXCoords[t] || 40;

    tierNodes.forEach((node, idx) => {
      let y: number;
      if (count === 1) {
        y = tierY + 60;
      } else if (count === 2) {
        y = tierY + 20 + idx * 100;
      } else {
        y = tierY + idx * 72;
      }
      nodePositions.set(node.id, { x: startX, y: g4(y) });
    });
  });

  // Zone bounding box enclosing internal tiers (1, 2, 3)
  const hasInternalNodes =
    (tierMap.get(1)?.length || 0) + (tierMap.get(2)?.length || 0) + (tierMap.get(3)?.length || 0) >
    0;
  const zoneX = 240;
  const zoneW = g4(viewBox.w - 280);
  const zoneH = g4(viewBox.h - 220);

  if (hasInternalNodes) {
    const labelW = Math.max(zoneLabel.length * 6 + 28, 120);
    out += `\n  <!-- Zone: ${escXml(zoneLabel)} -->
  <rect x="${zoneX}" y="${tierY - 16}" width="${zoneW}" height="${zoneH}" rx="8" fill="${tokens.paper2}" fill-opacity="0.3" stroke="${tokens.ruleSolid}" stroke-width="0.8" stroke-dasharray="4 4" />
  <rect x="${zoneX + 16}" y="${tierY - 24}" width="${labelW}" height="16" rx="2" fill="${tokens.paper}" />
  <text x="${zoneX + 24}" y="${tierY - 12}" fill="${tokens.muted}" font-family="'Geist Mono', monospace" font-size="8" font-weight="600" letter-spacing="0.14em">${escXml(zoneLabel.toUpperCase())}</text>`;
  }

  // Connectors drawn BEFORE nodes (Rule 6)
  out += '\n  <!-- Connectors -->';
  links.forEach((l) => {
    const fromNode = nodes[l.fromIndex];
    const toNode = nodes[l.toIndex];
    if (!fromNode || !toNode) return;
    const fromPos = nodePositions.get(fromNode.id);
    const toPos = nodePositions.get(toNode.id);
    if (!fromPos || !toPos) return;

    out +=
      '\n' +
      renderElbowConnector(
        fromPos.x + colW,
        fromPos.y + colH / 2,
        toPos.x,
        toPos.y + colH / 2,
        { label: l.label, focal: l.focal, link: l.link },
        ctx
      );
  });

  // Nodes (4-Layer Pattern)
  out += '\n  <!-- Nodes -->';
  nodes.forEach((n) => {
    const pos = nodePositions.get(n.id);
    if (!pos) return;
    out +=
      '\n' +
      renderNodeBox(
        pos.x,
        pos.y,
        colW,
        colH,
        { tag: n.tag, name: n.name, sublabel: n.sublabel, isFocal: n.isFocal },
        ctx
      );
  });

  // Dynamic Legend based on tags present in diagram
  const legendItems: Array<{ label: string; color: string }> = [];
  const tagsPresent = new Set(nodes.map((n) => n.tag));

  if (nodes.some((n) => n.isFocal)) {
    legendItems.push({ label: 'Focal Component', color: tokens.accent });
  }
  if (tagsPresent.has('SERVICE') || tagsPresent.has('SVC')) {
    legendItems.push({ label: 'Internal Service', color: tokens.muted });
  }
  if (tagsPresent.has('EDGE') || tagsPresent.has('CLIENT')) {
    legendItems.push({ label: 'External Ingress', color: tokens.link });
  }
  if (tagsPresent.has('STORE') || tagsPresent.has('QUEUE')) {
    legendItems.push({ label: 'Persistence Store', color: tokens.muted });
  }
  if (legendItems.length === 0) {
    legendItems.push({ label: 'System Service', color: tokens.muted });
  }

  out += '\n' + renderLegendStrip(legendItems, ctx);
  out += '\n</svg>';
  return out;
}
