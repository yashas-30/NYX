import { useState, useEffect, useCallback, useRef } from 'react';
import { AIService } from '@src/core/services/ai.service';
import { Provider } from '@src/infrastructure/types';
import { useNyxStore } from '@src/stores/useNyxStore';

export type Status = 'online' | 'offline' | 'no-key';

export const useProviderStatus = (
  apiKeys: Record<string, string>,
  localModelsEnabled?: boolean
) => {
  const [statuses, setStatuses] = useState<Record<string, Status>>({});
  const isVisibleRef = useRef(true);

  // Track page visibility to skip polling when tab is hidden
  useEffect(() => {
    const handleVisibility = () => {
      isVisibleRef.current = document.visibilityState === 'visible';
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  const checkAllStatuses = useCallback(async () => {
    // Skip polling when tab is hidden (performance optimization)
    if (!isVisibleRef.current) return;

    const providers: string[] = ['gemini', 'openrouter', 'nvidia-nim', 'nvidia'];
    const newStatuses: Record<string, Status> = {};

    await Promise.all(
      providers.map(async (p) => {
        const nyxKeys = useNyxStore.getState().apiKeys || {};
        const key =
          apiKeys[p] ||
          nyxKeys[p] ||
          (p === 'nvidia-nim'
            ? apiKeys['nvidia'] || nyxKeys['nvidia']
            : p === 'nvidia'
              ? apiKeys['nvidia-nim'] || nyxKeys['nvidia-nim']
              : '') ||
          (p === 'gemini' ? apiKeys['google'] || nyxKeys['google'] : '') ||
          '';
        const res = await AIService.checkStatus(p, key);
        newStatuses[p] = res === 'offline' && key ? 'online' : res;
      })
    );

    // Sync nvidia and nvidia-nim statuses
    if (newStatuses['nvidia-nim']) {
      newStatuses['nvidia'] = newStatuses['nvidia-nim'];
    } else if (newStatuses['nvidia']) {
      newStatuses['nvidia-nim'] = newStatuses['nvidia'];
    }

    setStatuses(newStatuses);
  }, [apiKeys, localModelsEnabled]);

  useEffect(() => {
    checkAllStatuses();
    // Increased to 5 minutes (300,000ms) to avoid consuming free-tier API quotas
    const interval = setInterval(checkAllStatuses, 300000);
    return () => clearInterval(interval);
  }, [checkAllStatuses]);

  return { statuses, refreshStatuses: checkAllStatuses };
};
