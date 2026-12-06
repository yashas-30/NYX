/**
 * @file apps/web/src/features/diagrams/types.ts
 * @description Types, semantic tokens, and configuration dials for Diagram Design.
 * Derived from the official diagram-design design system specification.
 */

export type DiagramType =
  | 'architecture'
  | 'it-state'
  | 'flowchart'
  | 'sequence'
  | 'state'
  | 'er'
  | 'timeline'
  | 'swimlane'
  | 'quadrant'
  | 'radar'
  | 'polar'
  | 'loop'
  | 'nested'
  | 'tree'
  | 'org-chart'
  | 'layers'
  | 'venn'
  | 'pyramid'
  | 'bar'
  | 'treemap'
  | 'line'
  | 'gantt'
  | 'scatter'
  | 'high-level'
  | 'process'
  | 'medallion'
  | 'data-flow'
  | 'dp-integration'
  | 'dp-security-matrix'
  | 'sankey'
  | 'fishbone'
  | 'wardley'
  | 'kanban'
  | 'journey'
  | 'deployment'
  | 'dependency'
  | 'uml-class'
  | 'story-map'
  | 'pie'
  | 'donut'
  | 'db-schema';

export type DiagramTheme = 'light' | 'dark' | 'terminal' | 'system';

export type DiagramFormat = 'html' | 'svg' | 'png' | 'html+png';
export type DiagramSizePreset =
  | 'doc-inline'
  | 'doc-wide'
  | 'slide-16x9'
  | 'slide-4x3'
  | 'social-og'
  | 'social-square'
  | 'print-a4-landscape'
  | 'print-letter-landscape'
  | 'fit';
export type DiagramDetailLevel = 'faithful' | 'balanced' | 'simplified';
export type DiagramAudience = 'engineer' | 'mixed' | 'executive';

export interface DiagramTokens {
  paper: string;
  paper2: string;
  ink: string;
  muted: string;
  soft: string;
  rule: string;
  ruleSolid: string;
  accent: string;
  accentTint: string;
  link: string;
}

export const DIAGRAM_TOKENS_LIGHT: DiagramTokens = {
  paper: '#f5f5f5',
  paper2: '#ececec',
  ink: '#2d3142',
  muted: '#4f5d75',
  soft: '#7a8399',
  rule: 'rgba(45, 49, 66, 0.12)',
  ruleSolid: '#bfc0c0',
  accent: '#eb6c36',
  accentTint: 'rgba(235, 108, 54, 0.08)',
  link: '#2e5aa8',
};

export const DIAGRAM_TOKENS_DARK: DiagramTokens = {
  paper: '#2d3142',
  paper2: '#35394b',
  ink: '#e8e8ea',
  muted: '#71717a',
  soft: '#52525b',
  rule: 'rgba(245, 245, 245, 0.10)',
  ruleSolid: 'rgba(191, 192, 192, 0.25)',
  accent: '#f08a59',
  accentTint: 'rgba(240, 138, 89, 0.10)',
  link: '#6a95d8',
};

export const DIAGRAM_TOKENS_TERMINAL = {
  page: '#0a0a0a',
  paper: '#141414',
  bar: '#1b1b1b',
  border: '#2b2b2b',
  ink: '#f5f5f5',
  muted: '#9a9a9a',
  soft: '#5c5c5c',
  accent: '#ff5a36',
  accentTint: 'rgba(255, 90, 54, 0.12)',
};

export interface DiagramSizeConfig {
  viewBox: string;
  aspect: string;
  typeRamp: 'standard' | 'presentation' | 'print';
  minBoxHeight: number;
  minGap: number;
}

export const DIAGRAM_SIZE_PRESETS: Record<DiagramSizePreset, DiagramSizeConfig> = {
  'doc-inline': {
    viewBox: '0 0 960 600',
    aspect: '8:5',
    typeRamp: 'standard',
    minBoxHeight: 48,
    minGap: 24,
  },
  'doc-wide': {
    viewBox: '0 0 1280 720',
    aspect: '16:9',
    typeRamp: 'standard',
    minBoxHeight: 48,
    minGap: 24,
  },
  'slide-16x9': {
    viewBox: '0 0 1280 720',
    aspect: '16:9',
    typeRamp: 'presentation',
    minBoxHeight: 64,
    minGap: 40,
  },
  'slide-4x3': {
    viewBox: '0 0 1024 768',
    aspect: '4:3',
    typeRamp: 'presentation',
    minBoxHeight: 64,
    minGap: 40,
  },
  'social-og': {
    viewBox: '0 0 1200 632',
    aspect: '~1.9:1',
    typeRamp: 'presentation',
    minBoxHeight: 64,
    minGap: 40,
  },
  'social-square': {
    viewBox: '0 0 1080 1080',
    aspect: '1:1',
    typeRamp: 'presentation',
    minBoxHeight: 64,
    minGap: 40,
  },
  'print-a4-landscape': {
    viewBox: '0 0 1120 792',
    aspect: '~1.41:1',
    typeRamp: 'print',
    minBoxHeight: 48,
    minGap: 24,
  },
  'print-letter-landscape': {
    viewBox: '0 0 1056 816',
    aspect: '~1.29:1',
    typeRamp: 'print',
    minBoxHeight: 48,
    minGap: 24,
  },
  fit: {
    viewBox: '0 0 960 600',
    aspect: 'auto',
    typeRamp: 'standard',
    minBoxHeight: 48,
    minGap: 24,
  },
};

export interface DiagramPromptOptions {
  type?: DiagramType;
  theme?: DiagramTheme;
  size?: DiagramSizePreset;
  detail?: DiagramDetailLevel;
  audience?: DiagramAudience;
  customPrompt?: string;
}
