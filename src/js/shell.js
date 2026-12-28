/*
 * RankUp App Shell Controller (ES5-compatible for Android 6.0–16 & Web)
 */
(function (w, d) {
  'use strict';

  var MANIFEST = w.RANKUP_MANIFEST || { defaultRoute: 'home', routes: [], aliases: {} };
  var ROUTES = MANIFEST.routes || [];
  var ALIASES = MANIFEST.aliases || {};
  var ROUTE_MAP = {};
  for (var i = 0; i < ROUTES.length; i++) {
    ROUTE_MAP[ROUTES[i].id] = ROUTES[i];
  }

  var THEME_KEY = 'rankup-theme';
  var MODE_KEY = 'rankup-layout-mode';
  var HISTORY_STACK = [];
  var CURRENT_ROUTE = MANIFEST.defaultRoute || 'home';
  var CURRENT_QUERY = '';
  var CURRENT_VARIANT = 'web';

  var frame = d.getElementById('screen-frame');
  var frameWrap = d.getElementById('frame-wrap');
  var titleEl = d.getElementById('shell-screen-title');
  var backBtn = d.getElementById('btn-back');
  var themeBtn = d.getElementById('btn-theme');
  var themeIcon = d.getElementById('shell-theme-icon');
  var shellLogo = d.getElementById('shell-logo');
  var metaTheme = d.getElementById('meta-theme-color');
  var dirBtn = d.getElementById('btn-directory');
  var drawerRoot = d.getElementById('drawer-root');
  var drawerBackdrop = d.getElementById('drawer-backdrop');
  var drawerClose = d.getElementById('btn-drawer-close');
  var drawerSearch = d.getElementById('drawer-search');
  var drawerList = d.getElementById('drawer-list');
  var drawerCount = d.getElementById('drawer-count');
  var layoutToggle = d.getElementById('layout-toggle');
  var offlineBanner = d.getElementById('offline-banner');
  var TARGET_PLATFORM = (w.RANKUP_CONFIG && w.RANKUP_CONFIG.targetPlatform) || 'web';
  var AUTH_ROLE = 'anon';
  var SUPABASE_LIVE = !!(
    w.RANKUP_CONFIG &&
    w.RANKUP_CONFIG.supabaseUrl &&
    w.RANKUP_CONFIG.supabaseUrl.indexOf('YOUR_PROJECT_REF') === -1 &&
    w.RANKUP_CONFIG.supabaseAnonKey &&
    w.RANKUP_CONFIG.supabaseAnonKey.indexOf('YOUR_SUPABASE_ANON_KEY') === -1
  );

  function canSeeAdmin() {
    if (TARGET_PLATFORM === 'android') return false;
    if (!SUPABASE_LIVE) return true; // allow demo preview before .env keys are set
    return AUTH_ROLE === 'super_admin' || AUTH_ROLE === 'lead_reviewer' || AUTH_ROLE === 'payment_verifier';
  }

  function getSaved(key, fallback) {
    try {
      var v = w.localStorage.getItem(key);
      if (v) return v;
    } catch (e) {}
    return fallback;
  }

  function save(key, val) {
    try {
      w.localStorage.setItem(key, val);
    } catch (e) {}
  }

  function isAndroidNative() {
    return !!(w.RankUpNative && w.RankUpNative.isAndroid && w.RankUpNative.isAndroid());
  }

  function resolveRouteId(rawId) {
    var clean = String(rawId || '').replace(/^#?\/?/, '').toLowerCase();
    clean = clean.replace(/\.html$/i, '').replace(/_/g, '-');
    if (ROUTE_MAP[clean]) return clean;
    if (ALIASES[clean] && ROUTE_MAP[ALIASES[clean]]) return ALIASES[clean];
    // Fuzzy fallback match
    for (var i = 0; i < ROUTES.length; i++) {
      if (ROUTES[i].id.indexOf(clean) !== -1 || clean.indexOf(ROUTES[i].id) !== -1) {
        return ROUTES[i].id;
      }
    }
    return MANIFEST.defaultRoute || 'home';
  }

  function getLayoutMode() {
    var m = getSaved(MODE_KEY, 'auto');
    if (m !== 'auto' && m !== 'mobile' && m !== 'web') return 'auto';
    return m;
  }

  function effectiveVariant() {
    var mode = getLayoutMode();
    if (mode === 'mobile') return 'mobile';
    if (mode === 'web') return 'web';
    var wWidth = w.innerWidth || d.documentElement.clientWidth || 1024;
    return wWidth <= 768 ? 'mobile' : 'web';
  }

  function updateLayoutButtons() {
    var mode = getLayoutMode();
    frameWrap.className = 'rankup-frame-wrap mode-' + mode;
    var buttons = layoutToggle.querySelectorAll('button[data-mode]');
    for (var i = 0; i < buttons.length; i++) {
      var active = buttons[i].getAttribute('data-mode') === mode;
      buttons[i].style.backgroundColor = active ? '#0D9488' : 'transparent';
      buttons[i].style.color = active ? '#FFFFFF' : 'inherit';
    }
    // Hide desktop layout switcher on small Android phones
    if (isAndroidNative() && (w.innerWidth || 0) <= 768) {
      layoutToggle.style.display = 'none';
    } else {
      layoutToggle.style.display = 'flex';
    }
  }

  function applyTheme(theme, notifyFrame) {
    var isDark = theme !== 'light';
    if (isDark) {
      d.documentElement.classList.add('dark');
      d.documentElement.classList.remove('light');
      themeIcon.textContent = 'light_mode';
      shellLogo.src = './assets/rankup-logo-dark.png';
      if (metaTheme) metaTheme.setAttribute('content', '#0F172A');
    } else {
      d.documentElement.classList.remove('dark');
      d.documentElement.classList.add('light');
      themeIcon.textContent = 'dark_mode';
      shellLogo.src = './assets/rankup-logo-light.png';
      if (metaTheme) metaTheme.setAttribute('content', '#FFFFFF');
    }
    save(THEME_KEY, isDark ? 'dark' : 'light');

    if (notifyFrame !== false && frame && frame.contentWindow) {
      try {
        frame.contentWindow.postMessage({ type: 'rankup:set-theme', theme: isDark ? 'dark' : 'light' }, '*');
      } catch (e) {}
    }

    if (w.RankUpNative && typeof w.RankUpNative.setTheme === 'function') {
      try {
        w.RankUpNative.setTheme(isDark ? 'dark' : 'light');
      } catch (e) {}
    }
  }

  function updateBackButton() {
    backBtn.style.display = HISTORY_STACK.length > 0 ? 'flex' : 'none';
  }

  function loadRoute(routeId, query, pushHistory) {
    var resolved = resolveRouteId(routeId);
    var entry = ROUTE_MAP[resolved];
    if (!entry) return;

    var variant = effectiveVariant();
    var targetFile = (variant === 'mobile' ? entry.mobile : entry.web) || entry.web || entry.mobile;
    var srcUrl = './' + targetFile + (query ? '?' + query : '');

    if (pushHistory && (resolved !== CURRENT_ROUTE || query !== CURRENT_QUERY)) {
      HISTORY_STACK.push({ route: CURRENT_ROUTE, query: CURRENT_QUERY });
      if (HISTORY_STACK.length > 40) HISTORY_STACK.shift();
    }

    CURRENT_ROUTE = resolved;
    CURRENT_QUERY = query || '';
    CURRENT_VARIANT = variant;

    titleEl.textContent = entry.title;
    d.title = entry.title + ' — RankUp';
    frame.src = srcUrl;
    updateBackButton();
    renderDrawer(drawerSearch.value || '');

    var targetHash = '#/' + resolved + (CURRENT_QUERY ? '?' + CURRENT_QUERY : '');
    if (w.location.hash !== targetHash) {
      w.location.hash = targetHash;
    }
  }

  function goBack() {
    if (drawerRoot.style.display !== 'none') {
      closeDrawer();
      return true;
    }
    if (HISTORY_STACK.length > 0) {
      var prev = HISTORY_STACK.pop();
      loadRoute(prev.route, prev.query, false);
      return true;
    }
    if (CURRENT_ROUTE !== (MANIFEST.defaultRoute || 'home')) {
      loadRoute(MANIFEST.defaultRoute || 'home', '', false);
      return true;
    }
    return false;
  }

  function openDrawer() {
    drawerRoot.style.display = 'block';
    renderDrawer(drawerSearch.value || '');
    setTimeout(function () {
      try { drawerSearch.focus(); } catch (e) {}
    }, 50);
  }

  function closeDrawer() {
    drawerRoot.style.display = 'none';
  }

  function renderDrawer(filter) {
    var q = String(filter || '').toLowerCase().trim();
    var groups = {};
    var groupOrder = ['Core Study', 'Mock Hubs', 'Progress & Profile', 'Billing & Legal', 'Auth', 'Admin'];
    var totalShown = 0;

    for (var i = 0; i < ROUTES.length; i++) {
      var r = ROUTES[i];
      if (q && r.title.toLowerCase().indexOf(q) === -1 && r.id.indexOf(q) === -1 && r.category.toLowerCase().indexOf(q) === -1) {
        continue;
      }
      if (!groups[r.category]) groups[r.category] = [];
      groups[r.category].push(r);
      totalShown++;
    }

    var modeLabel = TARGET_PLATFORM === 'android' ? 'Android' : 'Web';
    drawerCount.textContent = totalShown + ' of ' + ROUTES.length + ' modules · ' + modeLabel + ' Online-First';
    drawerList.innerHTML = '';

    for (var g = 0; g < groupOrder.length; g++) {
      var cat = groupOrder[g];
      if (cat === 'Admin' && !canSeeAdmin()) continue;
      var items = groups[cat];
      if (!items || !items.length) continue;

      var heading = d.createElement('div');
      heading.textContent = cat + ' (' + items.length + ')';
      heading.style.cssText = 'font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;opacity:0.6;padding:10px 8px 4px 8px;';
      drawerList.appendChild(heading);

      for (var j = 0; j < items.length; j++) {
        (function (item) {
          var btn = d.createElement('button');
          btn.type = 'button';
          var isActive = item.id === CURRENT_ROUTE;
          btn.style.cssText =
            'width:100%;display:flex;align-items:center;justify-content:space-between;text-align:left;' +
            'padding:8px 10px;margin:2px 0;border-radius:10px;border:0;cursor:pointer;font-size:13px;' +
            'background:' + (isActive ? '#0D9488' : 'transparent') + ';' +
            'color:' + (isActive ? '#FFFFFF' : 'inherit') + ';';
          var label = d.createElement('span');
          label.textContent = item.title;
          label.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-right:8px;';
          var chev = d.createElement('span');
          chev.className = 'material-symbols-outlined';
          chev.textContent = 'chevron_right';
          chev.style.cssText = 'font-size:16px;opacity:0.7;flex-shrink:0;';
          btn.appendChild(label);
          btn.appendChild(chev);
          btn.addEventListener('click', function () {
            closeDrawer();
            loadRoute(item.id, '', true);
          });
          drawerList.appendChild(btn);
        })(items[j]);
      }
    }

    if (totalShown === 0) {
      var empty = d.createElement('div');
      empty.textContent = 'No screens matched "' + filter + '".';
      empty.style.cssText = 'padding:24px 12px;text-align:center;font-size:13px;opacity:0.65;';
      drawerList.appendChild(empty);
    }
  }

  function captureOAuthHash() {
    try {
      var h = w.location.hash || '';
      if (h.indexOf('access_token=') === -1) return false;
      var q = h.replace(/^#\/?/, '');
      var params = new w.URLSearchParams(q);
      var accessToken = params.get('access_token');
      if (!accessToken) return false;
      var sess = {
        access_token: accessToken,
        refresh_token: params.get('refresh_token') || '',
        expires_in: Number(params.get('expires_in') || 3600),
        expires_at: Math.floor(Date.now() / 1000) + Number(params.get('expires_in') || 3600),
        token_type: params.get('token_type') || 'bearer',
      };
      save('rankup-supabase-session', JSON.stringify(sess));
      if (w.history && w.history.replaceState) {
        w.history.replaceState(null, '', w.location.pathname + w.location.search + '#/home');
      } else {
        w.location.hash = '#/home';
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function parseHash() {
    var h = w.location.hash || '';
    if (!h || h === '#' || h === '#/' || h.indexOf('access_token=') !== -1) {
      return { route: MANIFEST.defaultRoute || 'home', query: '' };
    }
    var body = h.replace(/^#\/?/, '');
    var qIdx = body.indexOf('?');
    if (qIdx >= 0) {
      return { route: body.slice(0, qIdx), query: body.slice(qIdx + 1) };
    }
    return { route: body, query: '' };
  }

  // Event wiring
  backBtn.addEventListener('click', goBack);
  themeBtn.addEventListener('click', function () {
    var nowDark = d.documentElement.classList.contains('dark');
    applyTheme(nowDark ? 'light' : 'dark', true);
  });
  dirBtn.addEventListener('click', openDrawer);
  drawerBackdrop.addEventListener('click', closeDrawer);
  drawerClose.addEventListener('click', closeDrawer);
  drawerSearch.addEventListener('input', function () {
    renderDrawer(drawerSearch.value);
  });

  var modeBtns = layoutToggle.querySelectorAll('button[data-mode]');
  for (var m = 0; m < modeBtns.length; m++) {
    modeBtns[m].addEventListener('click', function () {
      var mode = this.getAttribute('data-mode');
      save(MODE_KEY, mode);
      updateLayoutButtons();
      var nextV = effectiveVariant();
      if (nextV !== CURRENT_VARIANT) {
        loadRoute(CURRENT_ROUTE, CURRENT_QUERY, false);
      }
    });
  }

  w.addEventListener('resize', function () {
    updateLayoutButtons();
    var nextV = effectiveVariant();
    if (nextV !== CURRENT_VARIANT) {
      loadRoute(CURRENT_ROUTE, CURRENT_QUERY, false);
    }
  });

  w.addEventListener('hashchange', function () {
    if (captureOAuthHash()) {
      loadRoute(MANIFEST.defaultRoute || 'home', '', false);
      return;
    }
    var parsed = parseHash();
    var r = resolveRouteId(parsed.route);
    if (r !== CURRENT_ROUTE || parsed.query !== CURRENT_QUERY) {
      loadRoute(r, parsed.query, true);
    }
  });

  w.addEventListener('message', function (ev) {
    if (!ev || !ev.data) return;
    if (ev.data.type === 'rankup:navigate') {
      loadRoute(ev.data.route, ev.data.query || '', true);
    } else if (ev.data.type === 'rankup:theme') {
      applyTheme(ev.data.theme, false);
    } else if (ev.data.type === 'rankup:auth-changed') {
      AUTH_ROLE = (ev.data.entitlement && ev.data.entitlement.role) || 'anon';
      renderDrawer(drawerSearch.value || '');
    }
  });

  function updateConnectivity() {
    var online = typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : true;
    if (offlineBanner) {
      offlineBanner.style.display = online ? 'none' : 'block';
    }
    if (frameWrap) {
      frameWrap.style.top = online ? '44px' : '74px';
    }
    if (frame && frame.contentWindow) {
      try {
        frame.contentWindow.postMessage({ type: 'rankup:connectivity', online: online }, '*');
      } catch (e) {}
    }
  }

  w.addEventListener('online', updateConnectivity);
  w.addEventListener('offline', updateConnectivity);

  // Expose hardware back button handler for Android 6.0–16 (predictive back)
  w.__rankupHandleBack = function () {
    return goBack();
  };

  w.__rankupOpenDirectory = openDrawer;

  // Boot (capture OAuth tokens before router normalizes hash)
  captureOAuthHash();
  applyTheme(getSaved(THEME_KEY, 'dark'), false);
  updateLayoutButtons();
  updateConnectivity();
  var initial = parseHash();
  loadRoute(initial.route, initial.query, false);

  // Register online-first Service Worker on Web (skip inside Android asset host)
  if (
    'serviceWorker' in navigator &&
    !isAndroidNative() &&
    TARGET_PLATFORM !== 'android' &&
    (w.location.protocol === 'https:' || w.location.hostname === 'localhost' || w.location.hostname === '127.0.0.1')
  ) {
    w.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }
})(window, document);
