/*
 * RankUp Screen Bridge (Web + Android 6.0–16)
 * Injected into every screen to unify theme, routing, back-button, and native status bar sync.
 */
(function (w, d) {
  'use strict';

  var THEME_KEY = 'rankup-theme';

  function getSavedTheme() {
    try {
      var t = w.localStorage.getItem(THEME_KEY);
      if (t === 'light' || t === 'dark') return t;
    } catch (e) {}
    return 'dark';
  }

  function applyTheme(theme) {
    var isDark = theme !== 'light';
    var root = d.documentElement;
    if (isDark) {
      root.classList.add('dark');
      root.classList.remove('light');
    } else {
      root.classList.remove('dark');
      root.classList.add('light');
    }

    // Swap RankUp logo variants if present
    var imgs = d.querySelectorAll('img');
    for (var i = 0; i < imgs.length; i++) {
      var src = imgs[i].getAttribute('src') || '';
      if (src.indexOf('rankup-logo-') !== -1) {
        imgs[i].setAttribute('src', isDark ? '../assets/rankup-logo-dark.png' : '../assets/rankup-logo-light.png');
      }
    }

    // Sync theme toggle icon if present
    var btn = d.getElementById('theme-toggle-btn');
    if (btn) {
      var icon = btn.querySelector('.material-symbols-outlined');
      if (icon) icon.textContent = isDark ? 'light_mode' : 'dark_mode';
    }

    try {
      w.localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
    } catch (e) {}

    // Notify Android native shell if running inside RankUp Android WebView
    if (w.RankUpNative && typeof w.RankUpNative.setTheme === 'function') {
      try {
        w.RankUpNative.setTheme(isDark ? 'dark' : 'light');
      } catch (e) {}
    }

    // Notify parent shell iframe host if embedded
    if (w.parent && w.parent !== w) {
      try {
        w.parent.postMessage({ type: 'rankup:theme', theme: isDark ? 'dark' : 'light' }, '*');
      } catch (e) {}
    }
  }

  function navigateToRoute(routeId, query) {
    if (w.parent && w.parent !== w) {
      try {
        w.parent.postMessage({ type: 'rankup:navigate', route: routeId, query: query || '' }, '*');
        return true;
      } catch (e) {}
    }
    w.location.href = '../index.html#/' + routeId + (query ? '?' + query : '');
    return true;
  }

  // Apply persisted theme immediately
  applyTheme(getSavedTheme());

  d.addEventListener('DOMContentLoaded', function () {
    applyTheme(getSavedTheme());

    // Keep theme toggle in sync with global RankUp theme state
    var themeBtn = d.getElementById('theme-toggle-btn');
    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        setTimeout(function () {
          var nowDark = d.documentElement.classList.contains('dark');
          applyTheme(nowDark ? 'dark' : 'light');
        }, 0);
      });
    }

    // Intercept rewritten data-rankup-route links inside iframe
    d.addEventListener('click', function (ev) {
      var target = ev.target;
      while (target && target !== d) {
        if (target.getAttribute && target.getAttribute('data-rankup-route')) {
          ev.preventDefault();
          var r = target.getAttribute('data-rankup-route');
          var q = target.getAttribute('data-rankup-query') || '';
          navigateToRoute(r, q);
          return;
        }
        target = target.parentNode;
      }
    });
  });

  // Listen for theme & connectivity commands from parent shell
  w.addEventListener('message', function (ev) {
    if (!ev || !ev.data) return;
    if (ev.data.type === 'rankup:set-theme') {
      applyTheme(ev.data.theme);
    } else if (ev.data.type === 'rankup:connectivity') {
      d.documentElement.setAttribute('data-rankup-online', ev.data.online ? 'true' : 'false');
    }
  });

  function isAndroidApp() {
    var cfg = w.RANKUP_CONFIG || {};
    if (cfg.targetPlatform === 'android') return true;
    return !!(w.RankUpNative && w.RankUpNative.isAndroid && w.RankUpNative.isAndroid());
  }

  function isOnline() {
    if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
      return navigator.onLine;
    }
    return true;
  }

  w.RankUpBridge = {
    applyTheme: applyTheme,
    getTheme: getSavedTheme,
    navigate: navigateToRoute,
    isAndroid: isAndroidApp,
    isOnline: isOnline,
    getConfig: function () {
      return w.RANKUP_CONFIG || { targetPlatform: isAndroidApp() ? 'android' : 'web' };
    },
  };
})(window, document);
