import { describe, it, expect } from 'vitest';
import { detectProvider, getModelCapabilities, getProviderForModel } from '../src/provider';
import { GEMINI_MODELS } from '../src/models/gemini';
import { NVIDIA_MODELS } from '../src/models/nvidia';
import { OPENROUTER_MODELS } from '../src/models/openrouter';

describe('Catalog-Driven Provider Resolution & Disambiguation', () => {
  describe('Gemma 4 31B Isolation across Distinct Endpoints', () => {
    it('resolves Google AI Studio Gemma 4 31B to gemini provider', () => {
      // From Google AI Studio (packages/shared/src/models/gemini.ts)
      expect(detectProvider('gemma-4-31b-it')).toBe('gemini');
      expect(getProviderForModel('gemma-4-31b-it')).toBe('gemini');

      const caps = getModelCapabilities('gemma-4-31b-it');
      expect(caps.contextWindow).toBe(262144);
      expect(caps.maxOutputTokens).toBe(32768);
      expect(caps.supportsVision).toBe(true);
      expect(caps.supportsTools).toBe(true);
    });

    it('resolves NVIDIA NIM Gemma 4 31B to nvidia-nim provider', () => {
      // From NVIDIA NIM (packages/shared/src/models/nvidia.ts)
      expect(detectProvider('google/gemma-4-31b-it')).toBe('nvidia-nim');
      expect(getProviderForModel('google/gemma-4-31b-it')).toBe('nvidia-nim');

      const caps = getModelCapabilities('google/gemma-4-31b-it');
      expect(caps.contextWindow).toBe(262144);
      expect(caps.maxOutputTokens).toBe(32768);
      expect(caps.supportsVision).toBe(true);
      expect(caps.supportsTools).toBe(true);
    });

    it('resolves OpenRouter Gemma 4 31B to openrouter provider', () => {
      // From OpenRouter (packages/shared/src/models/openrouter.ts)
      expect(detectProvider('google/gemma-4-31b-it:free')).toBe('openrouter');
      expect(getProviderForModel('google/gemma-4-31b-it:free')).toBe('openrouter');
    });

    it('respects providerHint for Gemma disambiguation', () => {
      expect(detectProvider('gemma-4-31b-it', 'gemini')).toBe('gemini');
      expect(detectProvider('gemma-4-31b-it', 'nvidia-nim')).toBe('nvidia-nim');
    });
  });

  describe('NVIDIA NIM Curated Models Catalog Resolution', () => {
    it('resolves all 12 official NVIDIA NIM models by full ID', () => {
      for (const model of NVIDIA_MODELS) {
        expect(detectProvider(model.id)).toBe('nvidia-nim');
      }
    });

    it('resolves all NVIDIA NIM models by un-namespaced alias/basename', () => {
      const aliases = [
        'kimi-k3',
        'deepseek-v4-flash-0731',
        'nemotron-3.5-lightning-30b-a3b',
        'muse-glimmer-30b',
        'laguna-xs-2.1',
        'nemotron-3-ultra-550b-a55b',
        'nemotron-3-nano-omni-30b-a3b-reasoning',
        'nemotron-3-super-120b-a12b',
        'gpt-oss-20b',
        'llama-3.2-90b-vision-instruct',
        'llama-3.2-11b-vision-instruct',
      ];

      for (const alias of aliases) {
        expect(detectProvider(alias)).toBe('nvidia-nim');
      }
    });

    it('isolates NVIDIA NIM Nemotron Super 120B from OpenRouter Nemotron Super 120B:free', () => {
      expect(detectProvider('nvidia/nemotron-3-super-120b-a12b')).toBe('nvidia-nim');
      expect(detectProvider('nvidia/nemotron-3-super-120b-a12b:free')).toBe('openrouter');
    });
  });

  describe('Other Providers Preservation & Cross-Provider Integrity', () => {
    it('resolves all Gemini models directly from gemini catalog', () => {
      for (const model of GEMINI_MODELS) {
        expect(detectProvider(model.id)).toBe('gemini');
      }
    });

    it('resolves OpenRouter models correctly', () => {
      for (const model of OPENROUTER_MODELS) {
        expect(detectProvider(model.id)).toBe('openrouter');
      }
    });

    it('resolves local/native model formats to nyx-native', () => {
      expect(detectProvider('llama-3-8b.gguf')).toBe('nyx-native');
      expect(detectProvider('mistral-7b-instruct.safetensors')).toBe('nyx-native');
      expect(detectProvider('ollama/llama3')).toBe('nyx-native');
      expect(detectProvider('vllm/model')).toBe('nyx-native');
      expect(detectProvider('local/my-model')).toBe('nyx-native');
    });

    it('normalizes providerHint alias "nvidia" to "nvidia-nim"', () => {
      expect(detectProvider('google/gemma-4-31b-it', 'nvidia')).toBe('nvidia-nim');
      expect(detectProvider('gemma-4-31b-it', 'nvidia')).toBe('nvidia-nim');
      expect(detectProvider('nvidia/nemotron-3.5-lightning-30b-a3b', 'nvidia')).toBe('nvidia-nim');
    });

    it('isolates OpenRouter models from NVIDIA NIM even with nvidia/ prefix', () => {
      expect(detectProvider('nvidia/nemotron-3.5-lightning:free')).toBe('openrouter');
      expect(detectProvider('nvidia/nemotron-3.5-content-safety:free')).toBe('openrouter');
      expect(detectProvider('nvidia/nemotron-3-ultra-550b-a55b:free')).toBe('openrouter');
      expect(detectProvider('nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free')).toBe(
        'openrouter'
      );
    });

    it('respects explicit providerHint over substring heuristics for uncatalogued models', () => {
      expect(detectProvider('custom/nvidia-custom-model', 'openrouter')).toBe('openrouter');
      expect(detectProvider('custom/gemini-custom-model', 'nvidia-nim')).toBe('nvidia-nim');
      expect(detectProvider('custom/openrouter-model', 'gemini')).toBe('gemini');
    });
  });
});
