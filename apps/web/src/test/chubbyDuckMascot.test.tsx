import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import React from 'react';
import { ChubbyDuckMascot } from '../components/mascot/ChubbyDuckMascot';

describe('ChubbyDuckMascot Component', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Mock getBoundingClientRect
    Element.prototype.getBoundingClientRect = vi.fn(() => ({
      width: 60,
      height: 60,
      top: 100,
      left: 100,
      bottom: 160,
      right: 160,
      x: 100,
      y: 100,
      toJSON: () => {},
    }));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders with accessible label and custom title', () => {
    render(
      <ChubbyDuckMascot
        size={60}
        label="Chubby Yellow Duck Mascot"
        title="NYX Assistant (Hover to track, click to boop)"
      />
    );

    const button = screen.getByLabelText('Chubby Yellow Duck Mascot');
    expect(button).toBeInTheDocument();
    expect(button).toHaveAttribute('title', 'NYX Assistant (Hover to track, click to boop)');
    expect(button).toHaveAttribute('data-direction', 'center');
    expect(button).toHaveAttribute('data-reaction', 'none');
  });

  it('updates head direction to right when pointer moves to the right', () => {
    render(<ChubbyDuckMascot size={60} deadZone={20} />);
    const button = screen.getByRole('button');

    // Center of element is (130, 130). Moving pointer far to the right: (400, 130)
    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          clientX: 400,
          clientY: 130,
        })
      );
    });

    expect(button).toHaveAttribute('data-direction', 'right');
  });

  it('updates head direction to left when pointer moves to the left', () => {
    render(<ChubbyDuckMascot size={60} deadZone={20} />);
    const button = screen.getByRole('button');

    // Moving pointer far to the left: (0, 130)
    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          clientX: 0,
          clientY: 130,
        })
      );
    });

    expect(button).toHaveAttribute('data-direction', 'left');
  });

  it('resets to center when pointer is within dead zone', () => {
    render(<ChubbyDuckMascot size={60} deadZone={50} />);
    const button = screen.getByRole('button');

    // First move away
    act(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 400, clientY: 130 }));
    });
    expect(button).toHaveAttribute('data-direction', 'right');

    // Then move right into the center of the element (130, 130)
    act(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 130, clientY: 130 }));
    });
    expect(button).toHaveAttribute('data-direction', 'center');
  });

  it('triggers boop reaction cycle on click', () => {
    const onClick = vi.fn();
    render(<ChubbyDuckMascot size={60} onClick={onClick} />);
    const button = screen.getByRole('button');

    // Click to boop
    act(() => {
      fireEvent.click(button);
    });

    expect(onClick).toHaveBeenCalled();
    // Immediately enters blink reaction
    expect(button).toHaveAttribute('data-reaction', 'blink');

    // Advance time past BOOP_PAYOFF (120ms) -> should show first payoff ('heart')
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(button).toHaveAttribute('data-reaction', 'heart');

    // Advance past BOOP_END (600ms) -> clears back to none
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(button).toHaveAttribute('data-reaction', 'none');
  });

  it('triggers dizzy reaction on rapid consecutive boops', () => {
    render(<ChubbyDuckMascot size={60} />);
    const button = screen.getByRole('button');

    // 4 rapid clicks within DIZZY_WINDOW
    for (let i = 0; i < 4; i++) {
      act(() => {
        fireEvent.click(button);
      });
    }

    expect(button).toHaveAttribute('data-reaction', 'dizzy');

    // After DIZZY_END (1100ms), returns to none
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(button).toHaveAttribute('data-reaction', 'none');
  });
});
