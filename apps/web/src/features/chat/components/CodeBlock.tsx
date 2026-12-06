import React, { useState, useCallback, useMemo } from 'react';
import {
  Download,
  Check,
  ExternalLink,
  Sparkles,
  Columns,
  Pencil,
  X,
  Send,
  Presentation,
  Play,
  Loader2,
  Terminal,
  RotateCcw,
} from 'lucide-react';
import { CopyIcon as Copy } from '@animateicons/react/lucide';
import { ThinkingOrb } from 'thinking-orbs';
import { toast } from '@src/shared/components/ui/sonner';
import { SvgDiagramCard } from '@src/features/diagrams';
import { SlidevPresentationModal, parseSlidevMarkdown } from '@src/tools';
import {
  executePythonCode,
  resetPythonKernel,
  PyExecutionResult,
} from '@src/workers/usePyodideRunner';

export interface CodeBlockProps {
  code: string;
  language: string;
  filename?: string;
  isStreaming?: boolean;
  isEditable?: boolean;
  onCodeChange?: (newCode: string) => void;
  onAskAiEdit?: (instruction: string) => void;
  onOpenCodePanel?: (item: {
    code: string;
    language: string;
    filename?: string;
    title?: string;
    isStreaming?: boolean;
    initialTab?: 'code' | 'preview';
  }) => void;
  onVisualClick?: (visual: { type: 'slidev' | 'diagram'; title: string; content: string }) => void;
  onArtifactClick?: (artifact: {
    id: string;
    type: string;
    title: string;
    content: string;
    language?: string;
  }) => void;
}

export { fitSvgToResponseWidth } from '@src/features/diagrams';

/**
 * Compact CodeBlock pill — shows only the header bar in chat.
 * Full code view + live preview open in the right-side CodeBlockPanel.
 */
