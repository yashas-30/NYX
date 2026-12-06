// fallow-ignore-file code-duplication
/**
 * @file src/features/chat/components/ChatPromptInput.tsx
 * @description Premium Minimalist dark capsule prompt input with cursor tracking mascot,
 * expandable tool switches (Web Search, Reasoning, Canvas), audio waveform visualizer,
 * multi-modal file attachments, and full image preview dialog.
 */

import React, { useState, useRef, useCallback, useEffect, useMemo, memo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAutoAnimate } from '@formkit/auto-animate/react';
import {
  ArrowUp,
  Paperclip,
  Square,
  X,
  StopCircle,
  Mic,
  Globe,
  BrainCog,
  Wrench,
  Network,
  Presentation,
  FileText,
  Code2,
  Music,
  Layers,
  Microscope,
} from 'lucide-react';

import { ModelDefinition } from '@src/infrastructure/types';
import { getModelCapabilities } from '@src/infrastructure/utils/provider';
import { toast } from '@src/shared/components/ui/sonner';
import { SpeechToTextHelper } from '@src/features/voice/speechToText';
import { PromptTemplateManager } from './PromptTemplateManager';
import { useNyxStore } from '@src/stores/useNyxStore';
import { useModelStore } from '@src/stores/useModelStore';
import { useAppStore } from '@src/stores/useAppStore';
import { findLocalModelDef } from '@src/shared/hooks/useLocalModels';
import { Tooltip } from '@src/shared/components/Tooltip';

export interface AttachedFileItem {
  id: string;
  name: string;
  size: number;
  type: 'document' | 'code' | 'audio';
  content?: string;
  base64?: string;
  mimeType: string;
}

interface ChatPromptInputProps {
  prompt: string;
  onPromptChange: (value: string) => void;
  onSubmit: (
    finalPrompt: string,
    images?: { name: string; mimeType: string; data: string }[]
  ) => boolean | Promise<boolean>;
  isLoading: boolean;
  onStop: () => void;
  currentModelId: string | null;
  currentModel: ModelDefinition | null;
  providerStatuses?: Record<string, 'online' | 'offline' | 'no-key'>;
  gatewayUrls?: Record<string, string>;
  onModelSelect: (id: string) => void;
  onClearHistory: () => void;
  onModelSettingsChange: (settings: any) => void;
  modelSettings: any;
  suggestedPrompts: string[];
  onSuggestedPromptClick?: (prompt: string) => void;
  getCustomModelIcon: (model: ModelDefinition | null | undefined) => React.ReactNode;
  alignDropdown?: 'top' | 'bottom';
  placeholder?: string;
  pendingImages?: { name: string; mimeType: string; data: string }[];
  onRemoveImage?: (index: number) => void;
  onImagesChange?: (images: { name: string; mimeType: string; data: string }[]) => void;
  pendingFiles?: AttachedFileItem[];
  onRemoveFile?: (id: string) => void;
  onAttachFiles: (files: File[]) => void;
}

interface PromptTemplate {
  id: string;
  name: string;
  content: string;
  type: string;
}

const DEFAULT_PROMPT_TEMPLATES: PromptTemplate[] = [
  {
    id: 'code',
    name: 'Code Generation',
    content: 'Write clean, well-tested code for: ',
    type: 'default',
  },
  {
    id: 'explain',
    name: 'Explain Concept',
    content: 'Explain this concept step-by-step with clear examples: ',
    type: 'default',
  },
  {
    id: 'refactor',
    name: 'Refactor Code',
    content: 'Refactor the following code for better performance and readability: ',
    type: 'default',
  },
  {
    id: 'summarize',
    name: 'Summarize Text',
    content: 'Provide a concise bulleted summary of: ',
    type: 'default',
  },
];

// Utility function for className merging
const cn = (...classes: (string | undefined | null | false)[]) => classes.filter(Boolean).join(' ');

// Embedded CSS for smooth scrollbars and clean focus
const styles = `
  .nyx-prompt-capsule textarea::-webkit-scrollbar {
    width: 4px;
  }
  .nyx-prompt-capsule textarea::-webkit-scrollbar-track {
    background: transparent;
  }
  .nyx-prompt-capsule textarea::-webkit-scrollbar-thumb {
    background-color: rgba(255, 255, 255, 0.15);
    border-radius: 2px;
  }
  .nyx-prompt-capsule textarea::-webkit-scrollbar-thumb:hover {
    background-color: rgba(255, 255, 255, 0.3);
  }
`;

if (typeof document !== 'undefined') {
  const existing = document.getElementById('nyx-prompt-styles');
  if (!existing) {
    const styleSheet = document.createElement('style');
    styleSheet.id = 'nyx-prompt-styles';
    styleSheet.innerText = styles;
    document.head.appendChild(styleSheet);
  }
}

// ---------------------------------------------------------------------------
// Voice Waveform Visualizer Component
// ---------------------------------------------------------------------------
interface VoiceRecorderProps {
  isRecording: boolean;
  onStop: () => void;
  visualizerBars?: number;
}

const VoiceWaveformBars: React.FC<{ bars: number }> = memo(({ bars }) => (
  <div className="w-full h-8 flex items-center justify-center gap-1 px-4">
    {Array.from({ length: bars }, (_, i) => {
      const peakPct = `${Math.round(30 + (Math.sin(i * 0.65) + 1) * 0.5 * 65)}%`;
      return (
        <motion.div
          key={i}
          className="w-1 rounded-full bg-white/75"
          animate={{ height: ['22%', peakPct, '28%'] }}
          transition={{
            repeat: Infinity,
            duration: 0.65 + (i % 5) * 0.12,
            ease: 'easeInOut',
          }}
          style={{ minHeight: 4, maxHeight: 32 }}
        />
      );
    })}
  </div>
));
VoiceWaveformBars.displayName = 'VoiceWaveformBars';

