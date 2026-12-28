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
  // 6. Fallback safety: replace `backdrop-filter` with webkit prefix (already done by autoprefixer)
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

console.log('1/6 Cleaning dist/ ...');
cleanDir(DIST);
fs.mkdirSync(path.join(DIST, 'css'), { recursive: true });
fs.mkdirSync(path.join(DIST, 'js'), { recursive: true });
fs.mkdirSync(path.join(DIST, 'screens'), { recursive: true });

console.log('2/6 Copying deduplicated assets & offline fonts ...');
copyDir(path.join(SRC, 'assets'), path.join(DIST, 'assets'));
fs.copyFileSync(path.join(SRC, 'manifest.json'), path.join(DIST, 'manifest.json'));
fs.copyFileSync(path.join(SRC, 'sw.js'), path.join(DIST, 'sw.js'));

console.log('3/6 Compiling Tailwind v3 CSS with Android 6.0 safeguards ...');
const rawCssOut = path.join(DIST, 'css', 'rankup.css');
execFileSync(
  path.join(REPO, 'node_modules', '.bin', 'tailwindcss'),
  ['-i', path.join(SRC, 'styles', 'input.css'), '-o', rawCssOut, '--minify'],
  { cwd: REPO, stdio: 'inherit' }
);
const css = fs.readFileSync(rawCssOut, 'utf8');
fs.writeFileSync(rawCssOut, patchCssForAndroid6(css), 'utf8');

console.log('4/6 Building ES5 JS runtime (compat-polyfills, app-bridge, shell) ...');
for (const jsFile of ['compat-polyfills.js', 'app-bridge.js', 'shell.js']) {
  const rawJs = fs.readFileSync(path.join(SRC, 'js', jsFile), 'utf8');
  const es5 = transpileToEs5(rawJs, jsFile);
  fs.writeFileSync(path.join(DIST, 'js', jsFile), es5, 'utf8');
}

console.log('5/6 Processing all 94 screens (offline CSS, link rewriting, Babel ES5) ...');
const manifest = JSON.parse(fs.readFileSync(path.join(SRC, 'routes.json'), 'utf8'));
const validRouteIds = new Set(manifest.routes.map((r) => r.id));
const aliasMap = manifest.aliases || {};

function resolveLinkSlug(hrefPath) {
  // e.g. ../mock-hub-nec-only-web/MockHubNecOnlyWeb.html -> mock-hub-nec-only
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

  // Remove external Tailwind CDN script & inline tailwind-config block (now precompiled!)
  html = html.replace(/<script[^>]*cdn\.tailwindcss\.com[^>]*><\/script>\s*/gi, '');
  html = html.replace(/<script\s+id="tailwind-config"[^>]*>[\s\S]*?<\/script>\s*/gi, '');

  // Remove external Google Fonts links (now bundled locally offline!)
  html = html.replace(/<link[^>]*fonts\.googleapis\.com[^>]*>\s*/gi, '');
  html = html.replace(/<link[^>]*fonts\.gstatic\.com[^>]*>\s*/gi, '');

  // Replace hidden Stitch lh3.googleusercontent.com dark/light logo URLs inside inline JS
  html = html.replace(
    /isDark\s*\?\s*(['"])https:\/\/lh3\.googleusercontent\.com\/[^'"]+\1\s*:\s*(['"])https:\/\/lh3\.googleusercontent\.com\/[^'"]+\2/g,
    "isDark ? '../assets/rankup-logo-dark.png' : '../assets/rankup-logo-light.png'"
  );
  html = html.replace(
    /https:\/\/lh3\.googleusercontent\.com\/[^\s'")]+/g,
    '../assets/rankup-logo-dark.png'
  );

  // Ensure viewport-fit=cover for Android 15/16 notches & edge-to-edge
  html = html.replace(
    /<meta\s+name="viewport"\s+content="([^"]*)"\s*\/?>/i,
    (m, content) =>
      content.includes('viewport-fit')
        ? m
        : `<meta name="viewport" content="${content}, viewport-fit=cover">`
  );

  // Rewrite all broken relative Stitch links (../folder/Page.html[?query]) to unified shell routes
  html = html.replace(/href="(\.\.[^"]+)"/gi, (full, rawHref) => {
    const [p, q] = rawHref.split('?');
    const slug = resolveLinkSlug(p);
    if (!slug) return full;
    rewrittenLinks++;
    const qAttr = q ? ` data-rankup-query="${q.replace(/"/g, '&quot;')}"` : '';
    return `href="../index.html#/${slug}${q ? '?' + q : ''}" data-rankup-route="${slug}"${qAttr}`;
  });

  // Transpile all remaining inline <script> blocks to ES5 for Android 6.0 WebView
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

  // Inject local precompiled RankUp CSS + ES5 polyfills + unified bridge right before </head>
  const injection = [
    '  <link rel="stylesheet" href="../css/rankup.css">',
    '  <script src="../js/compat-polyfills.js"></script>',
    '  <script src="../js/app-bridge.js"></script>',
  ].join('\n');
  html = html.replace(/<\/head>/i, `${injection}\n</head>`);

  // Add safe-bottom clearance to fixed bottom navs on mobile screens
  if (fn.includes('_mobile_')) {
    html = html.replace(
      /(<nav[^>]*class="[^"]*fixed\s+bottom-0[^"]*")/gi,
      (m) => m.replace('class="', 'class="safe-bottom ')
    );
  }

  fs.writeFileSync(path.join(DIST, 'screens', fn), html, 'utf8');
  screenCount++;
}

// Build unified shell index.html with injected routes manifest
const shellTpl = fs.readFileSync(path.join(SRC, 'shell', 'index.html'), 'utf8');
const shellOut = shellTpl.replace(
  '<!-- ROUTES_DATA_INJECT -->',
  `<script>window.RANKUP_MANIFEST = ${JSON.stringify(manifest)};</script>`
);
fs.writeFileSync(path.join(DIST, 'index.html'), shellOut, 'utf8');

console.log(
  `6/6 Built ${screenCount} screens | ${rewrittenLinks} links rewritten | ` +
    `${transpiledScripts} inline scripts transpiled to ES5 (${transpileErrors} errors)`
);

if (SYNC_ANDROID) {
  console.log(`Syncing dist/ -> ${ANDROID_WWW} ...`);
  cleanDir(ANDROID_WWW);
  copyDir(DIST, ANDROID_WWW);
  console.log('Android assets synced.');
}
