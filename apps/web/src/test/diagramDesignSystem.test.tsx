import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  buildDiagramSystemPrompt,
  parseDiagramOptions,
  cleanAndExtractSvg,
  fitSvgToResponseWidth,
  sanitizeDiagramSvg,
  SvgDiagramCard,
  DIAGRAM_TOKENS_LIGHT,
  DIAGRAM_TOKENS_DARK,
  DIAGRAM_TOKENS_TERMINAL,
  DIAGRAM_SIZE_PRESETS,
} from '../features/diagrams';
import { extractArtifactTitle } from '../features/chat/components/ChatMessageList';
import { TOOL_REGISTRY, AVAILABLE_TOOLS, toolExecutor } from '../tools';

describe('Diagram Design System Specification', () => {
  it('buildDiagramSystemPrompt includes mandatory editorial rules and tokens', () => {
    const prompt = buildDiagramSystemPrompt();

    expect(prompt).toContain('Diagram Design');
    expect(prompt).toContain('4px Grid Rule');
    expect(prompt).toContain('paper: #2d3142');
    expect(prompt).toContain('accent: #f08a59');
    expect(prompt).toContain('Instrument Serif');
    expect(prompt).toContain('Geist');
    expect(prompt).toContain('Geist Mono');
    expect(prompt).toContain('Rounded right-angle (orthogonal) elbow connectors with r=8');
    expect(prompt).toContain('role="img"');
    expect(prompt).toContain('```diagram-design');
    expect(prompt).toContain('Real-Time Web Research & Technical Grounding');
    expect(prompt).toContain('web_search');
  });

  it('exposes light, dark, and terminal semantic token maps', () => {
    expect(DIAGRAM_TOKENS_LIGHT.paper).toBe('#f5f5f5');
    expect(DIAGRAM_TOKENS_LIGHT.accent).toBe('#eb6c36');
    expect(DIAGRAM_TOKENS_DARK.paper).toBe('#2d3142');
    expect(DIAGRAM_TOKENS_DARK.accent).toBe('#f08a59');
    expect(DIAGRAM_TOKENS_TERMINAL.page).toBe('#0a0a0a');
    expect(DIAGRAM_TOKENS_TERMINAL.accent).toBe('#ff5a36');
  });

  describe('parseDiagramOptions', () => {
    it('infers theme from prompt text', () => {
      expect(parseDiagramOptions('Create a sequence diagram in dark mode').theme).toBe('dark');
      expect(parseDiagramOptions('Draw a flowchart on light paper').theme).toBe('light');
      expect(parseDiagramOptions('Generate a terminal CLI style architecture map').theme).toBe(
        'terminal'
      );
    });

    it('infers size preset from prompt text', () => {
      expect(parseDiagramOptions('Create a slide 16:9 diagram for keynote').size).toBe(
        'slide-16x9'
      );
      expect(parseDiagramOptions('Wide full-width canvas diagram').size).toBe('doc-wide');
      expect(parseDiagramOptions('OpenGraph link preview card for twitter').size).toBe('social-og');
      expect(parseDiagramOptions('Default overview').size).toBe('doc-inline');
    });

    it('infers diagram visual type from prompt text', () => {
      expect(parseDiagramOptions('Show sequence diagram of auth flow').type).toBe('sequence');
      expect(parseDiagramOptions('Draw a flowchart for user signup decisions').type).toBe(
        'flowchart'
      );
      expect(parseDiagramOptions('Generate ER diagram for ecommerce entities').type).toBe('er');
      expect(parseDiagramOptions('Show physical db schema with SQL types').type).toBe('db-schema');
      expect(parseDiagramOptions('State machine lifecycle of an order').type).toBe('state');
      expect(parseDiagramOptions('Medallion architecture pipeline').type).toBe('medallion');
      expect(parseDiagramOptions('Project timeline milestones').type).toBe('timeline');
    });

    it('infers detail and audience', () => {
      expect(parseDiagramOptions('Faithful detailed architecture for developers').detail).toBe(
        'faithful'
      );
      expect(parseDiagramOptions('Faithful detailed architecture for developers').audience).toBe(
        'engineer'
      );
      expect(
        parseDiagramOptions('High-level simplified overview for executive leadership').detail
      ).toBe('simplified');
      expect(
        parseDiagramOptions('High-level simplified overview for executive leadership').audience
      ).toBe('executive');
    });
  });

  describe('buildDiagramSystemPrompt with options', () => {
    it('customizes prompt for light theme', () => {
      const prompt = buildDiagramSystemPrompt({ theme: 'light' });
      expect(prompt).toContain('Light Editorial');
      expect(prompt).toContain('#f5f5f5');
      expect(prompt).toContain('#eb6c36');
    });

    it('customizes prompt for terminal theme', () => {
      const prompt = buildDiagramSystemPrompt({ theme: 'terminal' });
      expect(prompt).toContain('Terminal Color Palette');
      expect(prompt).toContain('#0a0a0a');
      expect(prompt).toContain('#ff5a36');
    });

    it('injects presentation type ramp for slide-16x9 size', () => {
      const prompt = buildDiagramSystemPrompt({ size: 'slide-16x9' });
      expect(prompt).toContain('Presentation Ramp');
      expect(prompt).toContain('Title: Instrument Serif, 40px');
      expect(prompt).toContain('Node Names: Geist (sans), 16px');
      expect(prompt).toContain('viewBox="0 0 1280 720"');
    });

    it('injects sequence diagram specialized rules', () => {
      const prompt = buildDiagramSystemPrompt({ type: 'sequence' });
      expect(prompt).toContain('Specialized Grammar for SEQUENCE Diagrams:');
      expect(prompt).toContain('Lifelines: dashed vertical lines');
      expect(prompt).toContain('Activation Bars: narrow rectangles (w=8');
      expect(prompt).toContain('arrow-open');
    });

    it('injects flowchart specialized rules', () => {
      const prompt = buildDiagramSystemPrompt({ type: 'flowchart' });
      expect(prompt).toContain('Specialized Grammar for FLOWCHART Diagrams:');
      expect(prompt).toContain('Oval (rx=20) for Start/End');
      expect(prompt).toContain('Diamond for Decisions');
      expect(prompt).toContain('Branch Merge Point: small filled dot');
    });

    it('injects ER and db-schema specialized rules', () => {
      const erPrompt = buildDiagramSystemPrompt({ type: 'er' });
      expect(erPrompt).toContain('Specialized Grammar for ER / DATA MODEL Diagrams:');
      expect(erPrompt).toContain('Prefix PK fields with "#", FK fields with "→"');

      const dbPrompt = buildDiagramSystemPrompt({ type: 'db-schema' });
      expect(dbPrompt).toContain('Specialized Grammar for DATABASE SCHEMA Diagrams:');
      expect(dbPrompt).toContain('columns with exact SQL types');
    });
  });

  describe('cleanAndExtractSvg', () => {
    it('extracts SVG from markdown code fences', () => {
      const fenced = '```diagram-design\n<svg viewBox="0 0 100 100"><rect/></svg>\n```';
      const extracted = cleanAndExtractSvg(fenced);
      expect(extracted).toContain('<svg');
      expect(extracted).toContain('xmlns="http://www.w3.org/2000/svg"');
      expect(extracted).toContain('</svg>');
      expect(extracted).not.toContain('```');
    });

    it('extracts SVG from full HTML templates and preserves embedded <style>', () => {
      const html = `
        <!DOCTYPE html>
        <html>
        <head>
          <title>Test</title>
          <style>
            .node-box { fill: #f5f5f5; stroke: #2d3142; }
            .focal { stroke: #eb6c36; }
          </style>
        </head>
        <body>
          <div class="frame">
            <h1>Test Title</h1>
            <svg viewBox="0 0 200 200"><circle class="focal" cx="100" cy="100" r="50"/></svg>
          </div>
        </body>
        </html>
      `;
      const extracted = cleanAndExtractSvg(html);
      expect(extracted).toMatch(/^<svg\b/);
      expect(extracted).toMatch(/<\/svg>$/);
      expect(extracted).toContain('<style>.node-box { fill: #f5f5f5; stroke: #2d3142; }');
      expect(extracted).toContain('class="focal"');
    });

    it('adds xmlns attribute if missing', () => {
      const bareSvg = '<svg viewBox="0 0 50 50"><line x1="0" y1="0" x2="50" y2="50"/></svg>';
      const extracted = cleanAndExtractSvg(bareSvg);
      expect(extracted).toContain('xmlns="http://www.w3.org/2000/svg"');
    });

    it('handles conversational prose before code fences', () => {
      const conversational = `
        Here is your diagram:
        \`\`\`diagram-design
        <svg viewBox="0 0 100 100"><rect/></svg>
        \`\`\`
        Hope that helps!
      `;
      const extracted = cleanAndExtractSvg(conversational);
      expect(extracted).toContain('<svg');
      expect(extracted).toContain('</svg>');
      expect(extracted).not.toContain('Here is your diagram:');
      expect(extracted).not.toContain('Hope that helps!');
    });

    it('unwraps JSON-encoded SVG strings', () => {
      const jsonFenced = `
        \`\`\`diagram-design
        {
          "title": "Mobile Market Share 2026",
          "svg": "<svg viewBox=\\"0 0 400 200\\"><rect width=\\"400\\" height=\\"200\\" fill=\\"#09090b\\"/></svg>"
        }
        \`\`\`
      `;
      const extracted = cleanAndExtractSvg(jsonFenced);
      expect(extracted).toContain('<svg');
      expect(extracted).toContain('</svg>');
      expect(extracted).toContain('fill="#09090b"');
    });

    it('returns empty string on empty or invalid input', () => {
      expect(cleanAndExtractSvg('')).toBe('');
      expect(cleanAndExtractSvg('   ')).toBe('');
      expect(cleanAndExtractSvg(null as any)).toBe('');
    });
  });

  describe('fitSvgToResponseWidth and sanitizeDiagramSvg', () => {
    it('ensures responsive 100% width and preserveAspectRatio', () => {
      const svg = '<svg width="500" height="300" viewBox="0 0 500 300"><rect/></svg>';
      const fitted = fitSvgToResponseWidth(svg);
      expect(fitted).toContain('width="100%"');
      expect(fitted).toContain('height="auto"');
      expect(fitted).toContain('preserveAspectRatio="xMidYMid meet"');
    });

    it('correctly parses comma-separated viewBox coordinates', () => {
      const svg = '<svg viewBox="0, 0, 960, 600"><rect/></svg>';
      const fitted = fitSvgToResponseWidth(svg);
      expect(fitted).toContain('viewBox="0 0 960 600"');
      expect(fitted).toContain('width="100%"');
    });

    it('sanitizes malicious script tags and event handlers', () => {
      const dangerous = `
        <svg viewBox="0 0 100 100">
          <script>alert('xss')</script>
          <rect width="100" height="100" onload="alert('hack')" fill="red"/>
        </svg>
      `;
      const sanitized = sanitizeDiagramSvg(dangerous);
      expect(sanitized).not.toContain('<script>');
      expect(sanitized).not.toContain('onload=');
      expect(sanitized).toContain('fill="red"');
    });

    it('preserves markers, defs, patterns, icons, and accessibility metadata', () => {
      const editorialSvg = `
        <svg viewBox="0 0 800 400" role="img" aria-labelledby="arch-title arch-desc">
          <title id="arch-title">Microservices Architecture</title>
          <desc id="arch-desc">Overview of API gateway routing to services</desc>
          <defs>
            <marker id="arrow" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
              <polygon points="0 0, 8 3, 0 6" fill="#4f5d75"/>
            </marker>
            <symbol id="icon-server" viewBox="0 0 24 24">
              <path d="M3 7a3 3 0 0 1 3 -3h12" stroke-linecap="round" stroke-linejoin="round"/>
            </symbol>
          </defs>
          <line x1="100" y1="100" x2="200" y2="100" stroke="#4f5d75" marker-end="url(#arrow)"/>
          <use href="#icon-server" x="50" y="50" aria-hidden="true"/>
        </svg>
      `;
      const sanitized = sanitizeDiagramSvg(editorialSvg);
      expect(sanitized).toContain('role="img"');
      expect(sanitized).toContain('aria-labelledby="arch-title arch-desc"');
      expect(sanitized).toContain('<marker');
      expect(sanitized).toContain('id="arrow"');
      expect(sanitized).toContain('marker-end="url(#arrow)"');
      expect(sanitized).toContain('<symbol');
      expect(sanitized).toContain('id="icon-server"');
      expect(sanitized).toContain('<use');
      expect(sanitized).toContain('href="#icon-server"');
      expect(sanitized).toContain('aria-hidden="true"');
    });

    it('preserves turbulence filters for sketchy variants', () => {
      const filterSvg = `
        <svg viewBox="0 0 400 200">
          <defs>
            <filter id="sketchy">
              <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="3" result="noise"/>
              <feDisplacementMap in="SourceGraphic" in2="noise" scale="2"/>
            </filter>
          </defs>
          <rect width="200" height="100" filter="url(#sketchy)"/>
        </svg>
      `;
      const sanitized = sanitizeDiagramSvg(filterSvg);
      expect(sanitized).toContain('feTurbulence');
      expect(sanitized).toContain('baseFrequency="0.04"');
      expect(sanitized).toContain('numOctaves="3"');
      expect(sanitized).toContain('feDisplacementMap');
      expect(sanitized).toContain('scale="2"');
    });
  });

  describe('Tool System Integration for diagram_design', () => {
    it('registers diagram_design with full options schema in TOOL_REGISTRY and AVAILABLE_TOOLS', () => {
      const tool = TOOL_REGISTRY.find((t) => t.name === 'diagram_design');
      expect(tool).toBeDefined();
      expect(tool?.description).toContain('diagram');
      expect(tool?.parameters.properties.title).toBeDefined();
      expect(tool?.parameters.properties.svg).toBeDefined();
      expect(tool?.parameters.properties.theme).toBeDefined();
      expect(tool?.parameters.properties.size).toBeDefined();
      expect(tool?.parameters.properties.detail).toBeDefined();
      expect(tool?.parameters.properties.audience).toBeDefined();
      expect(tool?.parameters.required).toEqual(['title']);

      const fromAvailable = AVAILABLE_TOOLS.find((t) => t.name === 'diagram_design');
      expect(fromAvailable).toBeDefined();
      expect(fromAvailable?.parameters.required).toContain('title');
    });

    it('resolves tool definition and parses tool calls using create_diagram alias', () => {
      const direct = toolExecutor.getTool('diagram_design');
      const alias = toolExecutor.getTool('create_diagram');
      expect(direct).toBeDefined();
      expect(alias).toBeDefined();
      expect(alias?.name).toBe('diagram_design');

      const parsed = toolExecutor.parseToolCalls([
        {
          id: 'call_1',
          name: 'create_diagram',
          arguments: JSON.stringify({
            title: 'Test',
            svg: '<svg viewBox="0 0 100 100"><rect/></svg>',
          }),
        },
      ]);
      expect(parsed).toHaveLength(1);
      expect(parsed[0].arguments.title).toBe('Test');
    });

    it('compiles layout engine fallback when svg is not provided in tool call', async () => {
      const call = {
        id: 'call_empty_svg',
        name: 'diagram_design',
        arguments: {
          title: 'Empty SVG Test',
          prompt: 'A diagram concept',
        },
        rawArguments: '{}',
      };
      const res = await toolExecutor.executeSingle(call);
      expect(res.status).toBe('success');
      expect(res.content.svg).toContain('<svg');
      expect(res.content.svg).toContain('Empty SVG Test');
    });

    it('executes diagram_design tool call cleanly with sanitized SVG and metadata', async () => {
      const call = {
        id: 'call_diag_1',
        name: 'diagram_design',
        arguments: {
          title: 'Event Sourcing System',
          prompt: 'Architecture with Kafka and PostgreSQL',
          type: 'architecture',
          theme: 'dark',
          size: 'slide-16x9',
          svg: '<svg viewBox="0 0 600 400"><rect/></svg>',
        },
        rawArguments: '{}',
      };
      const res = await toolExecutor.executeSingle(call);
      expect(res.status).toBe('success');
      expect(res.content.title).toBe('Event Sourcing System');
      expect(res.content.type).toBe('architecture');
      expect(res.content.theme).toBe('dark');
      expect(res.content.size).toBe('slide-16x9');
      expect(res.content.diagram).toContain('<svg');
      expect(res.content.diagram).toContain('xmlns="http://www.w3.org/2000/svg"');
    });

    it('executes create_diagram alias cleanly', async () => {
      const call = {
        id: 'call_diag_2',
        name: 'create_diagram',
        arguments: {
          title: 'User Auth Flow',
          svg: '```diagram-design\n<svg viewBox="0 0 400 200"><circle/></svg>\n```',
        },
        rawArguments: '{}',
      };
      const res = await toolExecutor.executeSingle(call);
      expect(res.status).toBe('success');
      expect(res.content.title).toBe('User Auth Flow');
      expect(res.content.diagram).toContain('<svg');
      expect(res.content.diagram).not.toContain('```');
    });

    it('extracts SVG from alias argument names (svgCode, code, or prompt)', async () => {
      const callCode = {
        id: 'call_diag_code',
        name: 'diagram_design',
        arguments: {
          title: 'From Code Field',
          code: '<svg viewBox="0 0 200 200"><line x1="0" y1="0" x2="200" y2="200"/></svg>',
        },
        rawArguments: '{}',
      };
      const resCode = await toolExecutor.executeSingle(callCode);
      expect(resCode.status).toBe('success');
      expect(resCode.content.svg).toContain('<svg');

      const callPromptSvg = {
        id: 'call_diag_prompt',
        name: 'diagram_design',
        arguments: {
          title: 'From Prompt Field',
          prompt: '<svg viewBox="0 0 300 300"><polygon points="0,0 100,100 0,100"/></svg>',
        },
        rawArguments: '{}',
      };
      const resPrompt = await toolExecutor.executeSingle(callPromptSvg);
      expect(resPrompt.status).toBe('success');
      expect(resPrompt.content.svg).toContain('<polygon');
    });

    it('handles nested SVG without premature truncation in cleanAndExtractSvg', () => {
      const nestedSvg = `
        <svg viewBox="0 0 800 600">
          <defs>
            <svg id="sub-icon" viewBox="0 0 24 24"><path d="M0 0h24v24H0z"/></svg>
          </defs>
          <g id="main-content">
            <rect width="800" height="600" fill="#09090b"/>
            <text x="400" y="300">Outer Content</text>
          </g>
        </svg>
      `;
      const extracted = cleanAndExtractSvg(nestedSvg);
      expect(extracted).toContain('Outer Content');
      expect(extracted.endsWith('</svg>')).toBe(true);
      expect(extracted).toContain('sub-icon');
    });
  });

  describe('SvgDiagramCard Component Rendering', () => {
    it('renders SVG passed inside markdown code fence', () => {
      const fencedSvg =
        '```diagram-design\n<svg viewBox="0 0 300 200"><rect fill="#eb6c36"/></svg>\n```';
      const { container } = render(<SvgDiagramCard svgCode={fencedSvg} />);

      const card = screen.getByTitle('Double-click to expand');
      expect(card).toBeDefined();
      expect(container.querySelector('svg')).toBeDefined();
      expect(container.querySelectorAll('button')).toHaveLength(0);
    });

    it('returns null when streaming and SVG incomplete so ToolCallCard is the single indicator', () => {
      const { container } = render(<SvgDiagramCard svgCode="<svg viewBox=" isStreaming={true} />);
      expect(container.firstChild).toBeNull();
    });

    it('renders subtle fallback when completed SVG is corrupted/invalid', () => {
      render(<SvgDiagramCard svgCode="This is not valid svg at all" isStreaming={false} />);
      expect(screen.getByText('Visual Diagram Preview Unavailable')).toBeDefined();
    });

    it('expands to fullscreen and minimizes on double-click', () => {
      const svg = '<svg viewBox="0 0 400 200"><rect width="400" height="200"/></svg>';
      render(<SvgDiagramCard svgCode={svg} />);

      const card = screen.getByTitle('Double-click to expand');
      fireEvent.doubleClick(card);

      const overlay = screen.getByTitle('Double-click to minimize');
      expect(overlay).toBeDefined();
      expect(document.body.querySelectorAll('button')).toHaveLength(0);

      fireEvent.doubleClick(overlay);
      expect(screen.queryByTitle('Double-click to minimize')).toBeNull();
    });
  });

  describe('extractArtifactTitle for diagrams', () => {
    it('extracts title from <h1> when <title> is generic "Diagram"', () => {
      const htmlCode = `
        <!DOCTYPE html>
        <html>
        <head><title>Diagram</title></head>
        <body>
          <p class="eyebrow">Architecture · Diagram Design</p>
          <h1>Content site in production</h1>
          <svg viewBox="0 0 960 600"></svg>
        </body>
        </html>
      `;
      const title = extractArtifactTitle(htmlCode, 'diagram-design');
      expect(title).toBe('Content site in production');
    });

    it('extracts title from SVG <title> if meaningful', () => {
      const svgCode = `
        <svg viewBox="0 0 960 600">
          <title id="t1">High Performance Ingestion</title>
        </svg>
      `;
      const title = extractArtifactTitle(svgCode, 'diagram-design');
      expect(title).toBe('High Performance Ingestion');
    });
  });
});
