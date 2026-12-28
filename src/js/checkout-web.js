/*
 * RankUp Web Payment Checkout Controller (WEB-ONLY — NEVER bundled into Android APK!)
 * Loads live merchant QR codes from payment_qr_configs / merchant-qrs bucket,
 * pre-selects ?plan_id=, validates promo codes via validate_promo_code RPC,
 * records discounted final_npr, and uploads receipt proofs to private payment-proofs/<uid>/ storage.
 */
(function (w, d) {
  'use strict';

  function escapeHtml(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getQueryParam(key) {
    var qs = w.location.search || '';
    if (qs.charAt(0) === '?') qs = qs.slice(1);
    if (!qs) return '';
    var parts = qs.split('&');
    for (var i = 0; i < parts.length; i++) {
      var idx = parts[i].indexOf('=');
      if (idx > 0 && decodeURIComponent(parts[i].slice(0, idx)) === key) {
        return decodeURIComponent(parts[i].slice(idx + 1));
      }
    }
    return '';
  }

  function showMsg(el, text, isError) {
    if (!el) return;
    el.textContent = text;
    el.style.color = isError ? '#FCA5A5' : '#99F6E4';
  }

  function mountCheckoutPanel() {
    var main = d.querySelector('main') || d.body;
    var box = d.createElement('section');
    box.id = 'rk-web-checkout-live';
    box.style.cssText =
      'max-width:960px;margin:12px auto 20px auto;padding:16px;border-radius:14px;' +
      'background:#1E293B;border:1px solid #334155;color:#F1F5F9;font-size:13px;';
    box.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">' +
        '<strong style="font-family:Plus Jakarta Sans,sans-serif;font-size:15px;">Live QR Checkout (Web Only)</strong>' +
        '<span style="font-size:11px;padding:2px 8px;border-radius:999px;background:rgba(13,148,136,0.2);color:#2DD4BF;font-weight:600;">SUPABASE LIVE</span>' +
      '</div>' +
      '<div id="rk-co-status" style="margin-bottom:10px;color:#FDE68A;"></div>' +
      '<div id="rk-co-qrs" style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:12px;"></div>' +
      '<form id="rk-co-form" style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">' +
        '<select id="rk-co-plan" style="padding:8px;border-radius:8px;border:1px solid #475569;background:#0F172A;color:#F1F5F9;"></select>' +
        '<select id="rk-co-provider" style="padding:8px;border-radius:8px;border:1px solid #475569;background:#0F172A;color:#F1F5F9;">' +
          '<option value="esewa">eSewa</option><option value="khalti">Khalti</option><option value="fonepay">Fonepay / IME</option>' +
        '</select>' +
        '<input id="rk-co-promo" type="text" placeholder="Promo code (optional)" style="padding:8px;border-radius:8px;border:1px solid #475569;background:#0F172A;color:#F1F5F9;">' +
        '<button id="rk-co-apply-promo" type="button" style="padding:8px;border:1px solid #0D9488;border-radius:8px;background:transparent;color:#2DD4BF;font-weight:600;cursor:pointer;">Validate Promo</button>' +
        '<input id="rk-co-ref" type="text" placeholder="Transaction reference ID" required style="padding:8px;border-radius:8px;border:1px solid #475569;background:#0F172A;color:#F1F5F9;">' +
        '<input id="rk-co-file" type="file" accept="image/*,.pdf" required style="padding:6px;color:#CBD5E1;">' +
        '<button type="submit" style="grid-column:span 2;padding:10px;border:0;border-radius:8px;background:#0D9488;color:#FFFFFF;font-weight:600;cursor:pointer;">Submit Payment Proof for Verification</button>' +
      '</form>';
    main.insertBefore(box, main.firstChild);

    var statusEl = d.getElementById('rk-co-status');
    var qrsEl = d.getElementById('rk-co-qrs');
    var planSel = d.getElementById('rk-co-plan');
    var appliedPromoId = null;
    var appliedFinalNpr = null;
    var activePlans = [];
    var requestedPlanId = getQueryParam('plan_id');

    if (!w.RankUpAPI || !w.RankUpAPI.isConfigured()) {
      showMsg(statusEl, 'Demo Preview — Add SUPABASE_URL and SUPABASE_ANON_KEY to .env to load live merchant QRs and accept payment proofs.', false);
      planSel.innerHTML = '<option value="">Configure Supabase to load plans</option>';
      return;
    }

    planSel.addEventListener('change', function () {
      appliedPromoId = null;
      appliedFinalNpr = null;
      showMsg(statusEl, 'Plan changed — re-apply any promo code to recalculate discount.', false);
    });

    Promise.all([
      w.RankUpAPI.select('payment_qr_configs', { select: '*', is_active: 'eq.true' }),
      w.RankUpAPI.select('plans', { select: '*', is_active: 'eq.true', order: 'display_order.asc' }),
    ]).then(function (res) {
      var qrs = res[0] || [];
      activePlans = (res[1] || []).filter(function (p) { return Number(p.price_npr) > 0; });
      qrsEl.innerHTML = qrs.map(function (q) {
        var imgUrl = q.qr_image_path ? w.RankUpAPI.getPublicUrl('merchant-qrs', q.qr_image_path) : '';
        return '<div style="flex:1;min-width:190px;padding:10px;border-radius:10px;background:#0F172A;border:1px solid #334155;">' +
          '<strong>' + escapeHtml(q.display_name) + '</strong>' +
          '<div style="font-size:11px;color:#94A3B8;">' + escapeHtml(q.merchant_name) + ' · ' + escapeHtml(q.merchant_id) + '</div>' +
          (imgUrl ? '<img src="' + escapeHtml(imgUrl) + '" alt="' + escapeHtml(q.display_name) + ' QR" style="width:120px;height:120px;object-fit:contain;margin-top:6px;border-radius:8px;background:#fff;padding:4px;">' : '') +
          '</div>';
      }).join('');
      planSel.innerHTML = activePlans.map(function (p) {
        var selected = requestedPlanId && p.id === requestedPlanId ? ' selected' : '';
        return '<option value="' + escapeHtml(p.id) + '"' + selected + '>' + escapeHtml(p.name) + ' — NPR ' + escapeHtml(p.price_npr) + '</option>';
      }).join('');
      showMsg(statusEl, 'Live QR configs loaded from Supabase.', false);
    }).catch(function (err) {
      showMsg(statusEl, err.message, true);
    });

    d.getElementById('rk-co-apply-promo').addEventListener('click', function () {
      var code = d.getElementById('rk-co-promo').value.trim();
      var planId = planSel.value;
      if (!code || !planId) {
        showMsg(statusEl, 'Select a plan and enter a promo code.', true);
        return;
      }
      w.RankUpAPI.rpc('validate_promo_code', { p_code: code, p_plan_id: planId }).then(function (r) {
        if (r && r.valid) {
          appliedPromoId = r.promo_code_id;
          appliedFinalNpr = Number(r.final_npr);
          showMsg(statusEl, 'Promo applied! Final amount: NPR ' + r.final_npr + ' (saved NPR ' + r.discount_npr + ').', false);
        } else {
          appliedPromoId = null;
          appliedFinalNpr = null;
          showMsg(statusEl, (r && r.reason) || 'Invalid promo code.', true);
        }
      }).catch(function (err) { showMsg(statusEl, err.message, true); });
    });

    d.getElementById('rk-co-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var sess = w.RankUpAPI.getSession();
      if (!sess || !sess.user || !sess.user.id) {
        showMsg(statusEl, 'Please sign in before uploading a payment receipt.', true);
        return;
      }
      var planId = planSel.value;
      var planObj = activePlans.filter(function (p) { return p.id === planId; })[0];
      var file = d.getElementById('rk-co-file').files[0];
      var ref = d.getElementById('rk-co-ref').value.trim();
      var provider = d.getElementById('rk-co-provider').value;
      if (!file || !planId || !ref) {
        showMsg(statusEl, 'Select a plan, enter transaction reference ID, and attach receipt screenshot.', true);
        return;
      }
      var safeName = w.RankUpAPI.sanitizeFilename(file.name);
      var objPath = sess.user.id + '/' + Date.now() + '-' + safeName;
      var payableNpr = appliedFinalNpr !== null ? appliedFinalNpr : (planObj ? Number(planObj.price_npr) : 0);
      showMsg(statusEl, 'Uploading receipt securely...', false);
      w.RankUpAPI.uploadFile('payment-proofs', objPath, file).then(function () {
        return w.RankUpAPI.insert('payment_proofs', {
          user_id: sess.user.id,
          plan_id: planId,
          promo_code_id: appliedPromoId,
          provider: provider,
          transaction_ref: ref,
          amount_npr: payableNpr,
          receipt_path: objPath,
          status: 'pending',
        });
      }).then(function () {
        appliedPromoId = null;
        appliedFinalNpr = null;
        showMsg(statusEl, 'Receipt uploaded (NPR ' + payableNpr + ')! Our team will verify your payment and activate Pro shortly.', false);
        d.getElementById('rk-co-form').reset();
      }).catch(function (err) { showMsg(statusEl, err.message, true); });
    });
  }

  d.addEventListener('DOMContentLoaded', mountCheckoutPanel);
})(window, document);