const VoiceRecorder: React.FC<VoiceRecorderProps> = memo(({ isRecording, visualizerBars = 32 }) => {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!isRecording) {
      setSeconds(0);
      return;
    }
    const interval = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(interval);
  }, [isRecording]);

  const formatTime = (totalSecs: number) => {
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="flex flex-col items-center justify-center w-full py-2 select-none">
      <div className="flex items-center gap-2 mb-2">
        <div className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
        <span className="font-mono text-xs text-white/90 font-semibold tracking-wider tabular-nums">
          {formatTime(seconds)}
        </span>
        <span className="text-[11px] uppercase font-mono tracking-wider text-red-400/90 ml-1">
          Listening &amp; Transcribing
        </span>
      </div>
      <VoiceWaveformBars bars={visualizerBars} />
    </div>
  );
});
VoiceRecorder.displayName = 'VoiceRecorder';

// ---------------------------------------------------------------------------
// Image Full Lightbox Dialog Preview
// ---------------------------------------------------------------------------
interface ImageViewDialogProps {
  imageUrl: string | null;
  onClose: () => void;
}

const ImageViewDialog: React.FC<ImageViewDialogProps> = ({ imageUrl, onClose }) => {
  useEffect(() => {
    if (!imageUrl) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [imageUrl, onClose]);

  if (!imageUrl) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/80 backdrop-blur-sm"
        />
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="relative z-50 max-w-[90vw] md:max-w-[800px] max-h-[85vh] bg-card border border-border rounded-xl overflow-hidden shadow-2xl flex flex-col"
        >
          <button
            type="button"
            onClick={onClose}
            className="absolute right-3 top-3 z-10 rounded-full bg-popover/90 hover:bg-muted border border-border p-1.5 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            aria-label="Close image preview"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="p-2 flex items-center justify-center overflow-auto">
            <img
              src={imageUrl}
              alt="Attachment preview"
              className="w-full max-h-[80vh] object-contain rounded-lg"
            />
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

// ---------------------------------------------------------------------------
// Main ChatPromptInput Capsule Component
// ---------------------------------------------------------------------------
export const ChatPromptInput: React.FC<ChatPromptInputProps> = memo(
  ({
    prompt,
    onPromptChange,
    onSubmit,
    isLoading,
    onStop,
    currentModelId,
    currentModel,
    providerStatuses,
    gatewayUrls,
    onModelSelect,
    onClearHistory,
    onModelSettingsChange,
    modelSettings,
    getCustomModelIcon,
    alignDropdown = 'top',
    placeholder,
    pendingImages,
    onRemoveImage,
    onImagesChange,
    pendingFiles,
    onRemoveFile,
    onAttachFiles,
  }) => {
    const isSubmitting = useRef(false);
    const submitTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const promptBoxRef = useRef<HTMLDivElement>(null);
    const lastPasteTimeRef = useRef<number>(0);
    const dragCounter = useRef<number>(0);
    const MAX_ATTACHMENTS = 4;
    const [attachmentsRef] = useAutoAnimate<HTMLDivElement>({
      duration: 200,
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
    });

    const [isDragging, setIsDragging] = useState(false);
    const [selectedImageModal, setSelectedImageModal] = useState<string | null>(null);
    const [isToolMenuOpen, setIsToolMenuOpen] = useState(false);
    const [visibleTemplates, setVisibleTemplates] = useState<PromptTemplate[]>([]);
    const [templateSelectedIndex, setTemplateSelectedIndex] = useState(0);
    const toolsMenuRef = useRef<HTMLDivElement>(null);
    const templatesMenuRef = useRef<HTMLDivElement>(null);
    const resizeRafRef = useRef<number | null>(null);

    const activePromptTool = useAppStore((state) => state.activePromptTool);
    const setActivePromptTool = useAppStore((state) => state.setActivePromptTool);

    const webSearchEnabled = useAppStore((state) => state.webSearchEnabled);
    const toggleWebSearch = useAppStore((state) => state.toggleWebSearch);
    const deepResearchEnabled = useAppStore((state) => state.deepResearchEnabled);
    const toggleDeepResearch = useAppStore((state) => state.toggleDeepResearch);
    const reasoningEnabled = useAppStore((state) => state.reasoningEnabled);
    const toggleReasoning = useAppStore((state) => state.toggleReasoning);
    const geminiThinkingLevel = useAppStore((state) => state.geminiThinkingLevel);
    const setGeminiThinkingLevel = useAppStore((state) => state.setGeminiThinkingLevel);

    const handleToggleSearch = () => {
      toggleWebSearch();
    };

    const handleToggleThink = () => {
      toggleReasoning();
    };

    // File picker ref
    const fileInputRef = useRef<HTMLInputElement>(null);

    // Global store hooks
    const cloudModelId = useNyxStore((state) => state.cloudModelId);
    const localModelId = useNyxStore((state) => state.localModelId);

    const hasModelSelected = !!cloudModelId || !!localModelId || !!currentModelId;

    // Local model capabilities
    const providerStr = String(currentModel?.provider ?? '');

    const localLibraryModels = useModelStore((s) => s.localLibraryModels);
    const localModelDef = useMemo(() => {
      return findLocalModelDef(currentModelId, localLibraryModels);
    }, [currentModelId, localLibraryModels]);

    const capabilities = getModelCapabilities(currentModelId || '', providerStr);
    const supportsVision = localModelDef
      ? !!(localModelDef.capabilities?.vision ?? localModelDef.supports_vision)
      : currentModel != null && 'capabilities' in currentModel
        ? !!(currentModel as any).capabilities?.vision
        : capabilities.supportsVision;
    const supportsReasoning = localModelDef
      ? !!(localModelDef.capabilities?.reasoning ?? localModelDef.supports_reasoning)
      : currentModel != null && 'capabilities' in currentModel
        ? !!(currentModel as any).capabilities?.reasoning
        : capabilities.supportsReasoning;
    const supportsAudio = localModelDef
      ? !!((localModelDef.capabilities as any)?.audio ?? localModelDef.supports_audio)
      : currentModel != null && 'capabilities' in currentModel
        ? !!(currentModel as any).capabilities?.audio
        : (capabilities.supportsAudio ?? false);

    const isReasoningActive = Boolean(supportsReasoning && reasoningEnabled);

    // Dynamic prompt template suggestions when typing '/'
    useEffect(() => {
      if (prompt.startsWith('/')) {
        const query = prompt.slice(1).toLowerCase().trim();
        let custom: PromptTemplate[] = [];
        try {
          const saved =
            typeof window !== 'undefined' ? localStorage.getItem('nyx_prompt_templates') : null;
          if (saved) {
            const parsed = JSON.parse(saved);
            if (Array.isArray(parsed)) {
              custom = parsed
                .filter((item) => item && typeof item === 'object')
                .map((item: any, idx: number) => ({
                  id: String(item.id || item.title || `custom-template-${idx}`),
                  name: String(item.title || item.name || `Template ${idx + 1}`),
                  content: String(item.content || ''),
                  type: 'custom',
                }))
                .filter((t) => t.content.trim().length > 0);
            }
          }
        } catch (e) {
          console.warn('Failed reading prompt templates safely:', e);
        }

        const all = [...DEFAULT_PROMPT_TEMPLATES, ...custom];
        const filtered = query
          ? all.filter(
              (t) =>
                t.name.toLowerCase().includes(query) ||
                t.id.toLowerCase().includes(query) ||
                t.content.toLowerCase().includes(query)
            )
          : all;
        setVisibleTemplates(filtered);
        setTemplateSelectedIndex((prev) =>
          filtered.length > 0 ? Math.min(prev, filtered.length - 1) : 0
        );
      } else {
        setVisibleTemplates([]);
      }
    }, [prompt]);

    // Dynamically compute accepted file types based on active model capabilities
    const acceptedFileTypes = useMemo(() => {
      const types: string[] = [
        // Standard documents, text and code files processable by all models
        '.txt',
        '.md',
        '.markdown',
        '.pdf',
        '.doc',
        '.docx',
        '.rtf',
        '.csv',
        '.tsv',
        '.json',
        '.xml',
        '.yaml',
        '.yml',
        '.toml',
        '.log',
        '.ts',
        '.tsx',
        '.js',
        '.jsx',
        '.mjs',
        '.cjs',
        '.py',
        '.rs',
        '.go',
        '.java',
        '.c',
        '.cpp',
        '.h',
        '.hpp',
        '.cs',
        '.php',
        '.rb',
        '.swift',
        '.kt',
        '.sql',
        '.html',
        '.css',
        '.scss',
        '.sh',
        '.bash',
        '.env',
      ];

      // Only allow selecting images if model supports vision
      if (supportsVision) {
        types.unshift('image/*', '.png', '.jpg', '.jpeg', '.webp', '.gif');
      }

      // Only allow selecting audio if model supports audio
      if (supportsAudio) {
        types.push('audio/*', '.mp3', '.wav', '.ogg', '.m4a', '.flac', '.webm');
      }

      return types.join(',');
    }, [supportsVision, supportsAudio]);

    // Voice recording state (Real-time live streaming Speech-to-Text)
    const [isVoiceActive, setIsVoiceActive] = useState(false);
    const sttRef = useRef<SpeechToTextHelper | null>(null);
    const basePromptRef = useRef('');

    // Images state
    const [localSelectedImages, setLocalSelectedImages] = useState<
      { name: string; mimeType: string; data: string }[]
    >([]);
    const selectedImages = pendingImages ?? localSelectedImages;

    const updateImages = useCallback(
      (
        updater:
          | { name: string; mimeType: string; data: string }[]
          | ((
              prev: { name: string; mimeType: string; data: string }[]
            ) => { name: string; mimeType: string; data: string }[])
      ) => {
        const nextImages = typeof updater === 'function' ? updater(selectedImages) : updater;
        if (pendingImages !== undefined) {
          if (onImagesChange) onImagesChange(nextImages);
        } else {
          setLocalSelectedImages(nextImages);
        }
      },
      [selectedImages, pendingImages, onImagesChange]
    );

    const removeImage = (index: number) => {
      if (onRemoveImage) {
        onRemoveImage(index);
      } else {
        updateImages((prev) => prev.filter((_, i) => i !== index));
      }
    };

    // Voice stop & cleanup
    const stopVoice = useCallback(() => {
      if (sttRef.current) {
        try {
          sttRef.current.abort();
          sttRef.current.destroy();
        } catch (e) {
          console.warn('Error during voice teardown:', e);
        }
        sttRef.current = null;
      }
      setIsVoiceActive(false);
      basePromptRef.current = '';
    }, []);

    // Voice toggle
    const toggleVoice = useCallback(async () => {
      if (isVoiceActive) {
        stopVoice();
        toast.info('Voice input stopped');
        return;
      }

      // Defensive: tear down any stale instance first
      if (sttRef.current) {
        try {
          sttRef.current.abort();
          sttRef.current.destroy();
        } catch {}
        sttRef.current = null;
      }

      setIsVoiceActive(true);
      basePromptRef.current = prompt.trim();

      try {
        const helper = new SpeechToTextHelper({
          onResult: (text) => {
            if (text) {
              const base = basePromptRef.current;
              onPromptChange(base ? `${base} ${text}` : text);
            }
          },
          onEnd: () => {
            setIsVoiceActive(false);
            basePromptRef.current = '';
          },
          onError: (err) => {
            toast.error(err || 'Speech recognition error');
            stopVoice();
          },
        });

        if (!helper.isSupported()) {
          try {
            const { WhisperSpeechToText } = await import('@src/features/voice/whisperStt');
            const whisper = new WhisperSpeechToText({
              onResult: (text) => {
                if (text) {
                  const base = basePromptRef.current;
                  onPromptChange(base ? `${base} ${text}` : text);
                }
              },
              onStatusChange: (status) => {
                if (status === 'loading-model') {
                  toast.info('Initializing on-device Whisper...');
                } else if (status === 'transcribing') {
                  toast.info('Transcribing audio...');
                }
              },
              onError: (err) => {
                toast.error(err);
                stopVoice();
              },
            });
            if (whisper.isSupported()) {
              sttRef.current = whisper as any;
              await whisper.start();
              toast.success('On-device Whisper listening... Speak now');
              return;
            }
          } catch (whisperErr) {
            console.warn('Whisper STT fallback unavailable:', whisperErr);
          }
          toast.error('Microphone/Speech recognition is not supported on this device.');
          setIsVoiceActive(false);
          return;
        }

        sttRef.current = helper;
        helper.start();
        toast.success('Listening... Speak now');
      } catch (err: any) {
        toast.error(err?.message || 'Failed to start speech recognition');
        stopVoice();
      }
    }, [isVoiceActive, stopVoice, prompt, onPromptChange]);

    useEffect(() => {
      return () => {
        if (sttRef.current) {
          try {
            sttRef.current.abort();
            sttRef.current.destroy();
          } catch {}
          sttRef.current = null;
        }
        if (submitTimeoutRef.current) {
          clearTimeout(submitTimeoutRef.current);
        }
      };
    }, []);

    // Textarea auto-resize batched on animation frame to avoid synchronous layout thrashing per keystroke
    const adjustHeight = useCallback((reset?: boolean) => {
      const ta = textareaRef.current;
      if (!ta) return;
      if (reset || !ta.value) {
        if (resizeRafRef.current !== null) {
          cancelAnimationFrame(resizeRafRef.current);
          resizeRafRef.current = null;
        }
        if (ta.style.height !== '40px') {
          ta.style.height = '40px';
        }
        return;
      }
      if (resizeRafRef.current !== null) {
        cancelAnimationFrame(resizeRafRef.current);
      }
      resizeRafRef.current = requestAnimationFrame(() => {
        resizeRafRef.current = null;
        const el = textareaRef.current;
        if (!el) return;
        el.style.height = '40px';
        const nextHeight = Math.max(40, Math.min(el.scrollHeight, 180));
        el.style.height = `${nextHeight}px`;
      });
    }, []);

    useEffect(() => {
      adjustHeight(!prompt);
      return () => {
        if (resizeRafRef.current !== null) {
          cancelAnimationFrame(resizeRafRef.current);
          resizeRafRef.current = null;
        }
      };
    }, [prompt, adjustHeight]);

    useEffect(() => {
      const handleResize = () => adjustHeight();
      window.addEventListener('resize', handleResize);
      return () => window.removeEventListener('resize', handleResize);
    }, [adjustHeight]);

    // Dismiss tools / template menus on outside click or Escape
    useEffect(() => {
      if (!isToolMenuOpen && visibleTemplates.length === 0) return;

      const handlePointerDown = (e: MouseEvent) => {
        const target = e.target as Node;
        if (isToolMenuOpen && toolsMenuRef.current && !toolsMenuRef.current.contains(target)) {
          setIsToolMenuOpen(false);
        }
        if (
          visibleTemplates.length > 0 &&
          templatesMenuRef.current &&
          !templatesMenuRef.current.contains(target) &&
          !promptBoxRef.current?.contains(target)
        ) {
          setVisibleTemplates([]);
        }
      };

      const handleKeyDownDismiss = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setIsToolMenuOpen(false);
          setVisibleTemplates([]);
        }
      };

      document.addEventListener('mousedown', handlePointerDown);
      window.addEventListener('keydown', handleKeyDownDismiss);
      return () => {
        document.removeEventListener('mousedown', handlePointerDown);
        window.removeEventListener('keydown', handleKeyDownDismiss);
      };
    }, [isToolMenuOpen, visibleTemplates.length]);

    // File attach handler with model guards and validation
    const handleIncomingFiles = useCallback(
      (files: File[]) => {
        if (!files || files.length === 0) return;
        const currentTotal = (selectedImages?.length ?? 0) + (pendingFiles?.length ?? 0);
        if (currentTotal >= MAX_ATTACHMENTS) {
          toast.error(`Maximum limit of ${MAX_ATTACHMENTS} attachments reached.`);
          return;
        }

        // Filter out files that are too large (max 25MB) or empty (0 bytes)
        const MAX_FILE_SIZE = 25 * 1024 * 1024;
        const validSizeFiles = files.filter((f) => {
          if (f.size > MAX_FILE_SIZE) {
            toast.error(`File "${f.name}" exceeds maximum allowed size (25MB).`);
            return false;
          }
          if (f.size === 0) {
            toast.error(`File "${f.name}" is empty (0 bytes).`);
            return false;
          }
          return true;
        });

        if (validSizeFiles.length === 0) return;

        const imageFiles = validSizeFiles.filter((f) => f.type.startsWith('image/'));
        const audioFiles = validSizeFiles.filter(
          (f) => f.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac|webm)$/i.test(f.name)
        );

        if (imageFiles.length > 0 && !supportsVision) {
          toast.error(
            `The selected model (${currentModel?.name || currentModelId || 'current model'}) does not support images. Switch to a vision model.`
          );
        }
        if (audioFiles.length > 0 && !supportsAudio) {
          toast.error(
            `The selected model (${currentModel?.name || currentModelId || 'current model'}) does not support audio files.`
          );
        }

        const validFiles = validSizeFiles.filter((f) => {
          if (f.type.startsWith('image/')) return supportsVision;
          const isAudio =
            f.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac|webm)$/i.test(f.name);
          if (isAudio) return supportsAudio;
          return true;
        });

        if (validFiles.length > 0 && onAttachFiles) {
          const remainingSlots = MAX_ATTACHMENTS - currentTotal;
          if (validFiles.length > remainingSlots) {
            toast.warning(
              `Only ${remainingSlots} attachment${remainingSlots > 1 ? 's' : ''} added. Maximum is ${MAX_ATTACHMENTS}.`
            );
          }
          onAttachFiles(validFiles.slice(0, remainingSlots));
        }
      },
      [
        selectedImages?.length,
        pendingFiles?.length,
        supportsVision,
        supportsAudio,
        currentModel?.name,
        currentModelId,
        onAttachFiles,
      ]
    );

    const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files) {
        handleIncomingFiles(Array.from(e.target.files));
        e.target.value = '';
      }
    };

    // Drag & drop with drag counter to eliminate drag flicker on child elements
    const handleDragEnter = (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      dragCounter.current += 1;
      setIsDragging(true);
    };

    const handleDragOver = (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'copy';
      setIsDragging(true);
    };

    const handleDragLeave = (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      dragCounter.current -= 1;
      if (dragCounter.current <= 0) {
        dragCounter.current = 0;
        setIsDragging(false);
      }
    };

    const handleDrop = (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      dragCounter.current = 0;
      setIsDragging(false);
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        handleIncomingFiles(Array.from(e.dataTransfer.files));
      }
    };

    // Clipboard paste handler
    const handlePaste = useCallback(
      (e: React.ClipboardEvent<HTMLTextAreaElement> | ClipboardEvent) => {
        const now = Date.now();
        if (now - lastPasteTimeRef.current < 250) {
          e.preventDefault();
          return;
        }
        lastPasteTimeRef.current = now;

        const clipboardData =
          (e as React.ClipboardEvent<HTMLTextAreaElement>).clipboardData ||
          (e as ClipboardEvent).clipboardData;
        if (!clipboardData) return;

        const items = clipboardData.items;
        const filesToAttach: File[] = [];

        if (items && items.length > 0) {
          for (let i = 0; i < items.length; i++) {
            const item = items[i];
            if (item.kind === 'file') {
              const file = item.getAsFile();
              if (file) filesToAttach.push(file);
            }
          }
        }

        if (filesToAttach.length === 0 && clipboardData.files && clipboardData.files.length > 0) {
          for (let i = 0; i < clipboardData.files.length; i++) {
            const file = clipboardData.files[i];
            if (file) filesToAttach.push(file);
          }
        }

        if (filesToAttach.length > 0) {
          e.preventDefault();
          handleIncomingFiles(filesToAttach);
        }
      },
      [handleIncomingFiles]
    );

    // Global keyboard shortcuts
    useEffect(() => {
      const handleGlobalKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && isLoading) {
          e.preventDefault();
          onStop();
          toast.info('Generation stopped');
        }
        if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'c') {
          e.preventDefault();
          onClearHistory();
          toast.success('Context reset');
        }
        if (
          (e.metaKey || e.ctrlKey) &&
          e.shiftKey &&
          (e.key.toLowerCase() === 'u' || e.key.toLowerCase() === 'i')
        ) {
          if (e.key.toLowerCase() === 'i' && !supportsVision) {
            toast.error('Selected model does not support image attachments');
            return;
          }
          e.preventDefault();
          fileInputRef.current?.click();
        }
      };

      const handleWindowPaste = (e: ClipboardEvent) => {
        if (e.defaultPrevented) return;
        const target = e.target as HTMLElement;
        if (
          target &&
          (target === textareaRef.current ||
            target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable ||
            (typeof target.closest === 'function' && target.closest('[contenteditable="true"]')))
        ) {
          return;
        }
        if (
          (e.clipboardData?.items &&
            Array.from(e.clipboardData.items).some((i) => i.kind === 'file')) ||
          (e.clipboardData?.files && e.clipboardData.files.length > 0)
        ) {
          handlePaste(e);
        }
      };

      window.addEventListener('keydown', handleGlobalKeyDown);
      window.addEventListener('paste', handleWindowPaste);
      return () => {
        window.removeEventListener('keydown', handleGlobalKeyDown);
        window.removeEventListener('paste', handleWindowPaste);
      };
    }, [isLoading, onStop, onClearHistory, handlePaste, supportsVision]);

    // Submission handler with defensive error boundary & rollback
    const handleSubmit = async (e?: React.SyntheticEvent) => {
      e?.preventDefault();
      if (isVoiceActive) {
        stopVoice();
      }
      const hasFiles = Boolean(pendingFiles && pendingFiles.length > 0);
      const trimmedPrompt = prompt.trim();
      if (
        (!trimmedPrompt && selectedImages.length === 0 && !hasFiles) ||
        isLoading ||
        isSubmitting.current
      ) {
        return;
      }
      if (!hasModelSelected) {
        toast.error('Please select a model first');
        return;
      }

      isSubmitting.current = true;
      const finalPrompt = trimmedPrompt;
      const submittedImages = [...selectedImages];
      const previousPrompt = prompt;

      // Optimistic UI clear
      onPromptChange('');
      updateImages([]);
      adjustHeight(true);

      try {
        if (document.activeElement instanceof HTMLElement) {
          try {
            document.activeElement.blur();
          } catch {
            // ignore blur failure
          }
        }
        const success = await onSubmit(finalPrompt, submittedImages);
        // If submission explicitly failed, restore prompt & images so user work is never lost
        if (success === false) {
          onPromptChange(previousPrompt);
          updateImages(submittedImages);
        }
      } catch (err: any) {
        console.error('Failed to submit prompt:', err);
        toast.error(err?.message || 'Failed to send message');
        onPromptChange(previousPrompt);
        updateImages(submittedImages);
      } finally {
        if (submitTimeoutRef.current) {
          clearTimeout(submitTimeoutRef.current);
        }
        submitTimeoutRef.current = setTimeout(() => {
          isSubmitting.current = false;
        }, 350);
      }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      // If the user is currently composing with an IME (Chinese, Japanese, Korean), never submit
      if (e.nativeEvent.isComposing || (e as any).keyCode === 229) {
        return;
      }

      if (visibleTemplates.length > 0 && prompt.startsWith('/')) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setVisibleTemplates([]);
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setTemplateSelectedIndex((i) => Math.min(i + 1, visibleTemplates.length - 1));
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          setTemplateSelectedIndex((i) => Math.max(i - 1, 0));
          return;
        }
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          const clampedIndex = Math.max(
            0,
            Math.min(templateSelectedIndex, visibleTemplates.length - 1)
          );
          const t = visibleTemplates[clampedIndex];
          if (t) {
            onPromptChange(t.content);
            setVisibleTemplates([]);
            setTimeout(() => textareaRef.current?.focus(), 0);
          }
          return;
        }
      }

      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSubmit(e);
      }
    };

    const hasFiles = Boolean(pendingFiles && pendingFiles.length > 0);
    const hasContent = prompt.trim() !== '' || selectedImages.length > 0 || hasFiles;
    const canSubmit = hasContent && hasModelSelected && !isLoading;

    const currentPlaceholder =
      activePromptTool === 'diagram'
        ? 'Describe the diagram or flowchart to design...'
        : activePromptTool === 'presentation'
          ? 'Describe the slides or presentation deck to create...'
          : webSearchEnabled
            ? 'Search the web...'
            : isReasoningActive
              ? 'Think deeply...'
              : placeholder || 'Type your message here...';

    return (
      <div className="w-full flex flex-col items-center pb-6 pt-2 bg-transparent z-30 px-3 md:px-4 pointer-events-none">
        <div className="relative w-full max-w-4xl lg:max-w-5xl mx-auto pointer-events-auto">
          {/* Prompt Templates Dropdown */}
          {visibleTemplates.length > 0 && prompt.startsWith('/') && (
            <div
              ref={templatesMenuRef}
              className="absolute bottom-[calc(100%+10px)] left-0 w-full max-h-72 overflow-y-auto custom-scrollbar bg-popover/95 backdrop-blur-xl border border-border-strong rounded-xl shadow-2xl z-50 flex flex-col p-2"
            >
              <div className="px-3 py-1.5 border-b border-white/10 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Layers size={13} className="text-zinc-400" />
                  <span className="text-xs font-bold text-zinc-200">Prompt Templates</span>
                </div>
                <PromptTemplateManager
                  onSelectTemplate={(content) => {
                    onPromptChange(content);
                    setTimeout(() => textareaRef.current?.focus(), 0);
                  }}
                />
              </div>
              <div className="flex flex-col gap-1 mt-1.5">
                {visibleTemplates.map((t, idx) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      onPromptChange(t.content);
                      setTimeout(() => textareaRef.current?.focus(), 0);
                    }}
                    onMouseEnter={() => setTemplateSelectedIndex(idx)}
                    className={`flex flex-col text-left px-3 py-2 rounded-xl transition-all cursor-pointer ${
                      idx === templateSelectedIndex
                        ? 'bg-white/10 text-white font-medium'
                        : 'text-zinc-400 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <span className="text-sm font-semibold">{t.name}</span>
                    <span className="text-xs opacity-70 line-clamp-1">{t.content}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ── Main Prompt Composer (Minimalist Elevated Surface) ────────── */}
          <div
            ref={promptBoxRef}
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={cn(
              'nyx-prompt-capsule relative w-full rounded-xl border border-border bg-card p-3 shadow-sm transition-colors duration-150 flex flex-col gap-2 hover:border-border-strong focus-within:border-border-strong',
              isDragging && 'border-primary/60 bg-popover',
              isVoiceActive && 'border-destructive/60'
            )}
          >
            {/* Attachment Previews Area */}
            {(selectedImages.length > 0 || (pendingFiles && pendingFiles.length > 0)) &&
              !isVoiceActive && (
                <div
                  ref={attachmentsRef}
                  className="flex flex-wrap gap-2 px-1 pt-0.5 pb-2 border-b border-border transition-colors"
                >
                  {/* Images */}
                  {selectedImages.map((img, idx) => {
                    const srcUrl = `data:${img.mimeType};base64,${img.data}`;
                    return (
                      <div key={`img-${idx}`} className="relative group">
                        <div
                          className="w-14 h-14 rounded-lg overflow-hidden cursor-pointer border border-border bg-background hover:opacity-90 transition-opacity"
                          onClick={() => setSelectedImageModal(srcUrl)}
                          title="Click to expand preview"
                        >
                          <img src={srcUrl} alt={img.name} className="h-full w-full object-cover" />
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeImage(idx);
                          }}
                          className="absolute -top-1.5 -right-1.5 rounded-full bg-popover border border-border-strong p-1 text-foreground hover:bg-destructive hover:text-destructive-foreground transition-colors cursor-pointer"
                          title="Remove image"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })}

                  {/* Documents, Code, Audio Files */}
                  {pendingFiles?.map((file) => (
                    <div
                      key={file.id}
                      className="relative group flex items-center gap-2 p-1.5 px-2 bg-muted/60 border border-border rounded-lg pr-7 shrink-0"
                    >
                      <div className="w-7 h-7 rounded-md bg-background border border-border flex items-center justify-center shrink-0 text-muted-foreground">
                        {file.type === 'code' ? (
                          <Code2 size={14} />
                        ) : file.type === 'audio' ? (
                          <Music size={14} />
                        ) : (
                          <FileText size={14} />
                        )}
                      </div>
                      <div className="flex flex-col min-w-0 max-w-[130px]">
                        <span
                          className="text-[11px] font-medium text-foreground truncate"
                          title={file.name}
                        >
                          {file.name}
                        </span>
                        <span className="text-[11px] text-muted-foreground font-mono">
                          {(file.size / 1024).toFixed(1)} KB · {file.type.toUpperCase()}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveFile && onRemoveFile(file.id)}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                        title={`Remove ${file.name}`}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

            {/* Live Voice Recording Visualizer */}
            {isVoiceActive && (
              <div className="w-full pb-1 border-b border-border mb-1">
                <VoiceRecorder isRecording={isVoiceActive} onStop={stopVoice} visualizerBars={32} />
              </div>
            )}

            {/* Text Input Area */}
            <div className="w-full opacity-100">
              <textarea
                ref={textareaRef}
                value={prompt}
                onChange={(e) => {
                  const val = e.target.value;
                  onPromptChange(val);
                  setTemplateSelectedIndex(0);
                  if (isVoiceActive) {
                    basePromptRef.current = val.trim();
                  }
                }}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                placeholder={currentPlaceholder}
                disabled={isLoading}
                rows={1}
                className="flex w-full rounded-md border-none bg-transparent px-1.5 py-1 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground/75 focus-visible:outline-none focus-visible:ring-0 disabled:cursor-not-allowed disabled:opacity-50 min-h-[38px] resize-none outline-none"
              />
            </div>

            {/* ── Actions Row ─────────────────────── */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              {/* Left Controls: Attach, Search, Research, Reasoning, Tools */}
              <div className="flex items-center gap-1 flex-wrap opacity-100 visible">
                <Tooltip
                  side="bottom"
                  content={
                    supportsVision
                      ? 'Attach files (images, documents, code)'
                      : 'Attach files (documents, code)'
                  }
                >
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex h-7 w-7 text-muted-foreground cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-muted/70 hover:text-foreground"
                    aria-label="Upload files"
                  >
                    <Paperclip className="h-4 w-4" />
                  </button>
                </Tooltip>

                <input
                  type="file"
                  multiple
                  ref={fileInputRef}
                  accept={acceptedFileTypes}
                  onChange={handleFileInputChange}
                  className="hidden"
                />

                {/* Web Search Button */}
                <Tooltip
                  side="bottom"
                  content={webSearchEnabled ? 'Disable Web Search' : 'Enable Web Search'}
                >
                  <button
                    type="button"
                    onClick={handleToggleSearch}
                    aria-pressed={webSearchEnabled}
                    className={cn(
                      'rounded-md transition-colors flex items-center gap-1.5 px-2 h-7 text-xs font-medium border cursor-pointer select-none',
                      webSearchEnabled
                        ? 'bg-muted border-border-strong text-foreground'
                        : 'bg-transparent border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/60'
                    )}
                    aria-label="Toggle web search"
                  >
                    <Globe className="w-3.5 h-3.5 shrink-0" />
                    {webSearchEnabled && <span>Search</span>}
                  </button>
                </Tooltip>

                {/* Deep Research Toggle Button */}
                <Tooltip
                  side="bottom"
                  content={deepResearchEnabled ? 'Disable Deep Research' : 'Enable Deep Research'}
                >
                  <button
                    type="button"
                    onClick={toggleDeepResearch}
                    aria-pressed={deepResearchEnabled}
                    className={cn(
                      'rounded-md transition-colors flex items-center gap-1.5 px-2 h-7 text-xs font-medium border cursor-pointer select-none',
                      deepResearchEnabled
                        ? 'bg-muted border-border-strong text-foreground'
                        : 'bg-transparent border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/60'
                    )}
                    aria-label="Toggle deep research"
                  >
                    <Microscope className="w-3.5 h-3.5 shrink-0" />
                    {deepResearchEnabled && <span>Deep</span>}
                  </button>
                </Tooltip>

                {/* Thinking / Reasoning Button */}
                {supportsReasoning ? (
                  <div className="flex items-center gap-1">
                    <Tooltip
                      side="bottom"
                      content={isReasoningActive ? 'Disable Thinking' : 'Enable Thinking'}
                    >
                      <button
                        type="button"
                        onClick={handleToggleThink}
                        aria-pressed={isReasoningActive}
                        className={cn(
                          'rounded-md transition-colors flex items-center gap-1.5 px-2 h-7 text-xs font-medium border cursor-pointer select-none',
                          isReasoningActive
                            ? 'bg-muted border-border-strong text-foreground'
                            : 'bg-transparent border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/60'
                        )}
                        aria-label="Toggle reasoning"
                      >
                        <BrainCog className="w-3.5 h-3.5 shrink-0" />
                        {isReasoningActive && <span>Think</span>}
                      </button>
                    </Tooltip>

                    {isReasoningActive && (
                      <div className="hidden sm:flex items-center bg-background border border-border rounded-md p-0.5 gap-0.5 h-7">
                        {(['low', 'medium', 'max'] as const).map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => setGeminiThinkingLevel(lvl)}
                            className={cn(
                              'px-1.5 py-0.5 text-[11px] font-mono rounded capitalize transition-colors cursor-pointer',
                              geminiThinkingLevel === lvl
                                ? 'bg-muted text-foreground font-medium'
                                : 'text-muted-foreground hover:text-foreground'
                            )}
                            title={`${lvl} thinking budget`}
                          >
                            {lvl === 'medium' ? 'Med' : lvl}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}

                {/* Tools Selector */}
                <div ref={toolsMenuRef} className="flex items-center gap-1">
                  <Tooltip
                    side="bottom"
                    disabled={isToolMenuOpen}
                    content={isToolMenuOpen ? 'Close tools' : 'Tools'}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setIsToolMenuOpen((prev) => !prev);
                      }}
                      className={cn(
                        'rounded-md transition-colors flex items-center justify-center w-7 h-7 border cursor-pointer select-none',
                        isToolMenuOpen || activePromptTool
                          ? 'bg-muted border-border-strong text-foreground'
                          : 'bg-transparent border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/60'
                      )}
                      aria-label="Toggle tools menu"
                      aria-expanded={isToolMenuOpen}
                    >
                      <Wrench className="w-3.5 h-3.5" />
                    </button>
                  </Tooltip>

                  {isToolMenuOpen ? (
                    <div className="flex items-center bg-popover border border-border rounded-md p-0.5 gap-0.5 h-7">
                      <Tooltip side="bottom" content="Diagram Studio">
                        <button
                          type="button"
                          onClick={() => {
                            const next = activePromptTool === 'diagram' ? null : 'diagram';
                            setActivePromptTool(next);
                            if (next) setIsToolMenuOpen(false);
                          }}
                          className={cn(
                            'px-1.5 h-6 rounded transition-colors flex items-center gap-1 text-[11px] font-medium cursor-pointer',
                            activePromptTool === 'diagram'
                              ? 'bg-primary text-primary-foreground'
                              : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
                          )}
                          aria-label="Diagram Studio"
                        >
                          <Network className="w-3 h-3" />
                        </button>
                      </Tooltip>

                      <Tooltip side="bottom" content="Slidev Presentation">
                        <button
                          type="button"
                          onClick={() => {
                            const next =
                              activePromptTool === 'presentation' ? null : 'presentation';
                            setActivePromptTool(next);
                            if (next) setIsToolMenuOpen(false);
                          }}
                          className={cn(
                            'px-1.5 h-6 rounded transition-colors flex items-center gap-1 text-[11px] font-medium cursor-pointer',
                            activePromptTool === 'presentation'
                              ? 'bg-primary text-primary-foreground'
                              : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
                          )}
                          aria-label="Slidev Presentation"
                        >
                          <Presentation className="w-3 h-3" />
                        </button>
                      </Tooltip>
                    </div>
                  ) : activePromptTool ? (
                    <button
                      type="button"
                      onClick={() => setActivePromptTool(null)}
                      title="Click to deactivate tool"
                      aria-label={
                        activePromptTool === 'diagram' ? 'Diagram Studio' : 'Slidev Presentation'
                      }
                      className="flex items-center gap-1 rounded-md px-2 h-7 text-[11px] font-medium bg-muted border border-border-strong text-foreground hover:bg-muted/80 cursor-pointer transition-colors"
                    >
                      {activePromptTool === 'diagram' ? (
                        <Network className="w-3 h-3" />
                      ) : (
                        <Presentation className="w-3 h-3" />
                      )}
                      <span>{activePromptTool === 'diagram' ? 'Diagram' : 'Slides'}</span>
                      <X className="w-3 h-3 text-muted-foreground" />
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Right Action Buttons: Clear (X) + Mic + Send/Stop */}
              <div className="flex items-center gap-1">
                {hasContent && !isLoading && (
                  <Tooltip side="bottom" content="Clear input">
                    <button
                      type="button"
                      onClick={() => {
                        onPromptChange('');
                        basePromptRef.current = '';
                        if (isVoiceActive) {
                          stopVoice();
                        }
                        if (selectedImages.length > 0) {
                          updateImages([]);
                        }
                        adjustHeight(true);
                      }}
                      aria-label="Clear input"
                      className="h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors cursor-pointer select-none"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </Tooltip>
                )}

                <Tooltip
                  side="bottom"
                  content={isVoiceActive ? 'Stop voice recording' : 'Voice input'}
                >
                  <button
                    type="button"
                    onClick={toggleVoice}
                    disabled={isLoading}
                    aria-label={isVoiceActive ? 'Stop voice recording' : 'Voice input'}
                    className={cn(
                      'h-7 w-7 rounded-md flex items-center justify-center transition-colors cursor-pointer select-none',
                      isVoiceActive
                        ? 'bg-destructive text-destructive-foreground'
                        : 'text-muted-foreground hover:text-foreground hover:bg-muted/70 disabled:opacity-40 disabled:cursor-not-allowed'
                    )}
                  >
                    {isVoiceActive ? (
                      <StopCircle className="h-4 w-4" />
                    ) : (
                      <Mic className="h-4 w-4" />
                    )}
                  </button>
                </Tooltip>

                <Tooltip side="bottom" content={isLoading ? 'Stop generation' : 'Send message'}>
                  <button
                    type="button"
                    onClick={() => {
                      if (isLoading) {
                        onStop();
                      } else if (hasContent) {
                        handleSubmit();
                      }
                    }}
                    disabled={isLoading ? false : !canSubmit}
                    aria-label={isLoading ? 'Stop generating' : 'Send message'}
                    className={cn(
                      'h-7 w-7 rounded-md flex items-center justify-center transition-colors select-none',
                      isLoading
                        ? 'bg-destructive/15 text-destructive border border-destructive/40 hover:bg-destructive/25 cursor-pointer'
                        : canSubmit
                          ? 'bg-primary hover:opacity-90 text-primary-foreground cursor-pointer'
                          : 'bg-muted text-muted-foreground/50 cursor-not-allowed'
                    )}
                  >
                    {isLoading ? (
                      <Square className="h-3 w-3 fill-current text-destructive" />
                    ) : (
                      <ArrowUp className="h-4 w-4 stroke-[2.2]" />
                    )}
                  </button>
                </Tooltip>
              </div>
            </div>
          </div>
        </div>

        {/* Full Image Preview Modal */}
        <ImageViewDialog
          imageUrl={selectedImageModal}
          onClose={() => setSelectedImageModal(null)}
        />
      </div>
    );
  }
);

ChatPromptInput.displayName = 'ChatPromptInput';