export function CodeBlock({
  code,
  language,
  filename,
  isStreaming = false,
  isEditable = true,
  onCodeChange,
  onAskAiEdit,
  onOpenCodePanel,
  onVisualClick,
  onArtifactClick,
}: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const [showAiPrompt, setShowAiPrompt] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [isPresentationOpen, setIsPresentationOpen] = useState(false);
  const [pyResult, setPyResult] = useState<PyExecutionResult | null>(null);
  const [isPyRunning, setIsPyRunning] = useState(false);
  const [showPyOutput, setShowPyOutput] = useState(false);

  const cleanLang = (language || '').toLowerCase().trim();
  const isPython = cleanLang === 'python' || cleanLang === 'py';

  const handleRunPython = useCallback(async () => {
    if (isPyRunning || isStreaming) return;
    setIsPyRunning(true);
    setShowPyOutput(true);
    try {
      const res = await executePythonCode(code);
      setPyResult(res);
      if (res.error) {
        toast.error('Python execution encountered an error');
      } else {
        toast.success('Python executed successfully');
      }
    } catch (err: any) {
      setPyResult({
        stdout: '',
        stderr: '',
        figureBase64: null,
        error: err?.message || String(err),
      });
      toast.error('Python execution failed');
    } finally {
      setIsPyRunning(false);
    }
  }, [code, isPyRunning, isStreaming]);
  const isSvg =
    cleanLang === 'svg' ||
    (cleanLang === 'xml' && /^\s*<svg\b/i.test(code.trim())) ||
    (/^\s*<svg\b/i.test(code.trim()) && (isStreaming || /<\/svg>\s*$/i.test(code.trim())));
  const isDiagram =
    cleanLang === 'diagram-design' ||
    cleanLang === 'diagram_design' ||
    cleanLang === 'diagram' ||
    isSvg ||
    ((cleanLang === 'html' || cleanLang === 'xml') &&
      (/<svg\b/i.test(code) || /class="[^"]*diagram/i.test(code) || /viewBox=/i.test(code)));

  const isSlidev =
    cleanLang === 'slidev' ||
    ((cleanLang === 'markdown' || cleanLang === 'md') && code.includes('layout:'));

  const parsedDeck = useMemo(() => {
    if (!isSlidev) return null;
    return parseSlidevMarkdown(code);
  }, [isSlidev, code]);

  const handleOpenVisualWindow = useCallback(() => {
    setIsPresentationOpen(true);
    if (onVisualClick) {
      onVisualClick({
        type: 'slidev',
        title: filename || 'Presentation Deck',
        content: code,
      });
    }
  }, [onVisualClick, filename, code]);

  const lineCount = code.split('\n').length;
  const charCount = code.length;

  const copyToClipboard = useCallback(() => {
    navigator.clipboard.writeText(code).then(() => {
      setCopied(true);
      toast.success('Code copied to clipboard');
      setTimeout(() => setCopied(false), 2000);
    });
  }, [code]);

  const downloadFile = useCallback(() => {
    const extMap: Record<string, string> = {
      javascript: 'js',
      js: 'js',
      typescript: 'ts',
      ts: 'ts',
      jsx: 'jsx',
      tsx: 'tsx',
      python: 'py',
      py: 'py',
      rust: 'rs',
      go: 'go',
      html: 'html',
      css: 'css',
      json: 'json',
      sql: 'sql',
      bash: 'sh',
      shell: 'sh',
    };
    const ext = extMap[cleanLang] || cleanLang || 'txt';
    const name = filename || `nyx-export-${Date.now()}.${ext}`;
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Downloaded ${name}`);
  }, [code, cleanLang, filename]);

  const handleOpenInSidePanel = useCallback(() => {
    const item = {
      code,
      language: cleanLang,
      filename,
      title: filename || 'Code Block',
      isStreaming,
    };
    if (onOpenCodePanel) {
      onOpenCodePanel(item);
    } else if (onArtifactClick) {
      onArtifactClick({
        id: `code-${Date.now()}`,
        type: 'code',
        title: item.title!,
        content: code,
        language: cleanLang,
      });
    }
  }, [code, cleanLang, filename, isStreaming, onOpenCodePanel, onArtifactClick]);

  const handleSendAiPrompt = useCallback(() => {
    if (!aiPrompt.trim() || !onAskAiEdit) return;
    onAskAiEdit(
      `[MODIFY CODE SNIPPET]:\n\`\`\`${cleanLang || 'code'}\n${code}\n\`\`\`\n\n[USER REQUEST]:\n${aiPrompt.trim()}`
    );
    setShowAiPrompt(false);
    setAiPrompt('');
    toast.success('Edit instruction sent to AI');
  }, [aiPrompt, onAskAiEdit, cleanLang, code]);

  // If this code block is an editorial diagram / SVG, render ONLY the final visual
  // directly in the full chat message space with double-click expand/minimize.
  if (isDiagram) {
    if (!code.trim() && !isStreaming) return null;
    return <SvgDiagramCard svgCode={code} isStreaming={isStreaming} title={filename} />;
  }

  return (
    <div className="rounded-lg overflow-hidden border border-border bg-card my-2 transition-colors duration-200">
      {/* Compact header — the only thing rendered in chat */}
      <div className="flex items-center justify-between px-3 py-2 gap-2 select-none">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-[10px] font-bold tracking-wider uppercase px-1.5 py-0.5 rounded bg-muted border border-border text-muted-foreground shrink-0">
            {cleanLang || 'CODE'}
          </span>
          {filename && (
            <span className="font-mono text-foreground text-[11px] truncate tracking-tight">
              {filename}
            </span>
          )}
          <span className="text-[10px] font-mono text-muted-foreground/60 shrink-0">
            {isStreaming ? 'Streaming…' : `${lineCount}L · ${charCount}c`}
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {/* Copy */}
          <button
            onClick={copyToClipboard}
            title="Copy Code"
            className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
          </button>

          {/* Download */}
          <button
            onClick={downloadFile}
            title="Download File"
            className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
          </button>

          {/* Ask AI */}
          {isEditable && !isStreaming && onAskAiEdit && (
            <button
              onClick={() => setShowAiPrompt((p) => !p)}
              title="Ask AI to Edit"
              className={`p-1 rounded transition-colors cursor-pointer ${showAiPrompt ? 'bg-primary/15 text-primary' : 'hover:bg-muted text-muted-foreground hover:text-foreground'}`}
            >
              <Sparkles className="w-4 h-4" />
            </button>
          )}

          {/* Run Python (Pyodide WASM) */}
          {isPython && !isStreaming && (
            <button
              onClick={handleRunPython}
              disabled={isPyRunning}
              title={isPyRunning ? 'Executing Python…' : 'Run Python in Sandboxed WASM'}
              className="flex items-center gap-1 px-1.5 py-1 rounded bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 transition-colors text-[10px] font-mono cursor-pointer disabled:opacity-50"
            >
              {isPyRunning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" />
              )}
              <span>{isPyRunning ? 'Running' : 'Run'}</span>
            </button>
          )}

          {/* Open in Side Code Panel (code + live preview) */}
          <button
            onClick={handleOpenInSidePanel}
            title="Open in Code Panel"
            className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <Columns className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Pyodide Sandboxed Python Output Drawer */}
      {isPython && showPyOutput && pyResult && (
        <div className="border-t border-border bg-background p-3 text-xs font-mono select-text">
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-border">
            <div className="flex items-center gap-1.5 text-muted-foreground text-[11px]">
              <Terminal className="w-3.5 h-3.5 text-emerald-400" />
              <span>Python output (WASM)</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={async () => {
                  await resetPythonKernel();
                  toast.success('Python kernel reset');
                }}
                className="text-zinc-500 hover:text-zinc-300 p-0.5 rounded cursor-pointer flex items-center gap-1 text-[10px] transition-colors"
                title="Reset REPL Kernel"
              >
                <RotateCcw className="w-3 h-3 text-zinc-400" />
                <span>Reset Kernel</span>
              </button>
              <button
                onClick={() => setShowPyOutput(false)}
                className="text-zinc-500 hover:text-zinc-300 p-0.5 rounded cursor-pointer transition-colors"
                title="Close output"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {pyResult.error && (
            <div className="mb-2">
              <div className="text-red-400 bg-red-950/20 border border-red-500/20 rounded p-2 whitespace-pre-wrap">
                {pyResult.error}
              </div>
              {onAskAiEdit && (
                <button
                  onClick={() => {
                    onAskAiEdit(
                      `Please fix the following runtime execution error in this Python script:\n\nError traceback:\n${pyResult.error}\n\nFailing code block:\n\`\`\`python\n${code}\n\`\`\`\n\nProvide the complete fixed code block.`
                    );
                    setShowPyOutput(false);
                    toast.success('Dispatched repair prompt to model');
                  }}
                  className="mt-1.5 flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-destructive/10 hover:bg-destructive/20 border border-destructive/30 text-destructive text-xs font-medium cursor-pointer transition-colors"
                >
                  <span>Auto-fix with model</span>
                </button>
              )}
            </div>
          )}

          {pyResult.stdout && (
            <div className="text-emerald-300 bg-emerald-950/20 border border-emerald-500/20 rounded p-2 mb-2 whitespace-pre-wrap">
              {pyResult.stdout}
            </div>
          )}

          {pyResult.stderr && (
            <div className="text-amber-300 bg-amber-950/20 border border-amber-500/20 rounded p-2 mb-2 whitespace-pre-wrap">
              {pyResult.stderr}
            </div>
          )}

          {pyResult.dataframe && (
            <div className="mt-2 rounded-lg overflow-hidden border border-white/10 bg-[#09090b] p-2.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400 border-b border-white/5 pb-1.5">
                <span className="flex items-center gap-1.5 font-medium text-zinc-200">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                  DataFrame: <strong className="text-white">{pyResult.dataframe.name}</strong>
                </span>
                <span className="text-[10px] text-zinc-500">
                  {pyResult.dataframe.totalRows} rows × {pyResult.dataframe.totalCols} cols
                </span>
              </div>
              <div className="overflow-x-auto max-h-[260px] scrollbar-thin scrollbar-thumb-white/10">
                <table className="w-full text-left border-collapse text-[11px] font-mono">
                  <thead>
                    <tr className="border-b border-white/10 bg-white/[0.02]">
                      <th className="py-1 px-2 text-zinc-500 font-semibold w-10">#</th>
                      {pyResult.dataframe.columns.map((col, idx) => (
                        <th
                          key={idx}
                          className="py-1 px-2 text-zinc-300 font-medium whitespace-nowrap"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {pyResult.dataframe.rows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className="border-b border-white/5 hover:bg-white/[0.02] transition-colors"
                      >
                        <td className="py-1 px-2 text-zinc-600">{rIdx + 1}</td>
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="py-1 px-2 text-zinc-300 whitespace-nowrap">
                            {cell ?? <span className="text-zinc-600 italic">null</span>}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {pyResult.figureBase64 && (
            <div className="mt-2 rounded-lg overflow-hidden border border-white/10 bg-black p-2 flex flex-col items-center">
              <span className="text-[10px] text-zinc-500 pb-1 self-start font-mono">
                Rendered Matplotlib Plot:
              </span>
              <img
                src={`data:image/png;base64,${pyResult.figureBase64}`}
                alt="Matplotlib Plot"
                className="max-h-[360px] object-contain rounded"
              />
            </div>
          )}

          {pyResult.outputFiles && pyResult.outputFiles.length > 0 && (
            <div className="mt-2 flex flex-col gap-1 border-t border-white/5 pt-2">
              <span className="text-[10px] text-zinc-500 font-mono">
                Generated Workspace Files:
              </span>
              <div className="flex flex-wrap gap-2">
                {pyResult.outputFiles.map((f, i) => (
                  <a
                    key={i}
                    href={`data:application/octet-stream;base64,${f.base64}`}
                    download={f.name}
                    className="flex items-center gap-1.5 px-2 py-1 bg-white/5 hover:bg-white/10 border border-white/10 rounded text-xs text-zinc-200 transition-colors cursor-pointer"
                  >
                    <Download className="w-3 h-3 text-emerald-400" />
                    <span>{f.name}</span>
                    <span className="text-[10px] text-zinc-500 font-mono">
                      ({Math.round(f.size / 1024)} KB)
                    </span>
                  </a>
                ))}
              </div>
            </div>
          )}

          {!pyResult.stdout &&
            !pyResult.stderr &&
            !pyResult.error &&
            !pyResult.figureBase64 &&
            !pyResult.dataframe &&
            (!pyResult.outputFiles || pyResult.outputFiles.length === 0) && (
              <div className="text-zinc-500 italic text-[11px]">
                Process executed successfully with no output returned.
              </div>
            )}
        </div>
      )}

      {/* Inline Ask-AI prompt — only shown if triggered, still no code body */}
      {showAiPrompt && onAskAiEdit && (
        <div className="px-3 py-2 bg-card border-t border-border flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
          <input
            type="text"
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSendAiPrompt();
              if (e.key === 'Escape') setShowAiPrompt(false);
            }}
            placeholder="Describe your edit request…"
            className="flex-1 bg-muted/50 border border-border rounded px-2.5 py-1 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary/50"
            autoFocus
          />
          <button
            onClick={handleSendAiPrompt}
            disabled={!aiPrompt.trim()}
            className="px-2.5 py-1 rounded bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 disabled:opacity-40 transition-colors flex items-center gap-1 cursor-pointer"
          >
            <Send className="w-3 h-3" />
            <span>Send</span>
          </button>
          <button
            onClick={() => setShowAiPrompt(false)}
            className="p-1 text-muted-foreground hover:text-foreground rounded transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Interactive Deck Banner for Slidev Presentations */}
      {isSlidev && !showAiPrompt && (
        <div
          onClick={isStreaming ? undefined : handleOpenVisualWindow}
          className={`relative border-t border-border bg-card p-3.5 flex items-center justify-between transition-colors ${
            isStreaming ? 'cursor-default' : 'cursor-pointer group/preview hover:bg-muted/50'
          }`}
          title={isStreaming ? 'Compiling presentation deck…' : 'Click to launch presentation deck'}
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-muted border border-border flex items-center justify-center text-foreground transition-colors">
              {isStreaming ? (
                <ThinkingOrb state="composing" size={20} theme="dark" className="scale-110" />
              ) : (
                <Presentation className="w-5 h-5" />
              )}
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-medium text-foreground transition-colors">
                {filename ||
                  (isStreaming
                    ? 'Compiling Slidev Presentation Deck…'
                    : 'Interactive Slidev Presentation Deck')}
              </span>
              <span className="text-[10px] text-muted-foreground font-mono">
                {isStreaming
                  ? 'Synthesizing slides and layout directives…'
                  : 'Click to launch full-screen interactive presentation deck'}
              </span>
            </div>
          </div>
          {!isStreaming && (
            <div className="flex items-center gap-2 pr-1">
              <div className="flex items-center gap-1 text-xs font-medium text-[#f08a59] group-hover/preview:text-white transition-colors">
                <span>Launch Deck</span>
                <span>→</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Full-screen Presentation Modal */}
      {isSlidev && isPresentationOpen && parsedDeck && (
        <SlidevPresentationModal
          deck={parsedDeck}
          isOpen={isPresentationOpen}
          onClose={() => setIsPresentationOpen(false)}
        />
      )}
    </div>
  );
}
