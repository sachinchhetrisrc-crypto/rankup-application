import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import babel from '@babel/core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');
const SRC = path.join(REPO, 'src');
const DIST = path.join(REPO, 'dist');
const ANDROID_WWW = path.join(REPO, 'android', 'app', 'src', 'main', 'assets', 'www');
const SYNC_ANDROID = process.argv.includes('--sync-android');

// Load optional .env file (without requiring dotenv dependency)
function loadEnvFile(envPath) {
  const vars = {};
  if (!fs.existsSync(envPath)) return vars;
  for (const rawLine of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    vars[k] = v;
  }
  return vars;
}

const fileEnv = loadEnvFile(path.join(REPO, '.env'));
const SUPABASE_URL = process.env.SUPABASE_URL || fileEnv.SUPABASE_URL || '';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || fileEnv.SUPABASE_ANON_KEY || '';
const APP_BASE_URL = process.env.APP_BASE_URL || fileEnv.APP_BASE_URL || '';

// Routes strictly excluded from the Android APK bundle (RBAC web-only + Play Store Billing policy)
const ANDROID_EXCLUDED_CATEGORIES = new Set(['Admin']);
const ANDROID_EXCLUDED_ROUTE_IDS = new Set(['payment-checkout']);
const ANDROID_EXCLUDED_FILES = new Set([
  'payment_checkout_mobile_dark.html',
  'payment_checkout_web_dark.html',
]);

function cleanDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function patchCssForAndroid6(css) {
  // 1. Convert modern space-separated rgb(r g b / a) -> rgba(r, g, b, a)
  css = css.replace(/rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*\/\s*([0-9.]+)\s*\)/g, 'rgba($1,$2,$3,$4)');
  css = css.replace(/rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*\)/g, 'rgb($1,$2,$3)');
  // 2. Replace `inset:0` / `inset:0px` shorthand (Chrome 87+) with explicit top/right/bottom/left
  css = css.replace(/([;{])inset:\s*0(?:px)?(?=[;}])/g, '$1top:0;right:0;bottom:0;left:0');
  // 3. Replace `inset-inline` / `inset-block` simple 0 cases if present
  css = css.replace(/([;{])inset-inline:\s*0(?:px)?(?=[;}])/g, '$1left:0;right:0');
  css = css.replace(/([;{])inset-block:\s*0(?:px)?(?=[;}])/g, '$1top:0;bottom:0');
  // 4. Unwrap Tailwind Preflight :where(...) selectors (Chrome 88+) for Android 6–10 WebView
  css = css.replace(/abbr:where\(\[title\]\)/g, 'abbr[title]');
  css = css.replace(/input:where\(\[type=button\]\)/g, 'input[type=button]');
  css = css.replace(/input:where\(\[type=reset\]\)/g, 'input[type=reset]');
  css = css.replace(/input:where\(\[type=submit\]\)/g, 'input[type=submit]');
  css = css.replace(/\[hidden\]:where\(:not\(\[hidden=until-found\]\)\)/g, '[hidden]');
  // 5. Fallback safety: convert any remaining `.sel:is(.dark *)` to `.dark .sel`
  css = css.replace(/(\.[a-zA-Z0-9_\\:/.-]+):is\(\.dark \*\)/g, '.dark $1');
  return css;
}

function transpileToEs5(code, filename) {
  const result = babel.transformSync(code, {
    filename,
    presets: [
      [
        '@babel/preset-env',
        {
          targets: { chrome: '44', android: '6' },
          modules: false,
          loose: true,
        },
      ],
    ],
    compact: false,
    comments: false,
    configFile: false,
    babelrc: false,
  });
  return result && result.code ? result.code : code;
}

function buildConfigJs(targetPlatform) {
  const cfg = {
    targetPlatform,
    supabaseUrl: SUPABASE_URL,
    supabaseAnonKey: SUPABASE_ANON_KEY,
    appBaseUrl: APP_BASE_URL,
    onlineFirst: true,
    version: '5.1.0',
  };
  return transpileToEs5(`window.RANKUP_CONFIG = ${JSON.stringify(cfg, null, 2)};\n`, `config.${targetPlatform}.js`);
}

