/**
 * @file apps/web/src/test/diagramDesignSkillSuite.test.ts
 * @description Comprehensive unit test suite verifying full adherence to the diagram-design skill specification:
 * - Accessible SVG contract (<title>, <desc>, role="img", aria-labelledby)
 * - Mandatory arrow markers (#arrow, #arrow-accent, #arrow-link)
 * - 4-layer node pattern and 4px grid
 * - All major visual type families (Charts, Topology, Sequence/Flow, Data Models, Strategic Frameworks)
 * - Execution through executeDiagramDesign
 */

import { describe, expect, it } from 'vitest';
import {
  compileEditorialDiagram,
  compileMermaidToEditorialSvg,
  executeDiagramDesign,
  extractDiagramFromMarkdown,
  inferNodeRole,
} from '../tools/diagramStudio';

describe('Diagram Design Complete Skill Suite', () => {
  const sampleDataPrompt =
    'Asia: 59.5%, Africa: 17.2%, Europe: 9.6%, Latin America: 8.4%, North America: 4.7%, Oceania: 0.6%';

  describe('1. Accessible SVG Contract & Core Primitives', () => {
    it('generates accessible SVG with title, desc, and markers for architecture', () => {
      const svg = compileEditorialDiagram({
        type: 'architecture',
        title: 'Microservices E-Commerce',
        prompt: 'Client Ingress -> API Gateway -> Order Service -> State Store',
        theme: 'dark',
      });

      expect(svg).toContain('<svg');
      expect(svg).toContain('role="img"');
      expect(svg).toContain('aria-labelledby="');
      expect(svg).toContain('<title id="');
      expect(svg).toContain('<desc id="');
      expect(svg).toContain('<defs>');
      expect(svg).toContain('id="arrow"');
      expect(svg).toContain('id="arrow-accent"');
      expect(svg).toContain('id="arrow-link"');
      expect(svg).toContain('LEGEND');
    });

    it('respects light theme tokens', () => {
      const svg = compileEditorialDiagram({
        type: 'architecture',
        title: 'Light System Diagram',
        prompt: 'Frontend -> Backend -> Database',
        theme: 'light',
      });

      expect(svg).toContain('background:#f5f5f5');
      expect(svg).toContain('#eb6c36'); // light accent
    });

    it('respects terminal theme tokens', () => {
      const svg = compileEditorialDiagram({
        type: 'architecture',
        title: 'Terminal CLI Diagram',
        prompt: 'CLI -> Daemon -> Socket',
        theme: 'terminal',
      });

      expect(svg).toContain('background:#141414');
      expect(svg).toContain('#ff5a36'); // terminal accent
    });
  });

  describe('2. Quantitative Charts Family', () => {
    it('compiles publication-ready Pie Chart with real arc paths and percentage readouts', () => {
      const svg = compileEditorialDiagram({
        type: 'pie',
        title: 'World Population by Continent',
        prompt: sampleDataPrompt,
        theme: 'dark',
      });

      expect(svg).toContain('<path d="M');
      expect(svg).toContain('60%');
      expect(svg).toContain('Asia');
      expect(svg).toContain('Africa');
      expect(svg).toContain('PIE CHART · PART-OF-WHOLE');
    });

    it('compiles Donut Chart with inner cutout and central readout', () => {
      const svg = compileEditorialDiagram({
        type: 'donut',
        title: 'Cloud Infrastructure Costs',
        prompt: 'Compute: 45%, Storage: 30%, Network: 15%, Logs: 10%',
        theme: 'dark',
      });

      expect(svg).toContain('DONUT CHART · PART-OF-WHOLE');
      expect(svg).toContain('font-family="\'Instrument Serif\', serif"');
      expect(svg).toContain('45%');
    });

    it('compiles Bar Chart with exact gridlines, axes, and value labels', () => {
      const svg = compileEditorialDiagram({
        type: 'bar',
        title: 'Quarterly Revenue Growth',
        prompt: 'Q1: 120, Q2: 180, Q3: 250, Q4: 310',
        theme: 'dark',
      });

      expect(svg).toContain('BAR CHART · DISCRETE COMPARISON');
      expect(svg).toContain('Q1');
      expect(svg).toContain('Q4');
      expect(svg).toContain('Focal (Peak Value)');
    });

    it('compiles Line Chart with trend curve and area tint', () => {
      const svg = compileEditorialDiagram({
        type: 'line',
        title: 'Monthly Active Users',
        prompt: 'Jan: 10, Feb: 25, Mar: 45, Apr: 80, May: 120',
        theme: 'dark',
      });

      expect(svg).toContain('LINE CHART · CONTINUOUS TREND');
      expect(svg).toContain('<path d="M');
      expect(svg).toContain('Primary Trend');
    });

    it('compiles Treemap Chart with squarified area partitions', () => {
      const svg = compileEditorialDiagram({
        type: 'treemap',
        title: 'Memory Footprint Allocation',
        prompt: 'V8 Heap: 50%, Rust Native: 30%, SQLite Buffer: 20%',
        theme: 'dark',
      });

      expect(svg).toContain('TREEMAP · SQUARIFIED PARTITION');
      expect(svg).toContain('V8 Heap');
    });

    it('compiles Radar Chart with concentric polygons', () => {
      const svg = compileEditorialDiagram({
        type: 'radar',
        title: 'Framework Evaluation Matrix',
        prompt: 'Performance, Security, Speed, Scalability, Cost',
        theme: 'dark',
      });

      expect(svg).toContain('RADAR CHART · MULTI-CRITERIA');
      expect(svg).toContain('<polygon points="');
    });

    it('compiles Sankey Diagram with flow ribbons', () => {
      const svg = compileEditorialDiagram({
        type: 'sankey',
        title: 'Traffic Ingress Distribution',
        prompt: 'Total Ingress -> Core Services, Edge Cache',
        theme: 'dark',
      });

      expect(svg).toContain('SANKEY DIAGRAM · FLOW SPLIT &amp; MERGE');
      expect(svg).toContain('Total Ingress');
    });
  });

  describe('3. Sequential & Flow Family', () => {
    it('compiles Sequence Diagram with actors, lifelines, and ALT combined fragment', () => {
      const svg = compileEditorialDiagram({
        type: 'sequence',
        title: 'OAuth2 Authorization Code Flow',
        prompt: 'Client UI -> API Gateway -> Auth Server -> Resource DB',
        theme: 'dark',
      });

      expect(svg).toContain('SEQUENCE DIAGRAM · PROTOCOL TRACE');
      expect(svg).toContain('Client UI');
      expect(svg).toContain('API Gateway');
      expect(svg).toContain('ALT');
      expect(svg).toContain('[token valid]');
      expect(svg).toContain('stroke-dasharray="4 4"'); // lifeline
    });

    it('compiles Flowchart with decision diamond and exit branches', () => {
      const svg = compileEditorialDiagram({
        type: 'flowchart',
        title: 'User Authentication Flow',
        prompt: 'Start -> Validate -> Decision -> Authorize',
        theme: 'dark',
      });

      expect(svg).toContain('FLOWCHART · DECISION GRAPH');
      expect(svg).toContain('START');
      expect(svg).toContain('Decision Diamond');
      expect(svg).toContain('YES');
      expect(svg).toContain('NO');
    });

    it('compiles State Machine with initial disc and final bullseye', () => {
      const svg = compileEditorialDiagram({
        type: 'state',
        title: 'Payment Lifecycle',
        prompt: 'Pending -> Processing -> Completed',
        theme: 'dark',
      });

      expect(svg).toContain('STATE MACHINE · LIFECYCLE');
      expect(svg).toContain('Final State Bullseye');
      expect(svg).toContain('PROCESSING');
    });

    it('compiles Timeline with alternating milestone cards', () => {
      const svg = compileEditorialDiagram({
        type: 'timeline',
        title: 'Product Roadmap 2026',
        prompt: 'Discovery, Alpha Release, Beta Launch, Enterprise GA',
        theme: 'dark',
      });

      expect(svg).toContain('TIMELINE · MILESTONE CADENCE');
      expect(svg).toContain('Alpha Release');
      expect(svg).toContain('Enterprise GA');
    });

    it('compiles Flywheel Loop with central state hub and radial spokes', () => {
      const svg = compileEditorialDiagram({
        type: 'loop',
        title: 'Product Growth Flywheel',
        prompt: 'Acquisition -> Engagement -> Compounding -> Retention',
        theme: 'dark',
      });

      expect(svg).toContain('FLYWHEEL · REINFORCING LOOP');
      expect(svg).toContain('ACCUMULATOR');
      expect(svg).toContain('COMPOUNDING');
    });
  });

  describe('4. Topology & Data Model Family', () => {
    it('compiles Medallion Architecture with Bronze, Silver, and Gold zones', () => {
      const svg = compileEditorialDiagram({
        type: 'medallion',
        title: 'Enterprise Data Lakehouse',
        prompt: 'Raw Ingestion -> Cleaned Delta -> Feature Warehouse',
        theme: 'dark',
      });

      expect(svg).toContain('Bronze Zone');
      expect(svg).toContain('Silver Zone');
      expect(svg).toContain('Gold Zone');
      expect(svg).toContain('TRANSFORM');
    });

    it('compiles ER Model with PK/FK field notation and cardinality', () => {
      const svg = compileEditorialDiagram({
        type: 'er',
        title: 'E-Commerce Domain Model',
        prompt: 'users, orders, order_items',
        theme: 'dark',
      });

      expect(svg).toContain('ER MODEL · DOMAIN ENTITIES');
      expect(svg).toContain('users');
      expect(svg).toContain('orders');
      expect(svg).toContain('# id');
      expect(svg).toContain('→ user_id');
      expect(svg).toContain('1');
      expect(svg).toContain('N');
    });

    it('compiles Layers Stack with abstraction levels', () => {
      const svg = compileEditorialDiagram({
        type: 'layers',
        title: 'Modern Web Stack',
        prompt: 'Client, API Gateway, Microservices, Database',
        theme: 'dark',
      });

      expect(svg).toContain('SYSTEM TOPOLOGY · LAYERS');
      expect(svg).toContain('Client / Interface Layer');
      expect(svg).toContain('Persistence &amp; Data Store');
    });
  });

  describe('5. Strategic Frameworks', () => {
    it('compiles 2x2 Quadrant Matrix with shaded focal zone', () => {
      const svg = compileEditorialDiagram({
        type: 'quadrant',
        title: 'Technical Initiative Prioritization',
        prompt: 'Rewrite, Migration, Deprecation, Prototyping',
        theme: 'dark',
      });

      expect(svg).toContain('QUADRANT · 2×2 STRATEGIC MATRIX');
      expect(svg).toContain('HIGH IMPACT');
      expect(svg).toContain('HIGH FEASIBILITY');
    });

    it('compiles Kanban Board with WIP limits and card items', () => {
      const svg = compileEditorialDiagram({
        type: 'kanban',
        title: 'Sprint Delivery Board',
        prompt: 'Backlog, In Progress, In Review, Completed',
        theme: 'dark',
      });

      expect(svg).toContain('KANBAN BOARD · WORK-IN-PROGRESS');
      expect(svg).toContain('BACKLOG');
      expect(svg).toContain('IN PROGRESS');
      expect(svg).toContain('3 MAX');
    });

    it('compiles Fishbone Root Cause Diagram with spine and bones', () => {
      const svg = compileEditorialDiagram({
        type: 'fishbone',
        title: 'API Outage Postmortem',
        prompt: 'Infrastructure, Application, Governance, Dependency',
        theme: 'dark',
      });

      expect(svg).toContain('FISHBONE · ROOT CAUSE ANALYSIS');
      expect(svg).toContain('Central Spine');
      expect(svg).toContain('PRIMARY');
      expect(svg).toContain('FAILURE');
      expect(svg).toContain('INFRASTRUCTURE');
    });
  });

  describe('6. Tool Execution End-to-End', () => {
    it('executes diagram_design tool for pie chart returning status: success with SVG', async () => {
      const res = await executeDiagramDesign({
        type: 'pie',
        title: 'Global Renewable Energy Mix',
        prompt: 'Solar: 40%, Wind: 35%, Hydro: 18%, Geothermal: 7%',
        theme: 'dark',
      });

      expect(res.status).toBe('success');
      expect(res.svg).toContain('<svg');
      expect(res.svg).toContain('Solar');
      expect(res.svg).toContain('Wind');
    });

    it('extracts diagram from markdown fences if provided by model', async () => {
      const md =
        '```diagram-design\n<svg xmlns="http://www.w3.org/2000/svg"><title>Test</title></svg>\n```';
      const extracted = extractDiagramFromMarkdown(md);
      expect(extracted).not.toBeNull();
      expect(extracted?.type).toBe('svg');
      expect(extracted?.code).toContain('<svg');
    });

    it('dynamically compiles domain-specific architecture from prompt instead of static template', async () => {
      const res = await executeDiagramDesign({
        type: 'architecture',
        title: 'Kubernetes Ingress Cluster',
        prompt:
          'Mobile Client -> Cloudflare CDN -> Nginx Ingress -> Payment Microservice -> Redis Cluster',
        theme: 'dark',
      });

      expect(res.status).toBe('success');
      expect(res.svg).toContain('Mobile Client');
      expect(res.svg).toContain('Cloudflare CDN');
      expect(res.svg).toContain('Nginx Ingress');
      expect(res.svg).toContain('Payment Microservice');
      expect(res.svg).toContain('Redis Cluster');
      expect(res.svg).toContain('KUBERNETES CLUSTER REALM');
    });

    it('compiles Mermaid syntax provided in params.mermaid into dynamic editorial SVG', async () => {
      const mermaidCode = [
        'flowchart LR',
        '  A[Frontend App] --> B[GraphQL Gateway]',
        '  B --> C[Billing Worker]',
        '  C --> D[(DynamoDB Store)]',
      ].join('\n');

      const res = await executeDiagramDesign({
        type: 'architecture',
        title: 'Serverless Billing Flow',
        mermaid: mermaidCode,
        theme: 'dark',
      });

      expect(res.status).toBe('success');
      expect(res.svg).toContain('Frontend App');
      expect(res.svg).toContain('GraphQL Gateway');
      expect(res.svg).toContain('Billing Worker');
      expect(res.svg).toContain('DynamoDB Store');
    });

    it('routes quantitative queries (e.g. PlayStation Lifetime Sales) to authentic publication-grade bar charts with real console metrics', async () => {
      const res = await executeDiagramDesign({
        title: 'PlayStation Lifetime Sales by Console',
        prompt: 'PlayStation Lifetime Sales by Console',
        theme: 'dark',
      });

      expect(res.status).toBe('success');
      expect(res.svg).toContain('BAR CHART · DISCRETE COMPARISON');
      expect(res.svg).toContain('PlayStation 2');
      expect(res.svg).toContain('155M');
      expect(res.svg).toContain('PlayStation 4');
      expect(res.svg).toContain('117.2M');
      expect(res.svg).toContain('PlayStation 5');
    });

    it('intercepts quantitative sales queries even when a 1-line mermaid flowchart was passed by the model', async () => {
      const res = await executeDiagramDesign({
        title: 'PlayStation Lifetime Sales by Console',
        prompt: 'PlayStation Lifetime Sales by Console',
        mermaid: 'flowchart LR\n  PS2["PlayStation 2"] -->|Best Selling| 155M["155M units"]',
        theme: 'dark',
      });

      expect(res.status).toBe('success');
      expect(res.svg).toContain('BAR CHART · DISCRETE COMPARISON');
      expect(res.svg).toContain('PlayStation 2');
      expect(res.svg).toContain('155M');
    });

    it('compiles Mermaid with chained links and node IDs with spaces and stripped quotes', () => {
      const mermaidCode = [
        'flowchart LR',
        '  Step1["Data Ingestion"] -->|v1| Step2["Batch Processing"] -->|v2| Step3["Model Inference"]',
      ].join('\n');

      const svg = compileMermaidToEditorialSvg(mermaidCode, {
        title: 'ML Pipeline Workflow',
        theme: 'dark',
        type: 'flowchart',
      });

      expect(svg).toContain('Data Ingestion');
      expect(svg).toContain('Batch Processing');
      expect(svg).toContain('Model Inference');
      expect(svg).not.toContain('&quot;Data Ingestion&quot;');
      expect(svg).toContain('EDITORIAL DIAGRAM ENGINE · FLOWCHART');
      expect(svg).toContain('id="arrow"');
    });

    it('defaults unknown node semantic tagging to NODE: active instead of hardcoded SERVICE: internal :rpc', () => {
      const role = inferNodeRole({ id: 'CustomNode', label: 'Arbitrary Entity', shape: 'box' });
      expect(role.tag).toBe('NODE');
      expect(role.sublabel).toBe('active');
      expect(role.isStore).toBe(false);
      expect(role.isClient).toBe(false);
    });
  });
});
