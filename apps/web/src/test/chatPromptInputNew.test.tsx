import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { ChatPromptInput } from '../features/chat/components/ChatPromptInput';
import { useAppStore } from '../stores/useAppStore';

describe('New ChatPromptInput Capsule Component', () => {
  const defaultProps = {
    prompt: '',
    onPromptChange: vi.fn(),
    onSubmit: vi.fn(),
    isLoading: false,
    onStop: vi.fn(),
    currentModelId: 'gemini-2.5-flash',
    currentModel: {
      id: 'gemini-2.5-flash',
      name: 'Gemini 2.5 Flash',
      provider: 'gemini',
      capabilities: { vision: true, reasoning: true, audio: true },
    } as any,
    onModelSelect: vi.fn(),
    onClearHistory: vi.fn(),
    onModelSettingsChange: vi.fn(),
    modelSettings: {},
    suggestedPrompts: [],
    getCustomModelIcon: vi.fn(),
    onAttachFiles: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({
      reasoningEnabled: false,
      webSearchEnabled: false,
      activePromptTool: null,
    });
  });

  it('renders the dark capsule with textarea and action buttons', () => {
    render(<ChatPromptInput {...defaultProps} />);

    const textarea = screen.getByPlaceholderText('Type your message here...');
    expect(textarea).toBeInTheDocument();

    // The right button renders Mic icon when prompt is empty
    const actionBtn = screen.getByLabelText('Voice input');
    expect(actionBtn).toBeInTheDocument();

    // Toggle buttons
    expect(screen.getByLabelText('Upload files')).toBeInTheDocument();
    expect(screen.getByLabelText('Toggle web search')).toBeInTheDocument();
    expect(screen.getByLabelText('Toggle reasoning')).toBeInTheDocument();
    expect(screen.getByLabelText('Toggle tools menu')).toBeInTheDocument();
  });

  it('switches action button to Send (ArrowUp) when user types prompt', () => {
    render(<ChatPromptInput {...defaultProps} prompt="Explain quantum computing" />);

    const sendBtn = screen.getByLabelText('Send message');
    expect(sendBtn).toBeInTheDocument();
  });

  it('calls onSubmit when clicking send button or pressing Enter', () => {
    render(<ChatPromptInput {...defaultProps} prompt="Hello NYX" />);

    const sendBtn = screen.getByLabelText('Send message');
    fireEvent.click(sendBtn);

    expect(defaultProps.onSubmit).toHaveBeenCalledWith('Hello NYX', []);
  });

  it('renders Stop button and calls onStop when isLoading is true', () => {
    render(<ChatPromptInput {...defaultProps} isLoading={true} prompt="Generating..." />);

    const stopBtn = screen.getByLabelText('Stop generating');
    expect(stopBtn).toBeInTheDocument();

    fireEvent.click(stopBtn);
    expect(defaultProps.onStop).toHaveBeenCalled();
  });

  it('opens tools menu and allows selecting diagram tool', () => {
    render(<ChatPromptInput {...defaultProps} />);

    const toolsBtn = screen.getByLabelText('Toggle tools menu');
    fireEvent.click(toolsBtn);

    // Shows Diagram Studio and Slidev Presentation sub-icon buttons
    const diagramBtn = screen.getByLabelText('Diagram Studio');
    const presentationBtn = screen.getByLabelText('Slidev Presentation');
    expect(diagramBtn).toBeInTheDocument();
    expect(presentationBtn).toBeInTheDocument();

    // Clicking Diagram Studio activates it and updates placeholder
    fireEvent.click(diagramBtn);
    expect(screen.getByPlaceholderText('Describe the diagram or flowchart to design...')).toBeInTheDocument();
  });

  it('renders pending image previews with click-to-view and remove buttons', () => {
    const onRemoveImage = vi.fn();
    const pendingImages = [
      {
        name: 'test-screenshot.png',
        mimeType: 'image/png',
        data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      },
    ];

    render(
      <ChatPromptInput
        {...defaultProps}
        pendingImages={pendingImages}
        onRemoveImage={onRemoveImage}
      />
    );

    expect(screen.getByTitle('Click to expand preview')).toBeInTheDocument();
    const removeBtn = screen.getByTitle('Remove image');
    fireEvent.click(removeBtn);

    expect(onRemoveImage).toHaveBeenCalledWith(0);
  });

  it('renders pending document and code files with remove button', () => {
    const onRemoveFile = vi.fn();
    const pendingFiles = [
      {
        id: 'file-1',
        name: 'main.rs',
        size: 2048,
        type: 'code' as const,
        mimeType: 'text/x-rust',
      },
      {
        id: 'file-2',
        name: 'document.pdf',
        size: 1048576,
        type: 'document' as const,
        mimeType: 'application/pdf',
      },
    ];

    render(
      <ChatPromptInput
        {...defaultProps}
        pendingFiles={pendingFiles}
        onRemoveFile={onRemoveFile}
      />
    );

    expect(screen.getByText('main.rs')).toBeInTheDocument();
    expect(screen.getByText('document.pdf')).toBeInTheDocument();

    const removeBtn = screen.getByTitle('Remove main.rs');
    fireEvent.click(removeBtn);
    expect(onRemoveFile).toHaveBeenCalledWith('file-1');
  });

  it('triggers native file input directly on clicking paperclip without showing any popover box', () => {
    const { container } = render(<ChatPromptInput {...defaultProps} />);

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeInTheDocument();
    const clickSpy = vi.spyOn(fileInput, 'click');

    const paperclipBtn = screen.getByLabelText('Upload files');
    fireEvent.click(paperclipBtn);

    expect(clickSpy).toHaveBeenCalledTimes(1);
    // Ensure no popup attach menu box is rendered
    expect(screen.queryByText('ATTACH TO PROMPT')).not.toBeInTheDocument();
  });

  it('filters file types based on active model capabilities (vision vs text-only)', () => {
    // Model with vision
    const { container, rerender } = render(<ChatPromptInput {...defaultProps} />);
    let fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput.accept).toContain('image/*');
    expect(fileInput.accept).toContain('.pdf');
    expect(fileInput.accept).toContain('.ts');

    // Model without vision
    const textOnlyModel = {
      id: 'llama-3-8b',
      name: 'Llama 3 8B',
      provider: 'ollama',
      capabilities: { vision: false, reasoning: false, audio: false },
    } as any;

    rerender(<ChatPromptInput {...defaultProps} currentModel={textOnlyModel} currentModelId="llama-3-8b" />);
    fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput.accept).not.toContain('image/*');
    expect(fileInput.accept).toContain('.pdf');
    expect(fileInput.accept).toContain('.ts');
  });

  it('does not render a horizontal border-t divider line above action buttons', () => {
    const { container } = render(<ChatPromptInput {...defaultProps} />);
    const borderLine = container.querySelector('.border-t.border-white\\/5');
    expect(borderLine).toBeNull();
  });

  it('applies minimalist elevated surface styling to prompt capsule with clean transparent dock', () => {
    const { container } = render(<ChatPromptInput {...defaultProps} />);

    // Outer dock should be clean and transparent without any opaque plane box
    const outerDock = container.firstChild as HTMLElement;
    expect(outerDock.className).toContain('bg-transparent');

    // Prompt capsule should use elevated DESIGN.md surface tokens and hairline border
    const capsule = container.querySelector('.nyx-prompt-capsule') as HTMLElement;
    expect(capsule).toBeInTheDocument();
    expect(capsule.className).toContain('bg-card');
    expect(capsule.className).toContain('border-border');
    expect(capsule.className).toContain('rounded-xl');
  });

  it('toggles thinking button immediately on and off without requiring page reload', () => {
    render(<ChatPromptInput {...defaultProps} />);

    const thinkBtn = screen.getByLabelText('Toggle reasoning');
    expect(thinkBtn).toBeInTheDocument();

    // Initial state: reasoning is off
    expect(useAppStore.getState().reasoningEnabled).toBe(false);
    expect(thinkBtn.className).toContain('border-transparent');
    expect(thinkBtn).toHaveAttribute('aria-pressed', 'false');

    // First click: turn ON
    fireEvent.click(thinkBtn);
    expect(useAppStore.getState().reasoningEnabled).toBe(true);
    expect(thinkBtn.className).toContain('border-border-strong');
    expect(thinkBtn).toHaveAttribute('aria-pressed', 'true');

    // Second click: immediately turn OFF without refresh
    fireEvent.click(thinkBtn);
    expect(useAppStore.getState().reasoningEnabled).toBe(false);
    expect(thinkBtn.className).toContain('border-transparent');
    expect(thinkBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('toggles web search button immediately on and off', () => {
    render(<ChatPromptInput {...defaultProps} />);

    const searchBtn = screen.getByLabelText('Toggle web search');
    expect(searchBtn).toBeInTheDocument();

    // Initial state: search is off
    expect(useAppStore.getState().webSearchEnabled).toBe(false);
    expect(searchBtn.className).toContain('border-transparent');
    expect(searchBtn).toHaveAttribute('aria-pressed', 'false');

    // First click: turn ON
    fireEvent.click(searchBtn);
    expect(useAppStore.getState().webSearchEnabled).toBe(true);
    expect(searchBtn.className).toContain('border-border-strong');
    expect(searchBtn).toHaveAttribute('aria-pressed', 'true');

    // Second click: turn OFF
    fireEvent.click(searchBtn);
    expect(useAppStore.getState().webSearchEnabled).toBe(false);
    expect(searchBtn.className).toContain('border-transparent');
    expect(searchBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('displays template suggestions dropdown when prompt starts with / and allows selection', () => {
    const onPromptChange = vi.fn();
    render(<ChatPromptInput {...defaultProps} prompt="/" onPromptChange={onPromptChange} />);

    // Prompt Templates dropdown should be visible
    expect(screen.getByText('Prompt Templates')).toBeInTheDocument();
    expect(screen.getByText('Code Generation')).toBeInTheDocument();
    expect(screen.getByText('Explain Concept')).toBeInTheDocument();

    // Clicking a template should call onPromptChange with template content
    fireEvent.click(screen.getByText('Code Generation'));
    expect(onPromptChange).toHaveBeenCalledWith('Write clean, well-tested code for: ');
  });

  it('restores prompt when onSubmit throws an error (anti-data-loss rollback)', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onPromptChange = vi.fn();
    const failingSubmit = vi.fn().mockRejectedValue(new Error('Network offline'));

    render(
      <ChatPromptInput
        {...defaultProps}
        prompt="Important user query"
        onPromptChange={onPromptChange}
        onSubmit={failingSubmit}
      />
    );

    const sendBtn = screen.getByLabelText('Send message');
    await fireEvent.click(sendBtn);

    expect(failingSubmit).toHaveBeenCalledWith('Important user query', []);
    // Wait for the async rejection rollback
    await vi.waitFor(() => {
      expect(onPromptChange).toHaveBeenCalledWith('Important user query');
    });
    errorSpy.mockRestore();
  });

  it('ignores Enter key submission during IME composition', () => {
    const onSubmit = vi.fn();
    render(
      <ChatPromptInput
        {...defaultProps}
        prompt="日本語入力"
        onSubmit={onSubmit}
      />
    );

    const textarea = screen.getByPlaceholderText('Type your message here...');
    // Simulate IME composition Enter (keyCode 229 or isComposing: true)
    fireEvent.keyDown(textarea, {
      key: 'Enter',
      keyCode: 229,
      nativeEvent: { isComposing: true },
    });

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('closes template dropdown on Escape key', () => {
    render(<ChatPromptInput {...defaultProps} prompt="/" />);

    expect(screen.getByText('Prompt Templates')).toBeInTheDocument();
    const textarea = screen.getByPlaceholderText('Type your message here...');

    fireEvent.keyDown(textarea, { key: 'Escape' });
    expect(screen.queryByText('Prompt Templates')).not.toBeInTheDocument();
  });

  it('renders dedicated Clear button when prompt has text and clears on click', () => {
    const onPromptChange = vi.fn();
    render(
      <ChatPromptInput
        {...defaultProps}
        prompt="Text to clear"
        onPromptChange={onPromptChange}
      />
    );

    const clearBtn = screen.getByLabelText('Clear input');
    expect(clearBtn).toBeInTheDocument();

    fireEvent.click(clearBtn);
    expect(onPromptChange).toHaveBeenCalledWith('');
  });
});

