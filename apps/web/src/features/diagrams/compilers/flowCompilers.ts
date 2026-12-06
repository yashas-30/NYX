/**
 * @file apps/web/src/features/diagrams/compilers/flowCompilers.ts
 * @description Compilers for Flow & Lifecycle diagrams: Flowchart, Sequence, State Machine, Process, Swimlane, Timeline, Gantt, and Loop/Flywheel.
 */

import {
  CompilerContext,
  escXml,
  extractEntityList,
  extractFlowSequence,
  g4,
  renderElbowConnector,
  renderLegendStrip,
  renderNodeBox,
  renderSvgDefs,
  renderSvgHeader,
  renderSvgRootOpen,
} from './common';

// ---------------------------------------------------------------------------
// SEQUENCE DIAGRAM (type-sequence.md)
// ---------------------------------------------------------------------------
export function compileSequenceDiagram(prompt: string, ctx: CompilerContext): string {
  const { title, tokens, viewBox } = ctx;
  const diagId = `nyx-seq-${Date.now().toString(36)}`;

  let out = renderSvgRootOpen(
    diagId,
    ctx,
    `Sequence interaction specification for ${title} illustrating lifelines, sync/async messages, and execution branches.`
  );
  out += '\n' + renderSvgDefs(ctx);
  out += '\n' + renderSvgHeader(ctx, 'SEQUENCE DIAGRAM · PROTOCOL TRACE');

  const rawActors = extractEntityList(prompt, [
    'Client UI',
    'API Gateway',
    'Auth Server',
    'Resource DB',
  ]);
  const defaultTags = ['USER', 'SVC', 'IDP', 'STORE', 'SERVICE'];
  const actors = (
    rawActors.length >= 2 ? rawActors : ['Client UI', 'API Gateway', 'Auth Server', 'Resource DB']
  )
    .slice(0, 4)
    .map((name, i) => ({
      name,
      tag: defaultTags[i % defaultTags.length],
      focal: i === 1 || (rawActors.length <= 2 && i === 0),
    }));

  const n = actors.length;
  const colPitch = (viewBox.w - 120) / (n - 1);
  const actorY = 100;
  const actorW = 120;
  const actorH = 44;
  const bottomY = viewBox.h - 80;

  // Actor boxes and dashed lifelines
  actors.forEach((act, i) => {
    const cx = g4(60 + i * colPitch);
    const ax = cx - actorW / 2;

    // Dashed Lifeline
    out += `\n  <line x1="${cx}" y1="${actorY + actorH}" x2="${cx}" y2="${bottomY}" stroke="${tokens.muted}" stroke-width="1" stroke-dasharray="4 4" />`;
    // Actor header box
    out +=
      '\n' +
      renderNodeBox(
        ax,
        actorY,
        actorW,
        actorH,
        { tag: act.tag, name: act.name, isFocal: act.focal },
        ctx
      );
  });

  // Combined Fragment Frame (`alt` token branch per type-sequence.md)
  const frameY = 180;
  const frameH = 170;
  out += `\n  <!-- Combined Fragment: ALT -->
  <rect x="40" y="${frameY}" width="${viewBox.w - 80}" height="${frameH}" rx="4" fill="${tokens.paper2}" fill-opacity="0.3" stroke="${tokens.ruleSolid}" stroke-width="1" />
  <rect x="40" y="${frameY}" width="44" height="16" rx="2" fill="${tokens.paper}" stroke="${tokens.ruleSolid}" stroke-width="1" />
  <text x="62" y="${frameY + 12}" fill="${tokens.muted}" font-family="'Geist Mono', monospace" font-size="8" font-weight="600" text-anchor="middle" letter-spacing="0.12em">ALT</text>
  <text x="96" y="${frameY + 12}" fill="${tokens.muted}" font-family="'Geist Mono', monospace" font-size="8">[token valid]</text>
  <line x1="40" y1="${frameY + 90}" x2="${viewBox.w - 40}" y2="${frameY + 90}" stroke="${tokens.ruleSolid}" stroke-width="0.8" stroke-dasharray="4 3" />
  <text x="96" y="${frameY + 104}" fill="${tokens.muted}" font-family="'Geist Mono', monospace" font-size="8">[token invalid / error]</text>`;

  // Message Arrows
  const x0 = g4(60);
  const x1 = g4(60 + colPitch);
  const x2 = g4(60 + 2 * colPitch);
  const x3 = g4(60 + 3 * colPitch);

  // 1. Initial Call
  out += `\n  <!-- Sync Call -->
  <line x1="${x0}" y1="160" x2="${x1}" y2="160" stroke="${tokens.link}" stroke-width="1.2" marker-end="url(#arrow-link)" />
  <text x="${(x0 + x1) / 2}" y="152" fill="${tokens.link}" font-family="'Geist Mono', monospace" font-size="8" text-anchor="middle">POST /v1/auth</text>`;

  // 2. Auth verification inside alt region 1
  out += `\n  <line x1="${x1}" y1="210" x2="${x2}" y2="210" stroke="${tokens.muted}" stroke-width="1.2" marker-end="url(#arrow)" />
  <text x="${(x1 + x2) / 2}" y="202" fill="${tokens.muted}" font-family="'Geist Mono', monospace" font-size="8" text-anchor="middle">verify(jwt)</text>`;

  // 3. Return message (dashed + filled marker per SKILL.md)
  out += `\n  <line x1="${x2}" y1="240" x2="${x1}" y2="240" stroke="${tokens.accent}" stroke-width="1.2" stroke-dasharray="4 3" marker-end="url(#arrow-accent)" />
  <text x="${(x1 + x2) / 2}" y="234" fill="${tokens.accent}" font-family="'Geist Mono', monospace" font-size="8" text-anchor="middle">200 OK (claims)</text>`;

  // 4. Invalidate inside alt region 2
  out += `\n  <line x1="${x1}" y1="310" x2="${x0}" y2="310" stroke="${tokens.muted}" stroke-width="1.2" stroke-dasharray="4 3" marker-end="url(#arrow)" />
  <text x="${(x0 + x1) / 2}" y="304" fill="${tokens.muted}" font-family="'Geist Mono', monospace" font-size="8" text-anchor="middle">401 Unauthorized</text>`;

  // Activation Bars on Lifelines
  out += `\n  <!-- Activation Bars -->
  <rect x="${x1 - 4}" y="160" width="8" height="170" rx="2" fill="${tokens.paper2}" stroke="${tokens.ruleSolid}" stroke-width="0.8" />
  <rect x="${x2 - 4}" y="210" width="8" height="30" rx="2" fill="${tokens.paper2}" stroke="${tokens.ruleSolid}" stroke-width="0.8" />`;

  out +=
    '\n' +
    renderLegendStrip(
      [
        { label: 'Synchronous Request', color: tokens.link, shape: 'line' },
        { label: 'Return Message (Dashed)', color: tokens.accent, shape: 'line', dashed: true },
      ],
      ctx
    );
  out += '\n</svg>';
  return out;
}

