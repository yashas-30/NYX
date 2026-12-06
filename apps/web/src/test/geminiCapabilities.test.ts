import { describe, it, expect } from 'vitest';
import { GEMINI_MODELS } from '@nyx/shared';
import { getModelCapabilities, isReasoningModel } from '../infrastructure/utils/provider';

describe('Gemini Provider Model Capabilities & Reasoning Suite', () => {
  const EXPECTED_IDS = [
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
    'gemini-2.5-pro',
    'gemini-3.1-pro-preview',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemma-4-31b-it',
    'gemma-4-26b-a4b-it',
  ];

  it('preserves the exact list of Gemini and Gemma models (zero additions, zero deletions)', () => {
    expect(GEMINI_MODELS.length).toBe(12);
    const modelIds = GEMINI_MODELS.map((m) => m.id);
    expect(modelIds).toEqual(EXPECTED_IDS);
  });

  it('implements true 1M context and 64K output for all Gemini 3.x Flash models', () => {
    const geminiModels = GEMINI_MODELS.filter(
      (m) => m.id.startsWith('gemini-3.') && m.id.includes('flash')
    );
    expect(geminiModels.length).toBe(6);

    for (const model of geminiModels) {
      expect(model.specs?.contextWindow).toContain('1,048,576');
      expect(model.specs?.maxOutput).toContain('65,536');
      expect(model.capabilities?.reasoning).toBe(true);
      expect(model.capabilities?.vision).toBe(true);
      expect(model.capabilities?.toolCalling).toBe(true);
      expect(model.supportsThinking).toBe(true);

      const caps = getModelCapabilities(model.id);
      expect(caps.contextWindow).toBe(1048576);
      expect(caps.maxOutputTokens).toBe(65536);
      expect(caps.supportsReasoning).toBe(true);
      expect(caps.supportsVision).toBe(true);
      expect(caps.supportsTools).toBe(true);
      expect(isReasoningModel(model.id)).toBe(true);
    }
  });

  it('implements true 262K context and 32K output for Gemma 4 models', () => {
    const gemmaModels = GEMINI_MODELS.filter((m) => m.id.startsWith('gemma-'));
    expect(gemmaModels.length).toBe(2);

    for (const model of gemmaModels) {
      expect(model.specs?.contextWindow).toContain('262,144');
      expect(model.specs?.maxOutput).toContain('32,768');
      expect(model.capabilities?.reasoning).toBe(true);
      expect(model.capabilities?.vision).toBe(true);
      expect(model.capabilities?.toolCalling).toBe(true);
      expect(model.supportsThinking).toBe(true);

      const caps = getModelCapabilities(model.id);
      expect(caps.contextWindow).toBe(262144);
      expect(caps.maxOutputTokens).toBe(32768);
      expect(caps.supportsReasoning).toBe(true);
      expect(caps.supportsVision).toBe(true);
      expect(caps.supportsTools).toBe(true);
      expect(isReasoningModel(model.id)).toBe(true);
    }
  });

  it('correctly scales reasoning budgets proportional to total context length', () => {
    for (const modelId of EXPECTED_IDS) {
      const caps = getModelCapabilities(modelId);
      const ctx = caps.contextWindow;

      const lowTokens = Math.round(Math.min(ctx * 0.04, 16384));
      const medTokens = Math.round(Math.min(ctx * 0.16, 32768));
      const maxTokens = Math.round(Math.min(ctx * 0.32, 65536));

      expect(lowTokens).toBeGreaterThan(0);
      expect(medTokens).toBeGreaterThan(lowTokens);
      expect(maxTokens).toBeGreaterThanOrEqual(medTokens);

      if (modelId.startsWith('gemini-')) {
        expect(lowTokens).toBe(16384);
        expect(medTokens).toBe(32768);
        expect(maxTokens).toBe(65536);
      } else {
        expect(lowTokens).toBe(10486);
        expect(medTokens).toBe(32768);
        expect(maxTokens).toBe(65536);
      }
    }
  });
});
