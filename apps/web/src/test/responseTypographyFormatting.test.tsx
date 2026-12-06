import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { MemoizedMarkdownBlock } from '../features/chat/components/message-list/MemoizedMarkdownBlock';

describe('Response Typography, Heading Hierarchy & Reading Width', () => {
  it('converts bold standalone lines into real h3 headings with proper classes', () => {
    const markdownWithBoldHeadings = `Introduction paragraph about semiconductor manufacturing.

**Capacity Expansion and Potential Oversupply (2027–2030)**
Major memory makers are committing historic sums to physical infrastructure.

**Architectural Mitigation: Small Language Models and Edge Efficiency**
The economic pressures of chipflation are actively catalyzing a paradigm shift.`;

    render(<MemoizedMarkdownBlock content={markdownWithBoldHeadings} />);

    const h3Elements = screen.getAllByRole('heading', { level: 3 });
    expect(h3Elements.length).toBe(2);

    expect(h3Elements[0]).toHaveTextContent(
      'Capacity Expansion and Potential Oversupply (2027–2030)'
    );
    expect(h3Elements[0]).toHaveClass('text-lg');
    expect(h3Elements[0]).toHaveClass('font-semibold');

    expect(h3Elements[1]).toHaveTextContent(
      'Architectural Mitigation: Small Language Models and Edge Efficiency'
    );
    expect(h3Elements[1]).toHaveClass('text-lg');
  });

  it('renders h1, h2, h3 with distinct, non-trivial font hierarchy', () => {
    const hierarchicalMarkdown = `# Tier 1 Executive Summary
High-level overview.

## Tier 2 Architectural Foundations
Technical analysis.

### Tier 3 Detailed Sub-Vector
Empirical metrics.`;

    const { container } = render(<MemoizedMarkdownBlock content={hierarchicalMarkdown} />);

    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveClass('text-2xl');
    expect(h1).toHaveClass('font-bold');

    const h2 = screen.getByRole('heading', { level: 2 });
    expect(h2).toHaveClass('text-xl');
    expect(h2).toHaveClass('font-semibold');

    const h3 = screen.getByRole('heading', { level: 3 });
    expect(h3).toHaveClass('text-lg');
    expect(h3).toHaveClass('font-semibold');

    // Container should be full width without artificial max-w-3xl clamp so it stretches comfortably across canvas
    expect(container.firstChild).toHaveClass('w-full');
    expect(container.querySelector('.max-w-3xl')).toBeNull();
  });

  it('formats citations without trailing whitespace before punctuation', () => {
    const rawContent = 'Slated to step up between 2027 and 2030 [1]. Similarly, next sentence.';
    const citations = [
      { id: '1', index: 1, title: 'CNBC', url: 'https://cnbc.com/article', snippet: '' },
    ];

    render(<MemoizedMarkdownBlock content={rawContent} citations={citations} />);

    // Citation badge should be rendered
    const citationLink = screen.getByRole('link', { name: /cnbc\.com/i });
    expect(citationLink).toBeInTheDocument();

    // Verify badge has tight right margin
    expect(citationLink).toHaveClass('mr-0.5');
    expect(citationLink).toHaveClass('ml-1.5');
  });

  it('removes spaces before punctuation when model outputs [1] . or [1] ,', () => {
    const rawContent =
      'Walt Disney Company [1] . In December 2023 [2] , Marvel executed a retooling [1] .';
    const citations = [
      {
        id: '1',
        index: 1,
        title: 'Disney',
        url: 'https://en.wikipedia.org/wiki/The_Walt_Disney_Company',
        snippet: '',
      },
      {
        id: '2',
        index: 2,
        title: 'Majors',
        url: 'https://en.wikipedia.org/wiki/Jonathan_Majors',
        snippet: '',
      },
    ];

    const { container } = render(
      <MemoizedMarkdownBlock content={rawContent} citations={citations} />
    );

    const html = container.innerHTML;
    // Check that we don't have badge followed by space then period/comma
    expect(html).not.toMatch(/<\/a>\s+[.,]/);
  });
});
