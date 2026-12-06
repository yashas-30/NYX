import React, { memo } from 'react';
import { useAutoAnimate } from '@formkit/auto-animate/react';
import { ToolCall } from '@src/infrastructure/types';
import { ToolCallCard } from '../message-list/ToolCallCard';

interface ToolCallRendererProps {
  toolCalls: ToolCall[];
  isStreaming: boolean;
  isLast: boolean;
}

type ToolStatus = 'pending' | 'running' | 'completed' | 'success' | 'error' | 'retrying';

/**
 * Renders the tool call section of an assistant message using the modern pill ToolCallCard.
 */
export const ToolCallRenderer: React.FC<ToolCallRendererProps> = memo(
  ({ toolCalls, isStreaming, isLast }) => {
    const [toolListRef] = useAutoAnimate<HTMLDivElement>({
      duration: 200,
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
    });

    if (!toolCalls || !toolCalls.length) return null;

    // Consolidate tool calls by canonical feature name so retrying and subsequent calls share ONE single card
    const consolidatedMap = new Map<
      string,
      { tool: ToolCall; status: ToolStatus; index: number }
    >();

    toolCalls.forEach((tool, i) => {
      const rawName = tool?.function?.name || (tool as any)?.name || 'tool';
      const canonical =
        rawName === 'create_diagram' || rawName === 'diagram_design' || rawName === 'diagram'
          ? 'diagram_design'
          : rawName === 'create_presentation' ||
              rawName === 'generate_presentation' ||
              rawName === 'slidev_presentation' ||
              rawName === 'create_slides' ||
              rawName === 'presentation'
            ? 'create_presentation'
            : rawName === 'deep_research'
              ? 'deep_research'
              : [
                    'searchWeb',
                    'web_search',
                    'search_web',
                    'google_search',
                    'duckduckgo_search',
                    'webSearch',
                    'search',
                    'fetch_page_content',
                    'read_url_content',
                  ].includes(rawName)
                ? 'web_search'
                : rawName;

      const rawStatus = (tool.status ||
        (isStreaming && isLast && i === toolCalls.length - 1
          ? 'running'
          : 'completed')) as ToolStatus;

      const normalizedTool: ToolCall = {
        ...tool,
        function: {
          ...(tool?.function || {}),
          name: canonical,
          arguments:
            tool?.function?.arguments || (tool as any)?.args || (tool as any)?.arguments || '{}',
        },
      };

      const existing = consolidatedMap.get(canonical);
      if (!existing) {
        consolidatedMap.set(canonical, { tool: normalizedTool, status: rawStatus, index: i });
      } else {
        // Update the single card in-place with latest status and results
        const finalStatus =
          rawStatus === 'running' || existing.status === 'running'
            ? rawStatus === 'completed' || rawStatus === 'success'
              ? rawStatus
              : 'running'
            : rawStatus;

        consolidatedMap.set(canonical, {
          tool: {
            ...existing.tool,
            ...normalizedTool,
            result: tool.result || existing.tool.result,
          },
          status: finalStatus,
          index: existing.index,
        });
      }
    });

    const consolidatedList = Array.from(consolidatedMap.values());

    return (
      <div ref={toolListRef} className="flex flex-col gap-1 my-1">
        {consolidatedList.map((t) => (
          <ToolCallCard key={t.tool.id || t.index} tool={t.tool} status={t.status} />
        ))}
      </div>
    );
  }
);
ToolCallRenderer.displayName = 'ToolCallRenderer';
