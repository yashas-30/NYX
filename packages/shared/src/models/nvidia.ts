import { ModelOption } from '../types.js';

/**
 * NVIDIA NIM (NVIDIA Inference Microservices) Catalog
 * Endpoint: https://integrate.api.nvidia.com/v1/chat/completions
 * Documentation: https://build.nvidia.com/explore/discover
 *
 * Dedicated catalog featuring all verified frontier models
 * running on NVIDIA NIM accelerated infrastructure.
 */
export const NVIDIA_MODELS: ModelOption[] = [
  // ── 1. Nemotron 3.5 Lightning 30B A3B (NVIDIA) ──────────────────────────────
  {
    id: 'nvidia/nemotron-3.5-lightning-30b-a3b',
    name: 'Nemotron 3.5 Lightning 30B A3B',
    provider: 'nvidia-nim',
    status: 'ga',
    description:
      'Fastest 30B A3B MoE model with leading domain accuracy for specialized agentic tasks.',
    specs: {
      contextWindow: '1,048,576 (1M)',
      maxOutput: '65,536 (64K)',
      modality: 'Text',
      parameters: '30B',
    },
    capabilities: {
      vision: false,
      reasoning: true,
      toolCalling: true,
      structuredOutput: true,
    },
    supportsThinking: true,
    features: [
      '1,048,576 (1M) Token Context Window with low-latency MoE routing',
      'Fastest 30B A3B architecture for real-time autonomous agent loops',
      'Leading domain accuracy for long-running workflows and tool use',
      'Supported function calling and structured schema formatting',
    ],
    pros: [
      'Ultra-fast generation speeds with full 1M context headroom',
      'NVIDIA-tuned for reliable agentic task completion',
    ],
    cons: ['Text-only input modality'],
    limits: { rpm: 40, tpm: null, rpd: 10000 },
  },

  // ── 2. GLM 5.3 (Z-AI) ───────────────────────────────────────────────────────
  {
    id: 'z-ai/glm-5.3',
    name: 'GLM 5.3',
    provider: 'nvidia-nim',
    status: 'ga',
    description:
      'Frontier bilingual reasoning model by Z-AI delivering state-of-the-art reasoning, tool execution, and code generation on NVIDIA NIM.',
    specs: {
      contextWindow: '131,072 (131K)',
      maxOutput: '8,192 (8K)',
      modality: 'Text',
      parameters: '32B',
    },
    capabilities: {
      vision: false,
      reasoning: true,
      toolCalling: true,
      structuredOutput: true,
    },
    supportsThinking: true,
    features: [
      '131K Token Context Window',
      'Bilingual English and Chinese frontier reasoning',
      'Native tool calling and structured output enforcement',
      'Step-by-step thinking token output',
    ],
    pros: [
      'Excellent bilingual reasoning and code synthesis',
      'Fast response time on NVIDIA TensorRT-LLM',
    ],
    cons: ['Text-only modality'],
    limits: { rpm: 40, tpm: null, rpd: 10000 },
  },

  // ── 3. GLM 5.3 Flash (Z-AI) ─────────────────────────────────────────────────
  {
    id: 'z-ai/glm-5.3-flash',
    name: 'GLM 5.3 Flash',
    provider: 'nvidia-nim',
    status: 'ga',
    description:
      'High-speed, low-latency bilingual model by Z-AI engineered for rapid conversation, real-time code completion, and tool calling.',
    specs: {
      contextWindow: '131,072 (131K)',
      maxOutput: '8,192 (8K)',
      modality: 'Text',
      parameters: '16B',
    },
    capabilities: {
      vision: false,
      reasoning: true,
      toolCalling: true,
      structuredOutput: true,
    },
    supportsThinking: true,
    features: [
      '131K Token Context Window',
      'Low-latency bilingual inference',
      'Tool calling and JSON output support',
    ],
    pros: [
      'Very fast TTFT and high throughput',
      'Lightweight resource footprint',
    ],
    cons: ['Text-only modality'],
    limits: { rpm: 40, tpm: null, rpd: 10000 },
  },

  // ── 4. GPT OSS 20B (OpenAI) ────────────────────────────────────────────────
  {
    id: 'openai/gpt-oss-20b',
    name: 'GPT OSS 20B',
    provider: 'nvidia-nim',
    status: 'ga',
    description:
      'Smaller Mixture of Experts (MoE) text-only LLM for efficient AI reasoning and math.',
    specs: {
      contextWindow: '131,072 (131K)',
      maxOutput: '32,768 (32K)',
      modality: 'Text',
      parameters: '21B',
    },
    capabilities: {
      vision: false,
      reasoning: true,
      toolCalling: true,
      structuredOutput: true,
    },
    supportsThinking: true,
    features: [
      '131K Token Context Window with lightweight MoE architecture',
      '21B parameter count tuned for fast mathematical and logical deduction',
      'Native function calling and structured output formatting',
      'Dedicated chain-of-thought thinking tokens',
    ],
    pros: [
      'High throughput inference with full structured output support',
      'Strong mathematical and algorithmic reasoning for its size',
    ],
    cons: ['Text-only input modality'],
    limits: { rpm: 40, tpm: null, rpd: 10000 },
  },

  // ── 5. Nemotron 3 Ultra 550B A55B (NVIDIA) ──────────────────────────────────
  {
    id: 'nvidia/nemotron-3-ultra-550b-a55b',
    name: 'Nemotron 3 Ultra 550B A55B',
    provider: 'nvidia-nim',
    status: 'ga',
    description:
      'Open, efficient hybrid Mamba-Transformer MoE with 1M context, excelling in agentic reasoning, coding, planning, tool calling, and more.',
    specs: {
      contextWindow: '1,048,576 (1M)',
      maxOutput: '65,536 (64K)',
      modality: 'Text',
      parameters: '561B',
    },
    capabilities: {
      vision: false,
      reasoning: true,
      toolCalling: true,
      structuredOutput: false,
    },
    supportsThinking: true,
    features: [
      '1,048,576 (1M) Token Context Window with hybrid Mamba-Transformer MoE',
      '561B total parameters (55B active) for frontier general intelligence',
      'Excels in long-context agentic reasoning, planning, and multi-file coding',
      'Native function calling support on NVIDIA NIM DGX SuperPODs',
    ],
    pros: [
      'World-class 561B reasoning scale with linear-attention sequence efficiency',
      'Deep architectural planning and complex problem decomposition',
    ],
    cons: ['Structured output not supported', 'Higher generation latency'],
    limits: { rpm: 20, tpm: null, rpd: 5000 },
  },

  // ── 6. Nemotron 3 Super 120B A12B (NVIDIA) ──────────────────────────────────
  {
    id: 'nvidia/nemotron-3-super-120b-a12b',
    name: 'Nemotron 3 Super 120B A12B',
    provider: 'nvidia-nim',
    status: 'ga',
    description:
      'Open, efficient hybrid Mamba-Transformer MoE with 1M context, excelling in agentic reasoning, coding, planning, tool calling, and more.',
    specs: {
      contextWindow: '1,048,576 (1M)',
      maxOutput: '65,536 (64K)',
      modality: 'Text',
      parameters: '124B',
    },
    capabilities: {
      vision: false,
      reasoning: true,
      toolCalling: true,
      structuredOutput: true,
    },
    supportsThinking: true,
    features: [
      '1,048,576 (1M) Token Context Window with hybrid Mamba-Transformer MoE',
      '124B parameters (12B active) providing rapid token generation',
      'Full function calling and structured schema output enforcement',
      'Superior instruction following and deep agentic reflection',
    ],
    pros: [
      'Ideal balance of reasoning depth, 1M context, and low latency',
      'Full structured JSON schema and tool calling support',
    ],
    cons: ['Text-only input modality'],
    limits: { rpm: 40, tpm: null, rpd: 10000 },
  },

  // ── 7. Muse Glimmer 30B (Meta) ──────────────────────────────────────────────
  {
    id: 'meta/muse-glimmer-30b',
    name: 'Muse Glimmer 30B',
    provider: 'nvidia-nim',
    status: 'ga',
    description:
      'Muse Glimmer 30B is a multimodal reasoning model accepting text and images, with native tool-calling and separate reasoning output.',
    specs: {
      contextWindow: '131,072 (131K)',
      maxOutput: '16,384 (16K)',
      modality: 'Multimodal (Text, Image)',
      parameters: '30B',
    },
    capabilities: {
      vision: true,
      reasoning: true,
      toolCalling: true,
      structuredOutput: false,
    },
    supportsThinking: true,
    features: [
      '131K Token Context Window with multimodal vision encoder',
      'Accepts high-resolution images and complex text prompts',
      'Native tool calling with distinct reasoning output stream',
      'TensorRT-LLM accelerated multimodal inference',
    ],
    pros: [
      'High-speed visual reasoning and tool orchestration',
      'Clean separation of reasoning traces and user-facing content',
    ],
    cons: ['Structured output not supported', '131K context ceiling'],
    limits: { rpm: 40, tpm: null, rpd: 10000 },
  },

  // ── 8. Kimi K3 (Moonshot AI) ───────────────────────────────────────────────
  {
    id: 'moonshotai/kimi-k3',
    name: 'Kimi K3',
    provider: 'nvidia-nim',
    status: 'ga',
    description:
      '~2.8T hybrid KDA+MLA multimodal MoE for long-horizon coding, agentic tool use, and image understanding.',
    specs: {
      contextWindow: '1,048,576 (1M)',
      maxOutput: '65,536 (64K)',
      modality: 'Multimodal (Text, Image)',
      parameters: '2.8T',
    },
    capabilities: {
      vision: true,
      reasoning: true,
      toolCalling: true,
      structuredOutput: true,
    },
    supportsThinking: true,
    features: [
      '1,048,576 (1M) Token Context Window with hybrid KDA+MLA architecture',
      '~2.8T multimodal MoE for long-horizon coding and agentic workflows',
      'Native function calling and structured schema output support',
      'Deep image understanding and document OCR analysis',
      'Separate reasoning and chain-of-thought token streams',
    ],
    pros: [
      'Massive 1M context window with multimodal vision capabilities',
      'Leading performance on complex software engineering and agentic tasks',
    ],
    cons: ['High resource footprint requiring sufficient quota headroom'],
    limits: { rpm: 40, tpm: null, rpd: 10000 },
  },

  // ── 9. Kimi K2.6 (Moonshot AI) ─────────────────────────────────────────────
  {
    id: 'moonshotai/kimi-k2.6',
    name: 'Kimi K2.6',
    provider: 'nvidia-nim',
    status: 'ga',
    description:
      'Moonshot AI 1M-token multimodal model for long-horizon agentic workflows, document analysis, and coding.',
    specs: {
      contextWindow: '1,048,576 (1M)',
      maxOutput: '65,536 (64K)',
      modality: 'Multimodal (Text, Image)',
      parameters: '1T',
    },
    capabilities: {
      vision: true,
      reasoning: true,
      toolCalling: true,
      structuredOutput: true,
    },
    supportsThinking: true,
    features: [
      '1M Token Context Window',
      'Multimodal image and document parsing',
      'Agentic workflow execution and tool calling',
    ],
    pros: [
      'Massive context with vision and tool calling',
      'Proven long-context recall',
    ],
    cons: ['Higher inference latency'],
    limits: { rpm: 40, tpm: null, rpd: 10000 },
  },

  // ── 10. Laguna XS 2.1 (Poolside) ───────────────────────────────────────────
  {
    id: 'poolside/laguna-xs-2.1',
    name: 'Laguna XS 2.1',
    provider: 'nvidia-nim',
    status: 'ga',
    description: 'Efficient 33B MoE for local, long-horizon agentic coding and terminal tasks.',
    specs: {
      contextWindow: '262,144 (262K)',
      maxOutput: '32,768 (32K)',
      modality: 'Text',
      parameters: '33B',
    },
    capabilities: {
      vision: false,
      reasoning: true,
      toolCalling: true,
      structuredOutput: false,
    },
    supportsThinking: true,
    features: [
      '262K Token Context Window for repository-scale code analysis',
      'Efficient 33B MoE architecture developed by Poolside',
      'Engineered specifically for bash, CLI, and terminal tool automation',
      'Dedicated chain-of-thought reasoning stream',
    ],
    pros: [
      'Specialized excellence in code synthesis and tool invocation',
      'Generous 262K context window for large codebases',
    ],
    cons: ['Text-only modality', 'Structured output not supported'],
    limits: { rpm: 40, tpm: null, rpd: 10000 },
  },

  // ── 11. DeepSeek V4 Flash 0731 (DeepSeek AI) ───────────────────────────────
  {
    id: 'deepseek-ai/deepseek-v4-flash-0731',
    name: 'DeepSeek V4 Flash 0731',
    provider: 'nvidia-nim',
    status: 'ga',
    description:
      'DeepSeek V4 Flash scales to 1M-token context windows with efficient MoE architecture for fast coding and algorithmic tasks on NVIDIA NIM.',
    specs: {
      contextWindow: '1,048,576 (1M)',
      maxOutput: '65,536 (64K)',
      modality: 'Text',
      parameters: '1.65T',
    },
    capabilities: {
      vision: false,
      reasoning: true,
      toolCalling: true,
      structuredOutput: true,
    },
    supportsThinking: true,
    features: [
      '1,048,576 (1M) Token Context Window with MoE scaling',
      'Optimized for coding and mathematical reasoning',
      'Native tool calling and JSON schema output enforcement',
      'Step-by-step chain-of-thought derivation',
    ],
    pros: [
      'Frontier coding and autonomous reasoning performance',
      'Full 1M context window on NVIDIA TensorRT-LLM cluster',
    ],
    cons: ['Text-only input modality'],
    limits: { rpm: 40, tpm: null, rpd: 10000 },
  },

  // ── 12. Codestral 22B Instruct (Mistral AI) ────────────────────────────────
  {
    id: 'mistralai/codestral-22b-instruct-v0.1',
    name: 'Codestral 22B Instruct',
    provider: 'nvidia-nim',
    status: 'ga',
    description:
      'Mistral AI specialized 22B open-weight coding model designed for code generation, completion, and fill-in-the-middle with 256K context.',
    specs: {
      contextWindow: '262,144 (256K)',
      maxOutput: '32,768 (32K)',
      modality: 'Text (Code)',
      parameters: '22B',
    },
    capabilities: {
      vision: false,
      reasoning: true,
      toolCalling: true,
      structuredOutput: true,
    },
    supportsThinking: false,
    features: [
      '256K Token Context Window for large codebases',
      'Trained on 80+ programming languages',
      'Fill-in-the-middle (FIM) support',
      'Native function calling',
    ],
    pros: [
      'Specialized coding excellence across 80+ languages',
      'Huge 256K context for repository-scale comprehension',
    ],
    cons: ['Code-focused model, less suited for creative prose'],
    limits: { rpm: 40, tpm: null, rpd: 10000 },
  },

  // ── 13. Mistral Large 2 Instruct (Mistral AI) ──────────────────────────────
  {
    id: 'mistralai/mistral-large-2-instruct',
    name: 'Mistral Large 2 Instruct',
    provider: 'nvidia-nim',
    status: 'ga',
    description:
      'Mistral flagship 123B model with 128K context, top-tier reasoning, multilingual proficiency, and native tool calling on NVIDIA NIM.',
    specs: {
      contextWindow: '131,072 (128K)',
      maxOutput: '32,768 (32K)',
      modality: 'Text',
      parameters: '123B',
    },
    capabilities: {
      vision: false,
      reasoning: true,
      toolCalling: true,
      structuredOutput: true,
    },
    supportsThinking: false,
    features: [
      '128K Token Context Window',
      '123B dense parameter architecture',
      'Superior multilingual and coding proficiency',
      'Precise function calling and JSON output',
    ],
    pros: [
      'World-class dense coding and reasoning accuracy',
      'Strict instruction and schema adherence',
    ],
    cons: ['Text-only modality'],
    limits: { rpm: 40, tpm: null, rpd: 10000 },
  },

  // ── 14. Llama 3.1 Nemotron 70B Instruct (NVIDIA) ───────────────────────────
  {
    id: 'nvidia/llama-3.1-nemotron-70b-instruct',
    name: 'Llama 3.1 Nemotron 70B Instruct',
    provider: 'nvidia-nim',
    status: 'ga',
    description:
      'NVIDIA customized 70B model trained with RLHF and NeMo aligner for state-of-the-art general reasoning, math, and instruction following.',
    specs: {
      contextWindow: '131,072 (128K)',
      maxOutput: '16,384 (16K)',
      modality: 'Text',
      parameters: '70B',
    },
    capabilities: {
      vision: false,
      reasoning: true,
      toolCalling: true,
      structuredOutput: true,
    },
    supportsThinking: false,
    features: [
      '128K Token Context Window',
      'NVIDIA NeMo RLHF alignment for high-fidelity responses',
      'Strong instruction following and synthetic data generation',
      'Native tool calling',
    ],
    pros: [
      'Exceptional benchmark scores rivaling larger models',
      'Highly aligned for enterprise and coding tasks',
    ],
    cons: ['Text-only modality'],
    limits: { rpm: 40, tpm: null, rpd: 10000 },
  },

  // ── 15. Llama 3.1 Nemotron Ultra 253B (NVIDIA) ─────────────────────────────
  {
    id: 'nvidia/llama-3.1-nemotron-ultra-253b-v1',
    name: 'Llama 3.1 Nemotron Ultra 253B',
    provider: 'nvidia-nim',
    status: 'ga',
    description:
      'NVIDIA flagship 253B high-capacity reasoning model hosted on DGX SuperPOD clusters for frontier planning and decomposition.',
    specs: {
      contextWindow: '131,072 (128K)',
      maxOutput: '32,768 (32K)',
      modality: 'Text',
      parameters: '253B',
    },
    capabilities: {
      vision: false,
      reasoning: true,
      toolCalling: true,
      structuredOutput: true,
    },
    supportsThinking: true,
    features: [
      '128K Token Context Window',
      '253B high-capacity parameter scale',
      'Deep architectural planning and complex multi-step reasoning',
      'Native tool calling and structured schemas',
    ],
    pros: [
      'Massive parameter capacity for hardest reasoning problems',
      'DGX SuperPOD acceleration',
    ],
    cons: ['Higher generation latency'],
    limits: { rpm: 20, tpm: null, rpd: 5000 },
  },

  // ── 16. Nemotron 3 Nano Omni 30B A3B Reasoning (NVIDIA) ─────────────────────
  {
    id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
    name: 'Nemotron 3 Nano Omni 30B A3B Reasoning',
    provider: 'nvidia-nim',
    status: 'ga',
    description:
      'Nemotron 3 Nano Omni is an omni-modal reasoning model that understands images, video, speech, text.',
    specs: {
      contextWindow: '262,144 (262K)',
      maxOutput: '32,768 (32K)',
      modality: 'Omni (Video, Audio, Image, Text)',
      parameters: '33B',
    },
    capabilities: {
      vision: true,
      audio: true,
      reasoning: true,
      toolCalling: true,
      structuredOutput: false,
    },
    supportsThinking: true,
    features: [
      '262K Token Context Window with unified omni-modal encoder',
      'Direct comprehension across video, audio, image, and text inputs',
      'OCR, visual grounding, diagram analysis, and speech reasoning',
      'Native tool calling and step-by-step thinking traces',
    ],
    pros: [
      'Complete omni-modal versatility for audio, video, and imagery',
      'Fast 30B A3B inference speed with reasoning capabilities',
    ],
    cons: ['Structured output not supported'],
    limits: { rpm: 40, tpm: null, rpd: 10000 },
  },

  // ── 17. Nemotron 3.5 Content Safety (NVIDIA) ────────────────────────────────
  {
    id: 'nvidia/nemotron-3.5-content-safety',
    name: 'Nemotron 3.5 Content Safety',
    provider: 'nvidia-nim',
    status: 'ga',
    description:
      'Compact multimodal guardrail and safety evaluation model for real-time moderation and content compliance checking on NVIDIA NIM.',
    specs: {
      contextWindow: '128,000 (128K)',
      maxOutput: '8,192 (8K)',
      modality: 'Text, Image',
      parameters: '4B',
    },
    capabilities: {
      vision: true,
      reasoning: false,
      toolCalling: false,
      structuredOutput: false,
    },
    supportsThinking: false,
    features: [
      '128K Context Window',
      'Multimodal text and image safety evaluation',
      'NVIDIA NeMo Guardrails compatibility',
    ],
    pros: [
      'Ultra-fast safety and compliance checking',
      'Multimodal inspection at low token latency',
    ],
    cons: ['Guardrail model not intended for general code generation'],
    limits: { rpm: 40, tpm: null, rpd: 10000 },
  },

  // ── 18. Gemma 4 31B IT (Google) ─────────────────────────────────────────────
  {
    id: 'google/gemma-4-31b-it',
    name: 'Gemma 4 31B IT',
    provider: 'nvidia-nim',
    status: 'ga',
    description:
      'Dense 31B model delivering frontier reasoning for coding, agentic workflows, and fine-tuning.',
    specs: {
      contextWindow: '262,144 (262K)',
      maxOutput: '32,768 (32K)',
      modality: 'Multimodal (Text, Image, Video)',
      parameters: '33B',
    },
    capabilities: {
      vision: true,
      reasoning: true,
      toolCalling: true,
      structuredOutput: false,
    },
    supportsThinking: true,
    features: [
      '262K Token Context Window with multimodal video/image ingestion',
      'Dense 31B parameter architecture delivering frontier reasoning density',
      'Optimized for agentic code workflows and instruction adherence',
      'Native function calling and reasoning output',
    ],
    pros: [
      'High reasoning capability per parameter with multimodal video/image support',
      'Accurate code synthesis and tool orchestration',
    ],
    cons: ['Structured output not supported'],
    limits: { rpm: 40, tpm: null, rpd: 10000 },
  },

  // ── 19. DiffusionGemma 26B A4B IT (Google) ──────────────────────────────────
  {
    id: 'google/diffusiongemma-26b-a4b-it',
    name: 'DiffusionGemma 26B A4B IT',
    provider: 'nvidia-nim',
    status: 'ga',
    description:
      'Google DeepMind 26B A4B multimodal Mixture-of-Experts model running on NVIDIA NIM accelerated infrastructure.',
    specs: {
      contextWindow: '262,144 (262K)',
      maxOutput: '32,768 (32K)',
      modality: 'Multimodal (Text, Image)',
      parameters: '26B',
    },
    capabilities: {
      vision: true,
      reasoning: true,
      toolCalling: true,
      structuredOutput: true,
    },
    supportsThinking: true,
    features: [
      '262K Token Context Window',
      'Sparse MoE architecture (4B active per token)',
      'Multimodal comprehension and tool use',
    ],
    pros: [
      'Fast MoE inference with multimodal vision',
      '262K context headroom',
    ],
    cons: ['Slightly lighter parameter density'],
    limits: { rpm: 40, tpm: null, rpd: 10000 },
  },

  // ── 20. Llama 3.2 11B Vision Instruct (Meta) ────────────────────────────────
  {
    id: 'meta/llama-3.2-11b-vision-instruct',
    name: 'Llama 3.2 11B Vision Instruct',
    provider: 'nvidia-nim',
    status: 'ga',
    description:
      'Cutting-edge vision-language model exceling in high-quality reasoning from images.',
    specs: {
      contextWindow: '131,072 (131K)',
      maxOutput: '8,192 (8K)',
      modality: 'Multimodal (Text, Image)',
      parameters: '11B',
    },
    capabilities: {
      vision: true,
      reasoning: false,
      toolCalling: false,
      structuredOutput: false,
    },
    supportsThinking: false,
    features: [
      '131K Token Context Window with compact vision encoder',
      '11B parameter lightweight multimodal vision-language model',
      'Fast visual document processing, captioning, and visual QA',
      'High-throughput edge-friendly vision inference',
    ],
    pros: [
      'Sub-millisecond visual processing with low latency',
      'High accuracy for image captioning and text extraction',
    ],
    cons: [
      'Tool calling not supported',
      'Structured outputs not supported',
      'No reasoning token stream',
    ],
    limits: { rpm: 40, tpm: null, rpd: 10000 },
  },

  // ── 21. Llama 3.2 90B Vision Instruct (Meta) ────────────────────────────────
  {
    id: 'meta/llama-3.2-90b-vision-instruct',
    name: 'Llama 3.2 90B Vision Instruct',
    provider: 'nvidia-nim',
    status: 'ga',
    description:
      'Cutting-edge vision-Language model exceling in high-quality reasoning from images.',
    specs: {
      contextWindow: '131,072 (131K)',
      maxOutput: '8,192 (8K)',
      modality: 'Multimodal (Text, Image)',
      parameters: '89B',
    },
    capabilities: {
      vision: true,
      reasoning: false,
      toolCalling: false,
      structuredOutput: false,
    },
    supportsThinking: false,
    features: [
      '131K Token Context Window with flagship vision encoder',
      '89B parameter cutting-edge vision-language model by Meta',
      'High-resolution visual QA, image captioning, and diagram extraction',
      'TensorRT-LLM optimized vision pipeline on NVIDIA NIM',
    ],
    pros: [
      'Premier visual comprehension and document OCR accuracy',
      'Deep image-text grounding across charts, schematics, and photos',
    ],
    cons: [
      'Tool calling not supported',
      'Structured outputs not supported',
      'No reasoning token stream',
    ],
    limits: { rpm: 40, tpm: null, rpd: 10000 },
  },
];
