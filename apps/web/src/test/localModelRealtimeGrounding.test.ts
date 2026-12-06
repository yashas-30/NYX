/**
 * localModelRealtimeGrounding.test.ts
 *
 * Verifies that local models (llama.cpp / open-weights) correctly receive:
 * 1. Automatic preflight web grounding for temporal, future, and scheduling queries.
 * 2. Universal temporal anchors in system instructions regardless of custom prompts.
 * 3. Open-weights tool execution guidance when tools are provided.
 * 4. Safe offline isolation when internet is disconnected.
 */

import { describe, it, expect } from 'vitest';
import {
  isVolatileOrRealTimeQuery,
  shouldAutoTriggerWebSearch,
} from '../core/prompts/classifier';
import {
  enrichPipelineSystemInstruction,
  filterPipelineTools,
} from '../features/chat/hooks/pipelineDirectives';

describe('Local Model Real-Time Grounding & Tool Execution', () => {
  describe('Temporal, Future Event & Schedule Inquiries', () => {
    it('accurately identifies future scheduling queries as volatile real-time intent', () => {
      // Inquiries regarding next/future occurrences
      expect(isVolatileOrRealTimeQuery('when is the next f1 grandprix')).toBe(true);
      expect(isVolatileOrRealTimeQuery('what time is the next solar eclipse')).toBe(true);
      expect(isVolatileOrRealTimeQuery('when is the next apple keynote event')).toBe(true);
      expect(isVolatileOrRealTimeQuery('when is the next presidential debate')).toBe(true);

      // Upcoming sports, releases, and scheduled events
      expect(isVolatileOrRealTimeQuery('upcoming premier league matches')).toBe(true);
      expect(isVolatileOrRealTimeQuery('schedule for champions league')).toBe(true);
      expect(isVolatileOrRealTimeQuery('calendar of 2026 world cup')).toBe(true);
      expect(isVolatileOrRealTimeQuery('dates of the next olympic games')).toBe(true);
      expect(isVolatileOrRealTimeQuery("this weekend's grand prix schedule")).toBe(true);

      // Outcomes and winners
      expect(isVolatileOrRealTimeQuery("who won yesterday's match")).toBe(true);
      expect(isVolatileOrRealTimeQuery('score of the super bowl')).toBe(true);

      // Launch, air, and release dates
      expect(isVolatileOrRealTimeQuery('when does the new season release')).toBe(true);
      expect(isVolatileOrRealTimeQuery('when does gta 6 launch')).toBe(true);
    });

    it('auto-triggers preflight web search even when user search toggle is OFF', () => {
      // With userWebSearchEnabled = false, temporal/future queries must still auto-trigger
      expect(shouldAutoTriggerWebSearch('when is the next f1 grandprix', false)).toBe(true);
      expect(shouldAutoTriggerWebSearch('upcoming premier league matches', false)).toBe(true);
      expect(shouldAutoTriggerWebSearch('schedule for champions league', false)).toBe(true);
      expect(shouldAutoTriggerWebSearch("who won yesterday's match", false)).toBe(true);
      expect(shouldAutoTriggerWebSearch('when does gta 6 launch', false)).toBe(true);
    });

    it('does not trigger auto-websearch for timeless foundational concepts', () => {
      expect(shouldAutoTriggerWebSearch('explain binary search tree', false)).toBe(false);
      expect(shouldAutoTriggerWebSearch('how does quicksort work', false)).toBe(false);
      expect(shouldAutoTriggerWebSearch('explain photosynthesis in plants', false)).toBe(false);
    });
  });

  describe('Universal Temporal Anchor & Directives', () => {
    it('always includes [Temporal Anchor] even when baseInstruction is undefined', () => {
      const fixedDate = new Date('2026-09-14T10:00:00Z');
      const instruction = enrichPipelineSystemInstruction({
        baseInstruction: undefined,
        prompt: 'when is the next f1 grandprix',
        isDiagramReq: false,
        isPresentationReq: false,
        isExplicitMediaSearch: false,
        now: fixedDate,
      });

      expect(instruction).toContain('[Temporal Anchor]: The current date is 2026-09-14.');
    });

    it('includes [Local Model Tool Calling Guidance] when local model has tools and is online', () => {
      const fixedDate = new Date('2026-09-14T10:00:00Z');
      const instruction = enrichPipelineSystemInstruction({
        baseInstruction: 'You are an AI assistant.',
        prompt: 'when is the next f1 grandprix',
        isDiagramReq: false,
        isPresentationReq: false,
        isExplicitMediaSearch: false,
        now: fixedDate,
        isLocalModel: true,
        hasTools: true,
        isDeviceOnline: true,
      });

      expect(instruction).toContain('[Temporal Anchor]: The current date is 2026-09-14.');
      expect(instruction).toContain('[Local Model Tool Calling Guidance]:');
      expect(instruction).toContain('<tool_call>{"name": "web_search"');
      expect(instruction).toContain('<web_search>');
    });

    it('omits local tool guidance if device is offline', () => {
      const instruction = enrichPipelineSystemInstruction({
        baseInstruction: undefined,
        prompt: 'when is the next f1 grandprix',
        isDiagramReq: false,
        isPresentationReq: false,
        isExplicitMediaSearch: false,
        isLocalModel: true,
        hasTools: true,
        isDeviceOnline: false,
      });

      expect(instruction).not.toContain('[Local Model Tool Calling Guidance]:');
    });
  });

  describe('Tool Filtering & Offline Isolation', () => {
    const mockTools = [
      { function: { name: 'web_search' } },
      { function: { name: 'diagram_design' } },
      { function: { name: 'create_presentation' } },
    ];

    it('includes web_search when online and no preflight results yet', () => {
      const filtered = filterPipelineTools(mockTools, {
        isCoderMode: false,
        isDiagramTarget: false,
        isPresentationTarget: false,
        isDeviceOnline: true,
      });

      expect(filtered.map((t) => t.function.name)).toContain('web_search');
    });

    it('strictly excludes web_search when device is offline', () => {
      const filtered = filterPipelineTools(mockTools, {
        isCoderMode: false,
        isDiagramTarget: false,
        isPresentationTarget: false,
        isDeviceOnline: false,
      });

      expect(filtered.map((t) => t.function.name)).not.toContain('web_search');
      expect(filtered.map((t) => t.function.name)).toContain('diagram_design');
      expect(filtered.map((t) => t.function.name)).toContain('create_presentation');
    });
  });
});
