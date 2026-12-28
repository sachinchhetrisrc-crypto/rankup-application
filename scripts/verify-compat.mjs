import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');
const DIST = path.join(REPO, 'dist');

const errors = [];

function check(cond, msg) {
  if (!cond) errors.push(msg);
}

// 1. Verify required output files exist
for (const req of ['index.html', 'manifest.json', 'sw.js', 'css/rankup.css', 'js/compat-polyfills.js', 'js/app-bridge.js', 'js/shell.js']) {
  check(fs.existsSync(path.join(DIST, req)), `Missing dist/${req}`);
}

// 2. Verify CSS has zero Android 6–10 breaking syntax
const css = fs.readFileSync(path.join(DIST, 'css', 'rankup.css'), 'utf8');
check(!css.includes(':is('), 'CSS contains :is() pseudo-class (breaks Android 6–10)');
check(!css.includes(':where('), 'CSS contains :where() pseudo-class (breaks Android 6–10)');
check(!/rgb\(\s*\d+\s+\d+\s+\d+\s*\//.test(css), 'CSS contains space-separated rgb(r g b / a) (breaks Android 6–7)');
check(!/[;{]inset:\s*0[;}]/.test(css), 'CSS contains inset:0 shorthand (breaks Android 6–10)');
check(!css.includes('--tw-bg-opacity'), 'CSS contains --tw-bg-opacity variable (breaks Android 6)');

// 3. Verify JS bundles are ES5-safe
for (const jf of ['compat-polyfills.js', 'app-bridge.js', 'shell.js']) {
  const js = fs.readFileSync(path.join(DIST, 'js', jf), 'utf8');
  check(!/\b(?:let|const)\s+[a-zA-Z_$]|=>|\?\.|\?\?/.test(js), `dist/js/${jf} contains ES6+ syntax`);
}

// 4. Verify all 94 screens are offline-clean, link-rewritten, and ES5-safe
const screensDir = path.join(DIST, 'screens');
const screens = fs.readdirSync(screensDir).filter((f) => f.endsWith('.html'));
check(screens.length === 94, `Expected 94 screens, found ${screens.length}`);

for (const fn of screens) {
  const html = fs.readFileSync(path.join(screensDir, fn), 'utf8');
  check(!/(?:src|href)="https?:\/\//i.test(html), `${fn} references external HTTP(S) URL`);
  check(!/lh3\.googleusercontent\.com|cdn\.tailwindcss\.com|fonts\.googleapis\.com/i.test(html), `${fn} contains external CDN/Google image URL`);
  const badRel = (html.match(/href="\.\.\/[^"]+"/gi) || []).filter(
    (m) => !m.includes('../css/') && !m.includes('../index.html') && !m.includes('../assets/')
  );
  check(badRel.length === 0, `${fn} has unrewritten relative links: ${badRel.join(', ')}`);
  for (const m of html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/gi)) {
    check(!/\b(?:let|const)\s+[a-zA-Z_$]|=>|\?\.|\?\?/.test(m[1]), `${fn} inline script contains ES6+ syntax`);
  }
}

// 5. Verify Android SDK targeting
const appGradle = fs.readFileSync(path.join(REPO, 'android', 'app', 'build.gradle'), 'utf8');
check(/minSdk\s+23\b/.test(appGradle), 'android/app/build.gradle must set minSdk 23 (Android 6.0)');
check(/targetSdk\s+36\b/.test(appGradle), 'android/app/build.gradle must set targetSdk 36 (Android 16)');
check(/compileSdk\s+36\b/.test(appGradle), 'android/app/build.gradle must set compileSdk 36 (Android 16)');

if (errors.length > 0) {
  console.error('COMPATIBILITY VERIFICATION FAILED:');
  for (const e of errors) console.error('  ✗ ' + e);
  process.exit(1);
}

console.log(`✓ All compatibility checks passed (${screens.length} screens, CSS ${(css.length / 1024).toFixed(1)} KB, ES5 OK, offline OK, Android API 23–36 OK)`);