// ---------------------------------------------------------------------------
// FLOWCHART & STATE MACHINE (type-flowchart.md, type-state.md)
// ---------------------------------------------------------------------------
export function compileFlowchartState(
  prompt: string,
  ctx: CompilerContext,
  isState = false
): string {
  const { title, tokens, viewBox } = ctx;
  const diagId = `nyx-flow-${Date.now().toString(36)}`;

  let out = renderSvgRootOpen(
    diagId,
    ctx,
    `${isState ? 'State machine' : 'Flowchart'} decision graph for ${title}.`
  );
  out += '\n' + renderSvgDefs(ctx);
  out +=
    '\n' +
    renderSvgHeader(ctx, isState ? 'STATE MACHINE · LIFECYCLE' : 'FLOWCHART · DECISION GRAPH');

  const startY = 100;
  const cx = g4(viewBox.w / 2);

  if (isState) {
    // Initial state disc (r=8 filled black)
    out += `\n  <!-- Initial State -->
  <circle cx="${cx}" cy="${startY + 20}" r="8" fill="${tokens.ink}" />`;

    // State rounded rects
    const rawStates = extractFlowSequence(prompt, ['PENDING', 'PROCESSING', 'COMPLETED']);
    const states = (rawStates.length >= 2 ? rawStates : ['PENDING', 'PROCESSING', 'COMPLETED'])
      .slice(0, 4)
      .map((name, idx) => ({
        name: name.toUpperCase().slice(0, 24),
        y: startY + 70 + idx * 90,
        isFocal: idx === 1 || (rawStates.length <= 2 && idx === 0),
      }));

    states.forEach((st) => {
      out +=
        '\n' +
        renderNodeBox(
          cx - 70,
          st.y,
          140,
          44,
          { tag: 'STATE', name: st.name, isFocal: st.isFocal, rx: 8 },
          ctx
        );
    });

    // Final Bullseye (outer r=10, inner r=6)
    const endY = states[states.length - 1].y + 90;
    out += `\n  <!-- Final State Bullseye -->
  <circle cx="${cx}" cy="${endY}" r="10" fill="none" stroke="${tokens.ink}" stroke-width="1.5" />
  <circle cx="${cx}" cy="${endY}" r="6" fill="${tokens.ink}" />`;

    // Transitions
    out += '\n' + renderElbowConnector(cx, startY + 28, cx, states[0].y, { label: 'INIT' }, ctx);
    for (let i = 0; i < states.length - 1; i++) {
      out +=
        '\n' +
        renderElbowConnector(
          cx,
          states[i].y + 44,
          cx,
          states[i + 1].y,
          { label: i === 0 ? 'START' : 'NEXT', focal: states[i + 1].isFocal },
          ctx
        );
    }
    out +=
      '\n' +
      renderElbowConnector(
        cx,
        states[states.length - 1].y + 44,
        cx,
        endY - 10,
        { label: 'COMPLETE' },
        ctx
      );

    out +=
      '\n' +
      renderLegendStrip(
        [
          { label: 'Active State', color: tokens.accent },
          { label: 'State Transition', color: tokens.muted, shape: 'line' },
        ],
        ctx
      );
    out += '\n</svg>';
    return out;
  }

  // Decision Flowchart
  const rawSteps = extractFlowSequence(prompt, [
    'Verify Request Data',
    'Valid Session?',
    'Authorize Access',
    'Prompt Login',
  ]);
  const step1 = rawSteps[0] || 'Verify Request Data';
  const decisionText =
    rawSteps.length > 1
      ? rawSteps[1].endsWith('?')
        ? rawSteps[1]
        : `${rawSteps[1]}?`
      : 'Valid Session?';
  const yesStep = rawSteps[2] || 'Authorize Access';
  const noStep = rawSteps[3] || 'Reject / Retry';

  // Terminal Oval (Start) -> Action Rect -> Decision Diamond -> Merge Dot -> Terminal Oval
  out += `\n  <!-- Terminal: Start -->
  <rect x="${cx - 60}" y="${startY}" width="120" height="36" rx="18" fill="${tokens.paper2}" stroke="${tokens.ruleSolid}" stroke-width="1" />
  <text x="${cx}" y="${startY + 22}" fill="${tokens.ink}" font-family="'Geist', sans-serif" font-size="11" font-weight="600" text-anchor="middle">START</text>`;

  out +=
    '\n' +
    renderNodeBox(cx - 80, startY + 70, 160, 48, { tag: 'ACTION', name: step1.slice(0, 30) }, ctx);

  // Decision Diamond (Path)
  const dY = startY + 160;
  const dW = 140,
    dH = 64;
  out += `\n  <!-- Decision Diamond -->
  <path d="M ${cx} ${dY} L ${cx + dW / 2} ${dY + dH / 2} L ${cx} ${dY + dH} L ${cx - dW / 2} ${dY + dH / 2} Z" fill="${tokens.accentTint}" stroke="${tokens.accent}" stroke-width="1.2" />
  <text x="${cx}" y="${dY + dH / 2 + 4}" fill="${tokens.accent}" font-family="'Geist', sans-serif" font-size="11" font-weight="600" text-anchor="middle">${escXml(decisionText.slice(0, 24))}</text>`;

  // Branch Out: Yes (down) vs No (side)
  out += '\n' + renderElbowConnector(cx, startY + 36, cx, startY + 70, {}, ctx);
  out += '\n' + renderElbowConnector(cx, startY + 118, cx, dY, {}, ctx);

  // Yes branch (down to success terminal)
  out +=
    '\n' +
    renderNodeBox(
      cx - 80,
      dY + dH + 50,
      160,
      48,
      { tag: 'ACTION', name: yesStep.slice(0, 30), isFocal: true },
      ctx
    );
  out +=
    '\n' + renderElbowConnector(cx, dY + dH, cx, dY + dH + 50, { label: 'YES', focal: true }, ctx);

  // No branch (side out)
  const errX = cx + 180;
  out +=
    '\n' +
    renderNodeBox(
      errX,
      dY + dH / 2 - 24,
      140,
      48,
      { tag: 'REJECT', name: noStep.slice(0, 30) },
      ctx
    );
  out +=
    '\n' + renderElbowConnector(cx + dW / 2, dY + dH / 2, errX, dY + dH / 2, { label: 'NO' }, ctx);

  out +=
    '\n' +
    renderLegendStrip(
      [
        { label: 'Happy Path (Yes)', color: tokens.accent, shape: 'line' },
        { label: 'Rejection Branch', color: tokens.muted, shape: 'line' },
      ],
      ctx
    );
  out += '\n</svg>';
  return out;
}

