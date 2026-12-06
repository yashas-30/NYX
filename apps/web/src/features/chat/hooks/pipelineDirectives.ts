/**
 * @file apps/web/src/features/chat/hooks/pipelineDirectives.ts
 * @description Centralized directives builder and tool filter for chat pipeline execution.
 *              Ensures diagram and presentation generation are strictly enforced as primary
 *              deliverables and not overwhelmed by media integration or web search summaries.
 */

import { buildPresentationSystemPrompt } from '@src/tools';
import { parseDiagramOptions, buildDiagramSystemPrompt } from '@src/features/diagrams';

export interface PipelineDirectiveOptions {
  baseInstruction?: string;
  prompt: string;
  promptCat?: string;
  isDiagramReq: boolean;
  isPresentationReq: boolean;
  isExplicitMediaSearch: boolean;
  isCodeEditRequest?: boolean;
  isDeepResearch?: boolean;
  webSearchResults?: string;
  now?: Date;
  isLocalModel?: boolean;
  hasTools?: boolean;
  isDeviceOnline?: boolean;
}

export interface FilterToolsOptions {
  isCoderMode: boolean;
  isDiagramTarget: boolean;
  isPresentationTarget: boolean;
  isExplicitMediaSearch?: boolean;
  isDeicticImagePrompt?: boolean;
  webSearchResults?: string;
  isDeviceOnline?: boolean;
  webSearchEnabled?: boolean;
}

/**
 * Builds the enriched system instruction for the LLM pipeline turn.
 * When a diagram or presentation is requested, mandates generation of the complete artifact
 * and ensures web search results are treated strictly as background grounding rather than
 * prompting the model to dump search summaries, image embeds, or YouTube links.
 */
