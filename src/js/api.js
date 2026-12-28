/*
 * RankUp Supabase Client (ES5 + Android 6.0 / Chrome 44+ safe)
 * Zero-dependency wrapper over Supabase Auth (GoTrue), PostgREST, Storage, and Realtime WebSocket.
 */
(function (w) {
  'use strict';

  var SESSION_KEY = 'rankup-supabase-session';
  var ENTITLEMENT_KEY = 'rankup-entitlement';
  var cfg = w.RANKUP_CONFIG || {};

  function getBaseUrl() {
    var u = (w.RANKUP_CONFIG && w.RANKUP_CONFIG.supabaseUrl) || cfg.supabaseUrl || '';
    return String(u).replace(/\/+$/, '');
  }

  function getAnonKey() {
    return String((w.RANKUP_CONFIG && w.RANKUP_CONFIG.supabaseAnonKey) || cfg.supabaseAnonKey || '');
  }

  function isConfigured() {
    var u = getBaseUrl();
    var k = getAnonKey();
    if (!u || !k) return false;
    if (u.indexOf('YOUR_PROJECT_REF') !== -1 || k.indexOf('YOUR_SUPABASE_ANON_KEY') !== -1) return false;
    return /^https:\/\//i.test(u);
  }

  function readJson(key) {
    try {
      var raw = w.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function writeJson(key, val) {
    try {
      if (val === null || val === undefined) {
        w.localStorage.removeItem(key);
      } else {
        w.localStorage.setItem(key, JSON.stringify(val));
      }
    } catch (e) {}
  }

  function getSession() {
    var s = readJson(SESSION_KEY);
    if (!s || !s.access_token) return null;
    return s;
  }

  function setSession(session) {
    if (session && session.access_token) {
      if (!session.expires_at && session.expires_in) {
        session.expires_at = Math.floor(Date.now() / 1000) + Number(session.expires_in);
      }
      writeJson(SESSION_KEY, session);
    } else {
      writeJson(SESSION_KEY, null);
      writeJson(ENTITLEMENT_KEY, null);
    }
    notifyParentAuth();
  }

  function notifyParentAuth() {
    var sess = getSession();
    var ent = readJson(ENTITLEMENT_KEY);
    var msg = {
      type: 'rankup:auth-changed',
      authenticated: !!sess,
      user: sess && sess.user ? sess.user : null,
      entitlement: ent || null,
    };
    try {
      if (w.parent && w.parent !== w) w.parent.postMessage(msg, '*');
    } catch (e) {}
    try {
      if (typeof w.CustomEvent === 'function') {
        w.dispatchEvent(new w.CustomEvent('rankup:auth-changed', { detail: msg }));
      }
    } catch (e) {}
  }

  function parseError(status, text) {
    try {
      var j = JSON.parse(text);
      return new Error(j.error_description || j.msg || j.message || j.error || 'Request failed (' + status + ')');
    } catch (e) {
      return new Error(text || 'Request failed (' + status + ')');
    }
  }

  function xhrRequest(method, url, headers, body) {
    return new Promise(function (resolve, reject) {
      if (!isConfigured()) {
        reject(new Error('Supabase is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY in .env and rebuild.'));
        return;
      }
      var xhr = new XMLHttpRequest();
      xhr.open(method, url, true);
      for (var k in headers) {
        if (Object.prototype.hasOwnProperty.call(headers, k) && headers[k] !== undefined && headers[k] !== null) {
          xhr.setRequestHeader(k, headers[k]);
        }
      }
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;
        if (xhr.status >= 200 && xhr.status < 300) {
          if (xhr.status === 204 || !xhr.responseText) {
            resolve(null);
            return;
          }
          try {
            resolve(JSON.parse(xhr.responseText));
          } catch (e) {
            resolve(xhr.responseText);
          }
        } else {
          reject(parseError(xhr.status, xhr.responseText));
        }
      };
      xhr.onerror = function () {
        reject(new Error('Network error — please check your internet connection.'));
      };
      xhr.ontimeout = function () {
        reject(new Error('Request timed out — please retry.'));
      };
      xhr.timeout = 20000;
      if (body === undefined || body === null) {
        xhr.send();
      } else if (typeof body === 'string' || (typeof FormData !== 'undefined' && body instanceof FormData) || (typeof Blob !== 'undefined' && body instanceof Blob)) {
        xhr.send(body);
      } else {
        xhr.send(JSON.stringify(body));
      }
    });
  }

  function authHeaders(extra) {
    var h = {
      apikey: getAnonKey(),
      'Content-Type': 'application/json',
    };
    var sess = getSession();
    h.Authorization = 'Bearer ' + (sess && sess.access_token ? sess.access_token : getAnonKey());
    if (extra) {
      for (var k in extra) {
        if (Object.prototype.hasOwnProperty.call(extra, k)) h[k] = extra[k];
      }
    }
    return h;
  }

  var refreshInFlight = null;

  function ensureFreshSession() {
    var sess = getSession();
    if (!sess) return Promise.resolve(null);
    var nowSec = Math.floor(Date.now() / 1000);
    if (!sess.expires_at || sess.expires_at - nowSec > 60) {
      return Promise.resolve(sess);
    }
    if (!sess.refresh_token) return Promise.resolve(sess);
    if (refreshInFlight) return refreshInFlight;
    refreshInFlight = xhrRequest(
      'POST',
      getBaseUrl() + '/auth/v1/token?grant_type=refresh_token',
      { apikey: getAnonKey(), 'Content-Type': 'application/json' },
      { refresh_token: sess.refresh_token }
    ).then(function (data) {
      refreshInFlight = null;
      if (data && data.access_token) {
        setSession(data);
        return data;
      }
      return sess;
    }).catch(function () {
      refreshInFlight = null;
      return sess;
    });
    return refreshInFlight;
  }

  function parseOAuthHash() {
    try {
      var hash = w.location.hash || '';
      if (hash.indexOf('access_token=') === -1) return null;
      var q = hash.replace(/^#\/?/, '');
      var params = new w.URLSearchParams(q);
      var accessToken = params.get('access_token');
      if (!accessToken) return null;
      var sess = {
        access_token: accessToken,
        refresh_token: params.get('refresh_token') || '',
        expires_in: Number(params.get('expires_in') || 3600),
        token_type: params.get('token_type') || 'bearer',
      };
      setSession(sess);
      return sess;
    } catch (e) {
      return null;
    }
  }

  function signInWithPassword(email, password) {
    return xhrRequest(
      'POST',
      getBaseUrl() + '/auth/v1/token?grant_type=password',
      { apikey: getAnonKey(), 'Content-Type': 'application/json' },
      { email: String(email || '').trim(), password: String(password || '') }
    ).then(function (data) {
      setSession(data);
      return getEntitlement(true).then(function (ent) {
        return { session: data, entitlement: ent };
      });
    });
  }

  function signUp(email, password, metadata) {
    return xhrRequest(
      'POST',
      getBaseUrl() + '/auth/v1/signup',
      { apikey: getAnonKey(), 'Content-Type': 'application/json' },
      {
        email: String(email || '').trim(),
        password: String(password || ''),
        data: metadata || {},
      }
    ).then(function (data) {
      if (data && data.access_token) {
        setSession(data);
      }
      return data;
    });
  }

  function sendOtp(email) {
    return xhrRequest(
      'POST',
      getBaseUrl() + '/auth/v1/otp',
      { apikey: getAnonKey(), 'Content-Type': 'application/json' },
      { email: String(email || '').trim(), create_user: true }
    );
  }

  function verifyOtp(email, token, type) {
    return xhrRequest(
      'POST',
      getBaseUrl() + '/auth/v1/verify',
      { apikey: getAnonKey(), 'Content-Type': 'application/json' },
      { email: String(email || '').trim(), token: String(token || '').trim(), type: type || 'recovery' }
    ).then(function (data) {
      if (data && data.access_token) {
        setSession(data);
      }
      return data;
    });
  }

  function resetPasswordForEmail(email) {
    var redirectTo = (w.RANKUP_CONFIG && w.RANKUP_CONFIG.appBaseUrl) || w.location.origin;
    redirectTo = String(redirectTo).replace(/\/+$/, '');
    return xhrRequest(
      'POST',
      getBaseUrl() + '/auth/v1/recover',
      { apikey: getAnonKey(), 'Content-Type': 'application/json' },
      { email: String(email || '').trim(), redirect_to: redirectTo + '/index.html#/forgot-password-otp-reset' }
    );
  }

  function updatePassword(newPassword) {
    return ensureFreshSession().then(function () {
      return xhrRequest(
        'PUT',
        getBaseUrl() + '/auth/v1/user',
        authHeaders(),
        { password: String(newPassword || '') }
      );
    });
  }

  function signInWithGoogle() {
    if (!isConfigured()) {
      return Promise.reject(new Error('Supabase is not configured. Add SUPABASE_URL and SUPABASE_ANON_KEY to .env first.'));
    }
    var cfgBase = w.RANKUP_CONFIG && w.RANKUP_CONFIG.appBaseUrl;
    var baseOrigin = cfgBase && /^https?:\/\//i.test(cfgBase)
      ? String(cfgBase).replace(/\/+$/, '')
      : w.location.origin + w.location.pathname.replace(/\/screens\/.*$/, '');
    var redirect = encodeURIComponent(baseOrigin + '/index.html');
    var url = getBaseUrl() + '/auth/v1/authorize?provider=google&redirect_to=' + redirect;
    (w.top || w).location.href = url;
    return Promise.resolve(true);
  }

  function signOut() {
    var sess = getSession();
    var p = sess && isConfigured()
      ? xhrRequest('POST', getBaseUrl() + '/auth/v1/logout', authHeaders(), {}).catch(function () {})
      : Promise.resolve();
    return p.then(function () {
      setSession(null);
      return true;
    });
  }

  function buildQuery(params) {
    if (!params) return '';
    var parts = [];
    for (var k in params) {
      if (Object.prototype.hasOwnProperty.call(params, k) && params[k] !== undefined && params[k] !== null && params[k] !== '') {
        parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(params[k])));
      }
    }
    return parts.length ? '?' + parts.join('&') : '';
  }

  function select(table, queryParams) {
    return ensureFreshSession().then(function () {
      return xhrRequest('GET', getBaseUrl() + '/rest/v1/' + table + buildQuery(queryParams), authHeaders());
    });
  }

  function insert(table, payload, preferReturn) {
    return ensureFreshSession().then(function () {
      return xhrRequest(
        'POST',
        getBaseUrl() + '/rest/v1/' + table,
        authHeaders({ Prefer: preferReturn === false ? 'return=minimal' : 'return=representation' }),
        payload
      );
    });
  }

  function update(table, matchQuery, payload) {
    return ensureFreshSession().then(function () {
      return xhrRequest(
        'PATCH',
        getBaseUrl() + '/rest/v1/' + table + buildQuery(matchQuery),
        authHeaders({ Prefer: 'return=representation' }),
        payload
      );
    });
  }

  function upsert(table, payload, onConflict) {
    var qp = onConflict ? '?on_conflict=' + encodeURIComponent(onConflict) : '';
    return ensureFreshSession().then(function () {
      return xhrRequest(
        'POST',
        getBaseUrl() + '/rest/v1/' + table + qp,
        authHeaders({ Prefer: 'resolution=merge-duplicates,return=representation' }),
        payload
      );
    });
  }

  function remove(table, matchQuery) {
    return ensureFreshSession().then(function () {
      return xhrRequest(
        'DELETE',
        getBaseUrl() + '/rest/v1/' + table + buildQuery(matchQuery),
        authHeaders({ Prefer: 'return=minimal' })
      );
    });
  }

  function rpc(fnName, params) {
    return ensureFreshSession().then(function () {
      return xhrRequest(
        'POST',
        getBaseUrl() + '/rest/v1/rpc/' + fnName,
        authHeaders(),
        params || {}
      );
    });
  }

  function getEntitlement(forceRefresh) {
    if (!isConfigured()) {
      return Promise.resolve({
        authenticated: false,
        configured: false,
        role: 'anon',
        plan: 'free',
        is_pro: false,
      });
    }
    var sess = getSession();
    if (!sess) {
      return Promise.resolve({
        authenticated: false,
        configured: true,
        role: 'anon',
        plan: 'free',
        is_pro: false,
      });
    }
    if (!forceRefresh) {
      var cached = readJson(ENTITLEMENT_KEY);
      if (cached && cached.authenticated) return Promise.resolve(cached);
    }
    return rpc('get_my_entitlement', {}).then(function (data) {
      var ent = data || { authenticated: false, role: 'learner', plan: 'free', is_pro: false };
      ent.configured = true;
      if (ent.authenticated && ent.user_id && (!sess.user || !sess.user.id)) {
        sess.user = { id: ent.user_id, email: ent.email || '' };
        writeJson(SESSION_KEY, sess);
      }
      writeJson(ENTITLEMENT_KEY, ent);
      notifyParentAuth();
      return ent;
    });
  }

  function encodeStoragePath(objectPath) {
    return String(objectPath || '').split('/').map(encodeURIComponent).join('/');
  }

  function sanitizeFilename(name) {
    return String(name || 'file').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 80);
  }

  function uploadFile(bucket, objectPath, file) {
    return ensureFreshSession().then(function () {
      var sess = getSession();
      var token = sess && sess.access_token ? sess.access_token : getAnonKey();
      var url = getBaseUrl() + '/storage/v1/object/' + encodeURIComponent(bucket) + '/' + encodeStoragePath(objectPath);
      return xhrRequest(
        'POST',
        url,
        {
          apikey: getAnonKey(),
          Authorization: 'Bearer ' + token,
          'Content-Type': (file && file.type) || 'application/octet-stream',
          'x-upsert': 'true',
        },
        file
      ).then(function () {
        return {
          path: objectPath,
          publicUrl: getPublicUrl(bucket, objectPath),
        };
      });
    });
  }

  function getPublicUrl(bucket, objectPath) {
    return getBaseUrl() + '/storage/v1/object/public/' + encodeURIComponent(bucket) + '/' + encodeStoragePath(objectPath);
  }

  function createSignedUrl(bucket, objectPath, expiresInSec) {
    return ensureFreshSession().then(function () {
      return xhrRequest(
        'POST',
        getBaseUrl() + '/storage/v1/object/sign/' + encodeURIComponent(bucket) + '/' + encodeStoragePath(objectPath),
        authHeaders(),
        { expiresIn: expiresInSec || 3600 }
      ).then(function (res) {
        if (res && res.signedURL) {
          return getBaseUrl() + '/storage/v1' + res.signedURL;
        }
        return null;
      });
    });
  }

  // Lightweight Phoenix WebSocket helper for Supabase Realtime (Chrome 44+ safe)
  // Pass optional pgChange = { event: '*', schema: 'public', table: 'study_rooms' }
  function subscribeRealtime(topic, onEvent, pgChange) {
    if (!isConfigured() || typeof w.WebSocket === 'undefined') {
      return { sendBroadcast: function () {}, close: function () {} };
    }
    var wsUrl = getBaseUrl().replace(/^https:/i, 'wss:') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(getAnonKey()) + '&vsn=1.0.0';
    var ws = new w.WebSocket(wsUrl);
    var ref = 1;
    var heartbeat = null;
    var closed = false;

    ws.onopen = function () {
      var joinCfg = { broadcast: { self: false }, presence: { key: '' } };
      if (pgChange && pgChange.table) {
        joinCfg.postgres_changes = [{
          event: pgChange.event || '*',
          schema: pgChange.schema || 'public',
          table: pgChange.table,
        }];
      }
      var sess = getSession();
      var joinPayload = {
        topic: topic,
        event: 'phx_join',
        payload: {
          config: joinCfg,
          access_token: (sess && sess.access_token) || getAnonKey(),
        },
        ref: String(ref++),
      };
      ws.send(JSON.stringify(joinPayload));
      heartbeat = setInterval(function () {
        if (ws.readyState === 1) {
          ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(ref++) }));
        }
      }, 25000);
    };

    ws.onmessage = function (ev) {
      if (!ev || !ev.data) return;
      try {
        var msg = JSON.parse(ev.data);
        if (typeof onEvent === 'function') onEvent(msg);
      } catch (e) {}
    };

    ws.onclose = function () {
      if (heartbeat) clearInterval(heartbeat);
    };

    return {
      sendBroadcast: function (eventName, payload) {
        if (!closed && ws.readyState === 1) {
          ws.send(JSON.stringify({
            topic: topic,
            event: 'broadcast',
            payload: { type: 'broadcast', event: eventName, payload: payload || {} },
            ref: String(ref++),
          }));
        }
      },
      close: function () {
        closed = true;
        if (heartbeat) clearInterval(heartbeat);
        try { ws.close(); } catch (e) {}
      },
    };
  }

  function logAudit(action, entityType, entityId, metadata) {
    var ent = readJson(ENTITLEMENT_KEY) || {};
    var sess = getSession();
    return insert('audit_logs', {
      actor_id: (sess && sess.user && sess.user.id) || ent.user_id || null,
      actor_role: ent.role || 'learner',
      action: action,
      entity_type: entityType,
      entity_id: entityId ? String(entityId) : null,
      metadata: metadata || {},
    }, false).catch(function () {});
  }

  function isAdminRole(role) {
    return role === 'super_admin' || role === 'lead_reviewer' || role === 'payment_verifier';
  }

  // Handle OAuth tokens if redirected back with #access_token=...
  parseOAuthHash();

  w.RankUpAPI = {
    isConfigured: isConfigured,
    getSession: getSession,
    setSession: setSession,
    getEntitlement: getEntitlement,
    isAdminRole: isAdminRole,
    sanitizeFilename: sanitizeFilename,
    signInWithPassword: signInWithPassword,
    signUp: signUp,
    sendOtp: sendOtp,
    verifyOtp: verifyOtp,
    resetPasswordForEmail: resetPasswordForEmail,
    updatePassword: updatePassword,
    signInWithGoogle: signInWithGoogle,
    signOut: signOut,
    select: select,
    insert: insert,
    update: update,
    upsert: upsert,
    remove: remove,
    rpc: rpc,
    uploadFile: uploadFile,
    getPublicUrl: getPublicUrl,
    createSignedUrl: createSignedUrl,
    subscribeRealtime: subscribeRealtime,
    logAudit: logAudit,
  };
})(window);
