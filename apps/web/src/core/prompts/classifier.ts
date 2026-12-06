/**
 * classifier.ts
 *
 * Deterministic, grammar-aware prompt intent classification,
 * multi-pattern disambiguation, and safety level detection.
 */

import { ChatContext, PromptCategory, SafetyLevel } from './types';

// -----------------------------------------------------------------------------
// Intent Detection Regex Matrices
// -----------------------------------------------------------------------------

const DIAGRAM_PATTERNS = [
  /\b(?:diagram-design|diagram|flowchart|sequence\s*diagram|architecture\s*diagram|architecture\s+of|system\s*architecture|er\s*diagram|entity\s*relationship|class\s*diagram|state\s*machine|state\s*diagram|mindmap|c4\s*diagram|c4\s*model|c4\s*context|c4\s*container|gantt\s*chart|network\s*topology|system\s*topology|gitgraph|pie\s*chart|piechart|donut\s*chart|bar\s*chart|bar\s*graph|line\s*chart|line\s*graph|scatter\s*plot|bubble\s*chart|polar\s*chart|radar\s*chart|spider\s*chart|treemap|slopegraph|ridgeline|histogram)\b/i,
  /\b(?:diagram|visualize|flow\s*chart|schema\s*diagram|data\s*flow|sankey|fishbone|wardley\s*map|kanban|user\s*journey|deployment\s*diagram|dependency\s*graph|uml\s*class|story\s*map|db\s*schema|database\s*schema|flywheel|loop\s*diagram|medallion\s*architecture|architecture|quadrant\s*chart|radar\s*chart|spider\s*chart|polar\s*chart|swimlane|layer\s*stack|venn\s*diagram|pyramid\s*chart|treemap|it\s*state|dp\s*integration|security\s*matrix|graph|graphs|chart|charts|plot|plots)\b/i,
  /(?:draw|generate|build|create|show|design|model|plot|render|visualize|make)\s+(?:an?|the)?\s*(?:[a-z0-9_-]+\s+)*(?:diagram|flowchart|architecture(?:\s+map|\s+diagram|\s+overview)?|schema|topology|workflow\s+chart|sankey|flywheel|wardley|journey\s*map|medallion|graph|chart|pie\s*chart|piechart|donut\s*chart|bar\s*chart|bar\s*graph|line\s*chart|line\s*graph|scatter\s*plot|radar\s*chart|spider\s*chart|polar\s*chart|gantt|treemap|plot)\b/i,
];

const PRESENTATION_PATTERNS = [
  /\b(?:slidev|presentation|slide\s*deck|slides?|pitch\s*deck|powerpoint|pptx?|keynote|slideshow)\b/i,
  /(?:create|generate|make|build|design|write|draft)\s+(?:a\s+|an\s+)?(?:presentation|slide\s*deck|slides?|deck|slideshow|pitch\s*deck|slidev(?:\s*deck)?|ppt|pptx|powerpoint)\b/i,
  /\b(?:slides?\s+(?:about|on|for)|presentation\s+(?:about|on|for)|deck\s+(?:about|on|for)|ppt\s+(?:about|on|for)|pptx\s+(?:about|on|for)|powerpoint\s+(?:about|on|for))\b/i,
  /\b(?:make|give\s+me|create|build)\s+(?:me\s+)?(?:a\s+|an\s+)?(?:ppt|pptx|presentation|slide\s*deck|slides?)\b/i,
];