export function enrichPipelineSystemInstruction(options: PipelineDirectiveOptions): string {
  const {
    baseInstruction,
    prompt,
    promptCat,
    isDiagramReq,
    isPresentationReq,
    isExplicitMediaSearch,
    isCodeEditRequest,
    isDeepResearch,
    webSearchResults,
    now = new Date(),
    isLocalModel,
    hasTools,
    isDeviceOnline,
  } = options;

  const isDiagramTarget =
    (promptCat as string) === 'diagram' || isDiagramReq;
  const isPresentationTarget =
    (promptCat as string) === 'presentation' || isPresentationReq;
  const isMediaSearchOnly =
    isExplicitMediaSearch && !isDiagramTarget && !isPresentationTarget;

  const temporalDirective = `[Temporal Anchor]: The current date is ${now.toISOString().slice(0, 10)}.`;
  let enriched = baseInstruction
    ? `${temporalDirective}\n\n${baseInstruction}`
    : temporalDirective;

  if (isCodeEditRequest || promptCat === 'code') {
    const codeDirective = [
      '\n[Code Generation & Delivery Guidelines]:',
      '- When creating new code, applications, scripts, or components:',
      '  * Provide the complete, functional, production-ready code directly within standard Markdown code blocks (e.g. ```html, ```javascript, ```typescript, ```python, etc.).',
      '  * Never truncate code, omit sections with placeholder comments (e.g. "// rest of code here", "// implement later"), or stop mid-stream.',
      '  * Always finalize all opening tags, functions, syntax, and closing brackets so the code runs immediately in the Live Preview and terminal.',
      '- When modifying, editing, or fixing existing code provided in context:',
      '  * NEVER rewrite the whole file or generate duplicate full code blocks.',
      '  * You MUST output ONLY precise SEARCH/REPLACE blocks formatted as:',
      '    <<<<<<< SEARCH',
      '    // exact lines to replace from existing code',
      '    =======',
      '    // replacement lines',
      '    >>>>>>>',
      '  * Keep SEARCH blocks small and targeted to only the lines being modified.',
      '  * Present your edits through <<<<<<< SEARCH / ======= / >>>>>>> blocks or complete code blocks.',
    ].join('\n');
    enriched = enriched ? `${enriched}\n\n${codeDirective}` : codeDirective.trim();
  }

  if (isDiagramTarget) {
    const diagramOptions = parseDiagramOptions(prompt);
    const diagramDirective = `\n${buildDiagramSystemPrompt(diagramOptions)}`;
    enriched = enriched ? `${enriched}\n\n${diagramDirective}` : diagramDirective.trim();
  }

  if (isPresentationTarget) {
    const presentationDirective = `\n${buildPresentationSystemPrompt(prompt)}`;
    enriched = enriched ? `${enriched}\n\n${presentationDirective}` : presentationDirective.trim();
  }

  if (isMediaSearchOnly) {
    const mediaDirective = [
      '\n[Web Research & Media Guidelines]:',
      '- The user is requesting authentic, real-world information, media, or documentation from the web.',
      '- Call the `web_search` tool with focused queries or target URLs if additional verified assets are needed.',
      '- When verified image assets are provided in context, embed them directly using markdown `![Descriptive Caption](image_url)`.',
      '- Cardinality Rules for Images:',
      '  * Single Subject/Person: Embed exactly 1 verified photo of that person. Do not embed multiple photos of the same person.',
      '  * Group / Team / Band: If one image contains all members together (a group photo), embed that single image. Only embed separate pictures of each individual person if the user specifically requested individual/each person pictures.',
      '  * Each Person Requested: Embed exactly 1 photo per person under their corresponding name heading.',
      '- YouTube Videos: Strictly FORBIDDEN unless the user specifically asked for videos or dynamic tutorials. Never include video links for image requests.',
      '- STRICTLY FORBIDDEN: Do NOT invoke `diagram_design` or `create_presentation`. Do NOT fabricate synthetic charts, diagrams, or placeholder image/chart URLs (such as QuickChart). NEVER invent, guess, or hallucinate image URLs in markdown. ONLY embed real image URLs provided in context. If no verified image URLs are in context, do not output markdown image tags. Deliver the requested authentic media and answers directly.',
      '- Ground your explanation directly in verified web search results and authoritative URLs.',
    ].join('\n');
    enriched = enriched ? `${enriched}\n\n${mediaDirective}` : mediaDirective.trim();
  }

  if (webSearchResults) {
    const temporalDirective = `[Temporal Anchor]: The current date is ${now.toISOString().slice(0, 10)}.`;
    const researchDirectiveLines = [
      '\n[Live Research & Technical Grounding Guidelines]:',
      '- Comprehensive web search results, deep-scraped page content, and verified media assets have been retrieved and provided in the prompt context above.',
      '- Ground your explanation, metrics, comparisons, diagrams, and presentation slides directly in this retrieved research context.',
    ];

    if (isDiagramTarget) {
      researchDirectiveLines.push(
        '- Accurately reflect verified real-world architectures, components, specifications, and data flows from the search results.',
        '- Never fabricate architecture layers or invent non-existent APIs.',
        '- The retrieved search data serves purely as background grounding for node labels, connections, and system structure.',
        '- DO NOT output search summaries, web image galleries, or YouTube video links instead of the diagram.'
      );
    } else if (isPresentationTarget) {
      researchDirectiveLines.push(
        '- Synthesize executive-grade slides whose facts, statistics, percentages, and market developments are strictly grounded in the retrieved web data.',
        '- Include verified source URLs and citations in presenter notes (`<!-- note: Source: ... -->`) or reference slides.',
        '- The retrieved search data serves purely as background grounding for slide narrative, statistics, and domain findings.',
        '- DO NOT output search summaries, web image galleries, or YouTube video links instead of the presentation deck.'
      );
    } else if (isExplicitMediaSearch) {
      // User explicitly requested images or videos
      researchDirectiveLines.push(
        '- Deliver your complete findings directly in this streaming turn.',
        '- MEDIA INTEGRATION (EXPLICIT USER REQUEST ONLY):',
        '  * The user explicitly requested media in their prompt. When relevant verified images enhance the answer, embed them cleanly using markdown `![Descriptive Caption](image_url)`. Respect cardinality: exactly 1 photo for a single person, 1 group photo for groups/teams, 1 per entity when individuals are requested.',
        '  * ANTI-HALLUCINATION: NEVER invent, assume, or hallucinate image URLs in markdown. ONLY embed real image URLs provided in context. If no verified image URLs are provided in context, do not output any markdown images.',
        '  * For videos: Only embed YouTube videos using `[YouTube Video: Video Title](video_url)` if the user specifically requested video content. NEVER invent video links or embed videos unless explicitly asked.',
        '  * STRICTLY FORBIDDEN: Do NOT write separate image or video analysis sections, breakdowns, or visual descriptions (e.g. NEVER write "Image analysis:", "Video analysis:", "Video breakdown:", "Visual overview:", or paragraphs describing what the image or video depicts). Focus 100% of your text on directly answering the user query.',
        '  * Do not output bare raw URLs without proper markdown formatting.'
      );
    } else if (isDeepResearch) {
      researchDirectiveLines.push(
        '- Deliver your complete findings directly in this streaming turn.',
        '- DEEP RESEARCH DOSSIER SPECIFICATION (NON-NEGOTIABLE):',
        '  * The user has explicitly enabled Deep Research mode. Deliver an exhaustive, publication-grade analytical dossier equivalent to an elite research report (e.g. Semianalysis, Gartner, McKinsey, IEEE Spectrum).',
        '  * Tone & Depth: Thorough, authoritative, technically rigorous, and dense with facts, architecture details, concrete figures, historical timelines, and exact specifications. Avoid shallow summaries or superficial bulleted overviews.',
        '  * Required Structural Hierarchy:',
        '    1. # Executive Summary & Strategic Takeaways (high-density factual synthesis, core thesis, key findings)',
        '    2. ## Core Architecture & Technical Foundations (mechanisms, principles, how it works, technical workflows)',
        '    3. ## Comparative Matrix & Quantitative Benchmarks (comprehensive Markdown comparison tables with exact metrics, parameters, or specifications)',
        '    4. ## Critical Evaluation, Trade-offs & Limitations (failure modes, edge cases, risks, disputed claims, trade-offs)',
        '    5. ## Future Trajectory & Strategic Outlook (emerging developments, roadmaps, strategic implications)',
        '    6. ## Verified Sources & References (all cited URLs)',
        '  * Inline Citations: Every factual assertion, statistical figure, benchmark result, or architecture claim MUST include inline bracketed citations e.g. [1], [2] referencing the verified sources provided in the context.',
        '  * ANTI-CODEBLOCK MANDATE: You MUST output the dossier directly as native Markdown document text. NEVER enclose the entire document or major sections in a ```markdown or generic code fence. Code blocks are strictly reserved for genuine code snippets (Python, Rust, SQL, shell scripts, etc.).',
        '  * Neutral, Objective Rigor: Present balanced technical trade-offs, highlight disputed claims or conflicting reports when present in evidence, and identify unaddressed vulnerabilities or limitations.'
      );
    } else {
      // User did not ask for images or videos — text and factual answer only
      researchDirectiveLines.push(
        '- Deliver your complete findings directly in this streaming turn.',
        '- TEXT-FIRST DIRECT RESPONSE: Focus 100% on directly answering the user question using clear, authoritative markdown text, tables, and explanations.',
        '- DO NOT embed images or video links since the user did not explicitly request them in their prompt.',
        '- Do not output bare raw URLs without proper markdown formatting.'
      );
    }

    const researchDirective = researchDirectiveLines.join('\n');
    enriched = `${enriched}\n\n${researchDirective}`.trim();
  } else if (isDiagramTarget || isPresentationTarget) {
    const liveGroundingDirective = [
      '\n[Mandatory Real-Time Web Grounding]:',
      '- For technical diagrams and domain presentations, you MUST NOT rely on pre-trained cutoff knowledge.',
      '- If live facts or current version details are needed, call the `web_search` tool first before finalizing the output.',
      '- Ground all diagram nodes, connectors, labels, and presentation slide facts in verified live web data.',
    ].join('\n');
    enriched = `${enriched}\n\n${liveGroundingDirective}`.trim();
  }

  if (isLocalModel && hasTools && isDeviceOnline !== false) {
    const localToolDirective = [
      '\n[Local Model Tool Calling Guidance]:',
      '- You have access to real-time tools to search the web, scrape live pages, and generate visual artifacts.',
      '- To call a tool, you may use standard function calling or emit an inline tool call tag:',
      '  * `<tool_call>{"name": "web_search", "arguments": {"query": "search query here"}}</tool_call>`',
      '  * Or concise XML: `<web_search>search query here</web_search>`',
      '- When asked about real-time events, upcoming schedules, future dates, live scores, or information beyond your training cutoff, invoke `web_search` immediately.',
    ].join('\n');
    enriched = `${enriched}\n\n${localToolDirective}`.trim();
  }

  // End-of-prompt Recency Enforcement:
  // Explicitly mandate the primary generative deliverable at the very end of the system instructions
  // so the model does not get overwhelmed or sidetracked by search results or media.
  if (isDiagramTarget) {
    const diagramEnforcementDirective = [
      '\n[PRIMARY DELIVERABLE: MANDATORY DIAGRAM GENERATION (NON-NEGOTIABLE)]:',
      '- The user requested a visual diagram. Call the `diagram_design` tool directly with these parameters:',
      '  * `type` — Choose the best matching diagram type:',
      '    - For comparisons, rankings, sales, benchmarks, volumes: use "bar" (or "treemap")',
      '    - For percentages, market shares, distributions: use "pie" or "donut"',
      '    - For historical trends, metrics over time: use "line"',
      '    - For software/cloud architectures, networks, systems: use "architecture"',
      '    - For decision trees, algorithms, workflows: use "flowchart"',
      '    - For API protocol traces, request-response lifelines: use "sequence"',
      '    - For database tables, entity relationships: use "er" or "db-schema"',
      '    - For roadmaps, milestones, chronology: use "timeline" or "gantt"',
      '  * `title` — a short, descriptive, publication-grade title (≤60 chars)',
      '  * `prompt` — Provide the COMPLETE domain data to visualize:',
      '    - For data/ranking charts: include every category label and numerical value/unit (e.g. "PlayStation 2: 155M units, PlayStation 4: 117.2M, PlayStation: 102.5M, PlayStation 3: 87.4M, PSP: 82M, PlayStation 5: 65.4M"). Never use Mermaid for bar/pie/line charts.',
      '    - For architectures/flowcharts: include all components, layers, and connection labels.',
      '  * `mermaid` — (Optional: For architecture/flowchart/sequence only) Custom Mermaid flowchart syntax. Omit for quantitative charts.',
      '  * `svg` — (Optional) Hand-crafted True Black SVG markup adhering to DESIGN.md if you prefer direct vector delivery.',
      '  * `theme` — "dark" (default), "light", or "terminal"',
      '  * `size` — "doc-inline" (default), "doc-wide", "slide-16x9", etc.',
      '  * `detail` — "balanced" (default), "faithful", "simplified"',
      '- STRICTLY FORBIDDEN: Do NOT output a list of search results, bullet points, web links, embedded images, or YouTube videos instead of the diagram.',
      '- After calling the tool the diagram will render automatically in the DiagramCard.',
    ].join('\n');
    enriched = enriched
      ? `${enriched}\n\n${diagramEnforcementDirective}`
      : diagramEnforcementDirective.trim();
  } else if (isPresentationTarget) {
    const presentationEnforcementDirective = [
      '\n[PRIMARY DELIVERABLE: MANDATORY PRESENTATION GENERATION (NON-NEGOTIABLE)]:',
      '- The user explicitly requested an executive Slidev presentation / slide deck.',
      '- Your PRIMARY AND MANDATORY DELIVERABLE for this turn is to generate the complete Slidev presentation deck enclosed in a single ```slidev code block (using Slidev YAML frontmatter, "---" slide delimiters, and layout directives: cover, two-cols with ::right::, fact, quote, section, and presenter notes <!-- note: ... -->) or by calling the `create_presentation` tool with the complete 5-10 slide deck in "slides_content".',
      '- Presentations are generative deliverables that YOU must author in full detail. The `create_presentation` tool DOES NOT generate slides out of thin air.',
      '- The retrieved web search results above are strictly background grounding for slide narrative, statistics, percentages, and citations.',
      '- STRICTLY FORBIDDEN: Do NOT output a list of search results, bullet points, web links, embedded images, or YouTube videos instead of the presentation deck. The presentation deck is mandatory and must be delivered in full.',
      '- Media integration (embedding images or YouTube videos) MUST NOT replace, delay, or supersede generating the presentation deck.',
      '- Deliver the complete presentation directly in this turn.',
    ].join('\n');
    enriched = enriched
      ? `${enriched}\n\n${presentationEnforcementDirective}`
      : presentationEnforcementDirective.trim();
  } else if (isDeepResearch) {
    const deepResearchEnforcementDirective = [
      '\n[PRIMARY DELIVERABLE: PUBLICATION-GRADE DEEP RESEARCH DOSSIER (NON-NEGOTIABLE)]:',
      '- The user has explicitly initiated a Deep Research investigation.',
      '- Synthesize an exhaustive, publication-grade analytical dossier directly as formatted Markdown document prose.',
      '- Provide complete architectural breakdowns, rich comparison data tables, trade-offs, and inline citations [1], [2] referencing the verified sources.',
      '- STRICTLY FORBIDDEN: Do NOT wrap the entire report in a ```markdown code block. Do NOT provide brief or superficial bullet lists.',
      '- Deliver the full, comprehensive analytical report directly in this streaming turn.',
    ].join('\n');
    enriched = enriched
      ? `${enriched}\n\n${deepResearchEnforcementDirective}`
      : deepResearchEnforcementDirective.trim();
  }

  return enriched;
}

