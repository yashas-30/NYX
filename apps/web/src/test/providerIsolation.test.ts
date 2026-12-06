import { describe, it, expect } from 'vitest';
import {
  detectProvider,
  getModelCapabilities,
  getProviderForModel,
} from '../infrastructure/utils/provider';
import { GEMINI_MODELS, NVIDIA_MODELS, OPENROUTER_MODELS } from '@shared/config/models';

describe('Provider Isolation & Explicit Endpoint Binding', () => {
  describe('Google AI Studio (Gemini Provider)', () => {
    it('resolves all Gemini catalog models strictly to gemini', () => {
      for (const model of GEMINI_MODELS) {
        expect(detectProvider(model.id)).toBe('gemini');
        expect(getProviderForModel(model.id)).toBe('gemini');
      }
    });

    it('resolves Google AI Studio Gemma 4 31B strictly to gemini', () => {
      expect(detectProvider('gemma-4-31b-it')).toBe('gemini');
      const caps = getModelCapabilities('gemma-4-31b-it', 'gemini');
      expect(caps.contextWindow).toBe(262144);
      expect(caps.maxOutputTokens).toBe(32768);
    });

    it('respects gemini providerHint even for generic or uncatalogued models', () => {
      expect(detectProvider('generic-gemini-preview', 'gemini')).toBe('gemini');
    });
  });

  describe('NVIDIA NIM Provider', () => {
    it('resolves all NVIDIA NIM catalog models strictly to nvidia-nim', () => {
      for (const model of NVIDIA_MODELS) {
        expect(detectProvider(model.id)).toBe('nvidia-nim');
        expect(getProviderForModel(model.id)).toBe('nvidia-nim');
      }
    });

    it('resolves NVIDIA NIM Gemma 4 31B strictly to nvidia-nim without routing to gemini', () => {
      expect(detectProvider('google/gemma-4-31b-it')).toBe('nvidia-nim');
      expect(detectProvider('google/gemma-4-31b-it', 'nvidia-nim')).toBe('nvidia-nim');
      expect(detectProvider('google/gemma-4-31b-it', 'nvidia')).toBe('nvidia-nim');
    });

    it('resolves NVIDIA NIM Nemotron models strictly to nvidia-nim', () => {
      expect(detectProvider('nvidia/nemotron-3.5-lightning-30b-a3b')).toBe('nvidia-nim');
      expect(detectProvider('nvidia/nemotron-3-ultra-550b-a55b')).toBe('nvidia-nim');
      expect(detectProvider('nvidia/nemotron-3-super-120b-a12b')).toBe('nvidia-nim');
    });

    it('normalizes providerHint alias "nvidia" to "nvidia-nim"', () => {
      expect(detectProvider('openai/gpt-oss-20b', 'nvidia')).toBe('nvidia-nim');
      expect(detectProvider('moonshotai/kimi-k3', 'nvidia')).toBe('nvidia-nim');
      expect(detectProvider('generic-nim-preview', 'nvidia')).toBe('nvidia-nim');
    });
  });

  describe('OpenRouter Provider', () => {
    it('resolves all OpenRouter catalog models strictly to openrouter', () => {
      for (const model of OPENROUTER_MODELS) {
        expect(detectProvider(model.id)).toBe('openrouter');
        expect(getProviderForModel(model.id)).toBe('openrouter');
      }
    });

    it('resolves OpenRouter Gemma 4 31B Free strictly to openrouter without routing to gemini or nvidia-nim', () => {
      expect(detectProvider('google/gemma-4-31b-it:free')).toBe('openrouter');
      expect(detectProvider('google/gemma-4-31b-it:free', 'openrouter')).toBe('openrouter');
    });

    it('resolves OpenRouter Nemotron Free strictly to openrouter without being hijacked by nvidia prefix', () => {
      expect(detectProvider('nvidia/nemotron-3.5-lightning:free')).toBe('openrouter');
      expect(detectProvider('nvidia/nemotron-3.5-content-safety:free')).toBe('openrouter');
      expect(detectProvider('nvidia/nemotron-3-ultra-550b-a55b:free')).toBe('openrouter');
      expect(detectProvider('nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free')).toBe(
        'openrouter'
      );
    });

    it('respects openrouter providerHint over substring heuristics', () => {
      expect(detectProvider('nvidia/some-new-openrouter-model', 'openrouter')).toBe('openrouter');
      expect(detectProvider('google/some-new-openrouter-model', 'openrouter')).toBe('openrouter');
    });
  });

  describe('Strict Model-to-Provider Triplet Isolation', () => {
    it('proves Gemma 4 31B is uniquely isolated across all three cloud endpoints', () => {
      // 1. Google AI Studio (Gemini) endpoint
      const geminiResult = detectProvider('gemma-4-31b-it');
      expect(geminiResult).toBe('gemini');

      // 2. NVIDIA NIM API endpoint
      const nvidiaResult = detectProvider('google/gemma-4-31b-it');
      expect(nvidiaResult).toBe('nvidia-nim');

      // 3. OpenRouter API endpoint
      const openRouterResult = detectProvider('google/gemma-4-31b-it:free');
      expect(openRouterResult).toBe('openrouter');

      // All 3 providers are mutually distinct
      expect(new Set([geminiResult, nvidiaResult, openRouterResult]).size).toBe(3);
    });

    it('proves Nemotron Super 120B is uniquely isolated between NVIDIA NIM and OpenRouter', () => {
      const nimResult = detectProvider('nvidia/nemotron-3-super-120b-a12b');
      const orResult = detectProvider('nvidia/nemotron-3-super-120b-a12b:free');

      expect(nimResult).toBe('nvidia-nim');
      expect(orResult).toBe('openrouter');
      expect(nimResult).not.toBe(orResult);
    });
  });
});
