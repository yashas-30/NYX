// src/features/hf-explorer/components/ModelCard.tsx
// LM Studio-style high-density model card for the left explorer panel
import React, { useMemo } from 'react';
import { CheckCircle, DownloadSimple } from '@phosphor-icons/react';
import {
  parseModelId,
  getRelativeTime,
  formatCount,
  getModelHardwareCompatibility,
} from '../lib/utils';
import { getCapabilityTags, getArchitectureName, extractParameterCount } from '../lib/capabilities';
import { HfAuthorAvatar } from './HfAuthorAvatar';
import type { HfModelResult, HardwareSpecs } from '../types';

interface ModelCardProps {
  model: HfModelResult;
  isSelected: boolean;
  hardware?: HardwareSpecs | null;
  onSelect: (id: string) => void;
}

// Verified creator cache (resolved values + in-flight request deduplication)
const VERIFIED_ORG_CACHE = new Map<string, boolean>();
const IN_FLIGHT_ORG_CHECKS = new Map<string, Promise<boolean>>();

function fetchVerifiedOrgStatus(creator: string): Promise<boolean> {
  const key = creator.toLowerCase();
  const cached = VERIFIED_ORG_CACHE.get(key);
  if (cached !== undefined) return Promise.resolve(cached);

  const inFlight = IN_FLIGHT_ORG_CHECKS.get(key);
  if (inFlight) return inFlight;

  const promise = fetch(
    `https://huggingface.co/api/organizations/${encodeURIComponent(creator)}/overview`
  )
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => Boolean(data?.isVerified))
    .catch(() => false)
    .then((isV) => {
      VERIFIED_ORG_CACHE.set(key, isV);
      IN_FLIGHT_ORG_CHECKS.delete(key);
      return isV;
    });

  IN_FLIGHT_ORG_CHECKS.set(key, promise);
  return promise;
}

function useIsCreatorVerified(creator: string): boolean {
  const [verified, setVerified] = React.useState<boolean>(() => {
    return VERIFIED_ORG_CACHE.get(creator.toLowerCase()) ?? false;
  });

  React.useEffect(() => {
    if (!creator) return;
    const key = creator.toLowerCase();
    if (VERIFIED_ORG_CACHE.has(key)) {
      setVerified(VERIFIED_ORG_CACHE.get(key)!);
      return;
    }

    let isMounted = true;
    fetchVerifiedOrgStatus(creator).then((isV) => {
      if (isMounted) setVerified(isV);
    });

    return () => {
      isMounted = false;
    };
  }, [creator]);

  return verified;
}

export function ModelCard({ model, isSelected, hardware, onSelect }: ModelCardProps) {
  const modelId = model?.id || '';
  const { creator, name } = parseModelId(modelId);
  const relTime = getRelativeTime(model?.last_modified);

  // Verified creator check from live Hugging Face org API
  const isVerified = useIsCreatorVerified(creator);

  // Hardware compatibility calculation for this specific device
  const hwFit = useMemo(() => {
    return getModelHardwareCompatibility(modelId, model.tags, model.numParameters, hardware);
  }, [modelId, model.tags, model.numParameters, hardware]);

  // Extract accurate parameters and architecture from live HF metadata
  const paramCount = useMemo(() => {
    return extractParameterCount(modelId, model.tags, model.numParameters, model.gguf);
  }, [modelId, model.tags, model.numParameters, model.gguf]);

  const archName = useMemo(() => {
    return getArchitectureName(modelId, model.tags, model.config, model.gguf);
  }, [modelId, model.tags, model.config, model.gguf]);

  // Extract accurate capability pills (max 2 for sleek display)
  const caps = useMemo(() => {
    const hasMmproj = model.siblings?.some((s) => s.rfilename.toLowerCase().includes('mmproj'));
    return getCapabilityTags(modelId, model.tags, model.pipeline_tag, hasMmproj, {
      gguf: model.gguf,
      config: model.config,
    }).slice(0, 2);
  }, [modelId, model.tags, model.pipeline_tag, model.siblings, model.gguf, model.config]);

  return (
    <button
      onClick={() => onSelect(model.id)}
      aria-label={`Select ${model.id}`}
      aria-selected={isSelected}
      className={`w-full text-left p-3 cursor-pointer transition-colors duration-150 flex items-start gap-2.5 border-b border-border ${
        isSelected
          ? 'bg-muted border-l-2 border-l-primary text-foreground'
          : 'bg-transparent hover:bg-muted/40 text-foreground/90'
      }`}
    >
      {/* Official Creator Avatar */}
      <div className="shrink-0 mt-0.5">
        <HfAuthorAvatar creator={creator} avatarUrl={model.authorData?.avatarUrl} size={36} />
      </div>

      {/* Content Body */}
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        {/* Row 1: Model Name + Verified + Param Count */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1 min-w-0 flex-1">
            <span className="text-[13px] font-medium text-foreground truncate">{name}</span>
            {isVerified && (
              <CheckCircle size={13} weight="fill" className="text-primary shrink-0" />
            )}
          </div>

          {paramCount && (
            <span className="text-[11px] font-mono text-muted-foreground shrink-0">
              {paramCount}
            </span>
          )}
        </div>

        {/* Row 2: Architecture + Capabilities */}
        <div className="flex items-center gap-1.5 flex-nowrap overflow-hidden text-[11px] text-muted-foreground">
          <span className="truncate">
            {creator} · {archName}
          </span>
          {caps.slice(0, 1).map((c) => (
            <span key={c.label} className="font-mono text-muted-foreground/80 shrink-0">
              · {c.label}
            </span>
          ))}
        </div>

        {/* Row 3: Hardware Fit + Downloads + Time */}
        <div className="flex items-center justify-between mt-0.5 gap-1.5 text-[11px] text-muted-foreground">
          {hwFit ? (
            <span
              className={`font-mono shrink-0 ${
                hwFit.color === 'emerald'
                  ? 'text-emerald-400'
                  : hwFit.color === 'blue'
                    ? 'text-foreground/80'
                    : 'text-destructive'
              }`}
            >
              {hwFit.badge}
            </span>
          ) : (
            <span className="font-mono text-muted-foreground/70">GGUF</span>
          )}

          <div className="flex items-center gap-1.5">
            <span className="flex items-center gap-0.5 font-mono">
              <DownloadSimple size={11} />
              {formatCount(model.downloads)}
            </span>
            <span>·</span>
            <span>{relTime?.replace('Updated ', '') || ''}</span>
          </div>
        </div>
      </div>
    </button>
  );
}