// ---------------------------------------------------------------------------
// TIMELINE & GANTT (type-timeline.md, type-gantt.md)
// ---------------------------------------------------------------------------
export function compileTimelineGantt(
  prompt: string,
  ctx: CompilerContext,
  isGantt = false
): string {
  const { title, tokens, viewBox } = ctx;
  const diagId = `nyx-time-${Date.now().toString(36)}`;

  let out = renderSvgRootOpen(
    diagId,
    ctx,
    `${isGantt ? 'Gantt project schedule' : 'Chronological timeline'} for ${title}.`
  );
  out += '\n' + renderSvgDefs(ctx);
  out +=
    '\n' +
    renderSvgHeader(
      ctx,
      isGantt ? 'GANTT CHART · PROJECT SCHEDULE' : 'TIMELINE · MILESTONE CADENCE'
    );

  if (isGantt) {
    const tasks = [
      { name: 'Phase 1: Architecture RFC', start: 0.1, duration: 0.25, focal: false },
      { name: 'Phase 2: Core Implementation', start: 0.3, duration: 0.4, focal: true },
      { name: 'Phase 3: Security & Audit', start: 0.65, duration: 0.2, focal: false },
      { name: 'Phase 4: Global Deployment', start: 0.8, duration: 0.15, focal: false },
    ];

    const left = 200;
    const right = 40;
    const chartW = viewBox.w - left - right;
    const top = 120;
    const rowH = 48;

    // Time headers
    ['Q1 2026', 'Q2 2026', 'Q3 2026', 'Q4 2026'].forEach((q, idx) => {
      const qx = left + (idx / 4) * chartW;
      out += `\n  <line x1="${qx}" y1="${top - 16}" x2="${qx}" y2="${top + tasks.length * rowH + 16}" stroke="${tokens.rule}" stroke-width="0.8" />
  <text x="${qx + chartW / 8}" y="${top - 24}" fill="${tokens.muted}" font-family="'Geist Mono', monospace" font-size="9" text-anchor="middle">${q}</text>`;
    });

    tasks.forEach((t, i) => {
      const y = top + i * rowH;
      const bx = g4(left + t.start * chartW);
      const bw = g4(t.duration * chartW);
      const fill = t.focal ? tokens.accentTint : tokens.paper2;
      const stroke = t.focal ? tokens.accent : tokens.ruleSolid;

      out += `\n  <text x="${left - 16}" y="${y + 24}" fill="${tokens.ink}" font-family="'Geist', sans-serif" font-size="11" font-weight="600" text-anchor="end">${escXml(t.name)}</text>
  <rect x="${bx}" y="${y + 10}" width="${bw}" height="24" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="1" />`;
    });

    out +=
      '\n' +
      renderLegendStrip(
        [
          { label: 'Critical Path Phase', color: tokens.accent },
          { label: 'Standard Milestone', color: tokens.muted },
        ],
        ctx
      );
    out += '\n</svg>';
    return out;
  }

  // Chronological Baseline Timeline (alternating cards above/below baseline)
  const baselineY = g4(viewBox.h / 2 + 10);
  out += `\n  <!-- Baseline -->
  <line x1="40" y1="${baselineY}" x2="${viewBox.w - 40}" y2="${baselineY}" stroke="${tokens.ruleSolid}" stroke-width="1.2" />`;

  const milestones = [
    { date: 'Jan 2026', name: 'Discovery & Spec', sub: 'Requirements locked' },
    { date: 'Apr 2026', name: 'Alpha Release', sub: 'Internal dogfooding' },
    { date: 'Jul 2026', name: 'Beta Launch', sub: 'Public availability', focal: true },
    { date: 'Oct 2026', name: 'Enterprise GA', sub: 'Full SOC-2 compliance' },
  ];

  const colPitch = (viewBox.w - 160) / (milestones.length - 1);
  milestones.forEach((m, idx) => {
    const mx = g4(80 + idx * colPitch);
    const isAbove = idx % 2 === 0;
    const cardY = isAbove ? baselineY - 100 : baselineY + 36;

    // Milestone node on baseline
    out += `\n  <circle cx="${mx}" cy="${baselineY}" r="${m.focal ? 6 : 4}" fill="${m.focal ? tokens.accent : tokens.paper}" stroke="${tokens.accent}" stroke-width="1.5" />
  <line x1="${mx}" y1="${isAbove ? baselineY - 6 : baselineY + 6}" x2="${mx}" y2="${isAbove ? cardY + 56 : cardY}" stroke="${tokens.rule}" stroke-width="0.8" stroke-dasharray="2 2" />`;

    // Milestone Card
    out +=
      '\n' +
      renderNodeBox(
        mx - 70,
        cardY,
        140,
        56,
        { tag: m.date, name: m.name, sublabel: m.sub, isFocal: m.focal },
        ctx
      );
  });

  out +=
    '\n' +
    renderLegendStrip(
      [
        { label: 'Key Milestone', color: tokens.accent, shape: 'circle' },
        { label: 'Baseline Cadence', color: tokens.muted, shape: 'line' },
      ],
      ctx
    );
  out += '\n</svg>';
  return out;
}

