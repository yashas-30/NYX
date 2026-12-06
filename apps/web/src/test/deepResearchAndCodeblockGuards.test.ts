/**
 * @file apps/web/src/test/deepResearchAndCodeblockGuards.test.ts
 * @description Comprehensive unit & integration tests verifying:
 *  1. Deep Research Dossier directives and anti-codeblock mandates in pipelineDirectives.
 *  2. Multi-vector decomposition, rich context assembly, and fallback resilience in executeDeepResearch.
 *  3. ToolCallCard action labels and drawer telemetry for deep_research.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { enrichPipelineSystemInstruction } from '../features/chat/hooks/pipelineDirectives';
import { executeDeepResearch } from '../features/chat/hooks/useChatPipeline';
import { formatToolAction } from '../features/chat/components/message-list/ToolCallCard';

// Mock Tauri invoke
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

import { invoke } from '@tauri-apps/api/core';

describe('Deep Research Directives & Pipeline Engine', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('enrichPipelineSystemInstruction with Deep Research', () => {
    it('injects publication-grade dossier specification and anti-codeblock mandate when isDeepResearch is true', () => {
      const result = enrichPipelineSystemInstruction({
        prompt: 'Analyze quantum annealing vs gate-based quantum computers in 2026',
        isDiagramReq: false,
        isPresentationReq: false,
        isExplicitMediaSearch: false,
        isDeepResearch: true,
        webSearchResults:
          '[Source 1] Quantum Review\nURL: https://example.com/quantum\nContent: Details on qubits.',
        now: new Date('2026-09-27T00:00:00Z'),
      });

      // Must include temporal anchor
      expect(result).toContain('[Temporal Anchor]: The current date is 2026-09-27.');

      // Must include Deep Research Dossier specification
      expect(result).toContain('DEEP RESEARCH DOSSIER SPECIFICATION (NON-NEGOTIABLE)');
      expect(result).toContain('# Executive Summary & Strategic Takeaways');
      expect(result).toContain('## Core Architecture & Technical Foundations');
      expect(result).toContain('## Comparative Matrix & Quantitative Benchmarks');
      expect(result).toContain('## Critical Evaluation, Trade-offs & Limitations');
      expect(result).toContain('## Future Trajectory & Strategic Outlook');
      expect(result).toContain('## Verified Sources & References');

      // Must enforce inline citations
      expect(result).toContain(
        'Every factual assertion, statistical figure, benchmark result, or architecture claim MUST include inline bracketed citations e.g. [1], [2]'
      );

      // Must strictly mandate anti-codeblock rule to prevent unwanted side panel pop-ups
      expect(result).toContain('ANTI-CODEBLOCK MANDATE');
      expect(result).toContain(
        'NEVER enclose the entire document or major sections in a ```markdown or generic code fence'
      );

      // Must include end-of-prompt recency enforcement
      expect(result).toContain(
        '[PRIMARY DELIVERABLE: PUBLICATION-GRADE DEEP RESEARCH DOSSIER (NON-NEGOTIABLE)]'
      );
    });

    it('uses standard direct response directives when isDeepResearch is false', () => {
      const result = enrichPipelineSystemInstruction({
        prompt: 'What is the capital of France?',
        isDiagramReq: false,
        isPresentationReq: false,
        isExplicitMediaSearch: false,
        isDeepResearch: false,
        webSearchResults:
          '[Source 1] Paris Overview\nURL: https://example.com/paris\nContent: Paris is the capital.',
      });

      expect(result).toContain(
        'TEXT-FIRST DIRECT RESPONSE: Focus 100% on directly answering the user question'
      );
      expect(result).not.toContain('DEEP RESEARCH DOSSIER SPECIFICATION');
      expect(result).not.toContain('[PRIMARY DELIVERABLE: PUBLICATION-GRADE DEEP RESEARCH DOSSIER');
    });
  });

  describe('executeDeepResearch workflow and resilience', () => {
    it('decomposes inquiry into 4 orthogonal vectors, runs concurrent searches and synthesizes evidence', async () => {
      const mockInvoke = vi.mocked(invoke);
      const stepsLogged: string[] = [];

      // 1. Mock decomposition response
      mockInvoke.mockImplementation(async (cmd: string, args?: any) => {
        if (cmd === 'llm_oneshot_request') {
          const content = args?.req?.messages?.[0]?.content || '';
          if (content.includes('Principal Deep Research Director')) {
            return JSON.stringify([
              'quantum error correction physical qubit overhead',
              'neutral atom quantum computing benchmarks 2026',
              'topological qubits majorana decoherence limits',
              'commercial quantum cloud roadmap ibm quera',
            ]);
          }
          if (content.includes('Investigative Research Lead')) {
            return JSON.stringify(['surface codes threshold fidelity 99.9% 2026']);
          }
        }
        if (cmd === 'search_web_command') {
          const q = args?.query || '';
          return `[Source] Results for ${q}\nURL: https://arxiv.org/abs/${encodeURIComponent(q)}\nContent: Deep findings about ${q}`;
        }
        return '';
      });

      const output = await executeDeepResearch(
        'state of quantum computing in 2026',
        'gemini-2.5-flash',
        'gemini',
        'test-key',
        'duckduckgo',
        (step) => stepsLogged.push(step)
      );

      // Verify steps were reported
      expect(stepsLogged.some((s) => s.includes('Decomposing'))).toBe(true);
      expect(stepsLogged.some((s) => s.includes('Tier 1'))).toBe(true);
      expect(stepsLogged.some((s) => s.includes('Tier 2'))).toBe(true);
      expect(stepsLogged.some((s) => s.includes('Synthesizing findings'))).toBe(true);

      // Verify decomposition queries
      expect(output.tier1Queries.length).toBe(4);
      expect(output.tier2Queries.length).toBe(1);
      expect(output.citations.length).toBeGreaterThan(0);
      expect(output.context).toContain('[DEEP RESEARCH MULTI-TIER DOSSIER CONTEXT]');
      expect(output.context).toContain('Verified Sources Index:');
    });

    it('gracefully falls back to 4 orthogonal domain vectors if oneshot LLM decomposition fails', async () => {
      const mockInvoke = vi.mocked(invoke);

      mockInvoke.mockImplementation(async (cmd: string) => {
        if (cmd === 'llm_oneshot_request') {
          throw new Error('Network timeout');
        }
        if (cmd === 'search_web_command') {
          return '[Source] Fallback search result\nURL: https://example.com/source\nContent: Valid data.';
        }
        return '';
      });

      const output = await executeDeepResearch(
        'next-gen battery technology',
        'local-model',
        'ollama',
        '',
        'duckduckgo'
      );

      // Even on LLM failure, it must decompose into 4 orthogonal vectors rather than collapsing to a single search
      expect(output.tier1Queries.length).toBe(4);
      expect(output.tier1Queries[0]).toContain('technical architecture mechanism specification');
      expect(output.tier1Queries[1]).toContain('benchmarks performance comparison metrics');
      expect(output.tier1Queries[2]).toContain('trade-offs limitations critical failure modes');
      expect(output.tier1Queries[3]).toBe('next-gen battery technology');

      // Tier 2 should also have fallback query
      expect(output.tier2Queries.length).toBe(1);
      expect(output.tier2Queries[0]).toContain('state of the art evaluation analysis');
      expect(output.citations).toContain('https://example.com/source');
    });
  });

  describe('ToolCallCard formatToolAction for deep_research', () => {
    it('formats active step and completed state accurately', () => {
      const runningAction = formatToolAction(
        'deep_research',
        JSON.stringify({ query: 'test', currentStep: 'Tier 1: Searching 4 vectors…' }),
        'running'
      );
      expect(runningAction.label).toBe('Tier 1: Searching 4 vectors…');
      expect(runningAction.orbState).toBe('searching');

      const completedAction = formatToolAction(
        'deep_research',
        JSON.stringify({ query: 'test' }),
        'completed'
      );
      expect(completedAction.label).toBe('Deep research complete');
      expect(completedAction.orbState).toBe('searching');
    });
  });
});
