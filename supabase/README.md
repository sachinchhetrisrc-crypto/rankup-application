# RankUp Supabase Migrations

Run these SQL files **in order** inside your Supabase project's **SQL Editor** (or via the Supabase CLI):

1. [`migrations/0001_schema.sql`](migrations/0001_schema.sql) — Core tables, enums, RBAC `profiles`, deferrable 100%-sum syllabus blueprint constraint, Realtime `study_rooms`/`announcements`, and append-only SHA-256 hash-chained `audit_logs`.
2. [`migrations/0002_rls_and_storage.sql`](migrations/0002_rls_and_storage.sql) — Row-Level Security (RLS) policies for every table plus Storage buckets (`mcq-diagrams`, `merchant-qrs`, and private user-scoped `payment-proofs`).
3. [`migrations/0003_seed_and_rpcs.sql`](migrations/0003_seed_and_rpcs.sql) — RPCs (`get_my_entitlement`, `validate_promo_code`, `sample_weighted_mock`, `submit_exam_attempt`, `verify_audit_chain`, `publish_syllabus_blueprint`) and idempotent starter seed data.

## Post-Setup Steps

1. Under **Authentication → Providers**, enable **Email/Password** and **Google OAuth**, and add your Cloudflare Pages / Vercel URL to **Redirect URLs**.
2. Promote your first admin account via SQL Editor:
   ```sql
   update public.profiles
   set role = 'super_admin'
   where email = 'you@example.com';
   ```
3. Copy `.env.example` to `.env` locally (and add `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `APP_BASE_URL` to GitHub Secrets / Cloudflare Pages env vars). Never expose `service_role`.