function buildAndroidManifest(fullManifest) {
  const adminRouteIds = new Set(
    fullManifest.routes
      .filter((r) => ANDROID_EXCLUDED_CATEGORIES.has(r.category) || ANDROID_EXCLUDED_ROUTE_IDS.has(r.id))
      .map((r) => r.id)
  );
  const filteredRoutes = fullManifest.routes.filter((r) => !adminRouteIds.has(r.id));
  const filteredAliases = {};
  for (const [alias, target] of Object.entries(fullManifest.aliases || {})) {
    if (!adminRouteIds.has(target) && !ANDROID_EXCLUDED_ROUTE_IDS.has(alias)) {
      filteredAliases[alias] = target;
    }
  }
  return {
    ...fullManifest,
    targetPlatform: 'android',
    routes: filteredRoutes,
    aliases: filteredAliases,
  };
}

function stripAndroidForbiddenLinks(html, excludedIds) {
  // Remove <a>...</a> blocks whose rewritten route targets any excluded admin/payment route
  for (const id of excludedIds) {
    const anchorRe = new RegExp(`<a\\b[^>]*data-rankup-route="${id}"[^>]*>[\\s\\S]*?<\\/a>`, 'gi');
    html = html.replace(anchorRe, '');
  }
  // Remove any leftover references to excluded route slugs
  html = html.replace(/data-rankup-route="(?:admin-[^"]+|payment-checkout)"/gi, 'data-rankup-route="home"');
  html = html.replace(/#\/(?:admin-[a-z0-9-]+|payment-checkout)/gi, '#/home');
  // Replace any external wallet copy (Play Store anti-steering safety) with neutral entitlement wording
  html = html.replace(
    /eSewa renewal (?:verification )?failed\.?[^<]*/gi,
    'Plan status sync pending. Active RankUp entitlements sync automatically when signed in.'
  );
  html = html.replace(/\b(?:eSewa|Khalti|Fonepay)\b/gi, 'account');
  return html;
}

console.log('1/7 Cleaning dist/ ...');
cleanDir(DIST);
fs.mkdirSync(path.join(DIST, 'css'), { recursive: true });
fs.mkdirSync(path.join(DIST, 'js'), { recursive: true });
fs.mkdirSync(path.join(DIST, 'screens'), { recursive: true });

console.log('2/7 Copying deduplicated assets, fonts, PWA & Cloudflare Pages config ...');
copyDir(path.join(SRC, 'assets'), path.join(DIST, 'assets'));
fs.copyFileSync(path.join(SRC, 'manifest.json'), path.join(DIST, 'manifest.json'));
fs.copyFileSync(path.join(SRC, 'sw.js'), path.join(DIST, 'sw.js'));
if (fs.existsSync(path.join(SRC, '_redirects'))) {
  fs.copyFileSync(path.join(SRC, '_redirects'), path.join(DIST, '_redirects'));
}
if (fs.existsSync(path.join(SRC, '_headers'))) {
  fs.copyFileSync(path.join(SRC, '_headers'), path.join(DIST, '_headers'));
}

console.log('3/7 Compiling Tailwind v3 CSS with Android 6.0 safeguards ...');
const rawCssOut = path.join(DIST, 'css', 'rankup.css');
execFileSync(
  path.join(REPO, 'node_modules', '.bin', 'tailwindcss'),
  ['-i', path.join(SRC, 'styles', 'input.css'), '-o', rawCssOut, '--minify'],
  { cwd: REPO, stdio: 'inherit' }
);
const css = fs.readFileSync(rawCssOut, 'utf8');
fs.writeFileSync(rawCssOut, patchCssForAndroid6(css), 'utf8');

