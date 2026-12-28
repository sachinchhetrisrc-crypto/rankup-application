import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');
const DIST = path.join(REPO, 'dist');
const ANDROID_WWW = path.join(REPO, 'android', 'app', 'src', 'main', 'assets', 'www');

const errors = [];

function check(cond, msg) {
  if (!cond) errors.push(msg);
}

// 1. Verify required Web output files exist
for (const req of [
  'index.html',
  'manifest.json',
  'sw.js',
  '_redirects',
  '_headers',
  'css/rankup.css',
  'js/compat-polyfills.js',
  'js/config.js',
  'js/app-bridge.js',
  'js/shell.js',
]) {
  check(fs.existsSync(path.join(DIST, req)), `Missing dist/${req}`);
}
check(fs.existsSync(path.join(REPO, 'vercel.json')), 'Missing vercel.json');
check(fs.existsSync(path.join(REPO, '.env.example')), 'Missing .env.example');

// 2. Verify Supabase migrations exist
for (const m of ['0001_schema.sql', '0002_rls_and_storage.sql', '0003_seed_and_rpcs.sql']) {
  check(fs.existsSync(path.join(REPO, 'supabase', 'migrations', m)), `Missing supabase/migrations/${m}`);
}

// 3. Verify CSS has zero Android 6–10 breaking syntax
const css = fs.readFileSync(path.join(DIST, 'css', 'rankup.css'), 'utf8');
check(!css.includes(':is('), 'CSS contains :is() pseudo-class (breaks Android 6–10)');
check(!css.includes(':where('), 'CSS contains :where() pseudo-class (breaks Android 6–10)');
check(!/rgb\(\s*\d+\s+\d+\s+\d+\s*\//.test(css), 'CSS contains space-separated rgb(r g b / a) (breaks Android 6–7)');
check(!/[;{]inset:\s*0[;}]/.test(css), 'CSS contains inset:0 shorthand (breaks Android 6–10)');
check(!css.includes('--tw-bg-opacity'), 'CSS contains --tw-bg-opacity variable (breaks Android 6)');

// 4. Verify Web JS bundles are ES5-safe & contain critical Android 6/OAuth guards
for (const jf of ['compat-polyfills.js', 'config.js', 'api.js', 'app-bridge.js', 'auth-app.js', 'user-app.js', 'checkout-web.js', 'admin-app.js', 'shell.js']) {
  const full = path.join(DIST, 'js', jf);
  check(fs.existsSync(full), `Missing dist/js/${jf}`);
  if (fs.existsSync(full)) {
    const js = fs.readFileSync(full, 'utf8');
    check(!/\b(?:let|const)\s+[a-zA-Z_$]|=>|\?\.|\?\?/.test(js), `dist/js/${jf} contains ES6+ syntax`);
  }
}
const polyJs = fs.readFileSync(path.join(DIST, 'js', 'compat-polyfills.js'), 'utf8');
check(polyJs.includes('padStart') && polyJs.includes('padEnd'), 'compat-polyfills.js missing padStart/padEnd polyfill for Android 6.0');
const shellJs = fs.readFileSync(path.join(DIST, 'js', 'shell.js'), 'utf8');
check(shellJs.includes('captureOAuthHash'), 'shell.js missing captureOAuthHash()');

// 5. Verify Service Worker is network-first for HTML/API
const sw = fs.readFileSync(path.join(DIST, 'sw.js'), 'utf8');
check(sw.includes('Internet connection required'), 'sw.js must provide online-first offline fallback message');
check(!sw.includes('Stale-while-revalidate'), 'sw.js must not use stale-while-revalidate for HTML screens');

// 6. Verify all 94 Web screens are clean, link-rewritten, and ES5-safe
const screensDir = path.join(DIST, 'screens');
const screens = fs.readdirSync(screensDir).filter((f) => f.endsWith('.html'));
check(screens.length === 94, `Expected 94 web screens, found ${screens.length}`);

const adminPrefixes = [
  'admin_', 'audit_logs', 'bulk_upload_import', 'import_staging_queue',
  'payment_qr_proofs', 'reported_mcqs_errata', 'study_rooms_badges_rewards',
  'syllabus_blueprints', 'users_subscriptions', 'writers_packs',
];

for (const fn of screens) {
  const html = fs.readFileSync(path.join(screensDir, fn), 'utf8');
  check(!/(?:src|href)="https?:\/\//i.test(html), `${fn} references external HTTP(S) URL`);
  check(!/lh3\.googleusercontent\.com|cdn\.tailwindcss\.com|fonts\.googleapis\.com/i.test(html), `${fn} contains stale CDN/Google image URL`);
  check(!/<img\b[^>]*\bsrc(?:\s+alt=|\s*=""|\s*>)/i.test(html), `${fn} contains empty/bare <img src> attribute`);
  if (adminPrefixes.some((p) => fn.startsWith(p))) {
    check(!/\b(?:SQLite|Delta sync|OFFLINE SYNC|Offline Pack|Offline Bundle|Pending Delta Patches|Publish Delta Bundle)\b/i.test(html), `Admin ${fn} still contains offline SQLite/pack/bundle/delta-sync widget copy`);
    check(html.includes('admin-app.js'), `Admin ${fn} missing unified admin-app.js controller`);
  }
  const badRel = (html.match(/href="\.\.\/[^"]+"/gi) || []).filter(
    (m) => !m.includes('../css/') && !m.includes('../index.html') && !m.includes('../assets/')
  );
  check(badRel.length === 0, `${fn} has unrewritten relative links: ${badRel.join(', ')}`);
  for (const m of html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/gi)) {
    check(!/\b(?:let|const)\s+[a-zA-Z_$]|=>|\?\.|\?\?/.test(m[1]), `${fn} inline script contains ES6+ syntax`);
  }
}

let androidSummary = '';
// 7. Verify Android sanitized bundle (NO admin screens, NO admin routes, NO admin-app.js, NO checkout-web.js, NO external QR checkout!)
if (fs.existsSync(ANDROID_WWW)) {
  const aScreensDir = path.join(ANDROID_WWW, 'screens');
  const aScreens = fs.readdirSync(aScreensDir).filter((f) => f.endsWith('.html'));
  const aIndex = fs.readFileSync(path.join(ANDROID_WWW, 'index.html'), 'utf8');
  const aConfig = fs.readFileSync(path.join(ANDROID_WWW, 'js', 'config.js'), 'utf8');

  check(aConfig.includes('"android"'), 'Android config.js must set targetPlatform to "android"');
  check(!fs.existsSync(path.join(ANDROID_WWW, 'js', 'admin-app.js')), 'Android assets leaked js/admin-app.js');
  check(!fs.existsSync(path.join(ANDROID_WWW, 'js', 'checkout-web.js')), 'Android assets leaked js/checkout-web.js');

  const manifestMatch = aIndex.match(/window\.RANKUP_MANIFEST\s*=\s*(\{[\s\S]*?\});<\/script>/);
  check(!!manifestMatch, 'Android index.html missing RANKUP_MANIFEST');
  if (manifestMatch) {
    const aManifest = JSON.parse(manifestMatch[1]);
    const leakedAdminRoutes = aManifest.routes.filter(
      (r) => r.category === 'Admin' || r.id.startsWith('admin-') || r.id === 'payment-checkout'
    );
    check(
      leakedAdminRoutes.length === 0,
      `Android manifest leaked restricted routes: ${leakedAdminRoutes.map((r) => r.id).join(', ')}`
    );
    const leakedAliases = Object.entries(aManifest.aliases || {}).filter(
      ([k, v]) => k.startsWith('admin') || v.startsWith('admin-') || k === 'payment-checkout' || v === 'payment-checkout'
    );
    check(
      leakedAliases.length === 0,
      `Android manifest leaked restricted aliases: ${leakedAliases.map(([k]) => k).join(', ')}`
    );
  }

  const forbiddenPrefixes = [...adminPrefixes, 'payment_checkout'];
  for (const fn of aScreens) {
    check(
      !forbiddenPrefixes.some((p) => fn.startsWith(p)),
      `Android assets leaked restricted HTML screen: ${fn}`
    );
    const html = fs.readFileSync(path.join(aScreensDir, fn), 'utf8');
    check(!/data-rankup-route="admin-/i.test(html), `Android ${fn} links to an admin route`);
    check(!/data-rankup-route="payment-checkout"/i.test(html), `Android ${fn} links to payment-checkout`);
    check(!html.includes('admin-app.js'), `Android ${fn} references admin-app.js`);
    check(!html.includes('checkout-web.js'), `Android ${fn} references checkout-web.js`);
    check(!/\b(?:esewa|khalti|fonepay)\b/i.test(html), `Android ${fn} mentions external wallet payment (Play policy risk)`);
    for (const m of html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/gi)) {
      check(!/\b(?:let|const)\s+[a-zA-Z_$]|=>|\?\.|\?\?/.test(m[1]), `Android ${fn} inline script contains ES6+ syntax`);
    }
  }

  // Check Play-safe neutral entitlement copy on Android subscription screens
  for (const subFn of ['subscription_mobile_dark.html', 'subscription_web_dark.html']) {
    const subHtml = fs.readFileSync(path.join(aScreensDir, subFn), 'utf8');
    check(
      subHtml.includes('Plan Status: Free / Pro — active RankUp entitlements sync automatically when signed in.'),
      `Android ${subFn} missing Play-safe entitlement sync copy`
    );
    check(!/upgrade on|buy on|website/i.test(subHtml), `Android ${subFn} contains anti-steering external purchase language`);
  }

  androidSummary = `Android bundle sanitized (${aScreens.length} screens, 0 admin/payment leaks, Play-safe OK)`;
} else {
  errors.push('Missing android/app/src/main/assets/www (run npm run sync:android)');
}

// 8. Verify Android SDK targeting
const appGradle = fs.readFileSync(path.join(REPO, 'android', 'app', 'build.gradle'), 'utf8');
check(/minSdk\s+23\b/.test(appGradle), 'android/app/build.gradle must set minSdk 23 (Android 6.0)');
check(/targetSdk\s+36\b/.test(appGradle), 'android/app/build.gradle must set targetSdk 36 (Android 16)');
check(/compileSdk\s+36\b/.test(appGradle), 'android/app/build.gradle must set compileSdk 36 (Android 16)');

if (errors.length > 0) {
  console.error('VERIFICATION FAILED:');
  for (const e of errors) console.error('  ✗ ' + e);
  process.exit(1);
}

if (androidSummary) console.log(`✓ ${androidSummary}`);
console.log(`✓ All checks passed (${screens.length} web screens, CSS ${(css.length / 1024).toFixed(1)} KB, ES5 OK, online-first SW OK, API 23–36 OK)`);
