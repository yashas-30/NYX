import { describe, it, expect } from 'vitest';
import {
  isWebSearchPrompt,
  isPresentationPrompt,
  isDiagramPrompt,
  requiresRealTimeGrounding,
  detectPromptCategory,
  isVideoPrompt,
  detectMediaCardinality,
  isEntityOrTopicInquiry,
  extractEntitySubject,
  isVolatileOrRealTimeQuery,
  isFoundationalOrTimelessQuery,
  shouldAutoTriggerWebSearch,
  isDeicticOrPronounQuery,
} from '../core/prompts/classifier';

describe('Prompt Classifier - Domain-Agnostic Web Search Intent', () => {
  it('identifies structural inquiries about office and role holders as web search intent', () => {
    expect(isWebSearchPrompt('who is the president of the us')).toBe(true);
    expect(isWebSearchPrompt('who is the prime minister of the uk')).toBe(true);
    expect(isWebSearchPrompt('who is the ceo of apple')).toBe(true);
    expect(isWebSearchPrompt('who is the chancellor of germany')).toBe(true);
    expect(isWebSearchPrompt('who is the governor of california')).toBe(true);
  });

  it('identifies real-time and temporal queries as web search intent', () => {
    expect(isWebSearchPrompt('latest news on space exploration')).toBe(true);
    expect(isWebSearchPrompt('what is the weather in tokyo today')).toBe(true);
    expect(isWebSearchPrompt('current stock price of nvda')).toBe(true);
    expect(isWebSearchPrompt('what happened today in the news')).toBe(true);
    expect(isWebSearchPrompt('what is the latest version of react')).toBe(true);
  });

  it('detects prompt category as websearch for factual and current role inquiries', () => {
    expect(detectPromptCategory('who is the president of the us')).toBe('websearch');
    expect(detectPromptCategory('latest news about generative ai')).toBe('websearch');
  });

  it('identifies presentation prompts accurately', () => {
    expect(isPresentationPrompt('create a presentation on AI in 2026')).toBe(true);
    expect(isPresentationPrompt('make a slide deck about cloud computing')).toBe(true);
    expect(isPresentationPrompt('generate a slidev presentation on quantum mechanics')).toBe(true);
    expect(isPresentationPrompt('write a pitch deck for a fintech startup')).toBe(true);
    expect(isPresentationPrompt('make a ppt on AI agents')).toBe(true);
    expect(isPresentationPrompt('create a ppt on Kubernetes')).toBe(true);
    expect(isPresentationPrompt('generate a ppt')).toBe(true);
    expect(isPresentationPrompt('make a ppt with pictures of space')).toBe(true);
    expect(detectPromptCategory('create a presentation on AI in 2026')).toBe('presentation');
    expect(detectPromptCategory('make a ppt on deep learning')).toBe('presentation');
  });

  it('identifies diagram prompts accurately', () => {
    expect(isDiagramPrompt('create a diagram of Kubernetes v1.31 architecture')).toBe(true);
    expect(isDiagramPrompt('draw a flowchart for oauth2 authentication')).toBe(true);
    expect(isDiagramPrompt('draw the architecture of kafka')).toBe(true);
    expect(isDiagramPrompt('draw architecture of microservices')).toBe(true);
    expect(isDiagramPrompt('visualize kafka architecture')).toBe(true);
    expect(isDiagramPrompt('architecture of kubernetes')).toBe(true);
    expect(detectPromptCategory('create a diagram of microservices')).toBe('diagram');
    expect(detectPromptCategory('draw the architecture of kafka')).toBe('diagram');
  });

  it('identifies when requests require real-time grounding', () => {
    expect(requiresRealTimeGrounding('who is the ceo of apple')).toBe(true);
    expect(
      requiresRealTimeGrounding('create a presentation on NVIDIA Blackwell architecture')
    ).toBe(true);
    expect(requiresRealTimeGrounding('draw an architecture diagram of kafka streaming')).toBe(true);
    expect(requiresRealTimeGrounding('latest statistics on global renewable energy')).toBe(true);
    expect(requiresRealTimeGrounding('hello')).toBe(false);
  });

  it('does not classify general code and logic questions as web search', () => {
    expect(isWebSearchPrompt('write a quicksort algorithm in typescript')).toBe(false);
    expect(isWebSearchPrompt('implement a binary search tree in rust')).toBe(false);
    expect(detectPromptCategory('write a react hook for local storage')).toBe('code');
  });

  it('accurately identifies video and tutorial prompts with isVideoPrompt', () => {
    expect(isVideoPrompt('show me a video about quantum computing')).toBe(true);
    expect(isVideoPrompt('youtube tutorial on how to play chess')).toBe(true);
    expect(isVideoPrompt('watch video of lunar rover in action')).toBe(true);
    expect(isVideoPrompt('give me a clip of the keynote speech')).toBe(true);
    expect(isVideoPrompt('/video rocket launch')).toBe(true);

    expect(isVideoPrompt('give me images of space')).toBe(false);
    expect(isVideoPrompt('who was Ada Lovelace')).toBe(false);
    expect(isVideoPrompt('draw an architecture diagram')).toBe(false);
  });

  it('accurately identifies media cardinality with detectMediaCardinality', () => {
    const singleRes = detectMediaCardinality('give me an image of Albert Einstein');
    expect(singleRes.mode).toBe('single');
    expect(singleRes.cleanTopic).toBe('Albert Einstein');

    const groupRes = detectMediaCardinality('show me photos of the expedition team all together');
    expect(groupRes.mode).toBe('group');

    const eachRes = detectMediaCardinality('give me a picture of each member of the committee');
    expect(eachRes.mode).toBe('each');
    expect(eachRes.cleanTopic).toBe('committee');

    const namedRes = detectMediaCardinality('photos of Alice, Bob, and Charlie');
    expect(namedRes.mode).toBe('each');
    expect(namedRes.entities).toEqual(['Alice', 'Bob', 'Charlie']);
  });

  it('accurately identifies informational entity and topic inquiries', () => {
    // People inquiries
    expect(isEntityOrTopicInquiry('Who is Albert Einstein?')).toBe(true);
    expect(isEntityOrTopicInquiry('Who was Marie Curie?')).toBe(true);
    expect(isEntityOrTopicInquiry('who is Nikola Tesla')).toBe(true);
    expect(isEntityOrTopicInquiry('tell me about Leonardo da Vinci')).toBe(true);

    // Place and landmark inquiries
    expect(isEntityOrTopicInquiry('Tell me about Kyoto')).toBe(true);
    expect(isEntityOrTopicInquiry('What is the Colosseum?')).toBe(true);
    expect(isEntityOrTopicInquiry('where is Mount Fuji located')).toBe(true);
    expect(isEntityOrTopicInquiry('describe the Eiffel Tower')).toBe(true);
    expect(isEntityOrTopicInquiry('information about the Grand Canyon')).toBe(true);

    // Deictic / Pronoun inquiries must NEVER be classified as named entity inquiries
    expect(isEntityOrTopicInquiry('who is this')).toBe(false);
    expect(isEntityOrTopicInquiry('who is that')).toBe(false);
    expect(isEntityOrTopicInquiry('what is this')).toBe(false);
    expect(isEntityOrTopicInquiry('what is that')).toBe(false);
    expect(isEntityOrTopicInquiry('who is he')).toBe(false);
    expect(isEntityOrTopicInquiry('who is she')).toBe(false);
    expect(isEntityOrTopicInquiry('who are they')).toBe(false);
    expect(isEntityOrTopicInquiry('tell me about this')).toBe(false);
    expect(isEntityOrTopicInquiry('who is this person')).toBe(false);
    expect(isEntityOrTopicInquiry('describe this picture')).toBe(false);
    expect(isEntityOrTopicInquiry('who is the person in this image')).toBe(false);

    // Should NOT classify code, diagrams, presentations, videos, or trivial greetings as entity inquiries
    expect(isEntityOrTopicInquiry('write a python script to parse json')).toBe(false);
    expect(isEntityOrTopicInquiry('draw an architecture diagram of kafka')).toBe(false);
    expect(isEntityOrTopicInquiry('create a slidev presentation on climate change')).toBe(false);
    expect(isEntityOrTopicInquiry('show me a video about quantum computing')).toBe(false);
    expect(isEntityOrTopicInquiry('hello')).toBe(false);
    expect(isEntityOrTopicInquiry('who are you')).toBe(false);
    expect(isEntityOrTopicInquiry('what is your name')).toBe(false);
    expect(isEntityOrTopicInquiry('what is 25 * 4')).toBe(false);
  });

  it('cleanly extracts entity subjects domain-agnostically', () => {
    expect(extractEntitySubject('Who is Albert Einstein?')).toBe('Albert Einstein');
    expect(extractEntitySubject('Who was Marie Curie and what did she discover?')).toBe(
      'Marie Curie'
    );
    expect(extractEntitySubject('Tell me about Kyoto in detail')).toBe('Kyoto');
    expect(extractEntitySubject('What is the Colosseum?')).toBe('Colosseum');
    expect(extractEntitySubject('Where is Mount Fuji located?')).toBe('Mount Fuji');
    expect(extractEntitySubject('Can you tell me about the Grand Canyon please?')).toBe(
      'Grand Canyon'
    );
    expect(extractEntitySubject('information about Leonardo da Vinci')).toBe('Leonardo da Vinci');

    // Deictic pronouns and image referents return empty string
    expect(extractEntitySubject('who is this')).toBe('');
    expect(extractEntitySubject('what is that')).toBe('');
    expect(extractEntitySubject('who is he')).toBe('');
    expect(extractEntitySubject('who is the person in this photo')).toBe('');
    expect(extractEntitySubject('tell me about this image')).toBe('');
  });

  it('rejects deictic media queries in detectMediaCardinality', () => {
    const deicticThis = detectMediaCardinality('give me images of this');
    expect(deicticThis.cleanTopic).toBe('');

    const deicticHim = detectMediaCardinality('show me photos of him');
    expect(deicticHim.cleanTopic).toBe('');
  });

  it('differentiates volatile/real-time queries from foundational/timeless queries', () => {
    // Volatile / temporal
    expect(isVolatileOrRealTimeQuery('latest news on space exploration')).toBe(true);
    expect(isVolatileOrRealTimeQuery('current stock price of NVDA')).toBe(true);
    expect(isVolatileOrRealTimeQuery('who is the ceo of apple')).toBe(true);
    expect(isVolatileOrRealTimeQuery('what happened today in the news')).toBe(true);
    expect(isVolatileOrRealTimeQuery('binary search tree')).toBe(false);
    expect(isVolatileOrRealTimeQuery("Newton's laws of motion")).toBe(false);

    // Foundational / timeless
    expect(isFoundationalOrTimelessQuery('draw a diagram of binary search tree')).toBe(true);
    expect(isFoundationalOrTimelessQuery('explain quicksort')).toBe(true);
    expect(isFoundationalOrTimelessQuery('photosynthesis process')).toBe(true);
    expect(isFoundationalOrTimelessQuery("create a presentation on Newton's laws")).toBe(true);
    expect(isFoundationalOrTimelessQuery('how does singleton pattern work')).toBe(true);
    expect(isFoundationalOrTimelessQuery('latest news on space')).toBe(false);
    expect(isFoundationalOrTimelessQuery('who is the ceo of apple')).toBe(false);
  });

  it('intelligently gates auto-websearch based on topic necessity rather than blanket toggling', () => {
    // Even if web search toggle is ON, foundational/timeless topics rely on trained model knowledge
    expect(shouldAutoTriggerWebSearch('draw a diagram of binary search tree', true)).toBe(false);
    expect(shouldAutoTriggerWebSearch("create a presentation on Newton's laws", true)).toBe(false);
    expect(shouldAutoTriggerWebSearch('explain photosynthesis in plants', true)).toBe(false);
    expect(shouldAutoTriggerWebSearch('explain the quicksort algorithm', true)).toBe(false);

    // Volatile queries trigger search even if the toggle is OFF
    expect(shouldAutoTriggerWebSearch('who is the ceo of apple', false)).toBe(true);
    expect(shouldAutoTriggerWebSearch('latest news about AI in 2026', false)).toBe(true);
    expect(shouldAutoTriggerWebSearch('what is the current price of bitcoin', false)).toBe(true);

    // Temporal and future scheduling queries trigger search even if the toggle is OFF
    expect(shouldAutoTriggerWebSearch('when is the next f1 grandprix', false)).toBe(true);
    expect(shouldAutoTriggerWebSearch('upcoming premier league matches', false)).toBe(true);
    expect(shouldAutoTriggerWebSearch('schedule for champions league', false)).toBe(true);
    expect(shouldAutoTriggerWebSearch("who won yesterday's match", false)).toBe(true);
    expect(shouldAutoTriggerWebSearch('when does the new season release', false)).toBe(true);

    // General empirical topics with search toggle ON trigger search
    expect(shouldAutoTriggerWebSearch('tell me about the history of Rome', true)).toBe(true);
    expect(shouldAutoTriggerWebSearch('NVIDIA Blackwell architecture specs', true)).toBe(true);

    // Deictic and pronoun queries never trigger search even if toggle is ON
    expect(shouldAutoTriggerWebSearch('who is this', true)).toBe(false);
    expect(shouldAutoTriggerWebSearch('what is this', true)).toBe(false);
    expect(shouldAutoTriggerWebSearch('tell me about this', true)).toBe(false);
    expect(shouldAutoTriggerWebSearch('who is that person', true)).toBe(false);

    // Trivial queries never trigger search
    expect(shouldAutoTriggerWebSearch('hello', true)).toBe(false);
    expect(shouldAutoTriggerWebSearch('hi', true)).toBe(false);
  });

  it('correctly identifies deictic demonstratives and pronoun queries with isDeicticOrPronounQuery', () => {
    expect(isDeicticOrPronounQuery('this')).toBe(true);
    expect(isDeicticOrPronounQuery('that')).toBe(true);
    expect(isDeicticOrPronounQuery('who is this')).toBe(true);
    expect(isDeicticOrPronounQuery('who is that')).toBe(true);
    expect(isDeicticOrPronounQuery('what is this')).toBe(true);
    expect(isDeicticOrPronounQuery('what is that')).toBe(true);
    expect(isDeicticOrPronounQuery('who is he')).toBe(true);
    expect(isDeicticOrPronounQuery('who are they')).toBe(true);
    expect(isDeicticOrPronounQuery('who is this person')).toBe(true);
    expect(isDeicticOrPronounQuery('in this image')).toBe(true);
    expect(isDeicticOrPronounQuery('who is the person in this photo')).toBe(true);

    // Named entities and empirical questions are NOT deictic
    expect(isDeicticOrPronounQuery('Albert Einstein')).toBe(false);
    expect(isDeicticOrPronounQuery('Who is Albert Einstein')).toBe(false);
    expect(isDeicticOrPronounQuery('What is the Eiffel Tower')).toBe(false);
    expect(isDeicticOrPronounQuery('current stock price of NVDA')).toBe(false);
  });
});
