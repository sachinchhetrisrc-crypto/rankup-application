/*
 * RankUp Unified Admin Console Controller (Web-only — NEVER bundled into Android APK)
 * - Enforces Supabase RBAC role guard across all 11 admin screens
 * - Renders ONE shared sidebar across all 11 admin screens + 4 live control views:
 *   Daily Challenge Scheduler, Plans & Promo Codes, NEC ID Verification, Announcements & Legal
 * - Replaces offline SQLite / delta-sync status with live Supabase Realtime status
 * - Wires live Blueprint 100% publish check & Audit Log SHA-256 chain verification
 */
(function (w, d) {
  'use strict';

  var ADMIN_NAV = [
    { group: 'Overview', items: [
      { id: 'admin-overview', label: 'Overview', icon: 'dashboard' },
      { id: 'admin-panel', label: 'Admin Console', icon: 'admin_panel_settings' },
    ]},
    { group: 'Content & Exams', items: [
      { id: 'bulk-upload-import', label: 'Bulk Upload & Import', icon: 'cloud_upload' },
      { id: 'import-staging-queue', label: 'Import Staging Queue', icon: 'pending_actions' },
      { id: 'writers-packs', label: 'Writers & Packs', icon: 'menu_book' },
      { id: 'syllabus-blueprints', label: 'Syllabus Blueprints', icon: 'account_tree' },
      { id: 'reported-mcqs-errata', label: 'Reported MCQs', icon: 'report' },
      { panel: 'daily-challenges', label: 'Daily Challenge Scheduler', icon: 'bolt' },
    ]},
    { group: 'Users & Billing', items: [
      { id: 'users-subscriptions', label: 'Users & Billing', icon: 'group' },
      { id: 'payment-qr-proofs', label: 'Payment QR & Proofs', icon: 'qr_code_2' },
      { panel: 'plans-promos', label: 'Plans & Promo Codes', icon: 'sell' },
      { panel: 'nec-verification', label: 'NEC ID Verification', icon: 'verified' },
    ]},
    { group: 'Community & System', items: [
      { id: 'study-rooms-badges-rewards', label: 'Rooms, Badges & Rewards', icon: 'emoji_events' },
      { panel: 'announcements-legal', label: 'Announcements & Legal', icon: 'gavel' },
      { id: 'audit-logs', label: 'Audit Logs (SHA-256)', icon: 'shield' },
    ]},
  ];

  function currentRouteId() {
    var p = (w.location.pathname || '').toLowerCase();
    var m = p.match(/\/screens\/([a-z0-9_]+)_(?:web|mobile)_dark\.html$/);
    return m ? m[1].replace(/_/g, '-') : 'admin-overview';
  }

  function escapeHtml(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(msg, isError) {
    var t = d.getElementById('rankup-admin-toast');
    if (!t) {
      t = d.createElement('div');
      t.id = 'rankup-admin-toast';
      t.style.cssText = 'position:fixed;bottom:18px;right:18px;z-index:10050;padding:10px 14px;border-radius:10px;font-size:13px;font-weight:600;max-width:340px;color:#fff;border:1px solid rgba(255,255,255,0.2);';
      d.body.appendChild(t);
    }
    t.style.backgroundColor = isError ? '#DC2626' : '#0D9488';
    t.textContent = msg;
    t.style.display = 'block';
    clearTimeout(t._timer);
    t._timer = setTimeout(function () { t.style.display = 'none'; }, 3600);
  }

  function renderAccessDenied(ent) {
    d.body.innerHTML =
      '<div style="min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0F172A;color:#F1F5F9;padding:24px;font-family:Inter,sans-serif;">' +
      '<div style="max-width:440px;width:100%;background:#1E293B;border:1px solid #334155;border-radius:16px;padding:28px;text-align:center;">' +
      '<span class="material-symbols-outlined" style="font-size:42px;color:#F59E0B;">lock</span>' +
      '<h1 style="margin:12px 0 8px 0;font-family:Plus Jakarta Sans,sans-serif;font-size:22px;font-weight:700;">Admin Access Restricted</h1>' +
      '<p style="margin:0 0 18px 0;color:#CBD5E1;font-size:14px;line-height:1.5;">' +
      (ent && ent.authenticated
        ? 'Your account (' + escapeHtml(ent.email || '') + ') has role <strong>' + escapeHtml(ent.role || 'learner') + '</strong>. Admin privileges (super_admin, lead_reviewer, or payment_verifier) are required.'
        : 'Please sign in with an authorized admin account to access the RankUp Admin Console.') +
      '</p>' +
      '<div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">' +
      '<button id="adm-go-login" style="padding:10px 18px;border:0;border-radius:10px;background:#0D9488;color:#fff;font-weight:600;cursor:pointer;">Sign In</button>' +
      '<button id="adm-go-home" style="padding:10px 18px;border:1px solid #475569;border-radius:10px;background:transparent;color:#F1F5F9;font-weight:600;cursor:pointer;">Back to Home</button>' +
      '</div></div></div>';
    var loginBtn = d.getElementById('adm-go-login');
    var homeBtn = d.getElementById('adm-go-home');
    if (loginBtn) loginBtn.addEventListener('click', function () { w.RankUpBridge.navigate('login-sign-in'); });
    if (homeBtn) homeBtn.addEventListener('click', function () { w.RankUpBridge.navigate('home'); });
  }

  function injectUnifiedSidebar(activeId, ent) {
    // Hide legacy inconsistent Stitch <aside> sidebars so only ONE unified sidebar appears
    var legacyAsides = d.querySelectorAll('aside');
    for (var i = 0; i < legacyAsides.length; i++) {
      if (legacyAsides[i].id === 'rankup-unified-admin-sidebar') continue;
      var cls = legacyAsides[i].className || '';
      // Only hide navigation rails (preserve right-hand inspector/publish drawers)
      if (legacyAsides[i].querySelector('a[data-rankup-route]') || cls.indexOf('w-64') !== -1 || cls.indexOf('w-60') !== -1) {
        if ((legacyAsides[i].getAttribute('aria-label') || '').toLowerCase().indexOf('publish') === -1) {
          legacyAsides[i].style.display = 'none';
        }
      }
    }

    var isDesktop = (w.innerWidth || 1200) >= 1024;
    var sidebar = d.createElement('aside');
    sidebar.id = 'rankup-unified-admin-sidebar';
    sidebar.setAttribute('aria-label', 'Unified RankUp Admin Navigation');
    sidebar.style.cssText =
      'position:fixed;top:0;left:0;bottom:0;width:252px;z-index:9900;display:flex;flex-direction:column;' +
      'background:#0B1120;color:#F1F5F9;border-right:1px solid #1E293B;overflow:hidden;' +
      (isDesktop ? 'transform:translateX(0);' : 'transform:translateX(-100%);transition:transform 200ms ease;');

    var isLive = w.RankUpAPI && w.RankUpAPI.isConfigured();
    var roleText = (ent && ent.role && ent.role !== 'anon') ? ent.role : (isLive ? 'signed out' : 'demo preview');

    var navHtml = '';
    for (var g = 0; g < ADMIN_NAV.length; g++) {
      var grp = ADMIN_NAV[g];
      navHtml += '<div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#64748B;padding:12px 12px 4px 12px;">' + escapeHtml(grp.group) + '</div>';
      for (var j = 0; j < grp.items.length; j++) {
        var it = grp.items[j];
        var active = it.id && it.id === activeId;
        var attr = it.id ? 'data-admin-route="' + it.id + '"' : 'data-admin-panel="' + it.panel + '"';
        navHtml +=
          '<button type="button" ' + attr + ' style="width:100%;display:flex;align-items:center;gap:8px;padding:8px 12px;margin:1px 0;border:0;border-radius:8px;cursor:pointer;text-align:left;font-size:13px;' +
          'background:' + (active ? '#0D9488' : 'transparent') + ';color:' + (active ? '#FFFFFF' : '#CBD5E1') + ';">' +
          '<span class="material-symbols-outlined" style="font-size:18px;flex-shrink:0;">' + it.icon + '</span>' +
          '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escapeHtml(it.label) + '</span>' +
          '</button>';
      }
    }

    sidebar.innerHTML =
      '<div style="padding:14px 14px 12px 14px;border-bottom:1px solid #1E293B;display:flex;align-items:center;justify-content:space-between;">' +
        '<div style="display:flex;align-items:center;gap:8px;">' +
          '<img src="../assets/rankup-logo-dark.png" alt="RankUp" style="width:26px;height:26px;border-radius:6px;">' +
          '<div><div style="font-family:Plus Jakarta Sans,sans-serif;font-weight:700;font-size:14px;color:#F8FAFC;">RankUp Admin</div>' +
          '<div style="font-size:11px;color:#94A3B8;">' + escapeHtml(roleText) + '</div></div>' +
        '</div>' +
        '<button type="button" id="adm-sidebar-close" aria-label="Close menu" style="display:' + (isDesktop ? 'none' : 'flex') + ';border:0;background:rgba(148,163,184,0.16);color:#F1F5F9;width:28px;height:28px;border-radius:6px;align-items:center;justify-content:center;cursor:pointer;">' +
          '<span class="material-symbols-outlined" style="font-size:18px;">close</span>' +
        '</button>' +
      '</div>' +
      '<nav style="flex:1;overflow-y:auto;padding:6px 8px 14px 8px;">' + navHtml + '</nav>' +
      '<div style="padding:12px;border-top:1px solid #1E293B;background:#070C17;">' +
        '<div style="display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:8px;background:' + (isLive ? 'rgba(22,163,74,0.14)' : 'rgba(245,158,11,0.14)') + ';border:1px solid ' + (isLive ? 'rgba(22,163,74,0.35)' : 'rgba(245,158,11,0.35)') + ';margin-bottom:8px;">' +
          '<span class="material-symbols-outlined" style="font-size:16px;color:' + (isLive ? '#4ADE80' : '#FBBF24') + ';">' + (isLive ? 'cloud_done' : 'info') + '</span>' +
          '<div style="font-size:11px;line-height:1.3;">' +
            '<div style="font-weight:700;color:#F8FAFC;">' + (isLive ? 'Supabase Live' : 'Demo Preview') + '</div>' +
            '<div style="color:#94A3B8;">' + (isLive ? 'Online-first · Realtime ready' : 'Configure .env for live writes') + '</div>' +
          '</div>' +
        '</div>' +
        '<div style="display:flex;gap:6px;">' +
          '<button type="button" id="adm-back-app" style="flex:1;padding:7px 8px;border:1px solid #334155;border-radius:8px;background:transparent;color:#CBD5E1;font-size:11px;font-weight:600;cursor:pointer;">Learner App</button>' +
          '<button type="button" id="adm-signout" style="padding:7px 10px;border:1px solid #334155;border-radius:8px;background:transparent;color:#FCA5A5;font-size:11px;font-weight:600;cursor:pointer;">Sign Out</button>' +
        '</div>' +
      '</div>';

    d.body.appendChild(sidebar);

    // Offset content cleanly on desktop so unified sidebar never overlaps main workspace
    if (isDesktop) {
      d.body.style.paddingLeft = '252px';
    }

    // Mobile drawer toggle button
    var toggleBtn = d.createElement('button');
    toggleBtn.id = 'adm-mobile-menu-btn';
    toggleBtn.type = 'button';
    toggleBtn.setAttribute('aria-label', 'Open Admin Menu');
    toggleBtn.style.cssText =
      'position:fixed;bottom:16px;left:16px;z-index:9890;display:' + (isDesktop ? 'none' : 'flex') + ';align-items:center;gap:6px;' +
      'padding:10px 14px;border:0;border-radius:999px;background:#0D9488;color:#FFFFFF;font-size:13px;font-weight:600;cursor:pointer;';
    toggleBtn.innerHTML = '<span class="material-symbols-outlined" style="font-size:18px;">menu</span><span>Admin Menu</span>';
    d.body.appendChild(toggleBtn);

    function openSidebar() { sidebar.style.transform = 'translateX(0)'; }
    function closeSidebar() { if ((w.innerWidth || 0) < 1024) sidebar.style.transform = 'translateX(-100%)'; }

    toggleBtn.addEventListener('click', openSidebar);
    var closeBtn = d.getElementById('adm-sidebar-close');
    if (closeBtn) closeBtn.addEventListener('click', closeSidebar);

    w.addEventListener('resize', function () {
      var desk = (w.innerWidth || 1200) >= 1024;
      d.body.style.paddingLeft = desk ? '252px' : '0px';
      toggleBtn.style.display = desk ? 'none' : 'flex';
      if (closeBtn) closeBtn.style.display = desk ? 'none' : 'flex';
      sidebar.style.transform = desk ? 'translateX(0)' : 'translateX(-100%)';
    });

    // Wire sidebar buttons
    var routeBtns = sidebar.querySelectorAll('button[data-admin-route]');
    for (var r = 0; r < routeBtns.length; r++) {
      routeBtns[r].addEventListener('click', function () {
        var dest = this.getAttribute('data-admin-route');
        closeSidebar();
        w.RankUpBridge.navigate(dest);
      });
    }

    var panelBtns = sidebar.querySelectorAll('button[data-admin-panel]');
    for (var p = 0; p < panelBtns.length; p++) {
      panelBtns[p].addEventListener('click', function () {
        var panelId = this.getAttribute('data-admin-panel');
        closeSidebar();
        openControlPanel(panelId);
      });
    }

    d.getElementById('adm-back-app').addEventListener('click', function () {
      w.RankUpBridge.navigate('home');
    });
    d.getElementById('adm-signout').addEventListener('click', function () {
      w.RankUpAPI.signOut().then(function () {
        w.RankUpBridge.navigate('login-sign-in');
      });
    });

    // Add top banner in demo mode
    if (!isLive) {
      var banner = d.createElement('div');
      banner.id = 'rankup-admin-demo-banner';
      banner.style.cssText =
        'background:rgba(245,158,11,0.14);border-bottom:1px solid rgba(245,158,11,0.35);color:#FDE68A;' +
        'padding:8px 16px;font-size:12px;font-weight:500;text-align:center;';
      banner.textContent = 'Demo Preview Mode — Add SUPABASE_URL and SUPABASE_ANON_KEY to .env and rebuild for live RBAC & database writes.';
      d.body.insertBefore(banner, d.body.firstChild);
    }
  }

  // Modal container for the 4 new Admin Control Views
  function ensureModal() {
    var root = d.getElementById('rankup-admin-modal-root');
    if (root) return root;
    root = d.createElement('div');
    root.id = 'rankup-admin-modal-root';
    root.style.cssText = 'display:none;position:fixed;top:0;right:0;bottom:0;left:0;z-index:10020;background:rgba(2,6,23,0.72);padding:20px;overflow-y:auto;';
    root.innerHTML =
      '<div style="max-width:760px;margin:24px auto;background:#1E293B;color:#F1F5F9;border:1px solid #334155;border-radius:16px;overflow:hidden;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:1px solid #334155;background:#162032;">' +
          '<h2 id="adm-modal-title" style="margin:0;font-family:Plus Jakarta Sans,sans-serif;font-size:17px;font-weight:700;"></h2>' +
          '<button type="button" id="adm-modal-close" style="border:0;background:rgba(148,163,184,0.16);color:#F1F5F9;width:30px;height:30px;border-radius:8px;cursor:pointer;display:flex;align-items:center;justify-content:center;">' +
            '<span class="material-symbols-outlined" style="font-size:18px;">close</span>' +
          '</button>' +
        '</div>' +
        '<div id="adm-modal-body" style="padding:18px;font-size:13px;line-height:1.5;"></div>' +
      '</div>';
    d.body.appendChild(root);
    d.getElementById('adm-modal-close').addEventListener('click', function () { root.style.display = 'none'; });
    root.addEventListener('click', function (ev) { if (ev.target === root) root.style.display = 'none'; });
    return root;
  }

  function inputStyle() {
    return 'width:100%;padding:8px 10px;border-radius:8px;border:1px solid #475569;background:#0F172A;color:#F1F5F9;font-size:13px;';
  }

  function btnPrimaryStyle() {
    return 'padding:8px 14px;border:0;border-radius:8px;background:#0D9488;color:#FFFFFF;font-size:13px;font-weight:600;cursor:pointer;';
  }

  function openControlPanel(panelId) {
    var root = ensureModal();
    var titleEl = d.getElementById('adm-modal-title');
    var bodyEl = d.getElementById('adm-modal-body');
    root.style.display = 'block';

    if (panelId === 'daily-challenges') {
      titleEl.textContent = 'Daily Challenge Scheduler';
      bodyEl.innerHTML =
        '<p style="margin:0 0 12px 0;color:#94A3B8;">Schedule live daily 10-question micro-sets published directly to <code>daily_challenges</code>.</p>' +
        '<form id="adm-dc-form" style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:16px;">' +
          '<input id="dc-date" type="date" required style="' + inputStyle() + '">' +
          '<input id="dc-code" type="text" placeholder="Code e.g. DC-2026-1229" required style="' + inputStyle() + '">' +
          '<input id="dc-title" type="text" placeholder="Challenge Title" required style="' + inputStyle() + ';grid-column:span 2;">' +
          '<input id="dc-mins" type="number" min="1" value="8" placeholder="Minutes" style="' + inputStyle() + '">' +
          '<input id="dc-xp" type="number" min="0" value="10" placeholder="XP Reward" style="' + inputStyle() + '">' +
          '<label style="display:flex;align-items:center;gap:6px;color:#CBD5E1;"><input id="dc-pub" type="checkbox" checked> Publish immediately</label>' +
          '<button type="submit" style="' + btnPrimaryStyle() + '">Save Daily Challenge</button>' +
        '</form>' +
        '<div id="adm-dc-list" style="color:#94A3B8;">Loading scheduled challenges...</div>';
      loadTablePreview('daily_challenges', 'adm-dc-list', function (r) {
        return escapeHtml(r.challenge_date) + ' · <strong>' + escapeHtml(r.title) + '</strong> (' + escapeHtml(r.code) + ') — ' + (r.is_published ? 'Published' : 'Draft');
      });
      d.getElementById('adm-dc-form').addEventListener('submit', function (ev) {
        ev.preventDefault();
        var payload = {
          challenge_date: d.getElementById('dc-date').value,
          code: d.getElementById('dc-code').value.trim(),
          title: d.getElementById('dc-title').value.trim(),
          duration_minutes: Number(d.getElementById('dc-mins').value || 8),
          xp_reward: Number(d.getElementById('dc-xp').value || 10),
          is_published: d.getElementById('dc-pub').checked,
        };
        w.RankUpAPI.upsert('daily_challenges', payload, 'challenge_date').then(function () {
          w.RankUpAPI.logAudit('DAILY_CHALLENGE_UPSERT', 'daily_challenges', payload.code, payload);
          showToast('Daily Challenge saved live!');
          loadTablePreview('daily_challenges', 'adm-dc-list', function (r) {
            return escapeHtml(r.challenge_date) + ' · <strong>' + escapeHtml(r.title) + '</strong> (' + escapeHtml(r.code) + ') — ' + (r.is_published ? 'Published' : 'Draft');
          });
        }).catch(function (err) { showToast(err.message, true); });
      });
    } else if (panelId === 'plans-promos') {
      titleEl.textContent = 'Plans & Promo Codes';
      bodyEl.innerHTML =
        '<p style="margin:0 0 12px 0;color:#94A3B8;">Manage subscription plans (<code>plans</code>) and discount codes (<code>promo_codes</code>) for web checkout.</p>' +
        '<form id="adm-promo-form" style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:16px;">' +
          '<input id="promo-code" type="text" placeholder="PROMO20" required style="' + inputStyle() + '">' +
          '<select id="promo-type" style="' + inputStyle() + '"><option value="percent">Percent (%)</option><option value="fixed_npr">Fixed NPR</option></select>' +
          '<input id="promo-val" type="number" min="1" value="20" required style="' + inputStyle() + '">' +
          '<button type="submit" style="' + btnPrimaryStyle() + ';grid-column:span 3;">Create / Activate Promo Code</button>' +
        '</form>' +
        '<div style="font-weight:700;margin-bottom:6px;">Active Plans</div><div id="adm-plans-list" style="margin-bottom:14px;color:#94A3B8;">Loading...</div>' +
        '<div style="font-weight:700;margin-bottom:6px;">Promo Codes</div><div id="adm-promos-list" style="color:#94A3B8;">Loading...</div>';
      loadTablePreview('plans', 'adm-plans-list', function (r) {
        return '<strong>' + escapeHtml(r.name) + '</strong> — NPR ' + escapeHtml(r.price_npr) + ' / ' + escapeHtml(r.duration_days) + ' days';
      });
      loadTablePreview('promo_codes', 'adm-promos-list', function (r) {
        return '<code>' + escapeHtml(r.code) + '</code> — ' + escapeHtml(r.discount_value) + (r.discount_type === 'percent' ? '%' : ' NPR') + ' (' + escapeHtml(r.redemptions_count) + ' used)';
      });
      d.getElementById('adm-promo-form').addEventListener('submit', function (ev) {
        ev.preventDefault();
        var payload = {
          code: d.getElementById('promo-code').value.trim().toUpperCase(),
          discount_type: d.getElementById('promo-type').value,
          discount_value: Number(d.getElementById('promo-val').value || 10),
          is_active: true,
        };
        w.RankUpAPI.upsert('promo_codes', payload, 'code').then(function () {
          w.RankUpAPI.logAudit('PROMO_UPSERT', 'promo_codes', payload.code, payload);
          showToast('Promo code ' + payload.code + ' saved.');
          loadTablePreview('promo_codes', 'adm-promos-list', function (r) {
            return '<code>' + escapeHtml(r.code) + '</code> — ' + escapeHtml(r.discount_value) + (r.discount_type === 'percent' ? '%' : ' NPR') + ' (' + escapeHtml(r.redemptions_count) + ' used)';
          });
        }).catch(function (err) { showToast(err.message, true); });
      });
    } else if (panelId === 'nec-verification') {
      titleEl.textContent = 'NEC ID Verification Queue';
      bodyEl.innerHTML =
        '<p style="margin:0 0 12px 0;color:#94A3B8;">Review submitted Nepal Engineering Council licenses (<code>nec_verifications</code>).</p>' +
        '<div id="adm-nec-list" style="color:#94A3B8;">Loading pending submissions...</div>';
      if (!w.RankUpAPI.isConfigured()) {
        d.getElementById('adm-nec-list').innerHTML = '<div style="padding:12px;border-radius:8px;background:#0F172A;border:1px solid #334155;">Configure Supabase in <code>.env</code> to review live NEC verification requests.</div>';
      } else {
        w.RankUpAPI.select('nec_verifications', { select: '*', order: 'created_at.desc', limit: 30 }).then(function (rows) {
          var box = d.getElementById('adm-nec-list');
          if (!rows || !rows.length) {
            box.textContent = 'No NEC verification requests found.';
            return;
          }
          box.innerHTML = '';
          for (var i = 0; i < rows.length; i++) {
            (function (row) {
              var div = d.createElement('div');
              div.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;margin-bottom:8px;border-radius:10px;background:#0F172A;border:1px solid #334155;';
              div.innerHTML =
                '<div><strong>' + escapeHtml(row.license_number) + '</strong> · ' + escapeHtml(row.discipline) +
                '<div style="font-size:11px;color:#94A3B8;">Status: ' + escapeHtml(row.status) + '</div></div>' +
                '<div style="display:flex;gap:6px;">' +
                '<button data-nec="approved" style="padding:6px 10px;border:0;border-radius:6px;background:#16A34A;color:#fff;cursor:pointer;font-size:12px;">Approve</button>' +
                '<button data-nec="rejected" style="padding:6px 10px;border:0;border-radius:6px;background:#DC2626;color:#fff;cursor:pointer;font-size:12px;">Reject</button>' +
                '</div>';
              div.querySelector('[data-nec="approved"]').addEventListener('click', function () {
                updateNec(row, 'approved');
              });
              div.querySelector('[data-nec="rejected"]').addEventListener('click', function () {
                updateNec(row, 'rejected');
              });
              box.appendChild(div);
            })(rows[i]);
          }
        }).catch(function (err) {
          d.getElementById('adm-nec-list').textContent = err.message;
        });
      }
    } else if (panelId === 'announcements-legal') {
      titleEl.textContent = 'Announcements & Legal Config';
      bodyEl.innerHTML =
        '<p style="margin:0 0 12px 0;color:#94A3B8;">Publish live announcements, banners, and independent-study legal disclaimers (<code>announcements</code>).</p>' +
        '<form id="adm-ann-form" style="display:flex;flex-direction:column;gap:10px;margin-bottom:16px;">' +
          '<select id="ann-kind" style="' + inputStyle() + '">' +
            '<option value="banner">App Banner</option>' +
            '<option value="notice">Notice</option>' +
            '<option value="legal_disclaimer">Legal Disclaimer</option>' +
            '<option value="terms">Terms of Service</option>' +
            '<option value="privacy">Privacy Policy</option>' +
          '</select>' +
          '<input id="ann-title" type="text" placeholder="Title" required style="' + inputStyle() + '">' +
          '<textarea id="ann-body" rows="3" placeholder="Message body..." required style="' + inputStyle() + '"></textarea>' +
          '<button type="submit" style="' + btnPrimaryStyle() + '">Publish Live</button>' +
        '</form>' +
        '<div id="adm-ann-list" style="color:#94A3B8;">Loading...</div>';
      loadTablePreview('announcements', 'adm-ann-list', function (r) {
        return '[' + escapeHtml(r.kind) + '] <strong>' + escapeHtml(r.title) + '</strong> — ' + escapeHtml(r.body);
      });
      d.getElementById('adm-ann-form').addEventListener('submit', function (ev) {
        ev.preventDefault();
        var payload = {
          kind: d.getElementById('ann-kind').value,
          title: d.getElementById('ann-title').value.trim(),
          body: d.getElementById('ann-body').value.trim(),
          is_active: true,
        };
        w.RankUpAPI.insert('announcements', payload).then(function () {
          w.RankUpAPI.logAudit('ANNOUNCEMENT_PUBLISH', 'announcements', payload.kind, { title: payload.title });
          showToast('Announcement published live!');
          loadTablePreview('announcements', 'adm-ann-list', function (r) {
            return '[' + escapeHtml(r.kind) + '] <strong>' + escapeHtml(r.title) + '</strong> — ' + escapeHtml(r.body);
          });
        }).catch(function (err) { showToast(err.message, true); });
      });
    }
  }

  function updateNec(row, status) {
    w.RankUpAPI.update('nec_verifications', { id: 'eq.' + row.id }, { status: status, reviewed_at: new Date().toISOString() })
      .then(function () {
        if (status === 'approved' && row.user_id) {
          return w.RankUpAPI.update('profiles', { id: 'eq.' + row.user_id }, { nec_verified: true, nec_license_no: row.license_number });
        }
      })
      .then(function () {
        w.RankUpAPI.logAudit('NEC_' + status.toUpperCase(), 'nec_verifications', row.id, { license_number: row.license_number });
        showToast('NEC request marked ' + status + '.');
        openControlPanel('nec-verification');
      })
      .catch(function (err) { showToast(err.message, true); });
  }

  function loadTablePreview(table, targetId, formatter) {
    var box = d.getElementById(targetId);
    if (!box) return;
    if (!w.RankUpAPI.isConfigured()) {
      box.innerHTML = '<div style="padding:10px 12px;border-radius:8px;background:#0F172A;border:1px solid #334155;">Demo Preview: connect Supabase in <code>.env</code> to load live <code>' + escapeHtml(table) + '</code> rows.</div>';
      return;
    }
    w.RankUpAPI.select(table, { select: '*', order: 'created_at.desc', limit: 20 }).then(function (rows) {
      if (!rows || !rows.length) {
        box.textContent = 'No rows yet.';
        return;
      }
      var html = '';
      for (var i = 0; i < rows.length; i++) {
        html += '<div style="padding:8px 10px;margin-bottom:6px;border-radius:8px;background:#0F172A;border:1px solid #334155;color:#E2E8F0;">' + formatter(rows[i]) + '</div>';
      }
      box.innerHTML = html;
    }).catch(function (err) {
      box.textContent = err.message;
    });
  }

  function enhanceAuditLogs() {
    var main = d.querySelector('main');
    if (!main || d.getElementById('rankup-audit-verify-bar')) return;
    var bar = d.createElement('div');
    bar.id = 'rankup-audit-verify-bar';
    bar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding:12px 16px;margin:12px 16px 0 16px;border-radius:12px;background:#1E293B;border:1px solid #334155;color:#F1F5F9;';
    bar.innerHTML =
      '<div style="font-size:13px;"><strong>SHA-256 Hash Chain:</strong> <span id="audit-chain-status" style="color:#94A3B8;">Append-only immutable audit log ready.</span></div>' +
      '<button id="btn-verify-chain" type="button" style="' + btnPrimaryStyle() + '">Verify Chain Integrity</button>';
    main.insertBefore(bar, main.firstChild);

    d.getElementById('btn-verify-chain').addEventListener('click', function () {
      var st = d.getElementById('audit-chain-status');
      if (!w.RankUpAPI.isConfigured()) {
        st.textContent = 'Demo Preview — connect Supabase to run verify_audit_chain().';
        return;
      }
      st.textContent = 'Verifying SHA-256 chain...';
      w.RankUpAPI.rpc('verify_audit_chain', {}).then(function (res) {
        if (res && res.valid) {
          st.style.color = '#4ADE80';
          st.textContent = 'Verified ✓ (' + res.checked + ' entries intact)';
          showToast('Audit log SHA-256 chain verified intact.');
        } else {
          st.style.color = '#F87171';
          st.textContent = 'Tamper alert at seq ' + (res && res.broken_seq);
          showToast('Audit chain integrity check failed!', true);
        }
      }).catch(function (err) {
        st.style.color = '#F87171';
        st.textContent = err.message;
      });
    });
  }

  function enhanceSyllabusBlueprints() {
    // Wire publish blueprint buttons to validate 100% sum & atomically commit via publish_syllabus_blueprint RPC
    var btns = d.querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) {
      var txt = (btns[i].textContent || '').trim().toLowerCase();
      if (txt.indexOf('publish blueprint') !== -1) {
        btns[i].addEventListener('click', function () {
          var totalEl = d.getElementById('total-weight-value');
          var rawTotal = totalEl ? parseFloat((totalEl.textContent || '0').replace(/[^0-9.]/g, '')) : 0;
          if (Math.round(rawTotal * 100) !== 10000) {
            showToast('Cannot publish: chapter weights must sum to exactly 100% (currently ' + rawTotal + '%).', true);
            return;
          }
          if (!w.RankUpAPI.isConfigured()) {
            showToast('Valid 100% blueprint (Demo Preview — connect Supabase to publish live).');
            return;
          }
          var rows = d.querySelectorAll('#chapters-list > div');
          var weights = [];
          for (var j = 0; j < rows.length; j++) {
            var codeEl = rows[j].querySelector('span.font-mono');
            var numEl = rows[j].querySelector('.ch-num');
            if (codeEl && numEl) {
              weights.push({ code: codeEl.textContent.trim(), weight_pct: Number(numEl.value || 0) });
            }
          }
          w.RankUpAPI.select('syllabus_blueprints', { select: 'id,code', code: 'eq.BP-CIVIL-V1', limit: 1 }).then(function (bps) {
            if (!bps || !bps[0]) throw new Error('Blueprint BP-CIVIL-V1 not found in Supabase.');
            return w.RankUpAPI.rpc('publish_syllabus_blueprint', { p_blueprint_id: bps[0].id, p_weights: weights });
          }).then(function () {
            w.RankUpAPI.logAudit('BLUEPRINT_PUBLISH', 'syllabus_blueprints', 'BP-CIVIL-V1', { weight_sum_pct: rawTotal, chapters: weights.length });
            showToast('Blueprint published atomically at 100%!');
          }).catch(function (err) {
            showToast(err.message, true);
          });
        });
      }
    }
  }

  d.addEventListener('DOMContentLoaded', function () {
    if (!w.RankUpAPI) return;
    var activeId = currentRouteId();
    w.RankUpAPI.getEntitlement(false).then(function (ent) {
      // Live RBAC guard: enforce strictly when Supabase is configured
      if (w.RankUpAPI.isConfigured() && (!ent.authenticated || !w.RankUpAPI.isAdminRole(ent.role))) {
        renderAccessDenied(ent);
        return;
      }
      injectUnifiedSidebar(activeId, ent);
      if (activeId === 'audit-logs') enhanceAuditLogs();
      if (activeId === 'syllabus-blueprints') enhanceSyllabusBlueprints();
    });
  });

  w.RankUpAdmin = {
    openControlPanel: openControlPanel,
  };
})(window, document);
