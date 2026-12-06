---
version: 1.0
name: Premium-Minimalist-Dark-Gray
description: A high-contrast, premium dark-gray minimalist design system. The aesthetic anchors on an elegant slate dark-gray (#18181b) canvas with elevated dark-gray (#222226) card surfaces, crisp light-zinc typography (#f4f4f5), and subtle translucent hairline borders (rgba(255, 255, 255, 0.10)).

colors:
  primary: '#ffffff'
  primary-active: '#f4f4f5'
  primary-disabled: '#52525b'
  ink: '#f4f4f5'
  body: '#f4f4f5'
  body-strong: '#ffffff'
  muted: '#a1a1aa'
  muted-soft: '#71717a'
  hairline: 'rgba(255, 255, 255, 0.10)'
  hairline-strong: 'rgba(255, 255, 255, 0.18)'
  canvas: '#18181b'
  surface-card: '#222226'
  surface-elevated: '#26262b'
  on-primary: '#18181b'
  on-dark: '#ffffff'
  on-dark-soft: '#a1a1aa'
  accent-warm: '#3f3f46'
  success: '#10b981'
  warning: '#f59e0b'
  error: '#ef4444'

typography:
  display-xl:
    fontFamily: 'Inter, Geist Sans, sans-serif'
    fontSize: 64px
    fontWeight: 600
    lineHeight: 1.05
    letterSpacing: -1.5px
  display-lg:
    fontFamily: 'Inter, Geist Sans, sans-serif'
    fontSize: 48px
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: -1px
  display-md:
    fontFamily: 'Inter, Geist Sans, sans-serif'
    fontSize: 36px
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: -0.5px
  display-sm:
    fontFamily: 'Inter, Geist Sans, sans-serif'
    fontSize: 28px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: -0.3px
  title-lg:
    fontFamily: 'Inter, Geist Sans, sans-serif'
    fontSize: 22px
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: -0.02em
  title-md:
    fontFamily: 'Inter, Geist Sans, sans-serif'
    fontSize: 18px
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: -0.01em
  title-sm:
    fontFamily: 'Inter, Geist Sans, sans-serif'
    fontSize: 16px
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: 0
  body-md:
    fontFamily: 'Inter, Geist Sans, sans-serif'
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: 0
  body-sm:
    fontFamily: 'Inter, Geist Sans, sans-serif'
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: 0
  caption:
    fontFamily: 'Inter, Geist Sans, sans-serif'
    fontSize: 13px
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: 0
  code:
    fontFamily: 'IBM Plex Mono, Geist Mono, monospace'
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: 0
  button:
    fontFamily: 'Inter, Geist Sans, sans-serif'
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1
    letterSpacing: 0

rounded:
  xs: 4px
  sm: 6px
  md: 8px
  lg: 12px
  xl: 16px
  pill: 9999px
  full: 9999px

spacing:
  xxs: 4px
  xs: 8px
  sm: 12px
  md: 16px
  lg: 24px
  xl: 32px
  xxl: 48px
  section: 96px

components:
  button-primary:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.on-primary}'
    typography: '{typography.button}'
    rounded: '{rounded.md}'
    padding: 12px 20px
    height: 40px
  button-primary-active:
    backgroundColor: '{colors.primary-active}'
    textColor: '{colors.on-primary}'
    rounded: '{rounded.md}'
  button-primary-disabled:
    backgroundColor: '{colors.primary-disabled}'
    textColor: '{colors.muted}'
    rounded: '{rounded.md}'
  button-secondary:
    backgroundColor: '{colors.canvas}'
    textColor: '{colors.ink}'
    border: '1px solid {colors.hairline-strong}'
    typography: '{typography.button}'
    rounded: '{rounded.md}'
    padding: 12px 20px
    height: 40px
  text-input:
    backgroundColor: 'transparent'
    textColor: '{colors.ink}'
    border: '1px solid {colors.hairline}'
    typography: '{typography.body-md}'
    rounded: '{rounded.md}'
    padding: 10px 14px
    height: 40px
  text-input-focused:
    backgroundColor: 'transparent'
    textColor: '{colors.ink}'
    border: '1px solid {colors.primary}'
    rounded: '{rounded.md}'
  feature-card:
    backgroundColor: '{colors.surface-card}'
    textColor: '{colors.ink}'
    border: '1px solid {colors.hairline}'
    typography: '{typography.title-md}'
    rounded: '{rounded.lg}'
    padding: 32px
  code-window-card:
    backgroundColor: '{colors.surface-card}'
    textColor: '{colors.ink}'
    border: '1px solid {colors.hairline-strong}'
    typography: '{typography.code}'
    rounded: '{rounded.lg}'
    padding: 24px
  badge-pill:
    backgroundColor: 'transparent'
    textColor: '{colors.muted}'
    border: '1px solid {colors.hairline-strong}'
    typography: '{typography.caption}'
    rounded: '{rounded.pill}'
    padding: 4px 12px
