# RankUp (rankup-application v5.0.0) — Online-First Rules

## Current Architecture
- Static Web PWA + Vanilla JS (Babel ES5) + Tailwind CSS v3 (`src/`, built to `dist/` via `scripts/build.mjs`).
- Android WebView Wrapper (`android/`, `com.rankup.app`, `WebViewAssetLoader` serving `android/app/src/main/assets/www/`).
- Design System: `docs/rankup_design_system.md`.

## Online-First & Zero-Cost Stack
- **Backend, Postgres DB, Auth, Storage & Realtime:** Supabase Free Tier (accessed via lightweight fetch/REST or `@supabase/supabase-js` bundled cleanly for ES5/Android 6+ compatibility).
- **Web & Admin Hosting:** Cloudflare Pages or Vercel Free Tier (auto-deployed from `dist/`).
- **Zero paid SDKs or paid SaaS services.**

## Hard Constraints
1. **Online-First (Not Offline):** Convert `src/sw.js` to network-first for app data (cache only static fonts/CSS/icons). Show a clean "No internet connection" banner when offline instead of building offline SQLite sync. Remove offline bundle / delta-sync widgets from Admin UI and make all edits publish live to Supabase.
2. **Strict Android Build Exclusion:** Modify `scripts/build.mjs --sync-android` so that **none of the 11 admin routes** (`admin-panel`, `admin-overview`, `audit-logs`, `bulk-upload-import`, `import-staging-queue`, `payment-qr-proofs`, `reported-mcqs-errata`, `study-rooms-badges-rewards`, `syllabus-blueprints`, `users-subscriptions`, `writers-packs`) are copied into `android/app/src/main/assets/www/` or listed in the Android `routes.json`.
3. **Play Store Payment Compliance:** In the Android build (`--sync-android`), exclude/hide external eSewa/Khalti/Fonepay QR payment flows inside the APK and do NOT link to or steer users to buy/upgrade on an external website. Show neutral account-status copy: `"Plan Status: Free / Pro — active RankUp entitlements sync automatically when signed in."`
4. **Unified Admin Sidebar & Business Rules:** Use one shared sidebar across all Admin screens; enforce 100%-sum syllabus weights; keep audit logs append-only with SHA-256 hash chaining; fix the `syllabus-blueprints` Q-count overlap bug.
5. **Preserve Android 6+ Compatibility:** Keep `npm run verify` (`scripts/verify-compat.mjs`) passing after every change.

## Verification Loop
Always run `npm run build`, `npm run sync:android`, and `npm run verify` before reporting done, and check web/admin UI at 1440px and 390px with `/browser`.
