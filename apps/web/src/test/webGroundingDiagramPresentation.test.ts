/**
 * @file apps/web/src/test/webGroundingDiagramPresentation.test.ts
 * @description Comprehensive verification suite for real-time web search grounding
 *              in diagram and presentation generation workflows.
 */

import { describe, it, expect } from 'vitest';
import {
  toolExecutor,
  DIAGRAM_DESIGN_TOOL_DEF,
  CREATE_PRESENTATION_TOOL_DEF,
  buildPresentationSystemPrompt,
  parseSlidevMarkdown,
} from '../tools';
import { buildDiagramSystemPrompt } from '../features/diagrams';
import {
  isPresentationPrompt,
  isDiagramPrompt,
  requiresRealTimeGrounding,
  detectPromptCategory,
} from '../core/prompts/classifier';
import { distillSearchQuery } from '../shared/querySynthesizer';
import {
  enrichPipelineSystemInstruction,
  filterPipelineTools,
} from '../features/chat/hooks/pipelineDirectives';

describe('Real-Time Web Grounding for Diagrams and Presentations', () => {
  describe('Intent Detection & Grounding Requirements', () => {
    it('accurately identifies presentation requests as requiring real-time web grounding', () => {
      const queries = [
        'create a presentation on latest quantum computing breakthroughs',
        'make a slide deck about Q1 2026 AI market trends',
        'generate a slidev presentation on modern kubernetes security',
        'build a pitch deck for autonomous AI agents',
      ];

      for (const q of queries) {
        expect(isPresentationPrompt(q)).toBe(true);
        expect(requiresRealTimeGrounding(q)).toBe(true);
        expect(detectPromptCategory(q)).toBe('presentation');
      }
    });

    it('accurately identifies diagram requests as requiring real-time web grounding', () => {
      const queries = [
        'draw an architecture diagram of kafka event streaming with kraft',
        'create a diagram of next.js 15 app router caching layers',
        'generate a sequence diagram for oauth2 PKCE flow',
        'visualize the microservices topology of modern payments platform',
      ];

      for (const q of queries) {
        expect(isDiagramPrompt(q)).toBe(true);
        expect(requiresRealTimeGrounding(q)).toBe(true);
        expect(detectPromptCategory(q)).toBe('diagram');
      }
    });

    it('distills clean search queries from diagram and presentation prompts', () => {
      expect(distillSearchQuery('create a presentation on NVIDIA Blackwell GPU architecture')).toBe(
        'NVIDIA Blackwell GPU architecture'
      );

      expect(
        distillSearchQuery('draw an architecture diagram of Kubernetes v1.31 components')
      ).toBe('Kubernetes v1.31 components');

      expect(
        distillSearchQuery('make a slide deck about global semiconductor manufacturing 2026')
      ).toBe('global semiconductor manufacturing 2026');
    });
  });

  describe('System Prompt Grounding Directives', () => {
    it('buildPresentationSystemPrompt mandates real-time web research grounding and Slidev grammar', () => {
      const prompt = buildPresentationSystemPrompt('Generative AI Hardware');

      expect(prompt).toContain('Mandatory Real-Time Web Research & Fact Grounding');
      expect(prompt).toContain('web_search');
      expect(prompt).toContain('create_presentation');
      expect(prompt).toContain('Slidev Grammar & Structure Contract');
      expect(prompt).toContain('layout: cover');
      expect(prompt).toContain('layout: two-cols');
      expect(prompt).toContain('::right::');
      expect(prompt).toContain('<!-- note: ... -->');
    });

    it('buildDiagramSystemPrompt mandates real-time architecture grounding and technical precision', () => {
      const prompt = buildDiagramSystemPrompt({ type: 'architecture', theme: 'dark' });

      expect(prompt).toContain('Real-Time Web Research & Technical Grounding');
      expect(prompt).toContain('Domain Precision & Zero-Hallucination');
      expect(prompt).toContain('web_search');
      expect(prompt).toContain('diagram_design');
      expect(prompt).toContain('4px Grid Rule');
      expect(prompt).toContain('```diagram-design');
    });
  });

  describe('Tool Schemas & Grounding Parameters', () => {
    it('diagram_design tool schema includes web_research, sources, and search_query', () => {
      const props = DIAGRAM_DESIGN_TOOL_DEF.parameters.properties;
      expect(props.web_research).toBeDefined();
      expect(props.web_research.type).toBe('string');
      expect(props.sources).toBeDefined();
      expect(props.sources.type).toBe('array');
      expect(props.search_query).toBeDefined();
      expect(props.search_query.type).toBe('string');
    });

    it('create_presentation tool schema includes web_research, sources, and search_query', () => {
      const props = CREATE_PRESENTATION_TOOL_DEF.parameters.properties;
      expect(props.web_research).toBeDefined();
      expect(props.web_research.type).toBe('string');
      expect(props.sources).toBeDefined();
      expect(props.sources.type).toBe('array');
      expect(props.search_query).toBeDefined();
      expect(props.search_query.type).toBe('string');
    });
  });

  describe('Execution & Grounding Integration in ToolExecutor', () => {
    it('executes diagram_design with web_research and sources, preserving them in output', async () => {
      const res = await toolExecutor.executeSingle({
        id: 'call_diag_test',
        name: 'diagram_design',
        arguments: {
          title: 'Postgres Distributed Consensus',
          prompt: 'Raft consensus over streaming replication',
          web_research:
            'Patroni with etcd orchestrates HA PostgreSQL leader election and switchover.',
          sources: ['https://github.com/patroni/patroni'],
          mermaid:
            'flowchart LR\netcd[etcd Quorum] --> Leader[PostgreSQL Primary]\nLeader --> Standby[Streaming Replica]',
        },
        rawArguments: '{}',
      });

      expect(res.status).toBe('success');
      expect(res.content.title).toBe('Postgres Distributed Consensus');
      expect(res.content.webResearch).toContain('Patroni with etcd');
      expect(res.content.sources).toContain('https://github.com/patroni/patroni');
      expect(res.content.svg).toContain('PostgreSQL Primary');
      expect(res.content.svg).toContain('Streaming Replica');
    });

    it('executes create_presentation with web_research, appending references slide and notes', async () => {
      const res = await toolExecutor.executeSingle({
        id: 'call_pres_test',
        name: 'create_presentation',
        arguments: {
          title: 'Global Energy Transition 2026',
          topic: 'Solar and Wind Capacity Growth',
          web_research:
            'Solar PV capacity exceeded 2,000 GW worldwide in 2025, accounting for 60% of new capacity.',
          sources: ['https://iea.org/reports/renewables-2025'],
          slides_content: `---
layout: cover
---
# Renewable Energy 2026
### Global Solar and Wind Expansion

---
layout: fact
---
# 2,000 GW
Global solar PV capacity surpassed milestone
`,
        },
        rawArguments: '{}',
      });

      expect(res.status).toBe('success');
      expect(res.content.title).toBe('Global Energy Transition 2026');
      expect(res.content.webResearch).toContain('2,000 GW');
      expect(res.content.sources).toContain('https://iea.org/reports/renewables-2025');
      expect(res.content.slidev).toContain('Sources & References');
      expect(res.content.slidev).toContain('https://iea.org/reports/renewables-2025');

      const parsedDeck = parseSlidevMarkdown(res.content.slidev);
      expect(parsedDeck.slides.length).toBe(3);
    });
  });

  describe('Pipeline Directives & Tool Filtering Prioritization', () => {
    const mockStandardTools = [
      { function: { name: 'diagram_design' } },
      { function: { name: 'create_diagram' } },
      { function: { name: 'create_presentation' } },
      { function: { name: 'web_search' } },
      { function: { name: 'terminal' } },
    ];

    describe('enrichPipelineSystemInstruction', () => {
      it('mandates diagram generation as PRIMARY and excludes media integration when web search results exist', () => {
        const instruction = enrichPipelineSystemInstruction({
          prompt: 'draw an architecture diagram of kafka event streaming with kraft',
          promptCat: 'diagram',
          isDiagramReq: true,
          isPresentationReq: false,
          isExplicitMediaSearch: false,
          webSearchResults:
            'Apache Kafka 3.9 KRaft removes ZooKeeper dependency using Raft consensus.',
        });

        // Diagram directives must be present
        expect(instruction).toContain(
          '[PRIMARY DELIVERABLE: MANDATORY DIAGRAM GENERATION (NON-NEGOTIABLE)]'
        );
        expect(instruction).toContain('```diagram-design');
        expect(instruction).toContain('diagram_design');
        expect(instruction).toContain('STRICTLY FORBIDDEN: Do NOT output a list of search results');

        // Media embedding directives must NOT overwhelm or be requested
        expect(instruction).not.toContain('MEDIA INTEGRATION & THOROUGH EXPLANATION (CRITICAL)');
        expect(instruction).not.toContain('YouTube Video: Video Title');

        // Technical grounding must be present
        expect(instruction).toContain('Live Research & Technical Grounding Guidelines');
        expect(instruction).toContain('Accurately reflect verified real-world architectures');
      });

      it('mandates presentation generation as PRIMARY and excludes media integration when web search results exist', () => {
        const instruction = enrichPipelineSystemInstruction({
          prompt: 'create a presentation on AI infrastructure trends',
          promptCat: 'presentation',
          isDiagramReq: false,
          isPresentationReq: true,
          isExplicitMediaSearch: false,
          webSearchResults: 'NVIDIA H100 and B200 shipments grew 120% YoY in enterprise clusters.',
        });

        // Presentation directives must be present
        expect(instruction).toContain(
          '[PRIMARY DELIVERABLE: MANDATORY PRESENTATION GENERATION (NON-NEGOTIABLE)]'
        );
        expect(instruction).toContain('```slidev');
        expect(instruction).toContain('create_presentation');
        expect(instruction).toContain('STRICTLY FORBIDDEN: Do NOT output a list of search results');

        // Media embedding directives must NOT overwhelm or be requested
        expect(instruction).not.toContain('MEDIA INTEGRATION & THOROUGH EXPLANATION (CRITICAL)');
        expect(instruction).not.toContain('YouTube Video: Video Title');

        // Presentation grounding must be present
        expect(instruction).toContain('Live Research & Technical Grounding Guidelines');
        expect(instruction).toContain('Synthesize executive-grade slides');
      });

      it('includes media integration for explicit media search requests without diagram/presentation intent', () => {
        const instruction = enrichPipelineSystemInstruction({
          prompt: 'show photos and videos of the James Webb Space Telescope latest discovery',
          promptCat: 'websearch',
          isDiagramReq: false,
          isPresentationReq: false,
          isExplicitMediaSearch: true,
          webSearchResults:
            'JWST discovered ancient galaxies formed 300 million years after the Big Bang.',
        });

        // Media integration is appropriate for explicit media search
        expect(instruction).toContain('MEDIA INTEGRATION (EXPLICIT USER REQUEST ONLY)');
        expect(instruction).toContain('![Descriptive Caption](image_url)');
        expect(instruction).toContain('[YouTube Video: Video Title](video_url)');

        // Mandatory diagram/presentation deliverables must NOT be present
        expect(instruction).not.toContain('[PRIMARY DELIVERABLE: MANDATORY DIAGRAM GENERATION');
        expect(instruction).not.toContain(
          '[PRIMARY DELIVERABLE: MANDATORY PRESENTATION GENERATION'
        );
      });

      it('enforces text-first direct response and excludes media integration when media is not explicitly requested', () => {
        const instruction = enrichPipelineSystemInstruction({
          prompt: 'what is the James Webb Space Telescope latest discovery',
          promptCat: 'websearch',
          isDiagramReq: false,
          isPresentationReq: false,
          isExplicitMediaSearch: false,
          webSearchResults:
            'JWST discovered ancient galaxies formed 300 million years after the Big Bang.',
        });

        // Must enforce text-first and exclude media integration
        expect(instruction).toContain('TEXT-FIRST DIRECT RESPONSE');
        expect(instruction).toContain('DO NOT embed images or video links');
        expect(instruction).not.toContain('MEDIA INTEGRATION (NATURAL & CONCISE)');
      });

      it('enforces live grounding and primary deliverable when search results are not yet present', () => {
        const diagInstruction = enrichPipelineSystemInstruction({
          prompt: 'draw a sequence diagram for OAuth2 authorization code flow',
          promptCat: 'diagram',
          isDiagramReq: true,
          isPresentationReq: false,
          isExplicitMediaSearch: false,
        });

        expect(diagInstruction).toContain('[Mandatory Real-Time Web Grounding]');
        expect(diagInstruction).toContain(
          '[PRIMARY DELIVERABLE: MANDATORY DIAGRAM GENERATION (NON-NEGOTIABLE)]'
        );
        expect(diagInstruction).not.toContain(
          'MEDIA INTEGRATION & THOROUGH EXPLANATION (CRITICAL)'
        );

        const presInstruction = enrichPipelineSystemInstruction({
          prompt: 'make a pitch deck for autonomous AI agents',
          promptCat: 'presentation',
          isDiagramReq: false,
          isPresentationReq: true,
          isExplicitMediaSearch: false,
        });

        expect(presInstruction).toContain('[Mandatory Real-Time Web Grounding]');
        expect(presInstruction).toContain(
          '[PRIMARY DELIVERABLE: MANDATORY PRESENTATION GENERATION (NON-NEGOTIABLE)]'
        );
        expect(presInstruction).not.toContain(
          'MEDIA INTEGRATION & THOROUGH EXPLANATION (CRITICAL)'
        );
      });

      it('strictly maintains diagram or presentation priority even if user prompt mentions pictures or images', () => {
        const presWithImagesInstruction = enrichPipelineSystemInstruction({
          prompt: 'make a ppt on space exploration with pictures of galaxies',
          promptCat: 'presentation',
          isDiagramReq: false,
          isPresentationReq: true,
          isExplicitMediaSearch: true,
          webSearchResults: 'Hubble and JWST deep field image data.',
        });

        expect(presWithImagesInstruction).toContain(
          '[PRIMARY DELIVERABLE: MANDATORY PRESENTATION GENERATION (NON-NEGOTIABLE)]'
        );
        expect(presWithImagesInstruction).not.toContain(
          'MEDIA INTEGRATION & THOROUGH EXPLANATION (CRITICAL)'
        );
        expect(presWithImagesInstruction).not.toContain('[Web Research & Media Guidelines]');

        const diagWithImagesInstruction = enrichPipelineSystemInstruction({
          prompt: 'draw a diagram showing images of the network layout',
          promptCat: 'diagram',
          isDiagramReq: true,
          isPresentationReq: false,
          isExplicitMediaSearch: true,
          webSearchResults: 'Network topologies and gateway specs.',
        });

        expect(diagWithImagesInstruction).toContain(
          '[PRIMARY DELIVERABLE: MANDATORY DIAGRAM GENERATION (NON-NEGOTIABLE)]'
        );
        expect(diagWithImagesInstruction).not.toContain(
          'MEDIA INTEGRATION & THOROUGH EXPLANATION (CRITICAL)'
        );
        expect(diagWithImagesInstruction).not.toContain('[Web Research & Media Guidelines]');
      });

      it('enforces authentic media directive and forbids diagram/chart generation for explicit media requests', () => {
        const instruction = enrichPipelineSystemInstruction({
          prompt: 'give me photos of deep ocean hydrothermal vents',
          promptCat: 'research',
          isDiagramReq: false,
          isPresentationReq: false,
          isExplicitMediaSearch: true,
          webSearchResults: 'Hydrothermal vents host unique chemosynthetic ecosystems.',
        });

        expect(instruction).toContain('[Web Research & Media Guidelines]:');
        expect(instruction).toContain('STRICTLY FORBIDDEN: Do NOT invoke `diagram_design`');
        expect(instruction).toContain('QuickChart');
        expect(instruction).not.toContain('[PRIMARY DELIVERABLE: MANDATORY DIAGRAM GENERATION');
        expect(instruction).not.toContain(
          '[PRIMARY DELIVERABLE: MANDATORY PRESENTATION GENERATION'
        );
      });
    });

    describe('filterPipelineTools', () => {
      it('restricts tools for diagram requests and excludes web_search if search results already exist', () => {
        const tools = filterPipelineTools(mockStandardTools, {
          isCoderMode: false,
          isDiagramTarget: true,
          isPresentationTarget: false,
          webSearchResults: 'Kafka KRaft documentation',
        });

        const names = tools.map((t) => t.function.name);
        expect(names).toContain('diagram_design');
        expect(names).toContain('create_diagram');
        expect(names).not.toContain('create_presentation');
        expect(names).not.toContain('web_search');
      });

      it('allows web_search for diagram requests if search results are not yet present', () => {
        const tools = filterPipelineTools(mockStandardTools, {
          isCoderMode: false,
          isDiagramTarget: true,
          isPresentationTarget: false,
          webSearchResults: undefined,
        });

        const names = tools.map((t) => t.function.name);
        expect(names).toContain('diagram_design');
        expect(names).toContain('create_diagram');
        expect(names).toContain('web_search');
        expect(names).not.toContain('create_presentation');
      });

      it('restricts tools for presentation requests and excludes web_search if search results already exist', () => {
        const tools = filterPipelineTools(mockStandardTools, {
          isCoderMode: false,
          isDiagramTarget: false,
          isPresentationTarget: true,
          webSearchResults: 'AI Market Data',
        });

        const names = tools.map((t) => t.function.name);
        expect(names).toContain('create_presentation');
        expect(names).not.toContain('diagram_design');
        expect(names).not.toContain('create_diagram');
        expect(names).not.toContain('web_search');
      });

      it('excludes diagram and presentation tools for explicit media requests', () => {
        const tools = filterPipelineTools(mockStandardTools, {
          isCoderMode: false,
          isDiagramTarget: false,
          isPresentationTarget: false,
          isExplicitMediaSearch: true,
          webSearchResults: undefined,
        });

        const names = tools.map((t) => t.function.name);
        expect(names).not.toContain('diagram_design');
        expect(names).not.toContain('create_diagram');
        expect(names).not.toContain('create_presentation');
        expect(names).toContain('web_search');
      });

      it('excludes web_search for explicit media requests when search results already exist', () => {
        const tools = filterPipelineTools(mockStandardTools, {
          isCoderMode: false,
          isDiagramTarget: false,
          isPresentationTarget: false,
          isExplicitMediaSearch: true,
          webSearchResults: 'Existing media research results',
        });

        const names = tools.map((t) => t.function.name);
        expect(names).not.toContain('diagram_design');
        expect(names).not.toContain('create_diagram');
        expect(names).not.toContain('create_presentation');
        expect(names).not.toContain('web_search');
      });

      it('returns all standard tools when in coder mode', () => {
        const tools = filterPipelineTools(mockStandardTools, {
          isCoderMode: true,
          isDiagramTarget: true,
          isPresentationTarget: false,
        });

        expect(tools.length).toBe(mockStandardTools.length);
      });
    });
  });
});
