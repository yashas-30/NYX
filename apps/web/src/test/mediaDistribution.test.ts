import { describe, it, expect } from 'vitest';
import {
  distributeMediaIntoMarkdown,
  deduplicateMarkdownMedia,
  extractYouTubeId,
  normalizeImageUrl,
} from '../features/chat/components/message-list/MediaDistribution';

describe('MediaDistribution - Image Preservation & Formatting', () => {
  it('extracts YouTube IDs accurately', () => {
    expect(extractYouTubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dqw4w9wgxcq');
    expect(extractYouTubeId('https://youtu.be/dQw4w9WgXcQ')).toBe('dqw4w9wgxcq');
    expect(extractYouTubeId('https://youtube.com/shorts/dQw4w9WgXcQ')).toBe('dqw4w9wgxcq');
  });

  it('normalizes image URLs stripping brackets and quotes', () => {
    expect(normalizeImageUrl(' <https://example.com/photo.jpg> ')).toBe(
      'https://example.com/photo.jpg'
    );
    expect(normalizeImageUrl('"https://example.com/avatar.png"')).toBe(
      'https://example.com/avatar.png'
    );
  });

  it('distributes multiple images across paragraphs when there are no headings', () => {
    const rawContent =
      'First paragraph about the historical monument.\n\nSecond paragraph detailing architecture.\n\nThird paragraph discussing cultural significance.';
    const images = [
      { url: 'https://example.com/monument1.jpg', name: 'Monument Front' },
      { url: 'https://example.com/monument2.jpg', name: 'Monument Interior' },
      { url: 'https://example.com/monument3.jpg', name: 'Aerial View' },
    ];

    const result = distributeMediaIntoMarkdown(rawContent, images);

    // Verify ALL 3 images are present in the distributed markdown output
    expect(result).toContain('https://example.com/monument1.jpg');
    expect(result).toContain('https://example.com/monument2.jpg');
    expect(result).toContain('https://example.com/monument3.jpg');
    expect(result).toContain('![Monument Front]');
    expect(result).toContain('![Monument Interior]');
    expect(result).toContain('![Aerial View]');
  });

  it('distributes multiple images when there is only a single heading', () => {
    const rawContent =
      '# Overview\n\nFirst paragraph here.\n\nSecond paragraph here.\n\nThird paragraph here.';
    const images = [
      { url: 'https://example.com/imgA.png', name: 'Item A' },
      { url: 'https://example.com/imgB.png', name: 'Item B' },
    ];

    const result = distributeMediaIntoMarkdown(rawContent, images);

    expect(result).toContain('https://example.com/imgA.png');
    expect(result).toContain('https://example.com/imgB.png');
    expect(result).toContain('![Item A]');
    expect(result).toContain('![Item B]');
  });

  it('supports data URI and base64 data payloads in images array', () => {
    const rawContent = 'Generated concept illustration:\n\nDetailed breakdown follows.';
    const images = [
      {
        data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        mimeType: 'image/png',
        name: 'Generated Art',
      },
      { url: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD', name: 'Direct Data URI' },
    ];

    const result = distributeMediaIntoMarkdown(rawContent, images);

    expect(result).toContain('data:image/png;base64,iVBORw0K');
    expect(result).toContain('data:image/jpeg;base64,/9j/4AAQ');
    expect(result).toContain('![Generated Art]');
    expect(result).toContain('![Direct Data URI]');
  });

  it('preserves all images even when images count exceeds number of headings', () => {
    const rawContent = '## Heading One\n\nContent one.\n\n## Heading Two\n\nContent two.';
    const images = [
      { url: 'https://example.com/p1.jpg', name: 'Person One' },
      { url: 'https://example.com/p2.jpg', name: 'Person Two' },
      { url: 'https://example.com/p3.jpg', name: 'Person Three' },
    ];

    const result = distributeMediaIntoMarkdown(rawContent, images);

    expect(result).toContain('https://example.com/p1.jpg');
    expect(result).toContain('https://example.com/p2.jpg');
    expect(result).toContain('https://example.com/p3.jpg');
  });

  it('deduplicates identical images so the same URL is never rendered twice', () => {
    const rawContent =
      '![Preview](https://example.com/photo.jpg)\n\nSome text.\n\n![Preview](https://example.com/photo.jpg)';
    const deduped = deduplicateMarkdownMedia(rawContent);

    const matches = deduped.match(/https:\/\/example\.com\/photo\.jpg/g);
    expect(matches?.length).toBe(1);
  });
});