console.log('4/7 Building ES5 JS runtime (compat-polyfills, config, api, app-bridge, auth-app, user-app, checkout-web, admin-app, shell) ...');
for (const jsFile of ['compat-polyfills.js', 'api.js', 'app-bridge.js', 'auth-app.js', 'user-app.js', 'checkout-web.js', 'admin-app.js', 'shell.js']) {
  const rawJs = fs.readFileSync(path.join(SRC, 'js', jsFile), 'utf8');
  const es5 = transpileToEs5(rawJs, jsFile);
  fs.writeFileSync(path.join(DIST, 'js', jsFile), es5, 'utf8');
}
fs.writeFileSync(path.join(DIST, 'js', 'config.js'), buildConfigJs('web'), 'utf8');

console.log('5/7 Processing all 94 Web screens (online CSS, link rewriting, Babel ES5, live wiring) ...');
const manifest = JSON.parse(fs.readFileSync(path.join(SRC, 'routes.json'), 'utf8'));
const validRouteIds = new Set(manifest.routes.map((r) => r.id));
const aliasMap = manifest.aliases || {};
const ADMIN_PREFIXES = [
  'admin_', 'audit_logs', 'bulk_upload_import', 'import_staging_queue',
  'payment_qr_proofs', 'reported_mcqs_errata', 'study_rooms_badges_rewards',
  'syllabus_blueprints', 'users_subscriptions', 'writers_packs',
];
const AUTH_PREFIXES = ['login_sign_in', 'create_account', 'forgot_password_otp_reset'];
const CHECKOUT_PREFIXES = ['payment_checkout'];

function isAdminScreenFile(fn) {
  return ADMIN_PREFIXES.some((p) => fn.startsWith(p));
}

function isAuthScreenFile(fn) {
  return AUTH_PREFIXES.some((p) => fn.startsWith(p));
}

function isCheckoutScreenFile(fn) {
  return CHECKOUT_PREFIXES.some((p) => fn.startsWith(p));
}

function stripAdminOfflineWidgets(html) {
  return html
    .replace(/PROD\s*·\s*OFFLINE\s*SYNC/gi, 'SUPABASE · LIVE')
    .replace(/Offline Sync Health/gi, 'Supabase API Health')
    .replace(/Signed SQLite Size/gi, 'Postgres DB Size')
    .replace(/Signed Offline Pack/gi, 'Live Question Bank')
    .replace(/signed offline SQLite bundles/gi, 'live Supabase question packs')
    .replace(/Writers\s*&amp;\s*Offline Packs/gi, 'Writers &amp; Packs')
    .replace(/Published Offline Packs/gi, 'Published Live Packs')
    .replace(/Offline Pack Sync Rate/gi, 'Live Sync Success Rate')
    .replace(/Filter by offline-sync state/gi, 'Filter by account status')
    .replace(/Pro \+ Offline Packs/gi, 'Pro Plan Active')
    .replace(/Pro Plan and Offline Pack entitlements/gi, 'Pro Plan entitlements')
    .replace(/Delta sync queued for /gi, 'Live update published for ')
    .replace(/Offline Bundle Build/gi, 'Live Supabase Status')
    .replace(/Pending Delta Patches/gi, 'Pending Review Items')
    .replace(/Publish Delta Bundle/gi, 'Publish Live Updates')
    .replace(/Syncs to offline bundle\s*v?[\d.]*/gi, 'Publishes live to Supabase')
    .replace(/offline bundle/gi, 'live database')
    .replace(/Devices on Pack v[\d.]+/gi, 'Connected via Supabase REST')
    .replace(/Offline Pack/gi, 'Live Pack')
    .replace(/Offline Sync/gi, 'Live Sync');
}

function resolveLinkSlug(hrefPath) {
  const parts = hrefPath.split('/').filter(Boolean);
  let folder = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
  folder = folder.replace(/-(?:web|mobile)$/i, '').toLowerCase();
  if (validRouteIds.has(folder)) return folder;
  if (aliasMap[folder]) return aliasMap[folder];
  const underscored = folder.replace(/-/g, '_');
  const found = manifest.routes.find((r) => r.slug === underscored || r.id === folder);
  return found ? found.id : null;
}

