# RankUp Application

[![Build Web & Android](https://github.com/sachinchhetrisrc-crypto/rankup-application/actions/workflows/build.yml/badge.svg)](https://github.com/sachinchhetrisrc-crypto/rankup-application/actions/workflows/build.yml)
![Android API 23–36](https://img.shields.io/badge/Android-6.0%20to%2016%20(API%2023%E2%80%9336)-0D9488)
![Online-First](https://img.shields.io/badge/Stack-Supabase%20%2B%20Cloudflare%20Pages-1E3A8A)

**Prepare. Practice. Rank Up.**

Online-first **Civil Engineering & GK/IQ Exam Preparation** platform for NEC License, Master's Entrance, and PSC aspirants — running on **Web (PWA via Cloudflare Pages / Vercel)** and **Android 6.0 (API 23) → Android 16 (API 36)** backed by **Supabase (Free Tier)**.

## Architecture Highlights

- **Dual-Target Build Split:**
  - `npm run build` → Full **Web + Admin PWA** in `dist/` (all **94 screens / 47 modules**, unified Admin Console, Web-only eSewa/Khalti/Fonepay QR checkout).
  - `npm run sync:android` → Sanitized **Android-only bundle** in `android/app/src/main/assets/www/` (**70 screens / 35 routes**, **0** admin routes, **0** `admin-app.js`, **0** `checkout-web.js`, Play Store–safe neutral entitlement sync copy).
- **Online-First:** Network-first Service Worker ([`src/sw.js`](src/sw.js)) caches only static CSS, fonts, logos, and icons; displays a clean `"Internet connection required"` banner when offline.
- **Zero-Dependency ES5 Supabase Client:** [`src/js/api.js`](src/js/api.js) (Auth, PostgREST, RPCs, Storage, Realtime WebSocket, SHA-256 Audit Logs) transpiled to ES5 for stock Android 6.0 (Chromium 44) compatibility.
- **Supabase Backend (`supabase/migrations/`):**
  - `0001_schema.sql`: RBAC `profiles`, `tracks`, `syllabus_blueprints` (enforcing **100%** weight sum), `chapters`, `writers`, `packs`, `mcqs`, `past_papers`, `daily_challenges`, `attempts`, `wrong_bank`, `bookmarks`, `reported_mcqs`, Realtime `study_rooms`, `badges`, `reward_payouts`, `nec_verifications`, `plans`, `promo_codes`, `payment_qr_configs`, `payment_proofs`, `subscriptions`, `announcements`, and append-only SHA-256 hash-chained `audit_logs`.
  - `0002_rls_and_storage.sql`: Row-Level Security per role + `mcq-diagrams`, `merchant-qrs`, and private `payment-proofs` Storage buckets.
  - `0003_seed_and_rpcs.sql`: `get_my_entitlement`, `validate_promo_code`, `sample_weighted_mock`, `submit_exam_attempt`, `verify_audit_chain`, and starter seed data.

## Quick Start

### 1. Local Setup

```bash
git clone https://github.com/sachinchhetrisrc-crypto/rankup-application.git
cd rankup-application
cp .env.example .env
# Edit .env with your SUPABASE_URL and SUPABASE_ANON_KEY
npm install
npm run build
npm run sync:android
npm run verify
npm run dev
```

*(If `.env` keys are omitted, the app runs safely in read-only Demo Preview mode with a clear setup notice.)*

### 2. Supabase Database Setup

1. Create a free Supabase project at [supabase.com](https://supabase.com).
2. Run the 3 SQL migrations in order inside the **Supabase SQL Editor**:
   - `supabase/migrations/0001_schema.sql`
   - `supabase/migrations/0002_rls_and_storage.sql`
   - `supabase/migrations/0003_seed_and_rpcs.sql`
3. Enable **Email/Password** and **Google OAuth** under **Authentication → Providers**, and add your Cloudflare Pages/Vercel URL to **Redirect URLs**.
4. Promote your first admin account in SQL Editor:
   ```sql
   update public.profiles set role = 'super_admin' where email = 'you@example.com';
   ```

### 3. Zero-Cost Web Hosting

- **Cloudflare Pages (primary):** Connect the GitHub repo, set Build command = `npm run build`, Output directory = `dist`, and add `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `APP_BASE_URL` environment variables. ([`src/_redirects`](src/_redirects) & [`src/_headers`](src/_headers) are copied automatically into `dist/`.)
- **Vercel (fallback):** [`vercel.json`](vercel.json) is preconfigured for `dist/` SPA fallback and headers.

### 4. Android Build (API 23 – API 36)

```bash
npm run sync:android
cd android
./gradlew assembleDebug    # Debug APK
```

To enable **signed Release `.aab` (`bundleRelease`)** and **Cloudflare Pages auto-deploy** in [`.github/workflows/build.yml`](.github/workflows/build.yml), add these GitHub Repository Secrets (pushes stay green when absent):

- **Supabase:** `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `APP_BASE_URL`
- **Cloudflare Pages:** `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_PAGES_PROJECT`
- **Android Signing:** `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`

For Android 6–16 compatibility details, see [`docs/COMPATIBILITY.md`](docs/COMPATIBILITY.md). For database setup, see [`supabase/README.md`](supabase/README.md). For security & secrets policy, see [`SECURITY.md`](SECURITY.md).

## Disclaimer

Independent study tool · Not affiliated with Lok Sewa Aayog, Nepal Engineering Council, or any government body.
