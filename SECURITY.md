# Security Policy

## Reporting a Vulnerability

Please report security issues privately by contacting the repository owner via GitHub Security Advisories (**Security → Advisories → Report a vulnerability**) rather than opening a public issue.

## Key Security Rules for This Repository

- **Never commit secrets:** `.env`, `SUPABASE_SERVICE_ROLE_KEY`, Cloudflare API tokens, or Android signing keystores (`.jks`/`.keystore`) must never be pushed to Git.
- **Public key scope:** Only `SUPABASE_URL` and the public `SUPABASE_ANON_KEY` are injected into frontend builds (`config.js`). All access control is enforced by Postgres **Row-Level Security (RLS)** in `supabase/migrations/0002_rls_and_storage.sql`.
- **RBAC & Audit Integrity:** Role escalation is blocked by `prevent_role_self_escalation()`; `audit_logs` is append-only with a server-side SHA-256 hash chain (`verify_audit_chain()`).
- **Android Build Isolation:** `npm run sync:android` excludes all 11 admin screens, `admin-app.js`, and `checkout-web.js` from APK assets.