let screenCount = 0;
let rewrittenLinks = 0;
let transpiledScripts = 0;
let transpileErrors = 0;

const screenFiles = fs.readdirSync(path.join(SRC, 'screens')).filter((f) => f.endsWith('.html')).sort();
for (const fn of screenFiles) {
  let html = fs.readFileSync(path.join(SRC, 'screens', fn), 'utf8');

  html = html.replace(/<script[^>]*cdn\.tailwindcss\.com[^>]*><\/script>\s*/gi, '');
  html = html.replace(/<script\s+id="tailwind-config"[^>]*>[\s\S]*?<\/script>\s*/gi, '');
  html = html.replace(/<link[^>]*fonts\.googleapis\.com[^>]*>\s*/gi, '');
  html = html.replace(/<link[^>]*fonts\.gstatic\.com[^>]*>\s*/gi, '');

  html = html.replace(
    /isDark\s*\?\s*(['"])https:\/\/lh3\.googleusercontent\.com\/[^'"]+\1\s*:\s*(['"])https:\/\/lh3\.googleusercontent\.com\/[^'"]+\2/g,
    "isDark ? '../assets/rankup-logo-dark.png' : '../assets/rankup-logo-light.png'"
  );
  html = html.replace(
    /https:\/\/lh3\.googleusercontent\.com\/[^\s'")]+/g,
    '../assets/rankup-logo-dark.png'
  );

  html = html.replace(
    /<meta\s+name="viewport"\s+content="([^"]*)"\s*\/?>/i,
    (m, content) =>
      content.includes('viewport-fit')
        ? m
        : `<meta name="viewport" content="${content}, viewport-fit=cover">`
  );

  if (isAdminScreenFile(fn)) {
    html = stripAdminOfflineWidgets(html);
  }

  html = html.replace(/href="(\.\.[^"]+)"/gi, (full, rawHref) => {
    const [p, q] = rawHref.split('?');
    const slug = resolveLinkSlug(p);
    if (!slug) return full;
    rewrittenLinks++;
    const qAttr = q ? ` data-rankup-query="${q.replace(/"/g, '&quot;')}"` : '';
    return `href="../index.html#/${slug}${q ? '?' + q : ''}" data-rankup-route="${slug}"${qAttr}`;
  });

  html = html.replace(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi, (full, attrs = '', body) => {
    if (/\bsrc\s*=/i.test(attrs)) return full;
    if (!body || !body.trim()) return full;
    try {
      const es5 = transpileToEs5(body, `${fn}.inline.js`);
      transpiledScripts++;
      return `<script${attrs}>\n${es5}\n</script>`;
    } catch (err) {
      transpileErrors++;
      console.warn(`  WARN Babel failed in ${fn}: ${err.message}`);
      return full;
    }
  });

  const scripts = [
    '  <link rel="stylesheet" href="../css/rankup.css">',
    '  <script src="../js/compat-polyfills.js"></script>',
    '  <script src="../js/config.js"></script>',
    '  <script src="../js/api.js"></script>',
    '  <script src="../js/app-bridge.js"></script>',
  ];
  if (isAuthScreenFile(fn)) {
    scripts.push('  <script src="../js/auth-app.js"></script>');
  } else if (isAdminScreenFile(fn)) {
    scripts.push('  <script src="../js/admin-app.js"></script>');
  } else if (isCheckoutScreenFile(fn)) {
    scripts.push('  <script src="../js/checkout-web.js"></script>');
  } else {
    scripts.push('  <script src="../js/user-app.js"></script>');
  }
  html = html.replace(/<\/head>/i, `${scripts.join('\n')}\n</head>`);

  if (fn.includes('_mobile_')) {
    html = html.replace(
      /(<nav[^>]*class="[^"]*fixed\s+bottom-0[^"]*")/gi,
      (m) => m.replace('class="', 'class="safe-bottom ')
    );
  }

  fs.writeFileSync(path.join(DIST, 'screens', fn), html, 'utf8');
  screenCount++;
}

