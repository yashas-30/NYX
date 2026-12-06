/**
 * @file apps/web/src/test/autonomousResearchEngine.test.ts
 * @description Unit tests for the Exhaustive Autonomous Deep Research Engine.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  executeAutonomousResearch,
  generateFallbackVectors,
  extractUrlsFromText,
  getDomainFromUrl,
} from '../features/chat/services/autonomousResearchEngine';

// Mock Tauri invoke
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

import { invoke } from '@tauri-apps/api/core';

describe('Exhaustive Autonomous Research Engine', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Utility Functions', () => {
    it('extracts and deduplicates clean URLs from mixed scraped text', () => {
      const text = `
        Here is a link URL: https://arxiv.org/abs/2401.00001 and duplicate URL: https://arxiv.org/abs/2401.00001
        Also check out https://github.com/nyx/engine and https://github.com/nyx/engine/
      `;
      const urls = extractUrlsFromText(text);
      expect(urls).toContain('https://arxiv.org/abs/2401.00001');
      expect(urls).toContain('https://github.com/nyx/engine');
      // Must be deduplicated
      expect(urls.filter((u) => u === 'https://arxiv.org/abs/2401.00001').length).toBe(1);
    });

    it('extracts domain names accurately', () => {
      expect(getDomainFromUrl('https://www.nature.com/articles/s41586-024')).toBe('nature.com');
      expect(getDomainFromUrl('https://docs.kernel.org/subsystem/sched')).toBe('docs.kernel.org');
    });

    it('generates 4 orthogonal fallback vectors spanning architecture, benchmarks, failure modes, and core prompt', () => {
      const vectors = generateFallbackVectors('quantum neuromorphic computing', 4);
      expect(vectors.length).toBe(4);
      expect(vectors[0].theme).toContain('Architecture');
      expect(vectors[0].query).toContain('technical architecture mechanism specification');
      expect(vectors[1].theme).toContain('Benchmarks');
      expect(vectors[1].query).toContain('benchmarks performance comparison metrics');
      expect(vectors[2].theme).toContain('Failure Modes');
      expect(vectors[2].query).toContain('trade-offs limitations critical failure modes');
      expect(vectors[3].theme).toContain('Core Query');
      expect(vectors[3].query).toBe('quantum neuromorphic computing');
    });
  });

  describe('executeAutonomousResearch Pipeline Execution', () => {
    it('executes the full multi-stage autonomous research loop with discrepancy detection and citation indexing', async () => {
      const mockInvoke = vi.mocked(invoke);
      const stepsLogged: string[] = [];

      mockInvoke.mockImplementation(async (cmd: string, args?: any) => {
        if (cmd === 'llm_oneshot_request') {
          const content = args?.req?.messages?.[0]?.content || '';
          if (content.includes('Principal Deep Research Director')) {
            return JSON.stringify([
              {
                theme: 'Core Architecture',
                query: 'quantum state preparation decoherence formulas',
              },
              { theme: 'Benchmarks & Throughput', query: 'qubit gate fidelity benchmarks 2026' },
              { theme: 'Failure Modes', query: 'quantum crosstalk error mitigation barriers' },
              { theme: 'Production Systems', query: 'commercial qpu deployments ibm google quera' },
            ]);
          }
          if (content.includes('Investigative Research Lead')) {
            return JSON.stringify({
              discrepancies: [
                'Source 1 claims 99.9% 2-qubit fidelity under surface code, while Source 2 notes fidelity drops below 98.5% with >50 qubits.',
              ],
              followupQueries: ['crosstalk fidelity degradation 100 qubits 2026'],
            });
          }
        }
        if (cmd === 'search_web_command') {
          const q = args?.query || '';
          return `[Source] Findings for ${q}\nURL: https://arxiv.org/abs/${encodeURIComponent(q)}\nContent: Comprehensive metrics on ${q}`;
        }
        return '';
      });

      const result = await executeAutonomousResearch({
        prompt: 'state of quantum error correction in 2026',
        modelId: 'gemini-2.5-flash',
        provider: 'gemini',
        apiKey: 'test-key',
        searchProvider: 'duckduckgo',
        maxVectors: 4,
        onStep: (step) => stepsLogged.push(step),
      });

      // Verification of Stage execution
      expect(stepsLogged.some((s) => s.includes('Stage 1/4'))).toBe(true);
      expect(stepsLogged.some((s) => s.includes('Stage 2/4'))).toBe(true);
      expect(stepsLogged.some((s) => s.includes('Stage 3/4'))).toBe(true);
      expect(stepsLogged.some((s) => s.includes('Stage 4/4'))).toBe(true);
      expect(stepsLogged.some((s) => s.includes('Synthesizing findings'))).toBe(true);

      // Verification of vectors and queries
      expect(result.vectors.length).toBe(4);
      expect(result.tier1Queries.length).toBe(4);
      expect(result.tier2Queries.length).toBe(1);
      expect(result.tier2Queries[0]).toBe('crosstalk fidelity degradation 100 qubits 2026');

      // Verification of discrepancy detection
      expect(result.discrepancies.length).toBe(1);
      expect(result.discrepancies[0]).toContain('Source 1 claims 99.9%');

      // Verification of context and citations
      expect(result.citations.length).toBeGreaterThan(0);
      expect(result.context).toContain('[EXHAUSTIVE AUTONOMOUS DEEP RESEARCH CORPUS]');
      expect(result.context).toContain(
        '[Cross-Source Discrepancies & Conflicting Evidence Detected]'
      );
      expect(result.context).toContain('Verified Sources Index:');

      // Verification of telemetry stats
      expect(result.stats.scannedCount).toBeGreaterThan(0);
      expect(result.stats.scrapedCount).toBeGreaterThan(0);
      expect(result.stats.characterCount).toBeGreaterThan(500);
    });

    it('handles LLM failure gracefully, falling back to heuristics without crashing', async () => {
      const mockInvoke = vi.mocked(invoke);

      mockInvoke.mockImplementation(async (cmd: string) => {
        if (cmd === 'llm_oneshot_request') {
          throw new Error('Provider rate limit');
        }
        if (cmd === 'search_web_command') {
          return '[Source] Fallback Result\nURL: https://example.com/doc\nContent: Valid empirical data.';
        }
        return '';
      });

      const result = await executeAutonomousResearch({
        prompt: 'solid state battery energy density',
        modelId: 'gemini-2.5-flash',
        provider: 'gemini',
        apiKey: '',
        searchProvider: 'duckduckgo',
        maxVectors: 4,
      });

      expect(result.tier1Queries.length).toBe(4);
      expect(result.tier2Queries.length).toBe(1);
      expect(result.citations).toContain('https://example.com/doc');
      expect(result.context).toContain('[EXHAUSTIVE AUTONOMOUS DEEP RESEARCH CORPUS]');
    });
  });
});
