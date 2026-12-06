import { vi, describe, it, expect } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn().mockResolvedValue(''),
  convertFileSrc: vi.fn((src) => src),
}));

import {
  isYouTubeUrl,
  extractYouTubeVideoId,
  isNonEnglishText,
  parseDurationToSeconds,
  isYouTubeShortsVideo,
  calculateVideoExplanationScore,
  isVideoRelevantToQuery,
  searchGroupOrIndividualImages,
  unwrapImageUrl,
} from '../core/services/mediaEngine';
import {
  distributeMediaIntoMarkdown,
  deduplicateMarkdownMedia,
} from '../features/chat/components/message-list/MediaDistribution';
import {
  deduplicateMediaImages,
  deduplicateMediaVideos,
  parseVideoDuration,
} from '../features/chat/hooks/useChatPipeline';

describe('mediaEngine — YouTube URL parsing', () => {
  it('identifies standard watch URLs', () => {
    const url = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    expect(isYouTubeUrl(url)).toBe(true);
    expect(extractYouTubeVideoId(url)).toBe('dQw4w9WgXcQ');
  });

  it('identifies youtu.be short URLs', () => {
    const url = 'https://youtu.be/dQw4w9WgXcQ';
    expect(isYouTubeUrl(url)).toBe(true);
    expect(extractYouTubeVideoId(url)).toBe('dQw4w9WgXcQ');
  });

  it('identifies embed and shorts URLs', () => {
    const embedUrl = 'https://www.youtube.com/embed/dQw4w9WgXcQ';
    const shortsUrl = 'https://www.youtube.com/shorts/dQw4w9WgXcQ';
    expect(isYouTubeUrl(embedUrl)).toBe(true);
    expect(extractYouTubeVideoId(embedUrl)).toBe('dQw4w9WgXcQ');
    expect(isYouTubeUrl(shortsUrl)).toBe(true);
    expect(extractYouTubeVideoId(shortsUrl)).toBe('dQw4w9WgXcQ');
  });

  it('rejects non-YouTube URLs', () => {
    expect(isYouTubeUrl('https://example.com/video.mp4')).toBe(false);
    expect(extractYouTubeVideoId('https://example.com/video.mp4')).toBeNull();
  });
});

describe('mediaEngine — English language & Shorts filtering', () => {
  it('identifies non-English foreign scripts', () => {
    expect(isNonEnglishText('Quantum Computing Explained')).toBe(false);
    expect(isNonEnglishText('IBM Technology Channel')).toBe(false);
    expect(isNonEnglishText('क्वांटम कंप्यूटिंग क्या है?')).toBe(true); // Devanagari
    expect(isNonEnglishText('Что такое квантовый компьютер?')).toBe(true); // Cyrillic
    expect(isNonEnglishText('什么是量子计算？')).toBe(true); // Chinese CJK
    expect(isNonEnglishText('ما هو الحوسبة الكمية؟')).toBe(true); // Arabic
  });

  it('parses duration strings into seconds', () => {
    expect(parseDurationToSeconds('12:30')).toBe(750);
    expect(parseDurationToSeconds('0:45')).toBe(45);
    expect(parseDurationToSeconds('1:15:00')).toBe(4500);
    expect(parseDurationToSeconds('')).toBe(0);
  });

  it('identifies and rejects YouTube Shorts', () => {
    expect(isYouTubeShortsVideo('https://www.youtube.com/shorts/abc123xyz89')).toBe(true);
    expect(
      isYouTubeShortsVideo('https://www.youtube.com/watch?v=abc', 'Cool AI trick #shorts', '', 30)
    ).toBe(true);
    expect(
      isYouTubeShortsVideo('https://www.youtube.com/watch?v=abc', 'AI trick #short', '', 50)
    ).toBe(true);
    expect(
      isYouTubeShortsVideo(
        'https://www.youtube.com/watch?v=abc',
        'Quantum Computing Full Course',
        '',
        40
      )
    ).toBe(true); // < 75s rejected
    expect(
      isYouTubeShortsVideo(
        'https://www.youtube.com/watch?v=abc',
        'Quantum Computing Architecture Explained',
        '',
        720
      )
    ).toBe(false); // In-depth video passed
  });

  it('rewards high view count and educational keywords in explanation scoring', () => {
    const highQualityScore = calculateVideoExplanationScore(
      4500000, // 4.5M views
      750, // 12:30 duration
      'Majorana 1 Explained: The Path to a Million Qubits',
      'Microsoft'
    );
    const lowQualityScore = calculateVideoExplanationScore(
      80, // 80 views
      90, // 1:30 duration
      'random vlog episode 1',
      'user123'
    );

    expect(highQualityScore).toBeGreaterThan(lowQualityScore + 40);
  });
});