console.log('6/7 Writing unified Web shell (dist/index.html) ...');
const shellTpl = fs.readFileSync(path.join(SRC, 'shell', 'index.html'), 'utf8');
const webManifest = { ...manifest, targetPlatform: 'web' };
fs.writeFileSync(
  path.join(DIST, 'index.html'),
  shellTpl.replace('<!-- ROUTES_DATA_INJECT -->', `<script>window.RANKUP_MANIFEST = ${JSON.stringify(webManifest)};</script>`),
  'utf8'
);

console.log(
  `7/7 Built Web dist/ (${screenCount} screens | ${rewrittenLinks} links rewritten | ` +
    `${transpiledScripts} inline scripts transpiled to ES5 | ${transpileErrors} errors)`
);

if (SYNC_ANDROID) {
  console.log(`\nBuilding sanitized Android-only bundle -> ${ANDROID_WWW} ...`);
  cleanDir(ANDROID_WWW);
  fs.mkdirSync(path.join(ANDROID_WWW, 'css'), { recursive: true });
  fs.mkdirSync(path.join(ANDROID_WWW, 'js'), { recursive: true });
  fs.mkdirSync(path.join(ANDROID_WWW, 'screens'), { recursive: true });

  copyDir(path.join(DIST, 'assets'), path.join(ANDROID_WWW, 'assets'));
  copyDir(path.join(DIST, 'css'), path.join(ANDROID_WWW, 'css'));
  // Copy ONLY non-admin, non-external-checkout JS runtime files to Android APK assets
  for (const jf of ['compat-polyfills.js', 'api.js', 'app-bridge.js', 'auth-app.js', 'user-app.js', 'shell.js']) {
    fs.copyFileSync(path.join(DIST, 'js', jf), path.join(ANDROID_WWW, 'js', jf));
  }
  fs.writeFileSync(path.join(ANDROID_WWW, 'js', 'config.js'), buildConfigJs('android'), 'utf8');

  const androidManifest = buildAndroidManifest(manifest);
  const excludedRouteIds = new Set(
    manifest.routes
      .filter((r) => ANDROID_EXCLUDED_CATEGORIES.has(r.category) || ANDROID_EXCLUDED_ROUTE_IDS.has(r.id))
      .map((r) => r.id)
  );
  const excludedFileNames = new Set(ANDROID_EXCLUDED_FILES);
  for (const r of manifest.routes) {
    if (excludedRouteIds.has(r.id)) {
      if (r.mobile) excludedFileNames.add(path.basename(r.mobile));
      if (r.web) excludedFileNames.add(path.basename(r.web));
    }
  }

  const playSafeSubHtml = fs.readFileSync(path.join(SRC, 'android-overrides', 'subscription.html'), 'utf8');
  let androidCount = 0;
  for (const fn of fs.readdirSync(path.join(DIST, 'screens')).sort()) {
    if (excludedFileNames.has(fn)) continue;
    let outHtml;
    if (fn === 'subscription_mobile_dark.html' || fn === 'subscription_web_dark.html') {
      outHtml = playSafeSubHtml;
    } else {
      outHtml = fs.readFileSync(path.join(DIST, 'screens', fn), 'utf8');
      outHtml = stripAndroidForbiddenLinks(outHtml, excludedRouteIds);
    }
    fs.writeFileSync(path.join(ANDROID_WWW, 'screens', fn), outHtml, 'utf8');
    androidCount++;
  }

  fs.writeFileSync(
    path.join(ANDROID_WWW, 'index.html'),
    shellTpl.replace(
      '<!-- ROUTES_DATA_INJECT -->',
      `<script>window.RANKUP_MANIFEST = ${JSON.stringify(androidManifest)};</script>`
    ),
    'utf8'
  );

  console.log(
    `Android assets synced: ${androidCount} screens (${excludedFileNames.size} admin/checkout screens excluded, ` +
      `${androidManifest.routes.length} routes allowed, Play-safe subscription active).`
  );
}
