import React, { memo } from 'react';
import { motion } from 'framer-motion';

// ---------------------------------------------------------------------------
// Streaming Cursor & Loader
// ---------------------------------------------------------------------------
export const StreamingCursor = memo(() => (
  <span className="inline-flex items-center justify-center ml-1 align-baseline">
    <motion.span
      className="inline-block w-2.5 h-2.5 rounded-full bg-primary/80"
      animate={{ scale: [0.7, 1.2, 0.7], opacity: [0.4, 1, 0.4] }}
      transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
    />
  </span>
));
StreamingCursor.displayName = 'StreamingCursor';

export function extractYouTubeId(url?: string): string | null {
  if (!url || typeof url !== 'string') return null;
  const match = url.match(
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+?&v=|shorts\/)|(?:img\.youtube\.com|i[0-9]?\.ytimg\.com)\/vi\/|youtube-nocookie\.com\/embed\/)([\w-]{11})/i
  );
  return match ? match[1].toLowerCase() : null;
}

export function normalizeImageUrl(url?: string): string {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim().replace(/^[<"']|[>"']$/g, '');
  try {
    const u = new URL(trimmed);
    return `${u.origin}${u.pathname}`.toLowerCase();
  } catch {
    return trimmed.toLowerCase();
  }
}

/**
 * Strips duplicate markdown images and duplicate video links from markdown text
 * so identical visual assets are never rendered twice.
 */
export function deduplicateMarkdownMedia(content: string): string {
  if (!content) return '';

  const seenImageKeys = new Set<string>();
  const seenVideoIds = new Set<string>();

  // Pre-scan: Identify all YouTube video IDs that appear as playable video links in the text
  const playableVideoIds = new Set<string>();
  const allYtRegex =
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+?&v=|shorts\/)|youtube-nocookie\.com\/embed\/)([\w-]{11})/gi;
  let preMatch;
  while ((preMatch = allYtRegex.exec(content)) !== null) {
    if (preMatch[1]) {
      playableVideoIds.add(preMatch[1].toLowerCase());
    }
  }

  // Combined master regex matching:
  // 1. Linked image: [![alt](thumb_url)](target_url) + optional following caption
  // 2. Standalone image: ![alt](img_url) + optional following caption
  // 3. Standalone link: [text](target_url) + optional following caption
  // 4. HTML img tag: <img ... src="..." ... /> + optional following caption
  // 5. Bare YouTube URL
  const captionSuffix =
    '(?:[ \\t]*\\n+[ \\t]*\\*(?:Visual overview|Video analysis|Image source|Video Demonstration|Caption|Figure)[^*]*\\*)?';

  const masterMediaRegex = new RegExp(
    `(\\[!\\[([^\\]]*)\\]\\((https?:\\/\\/[^\\s\\)]+)\\)\\]\\((https?:\\/\\/[^\\s\\)]+)\\)${captionSuffix})|` +
      `(!\\[([^\\]]*)\\]\\((https?:\\/\\/[^\\s\\)]+)\\)${captionSuffix})|` +
      `(\\[([^\\]]*)\\]\\((https?:\\/\\/[^\\s\\)]+)\\)${captionSuffix})|` +
      `(<img\\b[^>]*?\\bsrc=["'](https?:\\/\\/[^"'\\s>]+)["'][^>]*?>${captionSuffix})|` +
      `((?<![\\(\\[])https?:\\/\\/(?:www\\.)?(?:youtube\\.com\\/(?:watch\\?v=|embed\\/|shorts\\/)|youtu\\.be\\/)([\\w-]{11})[^\\s\\)]*)`,
    'gi'
  );

  let cleaned = content.replace(masterMediaRegex, (fullMatch, ...args) => {
    // Group 1: Linked image `[![...](thumb)](target)`
    // args[0] = g1, args[1] = alt, args[2] = thumbUrl, args[3] = targetUrl
    if (args[0]) {
      const thumbUrl = args[2];
      const targetUrl = args[3];
      if (thumbUrl?.includes('quickchart.io') || targetUrl?.includes('quickchart.io')) {
        return '';
      }
      const ytId = extractYouTubeId(targetUrl) || extractYouTubeId(thumbUrl);
      if (ytId) {
        if (seenVideoIds.has(ytId)) {
          return '';
        }
        seenVideoIds.add(ytId);
        if (thumbUrl) {
          seenImageKeys.add(normalizeImageUrl(thumbUrl));
        }
        return fullMatch;
      }
      const normThumb = normalizeImageUrl(thumbUrl);
      const normTarget = normalizeImageUrl(targetUrl);
      if (
        (normThumb && seenImageKeys.has(normThumb)) ||
        (normTarget && seenImageKeys.has(normTarget))
      ) {
        return '';
      }
      if (normThumb) seenImageKeys.add(normThumb);
      if (normTarget) seenImageKeys.add(normTarget);
      return fullMatch;
    }

    // Group 5: Standalone image `![alt](imgUrl)`
    // args[4] = g2, args[5] = alt, args[6] = imgUrl
    if (args[4]) {
      const imgUrl = args[6];
      if (imgUrl?.includes('quickchart.io')) {
        return '';
      }
      const ytId = extractYouTubeId(imgUrl);
      if (ytId) {
        if (seenVideoIds.has(ytId) || playableVideoIds.has(ytId)) {
          return '';
        }
        seenVideoIds.add(ytId);
        return fullMatch;
      }
      const key = normalizeImageUrl(imgUrl);
      if (seenImageKeys.has(key)) {
        return '';
      }
      seenImageKeys.add(key);
      return fullMatch;
    }

    // Group 8: Standalone link `[text](linkUrl)`
    // args[7] = g3, args[8] = text, args[9] = linkUrl
    if (args[7]) {
      const linkUrl = args[9];
      const ytId = extractYouTubeId(linkUrl);
      if (ytId) {
        if (seenVideoIds.has(ytId)) {
          return '';
        }
        seenVideoIds.add(ytId);
        return fullMatch;
      }
      return fullMatch;
    }

    // Group 11: HTML img `<img src="src">`
    // args[10] = g4, args[11] = src
    if (args[10]) {
      const src = args[11];
      if (src?.includes('quickchart.io')) {
        return '';
      }
      const ytId = extractYouTubeId(src);
      if (ytId) {
        if (seenVideoIds.has(ytId) || playableVideoIds.has(ytId)) {
          return '';
        }
        seenVideoIds.add(ytId);
        return fullMatch;
      }
      const key = normalizeImageUrl(src);
      if (seenImageKeys.has(key)) {
        return '';
      }
      seenImageKeys.add(key);
      return fullMatch;
    }

    // Group 13: Bare YouTube URL
    // args[12] = g5, args[13] = bareYtId
    if (args[12]) {
      const bareYtId = args[13]?.toLowerCase();
      if (bareYtId) {
        if (seenVideoIds.has(bareYtId)) {
          return '';
        }
        seenVideoIds.add(bareYtId);
        return fullMatch;
      }
      return fullMatch;
    }

    return fullMatch;
  });

  return cleaned
    .replace(/\n+[ \t]*\*(?:Visual overview|Video analysis):[^*]*\*/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Intelligently binds verified topic photos and YouTube videos directly under specific
 * analytical sub-topics without cluttering the document header or duplicating media.
 */
export function distributeMediaIntoMarkdown(
  rawContent: string,
  images?: Array<{
    url?: string;
    name?: string;
    engine?: string;
    data?: string;
    mimeType?: string;
    aspectRatio?: string;
  }>,
  videos?: Array<{
    url?: string;
    previewUrl?: string;
    title?: string;
    duration?: number | string;
    source?: string;
    author?: string;
    authorUrl?: string;
  }>,
  _audios?: Array<{
    url?: string;
    title?: string;
    artist?: string;
    duration?: number;
    source?: string;
    tags?: string;
    previewUrl?: string;
  }>
): string {
  if (!rawContent) return '';
  const dedupedContent = deduplicateMarkdownMedia(rawContent);

  const hasImages = images && images.length > 0;
  const hasVideos = videos && videos.length > 0;
  if (!hasImages && !hasVideos) {
    return dedupedContent;
  }

  // Scan ALL already embedded media in dedupedContent
  const embeddedVideoIds = new Set<string>();
  const embeddedImageKeys = new Set<string>();

  const ytGlobalRegex =
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+?&v=|shorts\/)|(?:img\.youtube\.com|i[0-9]?\.ytimg\.com)\/vi\/|youtube-nocookie\.com\/embed\/)([\w-]{11})/gi;
  let ytMatch;
  while ((ytMatch = ytGlobalRegex.exec(dedupedContent)) !== null) {
    if (ytMatch[1]) {
      embeddedVideoIds.add(ytMatch[1].toLowerCase());
    }
  }

  const imgGlobalRegex =
    /!\[.*?\]\((https?:\/\/[^\s\)]+)\)|<img\b[^>]*?\bsrc=["'](https?:\/\/[^"'\s>]+)["']/gi;
  let imgMatch;
  while ((imgMatch = imgGlobalRegex.exec(dedupedContent)) !== null) {
    const url = imgMatch[1] || imgMatch[2];
    if (url) {
      const ytId = extractYouTubeId(url);
      if (ytId) {
        embeddedVideoIds.add(ytId);
      } else {
        embeddedImageKeys.add(normalizeImageUrl(url));
      }
    }
  }

  // Deduplicate and filter candidate images against document content AND against each other
  const remainingImages: Array<{ url: string; name?: string; engine?: string }> = [];
  const seenCandidateImages = new Set<string>();
  if (images) {
    for (const img of images) {
      const urlCandidate =
        img?.url ||
        (img?.data
          ? img.data.startsWith('data:')
            ? img.data
            : `data:${img.mimeType || 'image/png'};base64,${img.data}`
          : '');
      if (urlCandidate && typeof urlCandidate === 'string') {
        const key = normalizeImageUrl(urlCandidate);
        const ytId = extractYouTubeId(urlCandidate);
        if (ytId && embeddedVideoIds.has(ytId)) continue;
        if (key && !embeddedImageKeys.has(key) && !seenCandidateImages.has(key)) {
          seenCandidateImages.add(key);
          remainingImages.push({
            url: urlCandidate,
            name: img.name,
            engine: img.engine,
          });
        }
      }
    }
  }

  // Deduplicate and filter candidate videos against document content AND against each other
  const remainingVideos: Array<{ url: string; title?: string; author?: string }> = [];
  const seenCandidateVideos = new Set<string>();
  if (videos) {
    for (const vid of videos) {
      if (vid?.url && typeof vid.url === 'string' && vid.url.startsWith('http')) {
        const ytId = extractYouTubeId(vid.url);
        if (ytId && !embeddedVideoIds.has(ytId) && !seenCandidateVideos.has(ytId)) {
          seenCandidateVideos.add(ytId);
          remainingVideos.push({
            url: vid.url,
            title: vid.title,
            author: vid.author,
          });
        }
      }
    }
  }

  if (remainingImages.length === 0 && remainingVideos.length === 0) {
    return dedupedContent;
  }

  // Split by markdown headings (#, ##, ###, ####)
  const headerRegex = /^(#{1,4}\s+.+)$/gm;
  const parts = dedupedContent.split(headerRegex);

  let finalRaw = '';
  if (parts.length > 1) {
    const headingIndices: number[] = [];
    for (let i = 0; i < parts.length; i++) {
      if (/^#{1,4}\s+/.test(parts[i].trim())) {
        headingIndices.push(i);
      }
    }

    if (headingIndices.length >= 2) {
      const assignedMedia = new Map<number, string>();
      const usedImgIndices = new Set<number>();

      // 1. Entity-heading name matching for individual entities (e.g. "each person" queries)
      for (let imgIdx = 0; imgIdx < remainingImages.length; imgIdx++) {
        const img = remainingImages[imgIdx];
        if (
          !img.name ||
          img.name.length < 3 ||
          img.name === 'Visual Reference' ||
          img.name === 'Verified Image'
        )
          continue;
        const normImgName = img.name.toLowerCase();
        for (const hIdx of headingIndices) {
          const headingText = parts[hIdx].toLowerCase();
          if (!assignedMedia.has(hIdx) && headingText.includes(normImgName)) {
            assignedMedia.set(hIdx, `\n\n![${img.name}](${img.url})\n\n`);
            usedImgIndices.add(imgIdx);
            break;
          }
        }
      }

      // 2. Sequential distribution for remaining unplaced images across available subheadings
      let nextHeadingIdx = 1;
      for (let imgIdx = 0; imgIdx < remainingImages.length; imgIdx++) {
        if (usedImgIndices.has(imgIdx)) continue;
        while (
          nextHeadingIdx < headingIndices.length &&
          assignedMedia.has(headingIndices[nextHeadingIdx])
        ) {
          nextHeadingIdx++;
        }
        if (nextHeadingIdx < headingIndices.length) {
          const targetHIdx = headingIndices[nextHeadingIdx];
          const img = remainingImages[imgIdx];
          assignedMedia.set(targetHIdx, `\n\n![${img.name || 'Visual Reference'}](${img.url})\n\n`);
          usedImgIndices.add(imgIdx);
          nextHeadingIdx++;
        }
      }

      // 3. If any images still unplaced (more images than headings), assign to the final section
      for (let imgIdx = 0; imgIdx < remainingImages.length; imgIdx++) {
        if (usedImgIndices.has(imgIdx)) continue;
        const lastHIdx = headingIndices[headingIndices.length - 1];
        const img = remainingImages[imgIdx];
        const existing = assignedMedia.get(lastHIdx) || '';
        assignedMedia.set(
          lastHIdx,
          `${existing}\n\n![${img.name || 'Visual Reference'}](${img.url})\n\n`
        );
        usedImgIndices.add(imgIdx);
      }

      // 4. Place video at an available later heading if video is present
      if (remainingVideos.length >= 1) {
        const vidTargetIdx =
          headingIndices.find((idx, i) => i >= 2 && !assignedMedia.has(idx)) ||
          (headingIndices.length >= 3 ? headingIndices[2] : headingIndices[1]);
        const vid = remainingVideos[0];
        const existing = assignedMedia.get(vidTargetIdx) || '';
        assignedMedia.set(
          vidTargetIdx,
          `${existing}\n\n[YouTube Video: ${vid.title || 'Video Demonstration'}](${vid.url})\n\n`
        );
      }

      const result: string[] = [];
      for (let i = 0; i < parts.length; i++) {
        result.push(parts[i]);
        if (assignedMedia.has(i)) {
          result.push(assignedMedia.get(i)!);
        }
      }
      finalRaw = result.join('');
    } else if (headingIndices.length === 1) {
      const hIdx = headingIndices[0];
      const result: string[] = [];
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (i === hIdx + 1) {
          const paras = part.split(/\n\n+/);
          const newParas = [...paras];
          let imgCursor = 0;

          for (let pIdx = 0; pIdx < newParas.length && imgCursor < remainingImages.length; pIdx++) {
            const img = remainingImages[imgCursor++];
            newParas[pIdx] += `\n\n![${img.name || 'Visual Reference'}](${img.url})\n\n`;
          }

          while (imgCursor < remainingImages.length) {
            const img = remainingImages[imgCursor++];
            newParas[newParas.length - 1] +=
              `\n\n![${img.name || 'Visual Reference'}](${img.url})\n\n`;
          }

          if (remainingVideos.length > 0) {
            const vid = remainingVideos[0];
            const insertPIdx = Math.min(1, newParas.length - 1);
            newParas[insertPIdx] +=
              `\n\n[YouTube Video: ${vid.title || 'Video Demonstration'}](${vid.url})\n\n`;
          }

          result.push(newParas.join('\n\n'));
        } else {
          result.push(part);
        }
      }
      finalRaw = result.join('');
    }
  }

  if (!finalRaw) {
    // If no headings exist, distribute across paragraphs so all images appear
    const paragraphs = dedupedContent.split(/\n\n+/);
    const newParas = [...paragraphs];
    let imgCursor = 0;

    for (let pIdx = 0; pIdx < newParas.length && imgCursor < remainingImages.length; pIdx++) {
      const img = remainingImages[imgCursor++];
      newParas[pIdx] += `\n\n![${img.name || 'Visual Reference'}](${img.url})\n\n`;
    }

    while (imgCursor < remainingImages.length) {
      const img = remainingImages[imgCursor++];
      newParas[newParas.length - 1] += `\n\n![${img.name || 'Visual Reference'}](${img.url})\n\n`;
    }

    if (remainingVideos.length > 0) {
      const vid = remainingVideos[0];
      const targetPIdx = Math.min(1, newParas.length - 1);
      newParas[targetPIdx] +=
        `\n\n[YouTube Video: ${vid.title || 'Video Demonstration'}](${vid.url})\n\n`;
    }

    finalRaw = newParas.join('\n\n');
  }

  return deduplicateMarkdownMedia(finalRaw);
}
