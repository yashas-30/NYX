import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SvgDiagramCard } from '../features/diagrams';

const SAMPLE_SVG = `
<svg viewBox="0 0 1000 600" xmlns="http://www.w3.org/2000/svg">
  <rect x="0" y="0" width="1000" height="600" fill="#000000"/>
  <text x="50" y="50" fill="#ffffff" font-size="20">Global Religious Demographics</text>
  <circle cx="300" cy="300" r="150" fill="#e74c3c"/>
</svg>
`;

describe('SvgDiagramCard Component', () => {
  it('renders inline SVG diagram card in normal chat mode', () => {
    const { container } = render(<SvgDiagramCard svgCode={SAMPLE_SVG} />);

    const card = screen.getByTitle('Double-click to expand');
    expect(card).toBeDefined();
    expect(card.className).toContain('cursor-pointer');
    expect(card.querySelector('svg')).toBeDefined();

    // Verify ZERO extra buttons are rendered
    expect(container.querySelectorAll('button')).toHaveLength(0);
  });

  it('expands to full screen on double-click', () => {
    render(<SvgDiagramCard svgCode={SAMPLE_SVG} />);

    const card = screen.getByTitle('Double-click to expand');
    fireEvent.doubleClick(card);

    // Fullscreen overlay should now be mounted in document.body
    const expandedOverlay = screen.getByTitle('Double-click to minimize');
    expect(expandedOverlay).toBeDefined();
    expect(expandedOverlay.className).toContain('fixed');
    expect(expandedOverlay.className).toContain('inset-0');

    // Verify the expanded SVG is fitted to screen with uniform aspect ratio
    const expandedSvg = expandedOverlay.querySelector('svg');
    expect(expandedSvg).toBeDefined();
    expect(expandedSvg?.getAttribute('width')).toBe('100%');
    expect(expandedSvg?.getAttribute('height')).toBe('100%');
    expect(expandedSvg?.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet');

    // Verify ZERO extra buttons are added to the expanded overlay
    expect(document.body.querySelectorAll('button')).toHaveLength(0);
  });

  it('minimizes back to normal size when double-clicked again', () => {
    render(<SvgDiagramCard svgCode={SAMPLE_SVG} />);

    const card = screen.getByTitle('Double-click to expand');
    // First double click -> Expand
    fireEvent.doubleClick(card);
    expect(screen.queryByTitle('Double-click to minimize')).not.toBeNull();

    // Second double click on the expanded view -> Minimize
    const expandedOverlay = screen.getByTitle('Double-click to minimize');
    fireEvent.doubleClick(expandedOverlay);

    // Overlay is now unmounted
    expect(screen.queryByTitle('Double-click to minimize')).toBeNull();
    // Normal card remains
    expect(screen.queryByTitle('Double-click to expand')).not.toBeNull();
  });

  it('minimizes on Escape key press when expanded', () => {
    render(<SvgDiagramCard svgCode={SAMPLE_SVG} />);

    const card = screen.getByTitle('Double-click to expand');
    fireEvent.doubleClick(card);
    expect(screen.queryByTitle('Double-click to minimize')).not.toBeNull();

    // Press Escape
    fireEvent.keyDown(window, { key: 'Escape' });

    // Overlay is closed
    expect(screen.queryByTitle('Double-click to minimize')).toBeNull();
  });

  it('returns null when svgCode is empty', () => {
    const { container } = render(<SvgDiagramCard svgCode="" />);
    expect(container.firstChild).toBeNull();
  });

  it('keeps in-chat SVG static with pointer-events-none and expands on fast consecutive clicks', () => {
    render(<SvgDiagramCard svgCode={SAMPLE_SVG} />);

    const card = screen.getByTitle('Double-click to expand');
    // Inner wrapper has pointer-events-none to prevent in-window panning/dragging
    const innerWrapper = card.firstElementChild as HTMLElement;
    expect(innerWrapper).toBeDefined();
    expect(innerWrapper.className).toContain('pointer-events-none');

    // Simulate two fast clicks within 200ms
    fireEvent.click(card);
    fireEvent.click(card);

    // Should expand to fullscreen
    expect(screen.queryByTitle('Double-click to minimize')).not.toBeNull();

    // Two fast clicks on fullscreen overlay should minimize back
    const expandedOverlay = screen.getByTitle('Double-click to minimize');
    fireEvent.click(expandedOverlay);
    fireEvent.click(expandedOverlay);

    expect(screen.queryByTitle('Double-click to minimize')).toBeNull();
    expect(screen.queryByTitle('Double-click to expand')).not.toBeNull();
  });

  it('does NOT move SVG on cursor hover when expanded without pointer down', () => {
    render(<SvgDiagramCard svgCode={SAMPLE_SVG} />);

    const card = screen.getByTitle('Double-click to expand');
    fireEvent.doubleClick(card);

    const expandedOverlay = screen.getByTitle('Double-click to minimize');
    expect(expandedOverlay).toBeDefined();

    // The inner container holding the expanded SVG
    const svgWrapper = expandedOverlay.lastElementChild as HTMLElement;
    expect(svgWrapper).toBeDefined();

    // Simulate hovering/moving cursor across the screen without pressing mouse button (e.buttons = 0)
    fireEvent.pointerMove(svgWrapper, {
      clientX: 500,
      clientY: 300,
      buttons: 0,
      pointerType: 'mouse',
    });
    fireEvent.pointerMove(svgWrapper, {
      clientX: 800,
      clientY: 600,
      buttons: 0,
      pointerType: 'mouse',
    });

    // Transform style should be undefined/empty because pan.x and pan.y remain 0
    expect(svgWrapper.style.transform).toBe('');
  });

  it('pans SVG only when dragging with left mouse button held down, and stops on pointerup', () => {
    render(<SvgDiagramCard svgCode={SAMPLE_SVG} />);

    const card = screen.getByTitle('Double-click to expand');
    fireEvent.doubleClick(card);

    const expandedOverlay = screen.getByTitle('Double-click to minimize');
    const svgWrapper = expandedOverlay.lastElementChild as HTMLElement;

    // Press down left mouse button at (100, 100)
    fireEvent.pointerDown(svgWrapper, {
      button: 0,
      clientX: 100,
      clientY: 100,
      pointerId: 1,
    });

    // Drag to (160, 180) with buttons: 1
    fireEvent.pointerMove(svgWrapper, {
      clientX: 160,
      clientY: 180,
      buttons: 1,
      pointerType: 'mouse',
      pointerId: 1,
    });

    // Should pan by (+60px, +80px)
    expect(svgWrapper.style.transform).toContain('translate(60px, 80px)');

    // Release mouse button
    fireEvent.pointerUp(svgWrapper, { pointerId: 1 });

    // Subsequent hover without mouse button pressed must NOT change pan
    fireEvent.pointerMove(svgWrapper, {
      clientX: 900,
      clientY: 900,
      buttons: 0,
      pointerType: 'mouse',
    });

    expect(svgWrapper.style.transform).toContain('translate(60px, 80px)');
  });

  it('handles real-browser double-click sequence (click + click + dblclick) without cancellation', () => {
    render(<SvgDiagramCard svgCode={SAMPLE_SVG} />);

    const card = screen.getByTitle('Double-click to expand');

    // Simulate browser dispatch: click, click (which detects fast consecutive click), followed by dblclick
    fireEvent.click(card);
    fireEvent.click(card);
    fireEvent.doubleClick(card);

    // Overlay must be expanded (not cancelled back by dblclick)
    const expandedOverlay = screen.getByTitle('Double-click to minimize');
    expect(expandedOverlay).toBeDefined();

    // Now on the expanded overlay: click + click + dblclick
    fireEvent.click(expandedOverlay);
    fireEvent.click(expandedOverlay);
    fireEvent.doubleClick(expandedOverlay);

    // Overlay must now be minimized
    expect(screen.queryByTitle('Double-click to minimize')).toBeNull();
    expect(screen.queryByTitle('Double-click to expand')).not.toBeNull();
  });

  it('minimizes when clicking the top-right Close badge', () => {
    render(<SvgDiagramCard svgCode={SAMPLE_SVG} />);

    const card = screen.getByTitle('Double-click to expand');
    fireEvent.doubleClick(card);

    const closePill = screen.getByTitle('Close (Esc)');
    expect(closePill).toBeDefined();

    fireEvent.click(closePill);

    expect(screen.queryByTitle('Double-click to minimize')).toBeNull();
    expect(screen.queryByTitle('Double-click to expand')).not.toBeNull();
  });

  it('compiles Mermaid flowchart syntax into editorial SVG diagram', () => {
    const MERMAID_CODE = `
graph TD
  A[Client Request] --> B[API Gateway]
  B --> C[Auth Service]
  B --> D[Database]
`;
    render(<SvgDiagramCard svgCode={MERMAID_CODE} title="System Architecture" />);

    const card = screen.getByTitle('Double-click to expand');
    expect(card).toBeDefined();

    // The rendered SVG inside should contain the compiled nodes
    expect(card.innerHTML).toContain('Client Request');
    expect(card.innerHTML).toContain('API Gateway');
    expect(card.querySelector('svg')).not.toBeNull();
  });

  it('strips markdown code blocks like ```diagram-design or ```svg cleanly', () => {
    const FENCED_CODE = `\`\`\`diagram-design
<svg viewBox="0 0 400 200" xmlns="http://www.w3.org/2000/svg">
  <rect x="0" y="0" width="400" height="200" fill="#121214"/>
  <text x="20" y="30" fill="#fff">Pipeline Overview</text>
</svg>
\`\`\``;

    render(<SvgDiagramCard svgCode={FENCED_CODE} />);

    const card = screen.getByTitle('Double-click to expand');
    expect(card).toBeDefined();
    expect(card.innerHTML).toContain('Pipeline Overview');
  });

  it('displays grounded sources badge and title badge in fullscreen mode', () => {
    render(
      <SvgDiagramCard
        svgCode={SAMPLE_SVG}
        title="Custom Religious Chart"
        sources={['https://en.wikipedia.org/wiki/Religion', 'https://pewresearch.org']}
      />
    );

    const card = screen.getByTitle('Double-click to expand');
    fireEvent.doubleClick(card);

    expect(screen.getByText('Custom Religious Chart')).toBeDefined();
    expect(screen.getByText('SVG · 4px Grid')).toBeDefined();
    expect(screen.getByText('⚡ Grounded (2 sources)')).toBeDefined();
  });

  it('renders interactive DiagramCanvasToolbar with zoom in/out/reset in fullscreen mode', () => {
    render(<SvgDiagramCard svgCode={SAMPLE_SVG} />);

    const card = screen.getByTitle('Double-click to expand');
    fireEvent.doubleClick(card);

    // Toolbar controls should exist as accessible role="button" elements
    const zoomInBtn = screen.getByRole('button', { name: 'Zoom In' });
    const zoomOutBtn = screen.getByRole('button', { name: 'Zoom Out' });
    const resetBtn = screen.getByRole('button', { name: /Reset Zoom/i });

    expect(zoomInBtn).toBeDefined();
    expect(zoomOutBtn).toBeDefined();
    expect(resetBtn).toBeDefined();

    // Zoom in increases scale
    fireEvent.click(zoomInBtn);
    const expandedOverlay = screen.getByTitle('Double-click to minimize');
    const svgWrapper = expandedOverlay.lastElementChild as HTMLElement;
    expect(svgWrapper.style.transform).toContain('scale(1.25)');

    // Reset zoom returns to scale(1)
    fireEvent.click(resetBtn);
    expect(svgWrapper.style.transform).toBe('');
  });
});