/**
 * Filters the standard tools for a pipeline iteration.
 * Restricts tools strictly to the active selected domain:
 * - Diagram mode: ONLY diagram tool
 * - Presentation mode: ONLY presentation tool
 * - Web search mode: ONLY web search tool
 * - General chat (default): ZERO tools (direct, zero bloat, instant inference)
 */
export function filterPipelineTools<T extends { function: { name: string } }>(
  standardTools: T[],
  options: FilterToolsOptions
): T[] {
  const {
    isCoderMode,
    isDiagramTarget,
    isPresentationTarget,
    isExplicitMediaSearch,
    isDeicticImagePrompt,
    webSearchResults,
    isDeviceOnline,
    webSearchEnabled,
  } = options;

  let tools = standardTools;

  // When device is offline, exclude web_search and deep_research tools to prevent failed network calls
  if (isDeviceOnline === false) {
    tools = tools.filter(
      (t) => t.function.name !== 'web_search' && t.function.name !== 'deep_research'
    );
  }

  if (isCoderMode) {
    return tools;
  }

  if (isDeicticImagePrompt) {
    // Visual question about an attached image: no diagram/presentation tools
    return webSearchEnabled !== false && !webSearchResults
      ? tools.filter((t) => t.function.name === 'web_search')
      : [];
  }

  if (isDiagramTarget) {
    // Deliver ONLY diagram tools (and web_search if enabled and no results yet)
    return tools.filter(
      (t) =>
        t.function.name === 'diagram_design' ||
        t.function.name === 'create_diagram' ||
        (webSearchEnabled !== false && !webSearchResults && t.function.name === 'web_search')
    );
  }

  if (isPresentationTarget) {
    // Deliver ONLY presentation tools (and web_search if enabled and no results yet)
    return tools.filter(
      (t) =>
        t.function.name === 'create_presentation' ||
        (webSearchEnabled !== false && !webSearchResults && t.function.name === 'web_search')
    );
  }

  if (isExplicitMediaSearch) {
    return tools.filter(
      (t) => !webSearchResults && t.function.name === 'web_search'
    );
  }

  if (webSearchResults) {
    tools = tools.filter(
      (t) => t.function.name !== 'web_search' && t.function.name !== 'deep_research'
    );
  }

  return tools;
}
