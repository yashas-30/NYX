import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  BrainIcon as Brain,
  XIcon as X,
  PlusIcon as Plus,
  CheckIcon as Check,
  EyeIcon as Eye,
  EyeOffIcon as EyeOff,
} from '@animateicons/react/lucide';
import { RefreshCw } from 'lucide-react';
import { toast } from '@src/shared/components/ui/sonner';
import { invoke } from '@tauri-apps/api/core';

interface Memory {
  id: string;
  fact: string;
  category: string;
  createdAt: number;
  sessionId?: string;
}

interface MemoryPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

const isTauriEnv = () =>
  typeof window !== 'undefined' && ('__TAURI__' in window || '__TAURI_INTERNALS__' in window);

export const MemoryPanel: React.FC<MemoryPanelProps> = ({ isOpen, onClose }) => {
  const [memories, setMemories] = useState<Memory[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [newFact, setNewFact] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [showDates, setShowDates] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const fetchMemories = useCallback(async () => {
    if (!isTauriEnv()) {
      setMemories([]);
      return;
    }
    setIsLoading(true);
    try {
      const data = await invoke<Memory[]>('db_get_memories');
      setMemories(data || []);
    } catch {
      toast.error('Failed to load memories');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) fetchMemories();
  }, [isOpen, fetchMemories]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const deleteMemory = async (id: string) => {
    try {
      await invoke('db_delete_memory', { id });
      setMemories((prev) => prev.filter((m) => m.id !== id));
      toast.success('Memory removed');
    } catch {
      toast.error('Failed to remove memory');
    }
  };

  const addMemory = async () => {
    if (!newFact.trim()) return;
    try {
      const id = crypto.randomUUID();
      const newMem = { id, fact: newFact.trim(), category: 'manual', createdAt: Date.now() };

      await invoke('db_add_memory', {
        id,
        fact: newFact.trim(),
        category: 'manual',
      });

      setMemories((prev) => [newMem, ...prev]);
      setNewFact('');
      setIsAdding(false);
      toast.success('Memory saved');
    } catch {
      toast.error('Failed to save memory');
    }
  };

  const clearAll = async () => {
    try {
      await invoke('db_clear_memories');
      setMemories([]);
      setConfirmClearAll(false);
      toast.success('All memories cleared');
    } catch {
      toast.error('Failed to clear memories');
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.aside
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 20 }}
          transition={{ duration: 0.2 }}
          aria-label="NYX Memory Panel"
          className="fixed md:relative right-0 inset-y-0 md:inset-auto h-full w-full sm:w-[340px] shrink-0 bg-card border-l border-border z-40 flex flex-col shadow-2xl md:shadow-none"
        >
          {/* Header */}
          <div className="flex items-center justify-between p-4 border-b border-border">
            <div className="flex items-center gap-2">
              <Brain className="w-4 h-4 text-foreground" />
              <span className="text-sm font-medium text-foreground">NYX Memory</span>
              {memories.length > 0 && (
                <span className="text-[11px] bg-muted text-muted-foreground px-1.5 py-0.5 rounded-full">
                  {memories.length}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowDates(!showDates)}
                aria-label={showDates ? 'Hide memory dates' : 'Show memory dates'}
                className="p-1.5 text-muted-foreground hover:text-foreground rounded transition-colors cursor-pointer"
                title={showDates ? 'Hide dates' : 'Show dates'}
              >
                {showDates ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={fetchMemories}
                aria-label="Refresh memories"
                className="p-1.5 text-muted-foreground hover:text-foreground rounded transition-colors cursor-pointer"
                title="Refresh"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close memory panel"
                title="Close memory panel"
                className="p-1.5 text-muted-foreground hover:text-destructive rounded transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Memory list */}
          <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
            {isLoading ? (
              <div className="flex items-center justify-center h-32 text-muted-foreground/60 text-sm">
                Loading memories...
              </div>
            ) : memories.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-32 gap-2">
                <Brain className="w-8 h-8 text-muted-foreground/40" />
                <p className="text-xs text-muted-foreground text-center">
                  No memories yet. NYX will learn from your conversations automatically.
                </p>
              </div>
            ) : (
              <AnimatePresence initial={false}>
                {memories.map((mem) => (
                  <motion.div
                    key={mem.id}
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="group flex items-start gap-2 p-2.5 rounded-lg bg-muted/30 border border-border/40 hover:border-border/60 transition-colors"
                  >
                    <span className="text-violet-400 mt-0.5 shrink-0">✦</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-foreground/80 leading-relaxed">{mem.fact}</p>
                      {showDates && (
                        <p className="text-[10px] text-muted-foreground/60 mt-1">
                          {new Date(mem.createdAt).toLocaleDateString()} · {mem.category}
                        </p>
                      )}
                    </div>
                    <button
                      onClick={() => deleteMemory(mem.id)}
                      aria-label="Delete memory"
                      title="Delete memory"
                      className="p-1 text-muted-foreground/60 opacity-60 group-hover:opacity-100 hover:text-destructive rounded transition-colors shrink-0 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </motion.div>
                ))}
              </AnimatePresence>
            )}
          </div>

          {/* Add memory */}
          <div className="p-3 border-t border-border space-y-2">
            {isAdding ? (
              <div className="flex gap-2">
                <input
                  autoFocus
                  value={newFact}
                  onChange={(e) => setNewFact(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') addMemory();
                    if (e.key === 'Escape') setIsAdding(false);
                  }}
                  placeholder="e.g. User prefers TypeScript"
                  className="flex-1 bg-muted/50 border border-border/60 rounded px-2.5 py-1.5 text-xs text-foreground placeholder-muted-foreground/50 outline-none focus:border-violet-500/50"
                />
                <button
                  onClick={addMemory}
                  className="p-1.5 bg-violet-600/20 border border-violet-500/30 rounded text-violet-400 hover:bg-violet-600/30 transition-colors"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setIsAdding(false)}
                  className="p-1.5 text-muted-foreground hover:text-foreground/60 rounded transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <button
                  onClick={() => setIsAdding(true)}
                  className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs text-muted-foreground hover:text-foreground/60 border border-border hover:border-border/60 rounded transition-colors"
                >
                  <Plus className="w-3 h-3" /> Add memory
                </button>
                {memories.length > 0 &&
                  (confirmClearAll ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={clearAll}
                        className="px-2.5 py-1.5 text-xs font-medium bg-destructive text-destructive-foreground rounded-md hover:opacity-90 transition-opacity cursor-pointer"
                      >
                        Confirm Clear
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearAll(false)}
                        className="px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground border border-border rounded-md transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(true)}
                      className="px-3 py-1.5 text-xs text-destructive/80 hover:text-destructive border border-border hover:border-destructive/30 rounded-md transition-colors cursor-pointer"
                    >
                      Clear all
                    </button>
                  ))}
              </div>
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
