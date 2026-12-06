import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Trash2, Edit2, Check, X, Search, RefreshCw } from 'lucide-react';
import { toast } from '@src/shared/components/ui/sonner';

const isTauriEnv = () =>
  typeof window !== 'undefined' && ('__TAURI__' in window || '__TAURI_INTERNALS__' in window);

interface MemoryItem {
  id: string;
  fact: string;
  category: string;
  created_at: number;
  similarity?: number;
  rrf_score?: number;
  last_accessed_at?: number;
  access_count?: number;
}

interface MemoryEntityItem {
  id: string;
  entity_name: string;
  entity_type: string;
  description: string;
  confidence: number;
  last_seen: number;
  created_at: number;
}

export function MemoryVaultSettings() {
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [entities, setEntities] = useState<MemoryEntityItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<
    'all' | 'user_preference' | 'doc' | 'entities'
  >('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editFactText, setEditFactText] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const loadMemories = useCallback(async () => {
    if (!isTauriEnv()) {
      setMemories([]);
      setEntities([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const [rows, entRows] = await Promise.all([
        invoke<MemoryItem[]>('db_search_memories', {
          query: undefined,
          topK: 100,
        }).catch(() => []),
        invoke<MemoryEntityItem[]>('db_get_entities', {
          limit: 100,
        }).catch(() => []),
      ]);
      setMemories(rows || []);
      setEntities(entRows || []);
    } catch (err: any) {
      console.warn('[MemoryVault] Failed to load memory vault:', err);
      toast.error('Failed to load memory vault');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMemories();
  }, [loadMemories]);

  const handleDelete = useCallback(async (id: string) => {
    try {
      await invoke('db_delete_memory', { id });
      setMemories((prev) => prev.filter((m) => m.id !== id));
      toast.success('Memory removed');
    } catch (err: any) {
      toast.error(`Delete failed: ${err?.message || err}`);
    }
  }, []);

  const handleClearAll = useCallback(async () => {
    try {
      await invoke('db_clear_memories');
      setMemories([]);
      setConfirmClearAll(false);
      toast.success('All memories cleared');
    } catch (err: any) {
      toast.error(`Clear failed: ${err?.message || err}`);
    }
  }, []);

  const handleStartEdit = useCallback((item: MemoryItem) => {
    setEditingId(item.id);
    setEditFactText(item.fact);
  }, []);

  const handleSaveEdit = useCallback(
    async (item: MemoryItem) => {
      if (!editFactText.trim()) return;
      try {
        await invoke('db_delete_memory', { id: item.id });
        await invoke('db_add_memory', {
          id: null,
          fact: editFactText.trim(),
          category: item.category,
          embedding: null,
        });
        setEditingId(null);
        await loadMemories();
        toast.success('Memory updated');
      } catch (err: any) {
        toast.error(`Update failed: ${err?.message || err}`);
      }
    },
    [editFactText, loadMemories]
  );

  const filteredMemories = useMemo(() => {
    return memories.filter((m) => {
      const matchesSearch =
        !searchQuery.trim() ||
        m.fact.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.category.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesCat =
        activeCategory === 'all'
          ? true
          : activeCategory === 'doc'
            ? m.category.startsWith('doc:')
            : m.category === activeCategory;

      return matchesSearch && matchesCat;
    });
  }, [memories, searchQuery, activeCategory]);

  const filteredEntities = useMemo(() => {
    return entities.filter((e) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        e.entity_name.toLowerCase().includes(q) ||
        e.entity_type.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q)
      );
    });
  }, [entities, searchQuery]);

  return (
    <div className="space-y-4">
      {/* Header row */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium text-foreground">Stored memories</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Preferences, document excerpts, and entities saved across chats.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadMemories}
            aria-label="Refresh memories"
            className="p-1.5 rounded-md bg-muted border border-border text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          {memories.length > 0 &&
            (confirmClearAll ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="px-2.5 py-1 rounded-md bg-destructive text-destructive-foreground text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="px-2.5 py-1 rounded-md bg-muted border border-border text-muted-foreground hover:text-foreground text-xs cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="px-2.5 py-1 rounded-md text-xs text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
              >
                Clear all
              </button>
            ))}
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter memories..."
            aria-label="Search stored memories"
            className="w-full h-8 bg-input border border-border rounded-md pl-8 pr-3 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-border-strong"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 shrink-0">
          {(['all', 'user_preference', 'doc', 'entities'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeCategory === cat
                  ? 'bg-muted text-foreground'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
              }`}
            >
              {cat === 'all'
                ? 'All'
                : cat === 'user_preference'
                  ? 'Preferences'
                  : cat === 'doc'
                    ? 'Documents'
                    : 'Entity Graph'}
            </button>
          ))}
        </div>
      </div>

      {/* Grouped Content List */}
      <div className="rounded-xl border border-border bg-card divide-y divide-border">
        {activeCategory === 'entities' ? (
          filteredEntities.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-xs font-medium text-foreground">No knowledge graph entities</p>
              <p className="text-xs text-muted-foreground mt-1">
                Extracted concepts and project entities will appear here.
              </p>
            </div>
          ) : (
            filteredEntities.map((ent) => (
              <div key={ent.id} className="p-3.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-medium text-foreground truncate">
                      {ent.entity_name}
                    </span>
                    <span className="text-[11px] font-mono text-muted-foreground">
                      {ent.entity_type}
                    </span>
                  </div>
                  <span className="text-[11px] text-muted-foreground font-mono shrink-0">
                    {new Date(ent.last_seen).toLocaleDateString()}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {ent.description || 'Entity node in knowledge graph.'}
                </p>
              </div>
            ))
          )
        ) : filteredMemories.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-xs font-medium text-foreground">No stored memories</p>
            <p className="text-xs text-muted-foreground mt-1">
              Preferences and context extracted during conversations will appear here.
            </p>
          </div>
        ) : (
          filteredMemories.map((item) => (
            <div key={item.id} className="group p-3.5 flex items-start justify-between gap-4">
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono text-muted-foreground">
                  <span className="text-foreground/80">
                    {item.category.replace('doc:', 'doc: ')}
                  </span>
                  <span>·</span>
                  <span>{new Date(item.created_at * 1000).toLocaleDateString()}</span>
                  {item.access_count !== undefined && item.access_count > 0 && (
                    <>
                      <span>·</span>
                      <span>recalled {item.access_count}×</span>
                    </>
                  )}
                  {item.rrf_score !== undefined && (
                    <>
                      <span>·</span>
                      <span>RRF {item.rrf_score.toFixed(3)}</span>
                    </>
                  )}
                </div>

                {editingId === item.id ? (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={editFactText}
                      onChange={(e) => setEditFactText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveEdit(item);
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      aria-label="Edit memory fact"
                      className="flex-1 h-8 bg-input border border-border-strong rounded-md px-2.5 text-xs text-foreground focus:outline-none"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveEdit(item)}
                      aria-label="Save edited memory"
                      className="p-1.5 rounded-md bg-primary text-primary-foreground hover:opacity-90 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      aria-label="Cancel editing memory"
                      className="p-1.5 rounded-md bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-foreground leading-relaxed break-words">{item.fact}</p>
                )}
              </div>

              {editingId !== item.id && (
                <div className="flex items-center gap-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity shrink-0">
                  <button
                    type="button"
                    onClick={() => handleStartEdit(item)}
                    aria-label="Edit fact"
                    className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                    title="Edit fact"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    aria-label="Delete fact"
                    className="p-1.5 rounded-md hover:bg-destructive/15 text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
