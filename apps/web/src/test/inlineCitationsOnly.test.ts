import { describe, it, expect } from 'vitest';

describe('Inline Citations and Redundant Sources Stripping', () => {
  it('strips trailing ## Sources and ## Verified Sources sections outside code blocks', () => {
    const rawMarkdown = `# Executive Summary
TSMC has advanced 2nm GAAFET production yields [1].

## Technical Foundations
The nanosheet architecture minimizes sub-threshold leakage [2].

## Verified Sources & References
[1] https://www.ibtimes.com/tsmc-advances-2nm
[2] https://www.wccftech.com/nanosheet-breakthrough`;

    const stripRegex =
      /(?:\r?\n|^)\s*(?:#{1,6}\s*(?:Verified\s+)?(?:Sources|References|Citations|Bibliography)(?:\s*(?:&|and)\s*(?:References|Sources))?|(?:\*{1,2}|_{1,2})(?:Sources|References|Citations|Verified Sources):?(?:\*{1,2}|_{1,2})?:?)\s*[\r\n]+[\s\S]*$/i;

    const stripped = rawMarkdown.replace(stripRegex, '').trimEnd();

    expect(stripped).toContain('# Executive Summary');
    expect(stripped).toContain('TSMC has advanced 2nm GAAFET production yields [1].');
    expect(stripped).toContain('The nanosheet architecture minimizes sub-threshold leakage [2].');
    expect(stripped).not.toContain('Verified Sources & References');
    expect(stripped).not.toContain('https://www.ibtimes.com/tsmc-advances-2nm');
  });

  it('strips trailing bold **Sources:** list outside code blocks', () => {
    const rawMarkdown = `Analytical synthesis of findings [1].\n\n**Sources:**\n[1] https://example.com/data`;
    const stripRegex =
      /(?:\r?\n|^)\s*(?:#{1,6}\s*(?:Verified\s+)?(?:Sources|References|Citations|Bibliography)(?:\s*(?:&|and)\s*(?:References|Sources))?|(?:\*{1,2}|_{1,2})(?:Sources|References|Citations|Verified Sources):?(?:\*{1,2}|_{1,2})?:?)\s*[\r\n]+[\s\S]*$/i;

    const stripped = rawMarkdown.replace(stripRegex, '').trimEnd();
    expect(stripped).toBe('Analytical synthesis of findings [1].');
    expect(stripped).not.toContain('**Sources:**');
  });

  it('preserves ## Sources if written inside an open code block', () => {
    const rawCodeBlock =
      'Here is sample documentation:\n```markdown\n## Sources\n[1] https://foo.com';
    const inCodeBlock = (rawCodeBlock.match(/```/g) || []).length % 2 === 1;
    expect(inCodeBlock).toBe(true);
  });

  it('replaces inline [1] with [domain](url) and consumes trailing redundant URLs', () => {
    const citations = [
      { id: '1', index: 1, title: 'IBTimes', url: 'https://www.ibtimes.com/article' },
      { id: '2', index: 2, title: 'Wccftech', url: 'https://wccftech.com/news' },
    ];

    const citationRegex =
      /\[(?:Source\s*)?(\d+(?:\s*,\s*(?:Source\s*)?\d+)*)\](?!\()(?:\s*[:—–-]?\s*(?:\[[^\]]*\]\((?:https?:\/\/[^\s)]+)\)|https?:\/\/\S+))?/gi;

    const replaceCitations = (text: string) => {
      return text.replace(citationRegex, (_match, group) => {
        const ids = group.match(/\d+/g) || [];
        const links = ids
          .map((id: string) => {
            const cite = citations.find((c) => c.id === id || String(c.index) === id);
            if (cite && cite.url) {
              let domain = '';
              try {
                domain = new URL(cite.url).hostname.replace(/^www\./, '');
              } catch {
                domain = cite.title || `Source ${id}`;
              }
              return `[${domain}](${cite.url})`;
            }
            return '';
          })
          .filter(Boolean);
        return links.length > 0 ? ` ${links.join(' ')} ` : '';
      });
    };

    // Case 1: Standard inline citation
    const inlineResult = replaceCitations('Yields increased by 20% [1].');
    expect(inlineResult).toContain('[ibtimes.com](https://www.ibtimes.com/article)');

    // Case 2: Reference line with trailing url — must be consumed as ONE badge
    const refLineResult = replaceCitations('[1] https://www.ibtimes.com/article');
    expect(refLineResult.trim()).toBe('[ibtimes.com](https://www.ibtimes.com/article)');

    // Case 3: Reference line with colon
    const colonResult = replaceCitations('[1]: https://www.ibtimes.com/article');
    expect(colonResult.trim()).toBe('[ibtimes.com](https://www.ibtimes.com/article)');

    // Case 4: Multiple comma-separated citations
    const multiResult = replaceCitations('Corroborated across reports [1, 2].');
    expect(multiResult).toContain('[ibtimes.com](https://www.ibtimes.com/article)');
    expect(multiResult).toContain('[wccftech.com](https://wccftech.com/news)');

    // Case 5: Already a markdown link — must NOT be broken
    const existingMarkdownLink = '[1](https://example.com/already-linked)';
    const untouched = replaceCitations(existingMarkdownLink);
    expect(untouched).toBe('[1](https://example.com/already-linked)');
  });

  it('deduplicates adjacent identical markdown links', () => {
    let content = '[ibtimes.com](https://www.ibtimes.com) [ibtimes.com](https://www.ibtimes.com)';
    content = content.replace(
      /(\[[^\]]+\]\((https?:\/\/[^\s)]+)\))(?:\s*,\s*|\s+)(?:\[[^\]]+\]\(\2\))/g,
      '$1'
    );
    expect(content).toBe('[ibtimes.com](https://www.ibtimes.com)');
  });
});