---

## Overview

The application utilizes a **Premium Minimalist Dark Gray** interface. This system is heavily optimized for sleek immersion, reduced eye strain, and a sophisticated developer workstation feel.

The UI anchors on a rich slate dark-gray background canvas (`#18181b`), elevated dark-gray surface cards (`#222226`), and crisp light-zinc typography (`#f4f4f5`), framed by delicate translucent hairline borders (`rgba(255, 255, 255, 0.10)`).

**Key Characteristics:**

- Deep Slate Dark Gray (`#18181b`) acts as the desktop canvas across all views, avoiding harsh OLED pitch black while maintaining deep focus.
- Elevated Dark Gray (`#222226`) is used for surface cards, code panels, and chat containers to provide clear spatial depth.
- Depth is achieved via crisp 1px borders (`rgba(255, 255, 255, 0.10)`) accompanied by subtle dark ambient shadows (`shadow-sm`).
- Typography is geometric and sharp: `Inter` / `Geist Sans` for core UI, `IBM Plex Mono` / `Geist Mono` for code and metadata.
- Crisp Light Zinc (`#f4f4f5` / `#ffffff`) drives primary text, while Slate Gray (`#a1a1aa`) provides gentle contrast for secondary metadata and timestamps.

## Colors

### The Strict Palette

- **Slate Dark Gray (#18181b):** The global canvas background.
- **Elevated Dark Gray (#222226):** Surface cards, elevated modals, code studio windows, and bubbles.
- **Crisp Zinc (#f4f4f5):** Primary text, major headlines, and high-contrast icons.
- **Slate Gray (#a1a1aa):** Secondary text, subtle dividers, timestamps, and tool parameters.
- **Translucent Hairline (rgba(255, 255, 255, 0.10)):** Crisp 1px borders outlining cards and sections.

### Semantic Tones

- Semantic colors (success, warning, error) are calibrated for high contrast on dark gray surfaces without vibrating aggressively.

## Typography

Typography acts as the primary architectural element of the page:

- **Primary UI:** `Inter` or `Geist Sans` for UI elements and prose.
- **Code/Metadata:** `IBM Plex Mono` or `Geist Mono` for technical labels, IDs, and code blocks.
- **Tracking:** Headings require tight tracking (`-0.02em` to `-0.05em`) to create a sharp, engineered aesthetic.

## Layout & Depth

### The Elevation Model

Depth is established through the subtle contrast between the `#18181b` canvas and `#222226` cards, bounded by 1px hairline borders and soft dark ambient shadows:

- Level 0: The base `#18181b` canvas.
- Level 1 (Cards): A `#222226` surface outlined by a `rgba(255, 255, 255, 0.10)` border with `shadow-sm`.
- Level 2 (Modals / Drawers): A `#26262b` surface outlined by `rgba(255, 255, 255, 0.18)` border with `shadow-md`.

### Spacing

Use generous whitespace. Gestalt proximity cleanly groups tools, bubbles, and parameter panels.

## Do's and Don'ts

### Do

- Anchor the global background in slate dark gray `#18181b`.
- Use elevated dark gray `#222226` for cards, modals, and panel surfaces.
- Rely on subtle hairline borders (`rgba(255, 255, 255, 0.10)`) and gentle ambient elevation.
- Use Crisp Light Zinc (`#f4f4f5` / `#ffffff`) for primary headings and body text to maximize readability.
- Embrace negative space and uncluttered layouts.

### Don't

- Don't use pitch black (`#000000`) for card backgrounds or canvas.
- Don't use stark high-opacity borders that overpower content.
- Don't use low-contrast dark text on dark backgrounds. Maintain WCAG AAA/AA readability.
- Don't use bright neon accents. Stick to calm, intentional monochrome palettes with purposeful semantic accents.
