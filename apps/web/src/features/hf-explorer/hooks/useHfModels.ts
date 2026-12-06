// src/features/hf-explorer/hooks/useHfModels.ts
import { useQuery, useInfiniteQuery } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import type { HfModelResult, SortMode, HfModelFile } from '../types';

interface SearchResponse {
  models: HfModelResult[];
  next_cursor: string | null;
}

const MODELS_QUERY_KEY = 'hf-models';

const isTauriEnv = () =>
  typeof window !== 'undefined' && ('__TAURI__' in window || '__TAURI_INTERNALS__' in window);

async function searchHfPublicApi(
  query: string,
  sort: SortMode,
  filter?: string,
  libraryFilter?: string
): Promise<SearchResponse> {
  const params = new URLSearchParams();
  if (query.trim()) params.set('search', query.trim());
  params.set('limit', '40');
  params.set('full', 'true');
  const sortField =
    sort === 'downloads'
      ? 'downloads'
      : sort === 'likes'
        ? 'likes'
        : sort === 'lastModified'
          ? 'lastModified'
          : 'trendingScore';
  params.set('sort', sortField);
  params.set('direction', '-1');
  if (libraryFilter && libraryFilter !== 'all') {
    params.set('filter', libraryFilter);
  } else if (filter) {
    params.set('filter', filter);
  } else {
    params.set('filter', 'gguf');
  }

  const res = await fetch(`https://huggingface.co/api/models?${params.toString()}`);
  if (!res.ok) {
    return { models: [], next_cursor: null };
  }
  const rows = await res.json();
  return {
    models: Array.isArray(rows) ? rows : [],
    next_cursor: null,
  };
}

export function useHfModels(
  query: string,
  sort: SortMode,
  filter?: string,
  libraryFilter?: string
) {
  return useInfiniteQuery<SearchResponse, Error>({
    queryKey: [MODELS_QUERY_KEY, query, sort, filter, libraryFilter],
    queryFn: async ({ pageParam }) => {
      if (!isTauriEnv()) {
        return searchHfPublicApi(query, sort, filter, libraryFilter);
      }
      const response = await invoke<SearchResponse>('hf_search_models', {
        query,
        sort,
        filter: filter || undefined,
        library: libraryFilter && libraryFilter !== 'all' ? libraryFilter : undefined,
        limit: 50,
        cursor: pageParam as string | null,
      });
      return response;
    },
    getNextPageParam: (lastPage) => lastPage.next_cursor ?? undefined,
    initialPageParam: null as string | null,
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 10 * 60 * 1000, // 10 minutes
  });
}

export function useHfModelDetail(modelId: string | null) {
  return useQuery<HfModelResult | null, Error>({
    queryKey: ['hf-model-detail', modelId],
    queryFn: async () => {
      if (!modelId) return null;
      if (!isTauriEnv()) {
        try {
          const res = await fetch(`https://huggingface.co/api/models/${modelId}`);
          if (res.ok) return (await res.json()) as HfModelResult;
        } catch {}
        return null;
      }
      try {
        const detail = await invoke<HfModelResult>('hf_get_model_details', { modelId });
        return detail;
      } catch (err) {
        console.warn(`[useHfModelDetail] Fallback for ${modelId}:`, err);
        return null;
      }
    },
    enabled: !!modelId,
    staleTime: 5 * 60 * 1000,
  });
}

export function useHfModelFiles(modelId: string | null) {
  return useQuery<HfModelFile[], Error>({
    queryKey: ['hf-model-files', modelId],
    queryFn: async () => {
      if (!modelId) return [];
      if (!isTauriEnv()) {
        try {
          const res = await fetch(`https://huggingface.co/api/models/${modelId}/tree/main`);
          if (res.ok) {
            const entries = await res.json();
            if (Array.isArray(entries)) {
              return entries
                .filter((e: any) => e.type === 'file')
                .map(
                  (e: any): HfModelFile => ({
                    filename: String(e.path || ''),
                    size: Number(e.size || 0),
                  })
                )
                .sort((a, b) => a.size - b.size);
            }
          }
        } catch {}
        return [];
      }
      const files = await invoke<HfModelFile[]>('hf_get_model_files', { modelId });
      return (files ?? []).sort((a, b) => a.size - b.size);
    },
    enabled: !!modelId,
    staleTime: 2 * 60 * 1000,
  });
}

export interface DiscoveredCompanionFile {
  filename: string;
  size: number;
  repo_id: string;
  companion_type: 'vision' | 'audio' | 'draft';
  label: string;
}

export function useHfCompanionFiles(
  modelId: string | null,
  baseModel?: string | null,
  neededTypes: ('vision' | 'audio' | 'draft')[] = []
) {
  return useQuery<DiscoveredCompanionFile[], Error>({
    queryKey: ['hf-companion-files', modelId, baseModel, neededTypes.sort().join(',')],
    queryFn: async () => {
      if (!modelId || neededTypes.length === 0 || !isTauriEnv()) return [];
      const results: DiscoveredCompanionFile[] = [];
      for (const companionType of neededTypes) {
        try {
          const companions = await invoke<DiscoveredCompanionFile[]>('hf_find_companion_files', {
            modelId,
            baseModel: baseModel || null,
            companionType,
          });
          if (companions && companions.length > 0) {
            results.push(...companions);
          }
        } catch (err) {
          console.warn(`[useHfCompanionFiles] Failed to find ${companionType} companions:`, err);
        }
      }
      return results;
    },
    enabled: !!modelId && neededTypes.length > 0,
    staleTime: 10 * 60 * 1000,
  });
}

// Strip YAML front matter only when the file starts with ---
// Using /s (dotAll) so . matches \n; no /m flag so ^ anchors at string start only.
function stripFrontMatter(text: string): string {
  return text
    .replace(/^---[\s\S]*?---\r?\n?/s, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();
}

export function useHfModelReadme(modelId: string | null) {
  return useQuery<string, Error>({
    queryKey: ['hf-model-readme', modelId],
    queryFn: async () => {
      if (!modelId) return '';
      if (isTauriEnv()) {
        try {
          const readme = await invoke<string>('hf_get_model_readme', { modelId });
          const clean = stripFrontMatter(readme ?? '');
          if (clean && !clean.includes('HTTP 404') && !clean.includes('Failed to fetch')) {
            return clean;
          }
        } catch {
          // Fallback fetch via fetch API if Tauri invoke returns 404
        }
      }

      // Try fallback direct HTTP fetches for master/main/lowercase paths
      const paths = [
        `https://huggingface.co/${modelId}/raw/main/README.md`,
        `https://huggingface.co/${modelId}/raw/main/readme.md`,
        `https://huggingface.co/${modelId}/raw/master/README.md`,
      ];
      for (const url of paths) {
        try {
          const res = await fetch(url);
          if (res.ok) {
            const clean = stripFrontMatter(await res.text());
            if (clean) return clean;
          }
        } catch {
          // ignore & try next
        }
      }
      return '';
    },
    enabled: !!modelId,
    staleTime: 5 * 60 * 1000,
  });
}
