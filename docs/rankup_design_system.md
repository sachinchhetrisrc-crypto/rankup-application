---
name: "RankUp"
description: "Material 3 blueprint design system for RankUp — an offline-first Civil Engineering exam prep platform for NEC License, Master Entrance & PSC aspirants (Android + Web), pairing Deep Blueprint Blue with Signal Teal across Slate Navy and Crisp Off-White surfaces."
---

## Overview

**Brand Statement:** *RankUp turns dense Civil Engineering syllabi into calm, measurable daily mastery.* Built for NEC License, Master Entrance, and PSC aspirants studying offline-first on Android and web, RankUp pairs exam-accurate question banks, chapterwise drills, and timed mocks with a precision-blueprint interface—calm, structured, and engineering-grade rather than a noisy quiz game.

- **Tagline:** *Prepare. Practice. Rank Up.*
- **Brand Pillars:** **Precision Blueprint** (structured hierarchy, zero clutter) · **Offline-First Reliability** (instant access anywhere) · **Exam-Aligned Mastery** (syllabus-weighted drills, timers, and wrong-bank recovery).

It uses a **Material 3** tonal architecture across **Slate Navy** (`#0F172A` background, `#1E293B` / `#273549` surfaces) dark surfaces and **Crisp Off-White / Pure White** (`#F8FAFC` background, `#FFFFFF` / `#F7F9FC` surfaces) light surfaces, paired with geometric Plus Jakarta Sans headings, Inter body/MCQ copy, and JetBrains Mono `tabular-nums` readouts.

## Colors

The palette anchors on **Deep Blueprint Blue** (`#1E3A8A` light primary / `#B6C4FF` dark primary) for trust and engineering clarity, paired with **Signal Teal** (`#0D9488` light secondary / `#4CBCAF` dark secondary) for exam timers, progress bars (e.g., 42/100 approved), and active CTAs. **Emerald** (`#16A34A`) marks correct answers and approved states, **Amber** (`#F59E0B`) marks warnings and pending review, and **Crimson** (`#DC2626`) marks wrong answers, negative marking, and error states.

- **Primary (Deep Blueprint Blue `#1E3A8A` / dark `#B6C4FF`):** Drives primary CTAs, active navigation indicators, and key headers.
- **Secondary / Accent (Signal Teal `#0D9488` / dark `#4CBCAF`):** Drives exam timers, progress bars, and active interactive states.
- **Semantic Status (Success `#16A34A`, Warning `#F59E0B`, Error `#DC2626`):** Used for answer verification, Wrong Bank indicators, pending review states, negative marking, and expiry alerts.
- **Surface tiers:** Light mode uses `#F8FAFC` background and `#FFFFFF` / `#F7F9FC` surfaces; Dark mode uses `#0F172A` background and `#1E293B` / `#273549` surfaces.

```yaml
colors:
  success: "#16A34A"
  on-success: "#002109"
  warning: "#F59E0B"
  on-warning: "#451A03"
  light:
    primary: "#1E3A8A"
    on-primary: "#FFFFFF"
    primary-container: "#264191"
    on-primary-container: "#EFF0FF"
    secondary: "#0D9488"
    on-secondary: "#00201D"
    secondary-container: "#89F5E7"
    on-secondary-container: "#00201D"
    tertiary: "#924628"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#B05E3D"
    on-tertiary-container: "#FFFBFF"
    error: "#DC2626"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000B"
    background: "#F8FAFC"
    on-background: "#0F172A"
    surface: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#FAFCFF"
    surface-container: "#F7F9FC"
    surface-container-high: "#E2E8F0"
    surface-container-highest: "#CBD5E1"
    on-surface: "#0F172A"
    on-surface-variant: "#475569"
    outline: "#64748B"
    outline-variant: "#CBD5E1"
  dark:
    primary: "#B6C4FF"
    on-primary: "#05297A"
    primary-container: "#1E3A8A"
    on-primary-container: "#DCE1FF"
    secondary: "#4CBCAF"
    on-secondary: "#00201D"
    secondary-container: "#0F3D39"
    on-secondary-container: "#CCFBF1"
    tertiary: "#FFB691"
    on-tertiary: "#552000"
    tertiary-container: "#95491C"
    on-tertiary-container: "#FFEDE6"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#DC2626"
    on-error-container: "#FFFFFF"
    background: "#0F172A"
    on-background: "#F8FAFC"
    surface: "#1E293B"
    surface-container-lowest: "#0B1120"
    surface-container-low: "#162032"
    surface-container: "#1E293B"
    surface-container-high: "#273549"
    surface-container-highest: "#334155"
    on-surface: "#F1F5F9"
    on-surface-variant: "#CBD5E1"
    outline: "#94A3B8"
    outline-variant: "#334155"
```

## Typography

Headings use **Plus Jakarta Sans** for clean geometric authority, paired with **Inter** for high-legibility UI controls, long-form technical MCQs, and engineering equations. **JetBrains Mono** (`tabular-nums`) is reserved for exam timers, question counts, syllabus weights, and live score readouts so numbers never jitter during countdowns.

```yaml
typography:
  display-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg-mobile:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: 0px
  headline-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: 0px
  headline-md-mobile:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-lg:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.3px
  mono-md:
    fontFamily: "JetBrains Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
```

## Layout & Spacing

Mobile-first Android layout (`390px` viewport) using a **4-column fluid grid** with `16px` page margins and `12px`–`16px` gutters on a strict `4px`/`8px` spatial scale. Primary screens inside the authenticated app shell share a persistent top app bar (`56px`) and a fixed bottom navigation bar (`64px` + safe area), with `pb-24` clearance on `<main>` so content never hides behind navigation.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 32px
  page-margin: 16px
```

## Elevation & Depth

Hierarchy relies on **tonal surface layering** (`surface` → `surface-container-low` → `surface-container` → `surface-container-high`) paired with subtle `1px` `outline-variant` hairlines only where interactive boundaries need definition (such as MCQ option cards and form inputs). Heavy drop shadows are avoided; only floating bottom navigation or primary CTAs use soft ambient elevation.

## Shapes

Android Material 3-inspired geometry: `12px` (`md`) for buttons and inputs, `16px` (`lg`) for content cards and question containers, and `full` (`9999px`) for filter chips, status pills, and syllabus badges.

```yaml
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Motion is crisp and purposeful. Tap states and option selections respond within `100ms` (`ease-out`), while tab switches and sheet entrances settle in `220ms` (`cubic-bezier(0.2, 0, 0, 1)`). Respect `prefers-reduced-motion` and animate only `transform`, `opacity`, and color.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Clear, encouraging, and technical—like a trusted senior engineer coaching a candidate. Avoid hype, exclamation marks, or gamified fluff.
- **Capitalisation:** Sentence case for headings, body copy, and snackbars; Title Case for navigation tabs and primary action buttons (`Start 30-Min Mock`, `Sign In with Google`).
- **Terminology:** Always use `Question Bank`, `Chapter Test`, `By Writer`, `Mock Test`, and `Wrong Bank` consistently.
- **Numbers & units:** Always use `tabular-nums` for marks (`50 Marks`), timers (`30:00`), question counts (`1,240 Qs`), and syllabus weights (`Weight 7`).
- **Trust & Play Store compliance:** Include a concise, unobtrusive independent-study disclaimer on auth/exam entry ("Independent study tool · Not affiliated with Lok Sewa Aayog or any government body").

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