// ---------------------------------------------------------------------------
// LOOP / FLYWHEEL (type-loop.md)
// ---------------------------------------------------------------------------
export function compileLoopFlywheel(prompt: string, ctx: CompilerContext): string {
  const { title, tokens, viewBox } = ctx;
  const diagId = `nyx-loop-${Date.now().toString(36)}`;

  let out = renderSvgRootOpen(
    diagId,
    ctx,
    `Flywheel reinforcing cycle diagram for ${title} illustrating accumulative state.`
  );
  out += '\n' + renderSvgDefs(ctx);
  out += '\n' + renderSvgHeader(ctx, 'FLYWHEEL · REINFORCING LOOP');

  const cx = g4(viewBox.w / 2);
  const cy = g4(viewBox.h / 2 + 10);
  const r = 180;

  const steps = [
    'User Ingress',
    'Product Adoption',
    'Data Compounding',
    'Network Growth',
    'Monetization Reinvestment',
  ];
  const n = steps.length;

  // Central State Accumulator Hub
  out += `\n  <!-- Central State Hub -->
  <circle cx="${cx}" cy="${cy}" r="52" fill="${tokens.accentTint}" stroke="${tokens.accent}" stroke-width="1.5" />
  <text x="${cx}" y="${cy - 4}" fill="${tokens.accent}" font-family="'Instrument Serif', serif" font-size="15" text-anchor="middle">ACCUMULATOR</text>
  <text x="${cx}" y="${cy + 14}" fill="${tokens.muted}" font-family="'Geist Mono', monospace" font-size="8" text-anchor="middle">COMPOUNDING</text>`;

  // Radial spoke nodes
  steps.forEach((step, i) => {
    const angle = (i / n) * 2 * Math.PI - Math.PI / 2;
    const nx = g4(cx + r * Math.cos(angle) - 64);
    const ny = g4(cy + r * Math.sin(angle) - 26);
    const isFocal = i === 0;

    // Spoke line
    const sx = g4(cx + 56 * Math.cos(angle));
    const sy = g4(cy + 56 * Math.sin(angle));
    const ex = g4(cx + (r - 70) * Math.cos(angle));
    const ey = g4(cy + (r - 70) * Math.sin(angle));
    out += `\n  <line x1="${sx}" y1="${sy}" x2="${ex}" y2="${ey}" stroke="${tokens.muted}" stroke-width="1" stroke-dasharray="3 3" />`;

    out +=
      '\n' + renderNodeBox(nx, ny, 128, 52, { tag: `STEP 0${i + 1}`, name: step, isFocal }, ctx);
  });

  out +=
    '\n' +
    renderLegendStrip(
      [
        { label: 'Cycle Catalyst', color: tokens.accent },
        { label: 'Loop Transition', color: tokens.muted },
      ],
      ctx
    );
  out += '\n</svg>';
  return out;
}
