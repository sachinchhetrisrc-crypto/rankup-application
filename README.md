# RankUp Application

**Prepare. Practice. Rank Up.**

Offline-first **Civil Engineering & GK/IQ Exam Preparation** platform for NEC License, Master's Entrance, and PSC aspirants — converted from **Export app V5** (`stitch_rankup_app_v4`) into a unified **Web PWA** and **Android 6.0 (API 23) → Android 16 (API 36)** application.

## Highlights

- **All 94 screens / 47 modules preserved** (paired mobile + web layouts) with exact Material 3 Slate Navy / Crisp Off-White design tokens.
- **100% Offline-First:** Precompiled Tailwind v3 CSS (`55 KB`), locally bundled static fonts (`Plus Jakarta Sans`, `Inter`, `JetBrains Mono`, and subsetted `Material Symbols Outlined` with all 143 icons), and deduplicated brand assets — **zero external CDN dependencies**.
- **95%+ Smaller Asset Footprint:** Raw `133 MB` Stitch export deduplicated down to **`5.6 MB`** (`dist/`).
- **Android 6.0 → Android 16 Compatible:**
  - `minSdk = 23` (Android 6.0 Marshmallow) through `targetSdk = 36` / `compileSdk = 36` (Android 16)
  - All **199** inline scripts + runtime JS transpiled to **ES5** via Babel (`chrome: 44`, `android: 6`) + `compat-polyfills.js`
  - Android 6–10 safe CSS (no `:is()`/`:where()`, no space-separated `rgb()`, no `inset: 0`, flex-gap fallback)
  - Native `WebViewAssetLoader` serving offline assets over HTTPS, edge-to-edge WindowInsets (Android 15/16), predictive back gesture (Android 13–16), `.docx`/`.pdf`/image file chooser, and light/dark status-bar sync
- **Installable Web PWA:** Includes `manifest.json` and offline-first `sw.js` Service Worker.
- **Full Navigation Working:** Rewrote all **628** Stitch relative links into unified `#/<route>` SPA routing, plus a searchable **Screens** drawer covering all 47 modules and an **Auto / Mobile / Web** layout toggle.

## Project Structure

```text
rankup-application/
├── src/
│   ├── assets/          # Deduplicated RankUp logos, avatar, PWA icons & offline fonts
│   ├── js/              # compat-polyfills.js, app-bridge.js, shell.js
│   ├── screens/         # All 94 cleaned Stitch HTML screens (47 mobile + 47 web)
│   ├── shell/           # Unified responsive Web/Android app shell
│   ├── styles/          # Tailwind entry, local fonts.css, Android 6 fallbacks
│   ├── manifest.json    # PWA manifest
│   ├── routes.json      # Canonical 47-route manifest & legacy link aliases
│   └── sw.js            # Offline-first Service Worker
├── android/             # Native Android Gradle project (minSdk 23, targetSdk 36)
├── scripts/
│   ├── import-stitch.py # Asset deduplication & Stitch screen importer
│   ├── generate-icons.py# PWA & Android legacy/adaptive icon generator
│   ├── build.mjs        # Build pipeline (Tailwind v3, CSS patch, Babel ES5, link rewrite)
│   └── verify-compat.mjs# Automated Android 6.0 & offline compatibility audit
├── docs/
│   ├── product_intelligence.md
│   ├── rankup_design_system.md
│   └── COMPATIBILITY.md
└── .github/workflows/build.yml
```

## Quick Start

### Web / PWA

```bash
npm install
npm run build      # builds dist/
npm run verify     # audits ES5, CSS selectors, offline assets, and links
npm run dev        # serves dist/ at http://localhost:4173
```

### Android (API 23 – API 36)

```bash
npm run sync:android   # builds dist/ and copies into android/app/src/main/assets/www/
cd android
./gradlew assembleDebug
```

Debug APK output: `android/app/build/outputs/apk/debug/app-debug.apk`.

For full compatibility details, see [`docs/COMPATIBILITY.md`](docs/COMPATIBILITY.md).

## Disclaimer

Independent study tool · Not affiliated with Lok Sewa Aayog or any government body.