describe('distributeMediaIntoMarkdown — multimodal placement', () => {
  it('places video and image under matching subheadings without header pollution', () => {
    const text = `# Quantum Computing Architecture\n\nQuantum computing leverages superposition.\n\n## Physical Realization\n\nSuperconducting transmon circuits are used.\n\n## Experimental Demonstrations\n\nLaboratory setups verify entanglement.`;
    const images = [{ url: 'https://example.com/chip.jpg', name: 'Qubit Chip Lattice' }];
    const videos = [
      { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Superposition in Action' },
    ];

    const distributed = distributeMediaIntoMarkdown(text, images, videos);

    expect(distributed).toContain('![Qubit Chip Lattice](https://example.com/chip.jpg)');
    expect(distributed).toContain(
      '[YouTube Video: Superposition in Action](https://www.youtube.com/watch?v=dQw4w9WgXcQ)'
    );
    // Ensures media is placed below subheadings and not above introductory text
    expect(distributed.indexOf('# Quantum Computing Architecture')).toBeLessThan(
      distributed.indexOf('![Qubit Chip Lattice]')
    );
  });

  it('never duplicates media already present in markdown text', () => {
    const text = `# Quantum Overview\n\n![Qubit](https://example.com/chip.jpg)\n\n*Visual overview: Qubit Chip Lattice.*\n\n[YouTube Video](https://www.youtube.com/watch?v=dQw4w9WgXcQ)\n\n*Video analysis: Superposition in Action.*`;
    const images = [{ url: 'https://example.com/chip.jpg', name: 'Qubit Chip Lattice' }];
    const videos = [
      { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Superposition in Action' },
    ];

    const distributed = distributeMediaIntoMarkdown(text, images, videos);

    // Count occurrences of the image URL and video URL
    const imgOccurrences = (distributed.match(/https:\/\/example\.com\/chip\.jpg/g) || []).length;
    const vidOccurrences = (distributed.match(/dQw4w9WgXcQ/g) || []).length;

    expect(imgOccurrences).toBe(1);
    expect(vidOccurrences).toBe(1);
  });
});

describe('deduplicateMarkdownMedia — zero duplicate media enforcement', () => {
  it('strips duplicate markdown images with query parameter variations', () => {
    const md = `Here is image 1:\n![Chip](https://example.com/chip.jpg?size=large)\n\n*Visual overview: Chip.*\n\nHere is duplicate image 1:\n![Chip](https://example.com/chip.jpg)\n\n*Visual overview: Chip.*`;
    const cleaned = deduplicateMarkdownMedia(md);

    const matches = cleaned.match(/https:\/\/example\.com\/chip\.jpg/g) || [];
    expect(matches.length).toBe(1);
    expect(cleaned).not.toContain('Here is duplicate image 1:\n\n*Visual overview: Chip.*');
  });

  it('strips duplicate YouTube video links and preview images for the same video ID', () => {
    const md = `Review 1:\n[![Video](https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg)](https://www.youtube.com/watch?v=dQw4w9WgXcQ)\n\n*Video analysis: In-depth Review.*\n\nReview 2:\n[Watch on YouTube](https://youtu.be/dQw4w9WgXcQ)\n\n*Video analysis: In-depth Review.*`;
    const cleaned = deduplicateMarkdownMedia(md);

    const ytMatches = cleaned.match(/dQw4w9WgXcQ/g) || [];
    // Only the first video construct is kept
    expect(ytMatches.length).toBe(2); // 1 in thumb, 1 in url of the first linked image
    expect(cleaned).not.toContain('https://youtu.be/dQw4w9WgXcQ');
  });

  it('strips redundant standalone thumbnail image when video player is present', () => {
    const md = `Check out the thumbnail:\n![Thumb](https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg)\n\nAnd here is the video:\n[YouTube Video](https://www.youtube.com/watch?v=dQw4w9WgXcQ)`;
    const cleaned = deduplicateMarkdownMedia(md);

    expect(cleaned).not.toContain('![Thumb](https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg)');
    expect(cleaned).toContain('[YouTube Video](https://www.youtube.com/watch?v=dQw4w9WgXcQ)');
  });

  it('strips hallucinated quickchart image tags to prevent broken chart error images', () => {
    const md = `Here is some text.\n\n![Chart](https://quickchart.io/chart?c={type:'treemap'})\n\nMore concluding text.`;
    const cleaned = deduplicateMarkdownMedia(md);

    expect(cleaned).not.toContain('quickchart.io');
    expect(cleaned).toContain('Here is some text.');
    expect(cleaned).toContain('More concluding text.');
  });
});

describe('deduplicateMediaImages & deduplicateMediaVideos helpers', () => {
  it('deduplicates images array by origin and pathname', () => {
    const existing = [{ url: 'https://example.com/path/img.png?w=500' }];
    const incoming = [
      { url: 'https://example.com/path/img.png?w=1000' },
      { url: 'https://example.com/path/other.png' },
    ];
    const deduped = deduplicateMediaImages(existing, incoming);
    expect(deduped.length).toBe(2);
    expect(deduped[1].url).toBe('https://example.com/path/other.png');
  });

  it('deduplicates videos array by YouTube video ID regardless of URL variation', () => {
    const existing = [{ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }];
    const incoming = [
      { url: 'https://youtu.be/dQw4w9WgXcQ' },
      { url: 'https://www.youtube.com/watch?v=another1234' },
    ];
    const deduped = deduplicateMediaVideos(existing, incoming);
    expect(deduped.length).toBe(2);
    expect(deduped[1].url).toBe('https://www.youtube.com/watch?v=another1234');
  });
});

describe('isVideoRelevantToQuery — video topic relevance gating', () => {
  it('accepts videos whose titles match query terms', () => {
    expect(
      isVideoRelevantToQuery('quantum mechanics', 'Introduction to Quantum Mechanics 101')
    ).toBe(true);
    expect(isVideoRelevantToQuery('how to play chess', 'Complete Chess Beginner Guide')).toBe(true);
    expect(isVideoRelevantToQuery('hubble space telescope', 'Hubble Deep Field Discovery')).toBe(
      true
    );
  });

  it('rejects completely irrelevant videos that do not share query terms', () => {
    expect(isVideoRelevantToQuery('quantum mechanics', 'Best Chocolate Cake Recipe Ever')).toBe(
      false
    );
    expect(isVideoRelevantToQuery('kubernetes pod networking', 'Funny Cats Compilation 2026')).toBe(
      false
    );
  });
});

describe('distributeMediaIntoMarkdown — entity-specific heading matching', () => {
  it('places named entity images under matching subheadings for individual member queries', () => {
    const text = `# Project Leadership\n\nOverview of key contributors.\n\n## Alice Walker\n\nPrincipal architect on the systems core.\n\n## Bob Martin\n\nLead engineer on communications protocols.`;
    const images = [
      { url: 'https://example.com/alice.jpg', name: 'Alice Walker' },
      { url: 'https://example.com/bob.jpg', name: 'Bob Martin' },
    ];

    const distributed = distributeMediaIntoMarkdown(text, images);

    expect(distributed).toContain('![Alice Walker](https://example.com/alice.jpg)');
    expect(distributed).toContain('![Bob Martin](https://example.com/bob.jpg)');

    // Ensure Alice's image appears under Alice's heading and before Bob's heading
    const aliceHeadIdx = distributed.indexOf('## Alice Walker');
    const aliceImgIdx = distributed.indexOf('![Alice Walker]');
    const bobHeadIdx = distributed.indexOf('## Bob Martin');
    const bobImgIdx = distributed.indexOf('![Bob Martin]');

    expect(aliceHeadIdx).toBeLessThan(aliceImgIdx);
    expect(aliceImgIdx).toBeLessThan(bobHeadIdx);
    expect(bobHeadIdx).toBeLessThan(bobImgIdx);
  });
});

describe('mediaEngine — unwrapImageUrl', () => {
  it('unwraps Next.js image optimization URLs', () => {
    const wrapped =
      'https://www.tvtime.com/_next/image?url=https%3A%2F%2Fartworks.thetvdb.com%2Fbanners%2Fseries%2F391851%2Fposters%2F62077598.jpg&w=1920&q=75';
    expect(unwrapImageUrl(wrapped)).toBe(
      'https://artworks.thetvdb.com/banners/series/391851/posters/62077598.jpg'
    );
  });

  it('unwraps generic image proxy URLs', () => {
    const wrapped = 'https://example.com/proxy?img=https%3A%2F%2Fcdn.example.org%2Fphoto.png';
    expect(unwrapImageUrl(wrapped)).toBe('https://cdn.example.org/photo.png');
  });

  it('preserves clean direct image URLs unchanged', () => {
    const direct = 'https://artworks.thetvdb.com/banners/series/391851/posters/62077598.jpg';
    expect(unwrapImageUrl(direct)).toBe(direct);
  });
});