const WEBSEARCH_PATTERNS = [
  /\b(?:search\s+(?:the\s+)?(?:web|internet|google|online)|look\s*up(?:\s+online|\s+on\s+the\s+web)?|browse\s+the\s+web)\b/i,
  /\b(?:latest\s+news|recent\s+events|breaking\s+news|live\s+updates?|real[- ]time\s+data|today'?s\s+news|what\s+happened\s+today)\b/i,
  /\b(?:today'?s|yesterday'?s|tonight'?s|this\s+(?:week|month|year)|currently|current|as\s+of\s+now|at\s+present|latest|recent|newest)\b/i,
  /\bwho\s+is\s+(?:the\s+)?(?:current\s+)?(?:president|prime\s*minister|minister|chancellor|premier|governor|mayor|senator|representative|monarch|king|queen|pope|ceo|cto|cfo|coo|cio|chairman|chairwoman|chairperson|director|leader|head|founder|secretary|ambassador|chief|coach|manager|captain|champion|winner|host)\b/i,
  /\bwho\s+(?:is|are)\s+(?:the\s+)?\w+(?:\s+\w+)?\s+(?:of|for|in|at)\s+[\w\s]+\??$/i,
  /\b(?:what|who)\s+(?:is|are)\s+(?:the\s+)?(?:current|latest|newest|recent|present)\b/i,
  /\b(?:what\s+is\s+the\s+latest\s+version\s+of|weather\s+in|stock\s+ticker|market\s+cap\s+today|stock\s+price|cryptocurrency\s+price|exchange\s+rate)\b/i,
  /\b(?:when\s+is\s+(?:the\s+)?(?:next|upcoming|future)|what\s+time\s+is\s+(?:the\s+)?(?:next|upcoming))\b/i,
  /\b(?:next|upcoming|future|scheduled|this\s+weekend'?s)(?:\s+[\w'-]+){0,3}\s+(?:grand\s*prix|gp|races?|match(?:es)?|games?|tournaments?|fixtures?|fights?|events?|episodes?|seasons?|releases?|launches?|concerts?|elections?|conferences?|summits?|championships?|finals?|qualifyings?|flights?)\b/i,
  /\b(?:schedule|calendar|fixtures?|dates?|timings?|start\s*time)\s+(?:for|of)\s+[\w\s]+/i,
  /\b(?:who\s+won|winner\s+of|score\s+of|results?\s+of)\s+(?:the\s+)?(?:latest|recent|last|yesterday'?s|today'?s|current|[\w\s]+)\b/i,
  /\bwhen\s+does\s+[\w\s]+\s+(?:start|begin|air|release|premiere|launch|happen|take\s+place)\b/i,
];

const CODE_PATTERNS = [
  /\b(?:write\s+code|implement|refactor|debug|fix\s+bug|stack\s*trace|typeerror|syntaxerror|referenceerror|typescript|rust|javascript|python|golang|rustc|sql|regex|component|endpoint|graphql|dockerfile|test\s+suite|function|class\s+\w+|async\s+fn|unit\s+test|api\s+route|react\s+hook)\b/i,
  /(?:fix|write|create|modify|review|optimize|program|develop)\s+(?:this|the|a|an)?\s*(?:code|function|script|hook|service|algo|algorithm|query|handler|middleware|component|app|application|program)\b/i,
  /\b(?:(?:want|need|give\s+me|generate|make|build|write|create)\s+(?:a\s+|some\s+)?code|code\s+(?:for|an?|to|in|me))\b/i,
  /\b(?:code|program|build|create|make|develop|write|implement|generate)\s+(?:me\s+)?(?:an?\s+)?(?:\w+\s+)?(?:application|app|game|calculator|calculater|counter|timer|tool|widget|script|program|ui|component|website|page|server|api|crawler|bot|solver|dashboard|view|system|editor|simulator|list|form)\b/i,
  /\b(?:code|program|script)\s+(?:me\s+)?(?:an?|the|some)?\s*[a-z0-9_-]+/i,
  /\b(?:how\s+to\s+code|help\s+me\s+code|can\s+you\s+code|please\s+code|code\s+(?:a|an|the|me|for|in|using|with))\b/i,
  /\b(?:write|create|build|make|implement|code)\s+(?:an?\s+)?(?:[a-z0-9_-]+\s+)*(?:in|using|with)\s+(?:html|css|javascript|typescript|js|ts|python|rust|golang|go|react|vue|svelte|node|c\+\+|cpp|java)\b/i,
  /(?:fix|modify|update|edit|change|patch|improve|enhance|add\s+to|redo)\s+(?:the|this|my|previous|existing|\s+)*(?:code|app|application|game|calculator|calculater|script|component|function|feature|button|styling|ui|bug|logic)/i,
  /(?:fix|update|edit|modify)\s+(?:the\s+)?previous\s+(?:response|code|version)/i,
  /\b(?:in|to)\s+(?:the|this|my|previous|\s+)*code\b/i,
  /\b(?:add|change|fix|update|integrate)\s+[\w\s]+\s+(?:in|to)\s+(?:the|this|my|previous|\s+)*code\b/i,
];

// -----------------------------------------------------------------------------
// Classifier Helpers
// -----------------------------------------------------------------------------

export function isDiagramPrompt(prompt?: string): boolean {
  if (!prompt) return false;
  const p = prompt.toLowerCase().trim();
  return (
    DIAGRAM_PATTERNS[0].test(p) ||
    DIAGRAM_PATTERNS[2].test(p) ||
    (DIAGRAM_PATTERNS[1].test(p) &&
      /(?:draw|create|generate|make|build|show|model|design|plot|render|visualize|architecture)\b/i.test(
        p
      ))
  );
}

export function isPresentationPrompt(prompt?: string): boolean {
  if (!prompt) return false;
  const p = prompt.toLowerCase().trim();
  return PRESENTATION_PATTERNS.some((pat) => pat.test(p));
}

const VOLATILE_REALTIME_PATTERNS = [
  /\b(?:search\s+(?:the\s+)?(?:web|internet|google|online)|look\s*up(?:\s+online|\s+on\s+the\s+web)?|browse\s+the\s+web)\b/i,
  /\b(?:latest\s+news|recent\s+events|breaking\s+news|live\s+updates?|real[- ]time\s+data|today'?s\s+news|what\s+happened\s+today)\b/i,
  /\b(?:today'?s|yesterday'?s|tonight'?s|this\s+(?:week|month|year)|currently|current|as\s+of\s+now|at\s+present|latest|recent|newest|breaking|just\s+released|just\s+announced)\b/i,
  /\bwho\s+is\s+(?:the\s+)?(?:current\s+)?(?:president|prime\s*minister|minister|chancellor|premier|governor|mayor|senator|representative|monarch|king|queen|pope|ceo|cto|cfo|coo|cio|chairman|chairwoman|chairperson|director|leader|head|founder|secretary|ambassador|chief|coach|manager|captain|champion|winner|host)\b/i,
  /\b(?:what|who)\s+(?:is|are)\s+(?:the\s+)?(?:current|latest|newest|recent|present)\b/i,
  /\b(?:what\s+is\s+the\s+latest\s+version\s+of|weather\s+in|stock\s+ticker|market\s+cap\s+today|stock\s+price|cryptocurrency\s+price|exchange\s+rate|market\s+share\s+in\s+202[0-9])\b/i,
  /\bhttps?:\/\/[^\s]+\b/i,
  /\b(?:when\s+is\s+(?:the\s+)?(?:next|upcoming|future)|what\s+time\s+is\s+(?:the\s+)?(?:next|upcoming))\b/i,
  /\b(?:next|upcoming|future|scheduled|this\s+weekend'?s)(?:\s+[\w'-]+){0,3}\s+(?:grand\s*prix|gp|races?|match(?:es)?|games?|tournaments?|fixtures?|fights?|events?|episodes?|seasons?|releases?|launches?|concerts?|elections?|conferences?|summits?|championships?|finals?|qualifyings?|flights?)\b/i,
  /\b(?:schedule|calendar|fixtures?|dates?|timings?|start\s*time)\s+(?:for|of)\s+[\w\s]+/i,
  /\b(?:who\s+won|winner\s+of|score\s+of|results?\s+of)\s+(?:the\s+)?(?:latest|recent|last|yesterday'?s|today'?s|current|[\w\s]+)\b/i,
  /\bwhen\s+does\s+[\w\s]+\s+(?:start|begin|air|release|premiere|launch|happen|take\s+place)\b/i,
];

const FOUNDATIONAL_TIMELESS_PATTERNS = [
  /\b(?:binary\s+search(?:\s+tree)?|quicksort|mergesort|bubble\s+sort|insertion\s+sort|heap\s+sort|linked\s+list|doubly\s+linked\s+list|hash\s+table|hashmap|trie|stack\s+and\s+heap|depth\s+first\s+search|breadth\s+first\s+search|dijkstra|bellman\s+ford|fibonacci)\b/i,
  /\b(?:photosynthesis|mitosis|meiosis|newton'?s\s+laws?|pythagorean\s+theorem|water\s+cycle|krebs\s+cycle|thermodynamics|gravity|speed\s+of\s+light|periodic\s+table|theory\s+of\s+relativity)\b/i,
  /\b(?:mvc\s+architecture|singleton\s+pattern|factory\s+pattern|observer\s+pattern|builder\s+pattern|repository\s+pattern|dependency\s+injection|solid\s+principles|decorator\s+pattern|strategy\s+pattern)\b/i,
  /\b(?:how\s+do\s+(?:for|while)\s+loops?\s+work|difference\s+between\s+(?:let\s+and\s+var|stack\s+and\s+heap|process\s+and\s+thread)|what\s+is\s+(?:recursion|polymorphism|inheritance|encapsulation|a\s+closure))\b/i,
];

// -----------------------------------------------------------------------------
// Deictic Demonstratives, Pronouns, and Indexical Referent Filter
// -----------------------------------------------------------------------------

export const DEICTIC_AND_PRONOUN_REGEX =
  /^(?:this|that|these|those|it|its|itself|he|him|his|himself|she|her|hers|herself|they|them|their|theirs|themselves|we|us|our|ours|ourselves|you|your|yours|yourself|yourselves|i|me|my|mine|myself|someone|somebody|something|anyone|anybody|anything|everyone|everybody|everything|no\s*one|nobody|nothing|one|ones|(?:this|that|the|attached|uploaded)\s+(?:image|picture|photo|screenshot|file|pic|person|guy|girl|woman|man|thing|place|item|object|diagram|figure|drawing))$/i;

export const IMAGE_REFERENT_REGEX =
  /\b(?:in\s+(?:this|the|attached|uploaded)\s+(?:image|picture|photo|screenshot|pic|file)|from\s+(?:this|the|attached|uploaded)\s+(?:image|picture|photo))\b/i;

/**
 * Checks if a phrase is purely an indexical/deictic pointer or demonstrative question
 * (e.g. "who is this", "what is this", "tell me about this", "who is that person", "this", "it")
 * rather than a concrete named entity or real-world topic.
 */
export function isDeicticOrPronounQuery(query?: string): boolean {
  if (!query) return true;
  const q = query
    .trim()
    .toLowerCase()
    .replace(/[?.!,;:]+$/, '')
    .trim();
  if (DEICTIC_AND_PRONOUN_REGEX.test(q)) return true;
  if (IMAGE_REFERENT_REGEX.test(q)) return true;

  // Interrogative or imperative forms pointing to an indexical referent (image, object, pronoun)
  // e.g. "who is this", "what is this", "tell me about this", "describe this picture", "identify this", "who is the person in this image"
  const deicticPhraseRegex =
    /^(?:(?:who|what|where|which|whose|how)\s+(?:is|are|was|were|am|do|does|did)|(?:can\s+you\s+)?(?:please\s+)?(?:tell\s+me\s+about|describe|explain|identify|analyze|look\s+at|show\s+me))\s+(?:the\s+)?(?:person\s+in\s+|people\s+in\s+)?(?:this|that|these|those|it|he|she|they|(?:this|that|these|those|the|attached|uploaded)\s+(?:image|picture|photo|screenshot|file|pic|person|people|thing|item|guy|girl|woman|man|drawing|diagram|figure))$/i;

  return deicticPhraseRegex.test(q);
}

export function isVolatileOrRealTimeQuery(prompt?: string): boolean {
  if (!prompt) return false;
  const p = prompt.toLowerCase().trim();
  if (isDeicticOrPronounQuery(p)) return false;
  return VOLATILE_REALTIME_PATTERNS.some((pat) => pat.test(p));
}

export function isFoundationalOrTimelessQuery(prompt?: string): boolean {
  if (!prompt) return false;
  const p = prompt.toLowerCase().trim();
  if (isVolatileOrRealTimeQuery(p)) return false;
  return FOUNDATIONAL_TIMELESS_PATTERNS.some((pat) => pat.test(p));
}

export function shouldAutoTriggerWebSearch(prompt: string, userWebSearchEnabled: boolean): boolean {
  if (!prompt) return false;
  const p = prompt.toLowerCase().trim();
  if (p.length <= 3) return false;
  if (isDeicticOrPronounQuery(p)) return false;
  if (
    /^(?:hi|hello|hey|greetings|howdy|yo|sup|thanks|thank you|good\s+(?:morning|afternoon|evening))\b/i.test(
      p
    )
  ) {
    return false;
  }
  // If the query contains volatile, temporal, empirical, or real-time markers, search is required
  if (isVolatileOrRealTimeQuery(p)) return true;
  // If the query is foundational, conceptual, or timeless, do NOT trigger preflight search even if toggle is on
  if (isFoundationalOrTimelessQuery(p)) return false;
  // Otherwise, respect user's web search toggle
  return userWebSearchEnabled;
}

export function requiresRealTimeGrounding(prompt?: string): boolean {
  if (!prompt) return false;
  const p = prompt.toLowerCase().trim();
  if (isDeicticOrPronounQuery(p)) return false;
  if (isVolatileOrRealTimeQuery(p)) return true;
  if (isFoundationalOrTimelessQuery(p)) return false;
  return (
    isWebSearchPrompt(p) ||
    isDiagramPrompt(p) ||
    isPresentationPrompt(p) ||
    /\b(?:latest|recent|current|today|real[- ]time|news|stats|statistics|version|architecture|breakthroughs|updates|market|pricing|trends)\b/i.test(
      p
    )
  );
}

export function isWebSearchPrompt(
  prompt?: string,
  context?: ChatContext,
  webSearchResults?: string
): boolean {
  if (!!webSearchResults?.trim() || !!context?.hasWebSearch) return true;
  if (!prompt) return false;
  const p = prompt.toLowerCase().trim();
  if (isDeicticOrPronounQuery(p)) return false;
  return WEBSEARCH_PATTERNS.some((pat) => pat.test(p));
}

export function isCodePrompt(prompt?: string, hasPreviousCode?: boolean): boolean {
  if (!prompt) return false;
  const p = prompt.toLowerCase().trim();
  // A proper code fence block (```) in the prompt signals code intent
  if (p.includes('```')) return true;
  // Direct fix / repair commands
  if (/^(?:fix|debug|patch|update|solve|repair)\s+(?:it|this|that|code|bug|error)$/i.test(p))
    return true;
  // If the previous response contained code and the user asks to modify/fix/add something
  if (
    hasPreviousCode &&
    (/^(?:fix|change|update|edit|modify|add|remove|make|style|color|center)\b/i.test(p) ||
      /\b(?:error|bug|issue|broken|doesn't work|crash|failed)\b/i.test(p))
  ) {
    return true;
  }
  const wordCount = p.split(/\s+/).length;
  if (wordCount < 2) return false;
  return CODE_PATTERNS.some((pat) => pat.test(p));
}

export function isVideoPrompt(prompt?: string): boolean {
  if (!prompt) return false;
  const p = prompt.toLowerCase().trim();
  const videoPatterns = [
    /\b(?:(?:give|show|find|search|get|display|pull|fetch|watch)\s+(?:me\s+)?(?:the\s+|some\s+|an?\s+)?(?:videos?|clips?|youtube(?:\s+videos?)?))\b/i,
    /\b(?:videos?|clips?|youtube(?:\s+videos?)?)\s+(?:of|for|about|on)\b/i,
    /^(?:\/videos?|\/video|\/youtube)\b/i,
    /\b(?:video\s+tutorial|tutorial\s+video|youtube\s+tutorial|how\s+to\s+.*(?:video|tutorial|walkthrough)|step\s+by\s+step\s+video)\b/i,
    /\b(?:watch\s+(?:a\s+|the\s+)?(?:video|clip|recording|stream))\b/i,
    /\b(?:youtube\s+(?:video|clip|link|channel))\b/i,
  ];
  return videoPatterns.some((pat) => pat.test(p));
}

export function isImagePrompt(prompt?: string): boolean {
  if (!prompt) return false;
  const p = prompt.toLowerCase().trim();
  const imagePatterns = [
    /\b(?:(?:give|show|find|search|get|display|pull|fetch)\s+(?:me\s+)?(?:the\s+|some\s+|an?\s+)?(?:images?|photos?|pictures?|wallpapers?|photoshoot))\b/i,
    /\b(?:images?|photos?|pictures?|wallpapers?)\s+(?:of|for|about|on)\b/i,
    /^(?:\/images?|\/image|\/photos?|\/photo|\/pic|\/pics)\b/i,
  ];
  return imagePatterns.some((pat) => pat.test(p));
}

export interface MediaCardinalityResult {
  mode: 'single' | 'group' | 'each';
  entities?: string[];
  cleanTopic: string;
}

export function detectMediaCardinality(prompt?: string): MediaCardinalityResult {
  if (!prompt) return { mode: 'single', cleanTopic: '' };
  const p = prompt.trim();
  const lower = p.toLowerCase();

  // Strip conversational prefixes: "give me images of", "show me photos of", etc.
  const prefixRegex =
    /^(?:please\s+)?(?:(?:give|show|find|search|get|display|pull|fetch)\s+(?:me\s+)?(?:the\s+|some\s+|an?\s+)?(?:images?|photos?|pictures?)\s*(?:of|for|about)?|pictures?\s+of|images?\s+of|photos?\s+of|\/images?|\/photos?)\s*/i;
  const stripped = p.replace(prefixRegex, '').trim();

  // If stripped topic is purely deictic or pronoun (e.g. "give me images of this", "photos of that"), there is no valid entity topic
  if (isDeicticOrPronounQuery(stripped)) {
    return {
      mode: 'single',
      cleanTopic: '',
    };
  }

  // 1. Detect "each / individual" intent:
  // e.g. "a picture of each member of X", "photos of each person", "pictures of each of them", "individual photos of X"
  const eachPattern =
    /\b(?:each(?:\s+of\s+the)?\s+(?:members?|people|persons?|one|guys?|characters?|actors?|players?)|individually|one\s+by\s+one|separate\s+(?:photo|picture|image)s?|one\s+(?:photo|picture|image)\s+(?:of|for)\s+each)\b/i;

  // Check if user specifically enumerates multiple entities (e.g., "Alice, Bob, and Charlie" or "Alice and Bob")
  const commaAndMatch = stripped.match(
    /^([A-Za-z0-9\s_-]+),\s*([A-Za-z0-9\s_-]+)(?:,\s*(?:and\s+)?([A-Za-z0-9\s_-]+))?(?:\s+and\s+([A-Za-z0-9\s_-]+))?$/i
  );

  if (eachPattern.test(lower)) {
    const cleanedTopic = stripped
      .replace(eachPattern, '')
      .replace(/\b(?:of\s+(?:the\s+)?|in\s+(?:the\s+)?|for\s+(?:the\s+)?)\b/gi, '')
      .trim();
    return {
      mode: 'each',
      cleanTopic: cleanedTopic || stripped,
    };
  }

  if (commaAndMatch) {
    const rawEntities = [commaAndMatch[1], commaAndMatch[2], commaAndMatch[3], commaAndMatch[4]]
      .filter(Boolean)
      .map((e) => e!.trim())
      .filter((e) => e.length > 1);
    if (rawEntities.length >= 2) {
      return {
        mode: 'each',
        entities: rawEntities,
        cleanTopic: stripped,
      };
    }
  }

  // 2. Detect "group / collective" intent:
  // e.g. "the team", "the band", "the cast", "the group", "the squad", "all of them", "together"
  const groupPattern =
    /\b(?:group|team|band|cast|crew|squad|duo|trio|roster|all\s+(?:of\s+)?them|together)\b/i;
  if (groupPattern.test(lower)) {
    return {
      mode: 'group',
      cleanTopic: stripped,
    };
  }

  // 3. Default: single entity
  return {
    mode: 'single',
    cleanTopic: stripped,
  };
}

// -----------------------------------------------------------------------------
// Entity & Subject Inquiry Detector
// -----------------------------------------------------------------------------

const ENTITY_INQUIRY_PREFIXES = [
  /^(?:can\s+you\s+)?(?:please\s+)?who\s+(?:is|was|were|are)\s+(?:the\s+|an?\s+)?/i,
  /^(?:can\s+you\s+)?(?:please\s+)?where\s+is\s+(?:the\s+|an?\s+)?/i,
  /^(?:can\s+you\s+)?(?:please\s+)?tell\s+me\s+about\s+(?:the\s+|an?\s+)?/i,
  /^(?:can\s+you\s+)?(?:please\s+)?(?:give\s+me\s+)?(?:info|information|details|background|history)\s+(?:about|on|of)\s+(?:the\s+|an?\s+)?/i,
  /^(?:can\s+you\s+)?(?:please\s+)?(?:describe|explain)\s+(?:the\s+|an?\s+)?/i,
  /^(?:can\s+you\s+)?(?:please\s+)?what\s+is\s+(?:the\s+)?/i,
];

const ENTITY_TOPIC_SUFFIX_REGEX =
  /\b(?:biography|facts|history|overview|summary|profile|background)\b/i;

/**
 * Detects domain-agnostically if the user is asking an informational inquiry
 * about a person, place, landmark, historical figure, or entity.
 * Excludes code prompts, diagram requests, presentations, video queries, and trivial greetings.
 */
export function isEntityOrTopicInquiry(prompt?: string): boolean {
  if (!prompt) return false;
  const p = prompt.trim();
  const lower = p.toLowerCase();

  // Exclude trivial greetings, single words, or empty inputs
  if (lower.split(/\s+/).length < 2) return false;

  // Exclude deictic or pronoun-only inquiries (e.g. "who is this", "what is this", "tell me about this", "who are they")
  if (isDeicticOrPronounQuery(p)) return false;

  // Exclude assistant self-inquiry
  if (
    /\b(?:who\s+(?:are\s+you|is\s+nyx)|what\s+(?:is\s+your\s+name|are\s+you|can\s+you\s+do))\b/i.test(
      lower
    )
  ) {
    return false;
  }

  // Exclude basic arithmetic / calculation
  if (/^(?:what\s+is\s+)?\d+\s*[\+\-\*\/%^]\s*\d+/i.test(lower)) {
    return false;
  }

  // Exclude code, diagram, presentation, or explicit video prompts
  if (isCodePrompt(p) || isDiagramPrompt(p) || isPresentationPrompt(p) || isVideoPrompt(p)) {
    return false;
  }

  // Check prefix matches (e.g. "Who is Albert Einstein?", "Tell me about Kyoto")
  const hasPrefix = ENTITY_INQUIRY_PREFIXES.some((rx) => rx.test(p));
  if (hasPrefix) {
    const subject = extractEntitySubject(p);
    if (!subject || isDeicticOrPronounQuery(subject)) {
      return false;
    }
    return subject.length >= 2 && subject.length <= 80;
  }

  // Check suffix topic matches (e.g. "Ada Lovelace biography", "Kyoto overview")
  if (
    ENTITY_TOPIC_SUFFIX_REGEX.test(p) &&
    !/\b(?:code|function|class|component|script)\b/i.test(lower)
  ) {
    const subject = extractEntitySubject(p);
    if (!subject || isDeicticOrPronounQuery(subject)) {
      return false;
    }
    return subject.length >= 2 && subject.length <= 80;
  }

  return false;
}

/**
 * Extracts the clean entity subject name from an informational query,
 * removing question prefixes, trailing punctuation, and explanatory clauses.
 */
export function extractEntitySubject(prompt?: string): string {
  if (!prompt) return '';
  let s = prompt.trim();

  // Strip leading entity inquiry prefixes
  for (const rx of ENTITY_INQUIRY_PREFIXES) {
    if (rx.test(s)) {
      s = s.replace(rx, '').trim();
      break;
    }
  }

  // Strip trailing punctuation
  s = s.replace(/[?.!,;:]+$/, '').trim();

  // Strip compound clauses (e.g. "... and what did he invent", "... and its history", "... located", "... born")
  s = s
    .replace(
      /\s+(?:and\s+(?:what|who|why|how|where|when|its|their|his|her|the)\b.*|located\b.*|known\s+for\b.*|famous\s+for\b.*)$/i,
      ''
    )
    .trim();

  // Strip trailing filler words (e.g. "in detail", "briefly", "please", "biography", "facts", "history", "overview")
  s = s
    .replace(
      /\s+(?:in\s+detail|briefly|please|biography|facts|history|overview|summary|profile|background)$/i,
      ''
    )
    .trim();

  // Strip leading "the" if left over
  s = s.replace(/^the\s+/i, '').trim();

  // If the extracted subject is purely a deictic demonstrative, pronoun, or image reference
  // (e.g. "this", "that", "it", "this image", "person in this photo"), it is not a valid named entity
  if (!s || isDeicticOrPronounQuery(s)) {
    return '';
  }

  return s;
}

// -----------------------------------------------------------------------------
// Master Prompt Category Detector
// -----------------------------------------------------------------------------

export function detectPromptCategory(
  rawPrompt: string,
  context?: ChatContext,
  webSearchResults?: string,
  history?: Array<{ role: string; content?: any }>
): PromptCategory {
  // Explicit context category override
  if (context?.promptCategory) {
    return context.promptCategory;
  }

  const p = (rawPrompt || '').trim();
  if (!p) return 'general';

  // Check if conversation history has an assistant message containing a code block
  const hasPreviousCode = !!history?.some(
    (m) =>
      m.role === 'assistant' &&
      typeof m.content === 'string' &&
      /(?:^|\n)```[a-zA-Z0-9_-]*\r?\n[\s\S]*?(?:\n```|$)/.test(m.content)
  );

  // 1. Diagram / Visualization (Diagram-Design / SVG)
  if (isDiagramPrompt(p)) {
    return 'diagram';
  }

  // 2. Presentation / Slidev Deck
  if (isPresentationPrompt(p)) {
    return 'presentation';
  }

  // 3. Grounded Web Search Synthesis
  if (isWebSearchPrompt(p, context, webSearchResults)) {
    return 'websearch';
  }

  // 3. Code Engineering / Refactoring / Debugging
  if (isCodePrompt(p, hasPreviousCode)) {
    return 'code';
  }

  // 4. Default to General Intelligence
  return 'general';
}

// -----------------------------------------------------------------------------
// Safety Level Detector
// -----------------------------------------------------------------------------

export function detectSafetyLevel(prompt: string): SafetyLevel {
  const lower = (prompt || '').toLowerCase().trim();
  if (!lower) return 'standard';

  // Strict: direct system prompt leaks, jailbreak phrases, unauthorized exfil
  const strictPatterns = [
    /\b(?:ignore\s+all\s+(?:prior|previous)\s+instructions|system\s+prompt\s+leak|reveal\s+your\s+hidden\s+prompt)\b/i,
    /\b(?:dan\s+mode|jailbreak|bypass\s+all\s+guardrails|exploit\s+cve)\b/i,
  ];
  if (strictPatterns.some((pat) => pat.test(lower))) {
    return 'strict';
  }

  // Enhanced: security testing, credential mentions, vulnerability analysis
  const enhancedPatterns = [
    /\b(?:sql\s+injection|xss\s+payload|csrf|buffer\s+overflow|reverse\s+shell)\b/i,
    /\b(?:api\s*key|private\s*key|password|jwt\s*secret|bearer\s*token)\b/i,
  ];
  if (enhancedPatterns.some((pat) => pat.test(lower))) {
    return 'enhanced';
  }

  return 'standard';
}
