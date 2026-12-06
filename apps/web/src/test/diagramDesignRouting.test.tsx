import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CodeBlock } from '../features/chat/components/CodeBlock';
import { MarkdownContent } from '../features/chat/components/ChatMessageList';

describe('Diagram Routing in CodeBlock', () => {
  it('routes language="diagram-design" with SVG markup to SvgDiagramCard', () => {
    const svg = `<svg viewBox="0 0 200 100"><rect width="200" height="100" fill="blue"/></svg>`;
    render(<CodeBlock code={svg} language="diagram-design" />);

    expect(screen.getByTitle('Double-click to expand')).toBeDefined();
  });

  it('routes language="diagram_design" (underscore) with SVG markup to SvgDiagramCard', () => {
    const svg = `<svg viewBox="0 0 200 100"><rect width="200" height="100" fill="blue"/></svg>`;
    render(<CodeBlock code={svg} language="diagram_design" />);

    expect(screen.getByTitle('Double-click to expand')).toBeDefined();
  });

  it('routes language="diagram" with SVG markup to SvgDiagramCard', () => {
    const svg = `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="red"/></svg>`;
    render(<CodeBlock code={svg} language="diagram" />);

    expect(screen.getByTitle('Double-click to expand')).toBeDefined();
  });

  it('routes language="svg" with SVG markup to SvgDiagramCard', () => {
    const svg = `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="green"/></svg>`;
    render(<CodeBlock code={svg} language="svg" />);

    expect(screen.getByTitle('Double-click to expand')).toBeDefined();
  });

  it('does not render incomplete SVG while streaming to avoid duplicate cards', () => {
    const { container } = render(
      <CodeBlock code="<svg viewBox=" language="diagram-design" isStreaming={true} />
    );

    expect(container.firstChild).toBeNull();
  });

  it('renders standard code block for normal programming languages', () => {
    const tsCode = `function add(a: number, b: number) { return a + b; }`;
    render(<CodeBlock code={tsCode} language="typescript" filename="math.ts" />);

    expect(screen.queryByTitle('Double-click to expand')).toBeNull();
    expect(screen.getByText('math.ts')).toBeDefined();
  });
});

describe('Diagram Artifact Rendering in MarkdownContent', () => {
  const sampleSvg = `<svg viewBox="0 0 600 400" xmlns="http://www.w3.org/2000/svg"><rect width="600" height="400" fill="#09090b"/><circle cx="300" cy="200" r="40" fill="#eb6c36"/></svg>`;

  it('renders diagram artifact from explicit tool invocation artifacts', () => {
    render(
      <MarkdownContent
        content="Here is the architecture:"
        artifacts={[
          {
            id: 'art-1',
            type: 'diagram',
            title: 'System Architecture',
            content: sampleSvg,
            language: 'diagram-design',
          },
        ]}
      />
    );

    expect(screen.getByText('Here is the architecture:')).toBeDefined();
    expect(screen.getByTitle('Double-click to expand')).toBeDefined();
  });

  it('renders diagram from inline markdown code block', () => {
    const content = `Here is the diagram:\n\n\`\`\`diagram-design\n${sampleSvg}\n\`\`\`\n\nHope this helps!`;
    render(<MarkdownContent content={content} />);

    expect(screen.getByText('Here is the diagram:')).toBeDefined();
    expect(screen.getByTitle('Double-click to expand')).toBeDefined();
  });

  it('deduplicates explicit diagram artifact and inline markdown block to render exactly one diagram card', () => {
    const content = `Here is the diagram:\n\n\`\`\`diagram-design\n${sampleSvg}\n\`\`\`\n\nHope this helps!`;
    const { container } = render(
      <MarkdownContent
        content={content}
        artifacts={[
          {
            id: 'art-1',
            type: 'diagram',
            title: 'System Architecture',
            content: sampleSvg,
            language: 'diagram-design',
          },
        ]}
      />
    );

    const cards = container.querySelectorAll('[title="Double-click to expand"]');
    expect(cards).toHaveLength(1);
  });

  it('renders diagram from bare inline SVG without code fences and consumes it from text bubble', () => {
    const bareSvg = `<svg viewBox="0 0 600 400" xmlns="http://www.w3.org/2000/svg"><rect width="600" height="400" fill="#09090b"/><circle cx="300" cy="200" r="40" fill="#eb6c36"/></svg>`;
    const content = `Here is the raw diagram:\n\n${bareSvg}\n\nGenerated directly.`;
    const { container } = render(<MarkdownContent content={content} />);

    expect(screen.getByText('Here is the raw diagram:')).toBeDefined();
    expect(screen.getByText('Generated directly.')).toBeDefined();
    const cards = container.querySelectorAll('[title="Double-click to expand"]');
    expect(cards).toHaveLength(1);
  });

  it('re-renders MarkdownContent when artifacts prop updates dynamically even if content remains identical', () => {
    const { rerender, queryByTitle } = render(
      <MarkdownContent content="Thinking about system architecture..." artifacts={[]} />
    );

    expect(queryByTitle('Double-click to expand')).toBeNull();

    rerender(
      <MarkdownContent
        content="Thinking about system architecture..."
        artifacts={[
          {
            id: 'art-dyn-1',
            type: 'diagram',
            title: 'Dynamic Diagram',
            content: sampleSvg,
            language: 'diagram-design',
          },
        ]}
      />
    );

    expect(queryByTitle('Double-click to expand')).not.toBeNull();
  });

  it('renders inline backticks as inline <code> elements without creating CodeBlock pills', () => {
    const text = 'I will use the `diagram-design` tool with `#f08a59` accent color.';
    const { container } = render(<MarkdownContent content={text} />);

    // Must NOT contain CodeBlock pill header elements
    expect(container.querySelectorAll('.font-mono.text-\\[10px\\].font-bold')).toHaveLength(0);

    // Must contain inline <code> elements
    const inlineCodes = container.querySelectorAll('code');
    expect(inlineCodes.length).toBeGreaterThanOrEqual(2);
    const codeTexts = Array.from(inlineCodes).map((el) => el.textContent);
    expect(codeTexts).toContain('diagram-design');
    expect(codeTexts).toContain('#f08a59');
  });
});
