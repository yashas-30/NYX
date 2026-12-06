import { describe, it, expect } from 'vitest';
import { NVIDIA_MODELS } from '../src/models/nvidia';
import { detectProvider, getModelCapabilities, parseTokenCount } from '../src/provider';

describe('NVIDIA NIM Curated Models Catalog', () => {
  it('contains all 21 verified live working models from NVIDIA NIM', () => {
    expect(NVIDIA_MODELS).toHaveLength(21);

    const modelIds = NVIDIA_MODELS.map((m) => m.id);
    expect(modelIds).toEqual([
      'nvidia/nemotron-3.5-lightning-30b-a3b',
      'z-ai/glm-5.3',
      'z-ai/glm-5.3-flash',
      'openai/gpt-oss-20b',
      'nvidia/nemotron-3-ultra-550b-a55b',
      'nvidia/nemotron-3-super-120b-a12b',
      'meta/muse-glimmer-30b',
      'moonshotai/kimi-k3',
      'moonshotai/kimi-k2.6',
      'poolside/laguna-xs-2.1',
      'deepseek-ai/deepseek-v4-flash-0731',
      'mistralai/codestral-22b-instruct-v0.1',
      'mistralai/mistral-large-2-instruct',
      'nvidia/llama-3.1-nemotron-70b-instruct',
      'nvidia/llama-3.1-nemotron-ultra-253b-v1',
      'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
      'nvidia/nemotron-3.5-content-safety',
      'google/gemma-4-31b-it',
      'google/diffusiongemma-26b-a4b-it',
      'meta/llama-3.2-11b-vision-instruct',
      'meta/llama-3.2-90b-vision-instruct',
    ]);
  });

  it('sets provider to nvidia-nim for all 21 models', () => {
    for (const model of NVIDIA_MODELS) {
      expect(model.provider).toBe('nvidia-nim');
    }
  });

  it('accurately specifies context windows for all models', () => {
    const ctxMap = Object.fromEntries(
      NVIDIA_MODELS.map((m) => [m.id, parseTokenCount(m.specs?.contextWindow)])
    );

    // 1M models
    expect(ctxMap['nvidia/nemotron-3.5-lightning-30b-a3b']).toBe(1048576);
    expect(ctxMap['nvidia/nemotron-3-ultra-550b-a55b']).toBe(1048576);
    expect(ctxMap['nvidia/nemotron-3-super-120b-a12b']).toBe(1048576);
    expect(ctxMap['moonshotai/kimi-k3']).toBe(1048576);
    expect(ctxMap['moonshotai/kimi-k2.6']).toBe(1048576);
    expect(ctxMap['deepseek-ai/deepseek-v4-flash-0731']).toBe(1048576);

    // 262K / 256K models
    expect(ctxMap['poolside/laguna-xs-2.1']).toBe(262144);
    expect(ctxMap['mistralai/codestral-22b-instruct-v0.1']).toBe(262144);
    expect(ctxMap['nvidia/nemotron-3-nano-omni-30b-a3b-reasoning']).toBe(262144);
    expect(ctxMap['google/gemma-4-31b-it']).toBe(262144);
    expect(ctxMap['google/diffusiongemma-26b-a4b-it']).toBe(262144);

    // 131K / 128K models
    expect(ctxMap['z-ai/glm-5.3']).toBe(131072);
    expect(ctxMap['z-ai/glm-5.3-flash']).toBe(131072);
    expect(ctxMap['openai/gpt-oss-20b']).toBe(131072);
    expect(ctxMap['meta/muse-glimmer-30b']).toBe(131072);
    expect(ctxMap['mistralai/mistral-large-2-instruct']).toBe(131072);
    expect(ctxMap['nvidia/llama-3.1-nemotron-70b-instruct']).toBe(131072);
    expect(ctxMap['nvidia/llama-3.1-nemotron-ultra-253b-v1']).toBe(131072);
    expect(ctxMap['nvidia/nemotron-3.5-content-safety']).toBe(128000);
    expect(ctxMap['meta/llama-3.2-11b-vision-instruct']).toBe(131072);
    expect(ctxMap['meta/llama-3.2-90b-vision-instruct']).toBe(131072);
  });

  it('accurately specifies tool calling capabilities', () => {
    const toolMap = Object.fromEntries(
      NVIDIA_MODELS.map((m) => [m.id, !!m.capabilities?.toolCalling])
    );

    expect(toolMap['nvidia/nemotron-3.5-lightning-30b-a3b']).toBe(true);
    expect(toolMap['z-ai/glm-5.3']).toBe(true);
    expect(toolMap['z-ai/glm-5.3-flash']).toBe(true);
    expect(toolMap['openai/gpt-oss-20b']).toBe(true);
    expect(toolMap['nvidia/nemotron-3-ultra-550b-a55b']).toBe(true);
    expect(toolMap['nvidia/nemotron-3-super-120b-a12b']).toBe(true);
    expect(toolMap['meta/muse-glimmer-30b']).toBe(true);
    expect(toolMap['moonshotai/kimi-k3']).toBe(true);
    expect(toolMap['moonshotai/kimi-k2.6']).toBe(true);
    expect(toolMap['poolside/laguna-xs-2.1']).toBe(true);
    expect(toolMap['deepseek-ai/deepseek-v4-flash-0731']).toBe(true);
    expect(toolMap['mistralai/codestral-22b-instruct-v0.1']).toBe(true);
    expect(toolMap['mistralai/mistral-large-2-instruct']).toBe(true);
    expect(toolMap['nvidia/llama-3.1-nemotron-70b-instruct']).toBe(true);
    expect(toolMap['nvidia/llama-3.1-nemotron-ultra-253b-v1']).toBe(true);
    expect(toolMap['nvidia/nemotron-3-nano-omni-30b-a3b-reasoning']).toBe(true);
    expect(toolMap['google/gemma-4-31b-it']).toBe(true);
    expect(toolMap['google/diffusiongemma-26b-a4b-it']).toBe(true);

    // Non-tool models (guardrails & vision-only)
    expect(toolMap['nvidia/nemotron-3.5-content-safety']).toBe(false);
    expect(toolMap['meta/llama-3.2-11b-vision-instruct']).toBe(false);
    expect(toolMap['meta/llama-3.2-90b-vision-instruct']).toBe(false);
  });

  it('routes models and aliases strictly to nvidia-nim provider', () => {
    const testCases = [
      'nvidia/nemotron-3.5-lightning-30b-a3b',
      'nemotron-3.5-lightning-30b-a3b',
      'z-ai/glm-5.3',
      'glm-5.3',
      'z-ai/glm-5.3-flash',
      'glm-5.3-flash',
      'openai/gpt-oss-20b',
      'gpt-oss-20b',
      'moonshotai/kimi-k3',
      'kimi-k3',
      'moonshotai/kimi-k2.6',
      'kimi-k2.6',
      'poolside/laguna-xs-2.1',
      'laguna-xs-2.1',
      'deepseek-ai/deepseek-v4-flash-0731',
      'mistralai/codestral-22b-instruct-v0.1',
      'mistralai/mistral-large-2-instruct',
      'nvidia/llama-3.1-nemotron-70b-instruct',
      'nvidia/llama-3.1-nemotron-ultra-253b-v1',
      'nvidia/nemotron-3-ultra-550b-a55b',
      'nemotron-3-ultra-550b-a55b',
      'nvidia/nemotron-3-super-120b-a12b',
      'nemotron-3-super-120b-a12b',
      'meta/muse-glimmer-30b',
      'muse-glimmer-30b',
      'nvidia/nemotron-3.5-content-safety',
      'nemotron-3.5-content-safety',
      'meta/llama-3.2-90b-vision-instruct',
      'llama-3.2-90b-vision-instruct',
      'meta/llama-3.2-11b-vision-instruct',
      'llama-3.2-11b-vision-instruct',
    ];

    for (const tc of testCases) {
      expect(detectProvider(tc)).toBe('nvidia-nim');
    }

    // Google AI Studio's Gemma 4 31B remains under Gemini
    expect(detectProvider('gemma-4-31b-it')).toBe('gemini');
  });

  it('getModelCapabilities extracts full context window and max output tokens', () => {
    const kimiCaps = getModelCapabilities('moonshotai/kimi-k3');
    expect(kimiCaps.contextWindow).toBe(1048576);
    expect(kimiCaps.maxOutputTokens).toBe(65536);
    expect(kimiCaps.supportsVision).toBe(true);
    expect(kimiCaps.supportsReasoning).toBe(true);
    expect(kimiCaps.supportsTools).toBe(true);

    const lagunaCaps = getModelCapabilities('poolside/laguna-xs-2.1');
    expect(lagunaCaps.contextWindow).toBe(262144);
    expect(lagunaCaps.maxOutputTokens).toBe(32768);
    expect(lagunaCaps.supportsTools).toBe(true);

    const glmCaps = getModelCapabilities('z-ai/glm-5.3');
    expect(glmCaps.contextWindow).toBe(131072);
    expect(glmCaps.maxOutputTokens).toBe(8192);
    expect(glmCaps.supportsReasoning).toBe(true);
    expect(glmCaps.supportsTools).toBe(true);

    const llamaVisionCaps = getModelCapabilities('meta/llama-3.2-90b-vision-instruct');
    expect(llamaVisionCaps.contextWindow).toBe(131072);
    expect(llamaVisionCaps.supportsVision).toBe(true);
    expect(llamaVisionCaps.supportsTools).toBe(false);
  });
});
