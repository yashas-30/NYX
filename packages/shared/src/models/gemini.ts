import { ModelOption } from '../types.js';

export const GEMINI_MODELS: ModelOption[] = [
  // ═══════════════════════════════════════════════════════════════════════════════
  // GEMINI 3.8 FLASH — Google AI Studio Flagship Frontier Multimodal Model
  // ═══════════════════════════════════════════════════════════════════════════════
  {
    id: 'gemini-3.8-flash',
    name: 'Gemini 3.8 Flash',
    provider: 'gemini',
    status: 'ga',
    description:
      'Google DeepMind next-generation flagship frontier multimodal model via Google AI Studio API. Features adaptive hybrid reasoning, extended 1M context ingestion, high-speed code architecture, native agentic tool calling, and multimodal perception across text, code, vision, audio, and video.',
    specs: {
      contextWindow: '1,048,576 (1M)',
      maxOutput: '65,536 (64K)',
      modality: 'Multimodal (Text, Code, Vision, Audio, Video, PDF)',
    },
    capabilities: {
      vision: true,
      reasoning: true,
      toolCalling: true,
    },
    supportsThinking: true,
    features: [
      'Controllable Hybrid Thinking Budget (0–64K reasoning tokens)',
      '1M Token Context Ingestion with sub-second TTFT',
      'Native Google Search Grounding & Real-time Web Retrieval',
      'Autonomous Function & Tool Calling with Parallel Execution',
      'Native Multimodal Audio, Video, Image, and Document Parsing',
      'Strict JSON Schema Enforcement & Structured Outputs',
    ],
    pros: [
      'Top-tier SWE-bench coding benchmarks and mathematical reasoning',
      'Low latency with adaptive reasoning depth',
      'Full 1M input context and 64K maximum output tokens',
    ],
    cons: ['Google AI Studio API rate limits apply'],
    limits: {
      rpm: 15,
      tpm: 1000000,
      rpd: 1500,
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════════
  // GEMINI 3.7 FLASH — Frontier Hybrid Reasoning & Flagship Workhorse
  // ═══════════════════════════════════════════════════════════════════════════════
  {
    id: 'gemini-3.7-flash',
    name: 'Gemini 3.7 Flash',
    provider: 'gemini',
    status: 'ga',
    description:
      'Google DeepMind flagship frontier model with hybrid reasoning. Dynamically combines instant-response generation with controllable thinking budgets for complex coding, agentic tool workflows, mathematics, and high-fidelity multimodal synthesis.',
    specs: {
      contextWindow: '1,048,576 (1M)',
      maxOutput: '65,536 (64K)',
      modality: 'Multimodal (Text, Code, Vision, Audio, Video, PDF)',
    },
    capabilities: {
      vision: true,
      reasoning: true,
      toolCalling: true,
    },
    supportsThinking: true,
    features: [
      'Controllable Hybrid Thinking Budget (0–64K reasoning tokens)',
      '1M Token Context Ingestion with sub-second TTFT',
      'Native Google Search Grounding & URL Citation Ingestion',
      'Advanced Function & Tool Calling with Parallel Execution',
      'Native Multimodal Audio, Video, Image, and Document Parsing',
      'Strict JSON Schema Enforcement & Structured Outputs',
    ],
    pros: [
      'Top-tier benchmark performance on SWE-bench and coding tasks',
      'Low latency with adaptive reasoning depth',
      'Generous 1M input context and 64K maximum output',
    ],
    cons: ['Free tier subject to 15 RPM project limits'],
    limits: {
      rpm: 15,
      tpm: 1000000,
      rpd: 1500,
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════════
  // GEMINI 3.6 FLASH — High-Throughput Balanced Workhorse
  // ═══════════════════════════════════════════════════════════════════════════════
  {
    id: 'gemini-3.6-flash',
    name: 'Gemini 3.6 Flash',
    provider: 'gemini',
    status: 'ga',
    description:
      'Workhorse Flash model delivering rapid response speed, robust code synthesis, document digestion, and token efficiency for high-frequency interactive applications.',
    specs: {
      contextWindow: '1,048,576 (1M)',
      maxOutput: '65,536 (64K)',
      modality: 'Multimodal (Text, Code, Vision, Audio, Video, PDF)',
    },
    capabilities: {
      vision: true,
      reasoning: true,
      toolCalling: true,
    },
    supportsThinking: true,
    features: [
      '1M Token Context Window for large-scale document analysis',
      'High-Throughput Multimodal Processing & Code Synthesis',
      'Native Google Search Grounding for real-time web retrieval',
      'Multi-tool invocation and structured function calling',
      'Controllable Thinking & Multimodal Reasoning',
    ],
    pros: [
      'Extremely responsive with adaptive reasoning capabilities',
      'High instruction-following accuracy for structured data and tools',
      'Reliable daily driver for general assistant workflows',
    ],
    cons: ['Free tier subject to 15 RPM project limits'],
    limits: {
      rpm: 15,
      tpm: 1000000,
      rpd: 1500,
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════════
  // GEMINI 3.5 FLASH — High-Speed Balanced Multimodal Tier
  // ═══════════════════════════════════════════════════════════════════════════════
  {
    id: 'gemini-3.5-flash',
    name: 'Gemini 3.5 Flash',
    provider: 'gemini',
    status: 'ga',
    description:
      'High-speed, balanced multimodal model from Google DeepMind optimized for real-time streaming, high-throughput code editing, and low-latency interaction with 1M context window.',
    specs: {
      contextWindow: '1,048,576 (1M)',
      maxOutput: '65,536 (64K)',
      modality: 'Multimodal (Text, Code, Vision, Audio, Video, PDF)',
    },
    capabilities: {
      vision: true,
      reasoning: true,
      toolCalling: true,
    },
    supportsThinking: true,
    features: [
      '1M Token Context Window for large-scale document analysis',
      'High-Throughput Multimodal Processing & Code Synthesis',
      'Native Google Search Grounding for real-time web retrieval',
      'Autonomous Function Calling and Structured Outputs',
      'Adaptive Thinking & Multimodal Perception',
    ],
    pros: [
      'Low latency with balanced parameter capacity',
      'Generous 1M input context and 64K maximum output',
      'High instruction-following accuracy for structured tools',
    ],
    cons: ['Google AI Studio API rate limits apply'],
    limits: {
      rpm: 15,
      tpm: 1000000,
      rpd: 1500,
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════════
  // GEMINI 2.5 FLASH — Proven Production Workhorse (Fastest Time-to-First-Token)
  // ═══════════════════════════════════════════════════════════════════════════════
  {
    id: 'gemini-2.5-flash',
    name: 'Gemini 2.5 Flash',
    provider: 'gemini',
    status: 'ga',
    description:
      'Ultra-fast, proven production workhorse with sub-second time-to-first-token. Exceptionally stable and reliable across Google AI Studio with native reasoning budget controls.',
    specs: {
      contextWindow: '1,048,576 (1M)',
      maxOutput: '8,192 (8K)',
      modality: 'Multimodal (Text, Code, Vision, Audio, Video, PDF)',
    },
    capabilities: {
      vision: true,
      reasoning: true,
      toolCalling: true,
    },
    supportsThinking: true,
    features: [
      'Proven production stability with instantaneous TTFT (~1.3s)',
      '1M Token Input Context Window with high retrieval precision',
      'Native Thinking Budget Configuration (up to 8K reasoning tokens)',
      'Native Google Search Grounding and Tool Calling',
      'High availability and resilient uptime across global endpoints',
    ],
    pros: [
      'Near-instant streaming responses with exceptional uptime',
      'Full 1M token context window support',
      'Highly reliable fallback when frontier models face demand spikes',
    ],
    cons: ['8K maximum output tokens per turn'],
    limits: {
      rpm: 15,
      tpm: 1000000,
      rpd: 1500,
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════════
  // GEMINI 2.5 FLASH-LITE — Ultra-Fast Lightweight Production Tier
  // ═══════════════════════════════════════════════════════════════════════════════
  {
    id: 'gemini-2.5-flash-lite',
    name: 'Gemini 2.5 Flash-Lite',
    provider: 'gemini',
    status: 'ga',
    description:
      'Ultra-fast, cost-effective Flash-Lite model optimized for high-frequency queries, real-time transformations, and background subagents with 1M context.',
    specs: {
      contextWindow: '1,048,576 (1M)',
      maxOutput: '8,192 (8K)',
      modality: 'Multimodal (Text, Code, Vision, Audio, Video, PDF)',
    },
    capabilities: {
      vision: true,
      reasoning: true,
      toolCalling: true,
    },
    supportsThinking: true,
    features: [
      'Sub-500ms initial token generation latency',
      '1M Token Context Ingestion with high throughput',
      'Native Google Search Grounding and Tool Calling',
      'Higher free-tier RPM for parallel requests',
    ],
    pros: [
      'Extremely rapid token output',
      'Full 1M token context window support',
      'High rate limit throughput',
    ],
    cons: ['8K maximum output tokens per turn'],
    limits: {
      rpm: 30,
      tpm: 1000000,
      rpd: 1500,
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════════
  // GEMINI 2.5 PRO — Frontier Deep Coding & Complex Problem Solving
  // ═══════════════════════════════════════════════════════════════════════════════
  {
    id: 'gemini-2.5-pro',
    name: 'Gemini 2.5 Pro',
    provider: 'gemini',
    status: 'ga',
    description:
      'Google DeepMind flagship Pro tier model engineered for complex coding, multi-turn reasoning, mathematical analysis, and large codebase refactoring.',
    specs: {
      contextWindow: '1,048,576 (1M)',
      maxOutput: '65,536 (64K)',
      modality: 'Multimodal (Text, Code, Vision, Audio, Video, PDF)',
    },
    capabilities: {
      vision: true,
      reasoning: true,
      toolCalling: true,
    },
    supportsThinking: true,
    features: [
      'Deep algorithmic reasoning and SWE-bench grade code synthesis',
      '1M Token Context Window with high recall across full context',
      'Advanced Function & Tool Calling with Parallel Execution',
      'Multimodal audio, video, image, and document reasoning',
    ],
    pros: [
      'Frontier reasoning depth on complex software engineering problems',
      '64K maximum output generation headroom',
      'Deep reflection and code planning',
    ],
    cons: ['Lower free-tier RPM limit (5 RPM)'],
    limits: {
      rpm: 5,
      tpm: 250000,
      rpd: 100,
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════════
  // GEMINI 3.1 PRO PREVIEW — Next-Gen Frontier Pro Reasoning Preview
  // ═══════════════════════════════════════════════════════════════════════════════
  {
    id: 'gemini-3.1-pro-preview',
    name: 'Gemini 3.1 Pro Preview',
    provider: 'gemini',
    status: 'preview',
    description:
      'Next-generation preview of Gemini Pro with enhanced mathematical reasoning, deep multi-step logic, and advanced code synthesis capabilities.',
    specs: {
      contextWindow: '1,048,576 (1M)',
      maxOutput: '65,536 (64K)',
      modality: 'Multimodal (Text, Code, Vision, Audio, Video, PDF)',
    },
    capabilities: {
      vision: true,
      reasoning: true,
      toolCalling: true,
    },
    supportsThinking: true,
    features: [
      'Next-generation reasoning architecture preview',
      '1M Token Input Context Window',
      'Native Tool Calling and Multi-step Planning',
      'Comprehensive Multimodal Understanding',
    ],
    pros: [
      'State-of-the-art reasoning quality',
      'Full 1M token context window',
    ],
    cons: ['Preview stage model subject to quota limits'],
    limits: {
      rpm: 5,
      tpm: 250000,
      rpd: 100,
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════════
  // GEMINI 3.5 FLASH-LITE — Ultra-Fast High-Concurrency Tier
  // ═══════════════════════════════════════════════════════════════════════════════
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash-Lite',
    provider: 'gemini',
    status: 'ga',
    description:
      'Ultra-fast, cost-optimized Flash-Lite model engineered for high-throughput batching, subagent loops, real-time transformations, and low-latency micro-tasks with a full 1M context window.',
    specs: {
      contextWindow: '1,048,576 (1M)',
      maxOutput: '65,536 (64K)',
      modality: 'Multimodal (Text, Code, Vision, Audio, Video, PDF)',
    },
    capabilities: {
      vision: true,
      reasoning: true,
      toolCalling: true,
    },
    supportsThinking: true,
    features: [
      'High Free Tier Quota: 30 RPM & 2M TPM / 1,500 RPD',
      '1M Token Context Ingestion at minimal resource footprint',
      'Fast JSON extraction, tool calling, and data normalization',
      'Dynamic Thinking Strategy: Defaults to minimal; auto-upgrades to medium on tool chains',
      'Supports minimal, low, medium, and high thinking levels',
    ],
    pros: [
      'Double the request-per-minute throughput of standard Flash (30 RPM)',
      'High 2M TPM token budget with 1M context',
      'Ideal for parallel subagent pipelines and high-volume background tasks',
    ],
    cons: ['Slightly lighter parameter scale for deeply abstract creative prose'],
    limits: {
      rpm: 30,
      tpm: 2000000,
      rpd: 1500,
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════════
  // GEMINI 3.1 FLASH-LITE — High-Efficiency Production Tier
  // ═══════════════════════════════════════════════════════════════════════════════
  {
    id: 'gemini-3.1-flash-lite',
    name: 'Gemini 3.1 Flash-Lite',
    provider: 'gemini',
    status: 'ga',
    description:
      'Lightweight, ultra-fast model built for high-concurrency routing, classification, summarization, and high-frequency production tasks with sub-500ms TTFT.',
    specs: {
      contextWindow: '1,048,576 (1M)',
      maxOutput: '65,536 (64K)',
      modality: 'Multimodal (Text, Code, Vision, Audio, Video, PDF)',
    },
    capabilities: {
      vision: true,
      reasoning: true,
      toolCalling: true,
    },
    supportsThinking: true,
    features: [
      'Generous Free Tier Quota: 30 RPM, 4M TPM, 4,000 RPD',
      '1M Token Context Window with sub-500ms initial token latency',
      'Lightweight parsing and user query intent routing',
      'Supports minimal, low, medium, and high thinking levels',
    ],
    pros: [
      '30 RPM / 4,000 RPD free rate limits prevent bottlenecks on frequent queries',
      'Massive 1M token ingestion capability',
      'Ultra-fast token output for real-time conversational streaming',
    ],
    cons: ['Best suited for direct tasks rather than multi-layered reasoning'],
    limits: {
      rpm: 30,
      tpm: 4000000,
      rpd: 4000,
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════════
  // GEMMA 4 31B — Google DeepMind Flagship Open Weights Dense Model
  // ═══════════════════════════════════════════════════════════════════════════════
  {
    id: 'gemma-4-31b-it',
    name: 'Gemma 4 31B',
    provider: 'gemini',
    status: 'ga',
    description:
      'Google DeepMind flagship 31B dense multimodal instruction model available on Google AI Studio. Provides near-frontier coding, math, and general reasoning with open model transparent alignment and 550M parameter vision encoder.',
    specs: {
      contextWindow: '262,144 (256,000 / 256K)',
      maxOutput: '32,768 (16,384 / 32K)',
      modality: 'Multimodal (Text, Image 550M Vision, Tools)',
    },
    capabilities: {
      vision: true,
      reasoning: true,
      toolCalling: true,
    },
    supportsThinking: true,
    features: [
      '256,000 (262,144) Token Context Window',
      'Dense 31B parameter instruction-tuned open weights',
      'Built-in 550M parameter vision encoder for image understanding',
      'Prompt-directed Chain-of-Thought reasoning inside <thought> tags',
      'Native <system> prompt adherence and tool execution',
    ],
    pros: [
      'Dense architectural depth delivers rigorous logic and coding accuracy',
      '256K context window handles large codebases and complex documents',
      'Apache 2.0 open weights with full local deployment compatibility',
    ],
    cons: ['Native Google Search grounding not supported on Gemma architecture'],
    limits: {
      rpm: 15,
      tpm: 1000000,
      rpd: 1500,
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════════
  // GEMMA 4 26B MoE — Sparse Mixture-of-Experts Architecture
  // ═══════════════════════════════════════════════════════════════════════════════
  {
    id: 'gemma-4-26b-a4b-it',
    name: 'Gemma 4 26B MoE',
    provider: 'gemini',
    status: 'ga',
    description:
      'Google Gemma 4 Mixture-of-Experts (MoE) model featuring 25.2B total parameters with 3.8B active per token (A4B). Combines 26B-class reasoning with 4B-class inference speed and sliding-window/global hybrid attention.',
    specs: {
      contextWindow: '262,144 (256,000 / 256K)',
      maxOutput: '32,768 (16,384 / 32K)',
      modality: 'Multimodal (Text, Image comprehension)',
    },
    capabilities: {
      vision: true,
      reasoning: true,
      toolCalling: true,
    },
    supportsThinking: true,
    features: [
      '256,000 (262,144) Token Context Window',
      'Sparse Mixture-of-Experts (3.8B active per token A4B routing)',
      '4B-class inference speed with 26B-class domain reasoning',
      'Sliding-window and global hybrid attention mechanism',
      'Prompt-directed Chain-of-Thought reasoning inside <thought> tags',
    ],
    pros: [
      'Ultra-fast generation speed due to sparse A4B routing',
      '256K context window for comprehensive document ingestion',
      '15 RPM / 1M TPM free tier quota on Google AI Studio',
    ],
    cons: ['Native Google Search grounding not supported on Gemma architecture'],
    limits: {
      rpm: 15,
      tpm: 1000000,
      rpd: 1500,
    },
  },
];
