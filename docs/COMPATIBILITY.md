# RankUp — Cross-Platform Compatibility Matrix

RankUp v5 is engineered from **Export app V5** to run identically and **100% offline** across modern web browsers and every Android version from **Android 6.0 Marshmallow (API 23)** through **Android 16 (API 36)**.

## Android Version Coverage

| Android Version | API Level | Status | Key Safeguards |
| --- | --- | --- | --- |
| Android 6.0 (Marshmallow) | 23 | ✅ Supported (`minSdk = 23`) | Babel ES5 transpilation (`chrome: 44`), ES5 polyfills (`URLSearchParams`, `closest`, `forEach`, `Object.assign`, `Array.from`), no `:is()`/`:where()`, no `rgb(r g b / a)`, no `inset: 0`, flex-gap fallback, legacy `mdpi–xxxhdpi` PNG icons |
| Android 7.0 – 7.1 (Nougat) | 24–25 | ✅ Supported | HTTPS-only `network_security_config`, `WebViewAssetLoader` (zero `file://` issues), legacy launcher icons |
| Android 8.0 – 8.1 (Oreo) | 26–27 | ✅ Supported | Adaptive launcher icons (`mipmap-anydpi-v26`), guarded `setSafeBrowsingEnabled(true)` |
| Android 9 (Pie) | 28 | ✅ Supported | Display cutout safe-area insets (`displayCutout()`), cleartext traffic disabled |
| Android 10 – 12L | 29–32 | ✅ Supported | `READ_EXTERNAL_STORAGE` capped at `maxSdkVersion="32"`, light/dark status & nav bar icon syncing |
| Android 13 – 14 | 33–34 | ✅ Supported | Predictive back gesture (`enableOnBackInvokedCallback="true"` + `OnBackPressedCallback`), scoped document picker |
| Android 15 – 16 | 35–36 | ✅ Supported (`targetSdk = 36`, `compileSdk = 36`) | Mandatory edge-to-edge (`EdgeToEdge.enable(this)`) with `systemBars() \| displayCutout() \| ime()` padding |

## Web & PWA Compatibility

| Platform / Browser | Status | Notes |
| --- | --- | --- |
| Chrome / Edge / Brave (Desktop & Android) | ✅ Supported | Full PWA install + Service Worker offline caching |
| Safari (macOS & iOS 12+) | ✅ Supported | `viewport-fit=cover`, `apple-touch-icon`, `apple-mobile-web-app-capable` |
| Firefox (Desktop & Android) | ✅ Supported | Full ES5 + Tailwind v3 CSS compatibility |
| Offline mode | ✅ Supported | All 94 screens, 4 font families (`Plus Jakarta Sans`, `Inter`, `JetBrains Mono`, `Material Symbols Outlined`), and images bundled locally — **0 external CDN calls** |

## Compatibility Transformations Applied by `scripts/build.mjs`

1. **JavaScript (ES5):** Transpiles all 199 inline `<script>` blocks and 3 runtime modules using `@babel/preset-env` targeting `chrome: "44"`, `android: "6"`.
2. **Polyfills:** Injects `compat-polyfills.js` before any app script runs, plus runtime detection for Flexbox `gap` (added in Chrome 84 / Android 11).
3. **CSS:** Precompiles Tailwind v3 locally (`55 KB` minified) with:
   - Classic `.dark .dark\:*` selectors (eliminates all 145 `:is(.dark *)` rules that fail on Android 6–10)
   - Unwrapped `:where(...)` selectors in Preflight
   - Legacy `rgba(r,g,b,a)` colors instead of space-separated `rgb(r g b / a)`
   - Explicit `top/right/bottom/left` instead of `inset: 0`
   - Disabled `--tw-*-opacity` custom-property color helpers
4. **Assets:** Deduplicated raw `133 MB` Stitch export (81 duplicate `1.38 MB` avatars + inline base64 logos) into a **`5.6 MB`** offline bundle with locally subsetted WOFF2/TTF fonts (`372 KB` total for 4 font families + 143 icons).
5. **Routing:** Rewrote all **628** broken relative Stitch links across **94** HTML screens into unified `#/<route>` SPA navigation with automatic mobile (≤ 768px) / web (> 768px) layout switching.
