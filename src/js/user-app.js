/*
 * RankUp Live User App Controller (ES5 + Android 6.0 / Chrome 44+ safe)
 * Connects user-facing screens to live Supabase Auth, PostgREST, RPCs, Storage, and Realtime.
 * Never hardcodes credentials; shows a clean setup notice when .env keys are not yet configured.
 */
(function (w, d) {
  'use strict';

  function screenName() {
    var p = (w.location.pathname || '').toLowerCase();
    var m = p.match(/\/screens\/([a-z0-9_]+)_(?:web|mobile)_dark\.html$/);
    return m ? m[1] : '';
  }

  function escapeHtml(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function parseQuery() {
    var qs = w.location.search || '';
    var params = {};
    if (qs.charAt(0) === '?') qs = qs.slice(1);
    if (!qs) return params;
    var pairs = qs.split('&');
    for (var i = 0; i < pairs.length; i++) {
      var idx = pairs[i].indexOf('=');
      if (idx > 0) {
        params[decodeURIComponent(pairs[i].slice(0, idx))] = decodeURIComponent(pairs[i].slice(idx + 1));
      }
    }
    return params;
  }

  function isAndroidApp() {
    return !!(w.RankUpBridge && w.RankUpBridge.isAndroid && w.RankUpBridge.isAndroid());
  }

  function showBanner(text, tone) {
    var existing = d.getElementById('rankup-live-banner');
    if (!existing) {
      existing = d.createElement('div');
      existing.id = 'rankup-live-banner';
      existing.setAttribute('role', 'status');
      existing.style.cssText =
        'padding:8px 14px;font-size:12px;font-weight:500;text-align:center;' +
        'border-bottom:1px solid rgba(148,163,184,0.28);';
      d.body.insertBefore(existing, d.body.firstChild);
    }
    if (tone === 'error') {
      existing.style.backgroundColor = 'rgba(220,38,38,0.16)';
      existing.style.color = '#FCA5A5';
    } else if (tone === 'success') {
      existing.style.backgroundColor = 'rgba(13,148,136,0.18)';
      existing.style.color = '#99F6E4';
    } else {
      existing.style.backgroundColor = 'rgba(245,158,11,0.14)';
      existing.style.color = d.documentElement.classList.contains('dark') ? '#FDE68A' : '#92400E';
    }
    existing.textContent = text;
  }

  function ensureSetupNotice() {
    if (w.RankUpAPI && w.RankUpAPI.isConfigured()) return true;
    showBanner(
      'Supabase is not configured yet. Add SUPABASE_URL and SUPABASE_ANON_KEY to your environment (.env) and rebuild to load live data.',
      'warn'
    );
    return false;
  }

  function showToast(msg, isError) {
    var t = d.getElementById('rankup-user-toast');
    if (!t) {
      t = d.createElement('div');
      t.id = 'rankup-user-toast';
      t.style.cssText =
        'position:fixed;bottom:76px;right:16px;z-index:9999;padding:10px 14px;border-radius:10px;' +
        'font-size:13px;font-weight:600;color:#fff;max-width:320px;';
      d.body.appendChild(t);
    }
    t.style.backgroundColor = isError ? '#DC2626' : '#0D9488';
    t.textContent = msg;
    t.style.display = 'block';
    clearTimeout(t._tm);
    t._tm = setTimeout(function () { t.style.display = 'none'; }, 3400);
  }

  function injectLiveCard(id, title, bodyHtml) {
    var existing = d.getElementById(id);
    if (existing) {
      existing.querySelector('.rk-live-body').innerHTML = bodyHtml;
      return existing;
    }
    var main = d.querySelector('main') || d.body;
    var card = d.createElement('section');
    card.id = id;
    card.style.cssText =
      'margin:12px auto 16px auto;max-width:1100px;padding:14px 16px;border-radius:14px;' +
      'background:rgba(30,41,59,0.72);border:1px solid rgba(51,65,85,0.9);color:#F1F5F9;font-size:13px;';
    if (!d.documentElement.classList.contains('dark')) {
      card.style.background = '#FFFFFF';
      card.style.borderColor = '#CBD5E1';
      card.style.color = '#0F172A';
    }
    card.innerHTML =
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">' +
        '<strong style="font-family:Plus Jakarta Sans,sans-serif;font-size:14px;">' + escapeHtml(title) + '</strong>' +
        '<span style="font-size:11px;padding:2px 8px;border-radius:999px;background:rgba(13,148,136,0.2);color:#2DD4BF;font-weight:600;">LIVE</span>' +
      '</div>' +
      '<div class="rk-live-body">' + bodyHtml + '</div>';
    main.insertBefore(card, main.firstChild);
    return card;
  }

  // ---------------------------------------------------------------------------
  // 1. Subscription / Android Play-Safe Entitlement Sync
  // ---------------------------------------------------------------------------
  function wireSubscription() {
    var isAndroid = isAndroidApp();
    var heading = d.getElementById('plan-status-heading');
    var badge = d.getElementById('plan-status-badge');
    var emailEl = d.getElementById('entitlement-email');
    var stateEl = d.getElementById('entitlement-state');
    var expiryEl = d.getElementById('entitlement-expiry');

    if (!w.RankUpAPI.isConfigured()) {
      ensureSetupNotice();
      return;
    }

    w.RankUpAPI.getEntitlement(true).then(function (ent) {
      var isPro = !!(ent && ent.is_pro);
      if (isAndroid && heading) {
        heading.textContent = isPro ? 'Plan Status: Pro' : 'Plan Status: Free';
        if (badge) {
          badge.textContent = isPro ? 'Pro Active' : 'Free';
          badge.style.backgroundColor = isPro ? '#0D9488' : '';
          badge.style.color = isPro ? '#FFFFFF' : '';
        }
        if (emailEl) emailEl.textContent = ent.authenticated ? (ent.email || 'Signed in') : 'Not signed in';
        if (stateEl) stateEl.textContent = ent.authenticated ? (isPro ? 'Synced · Active' : 'Synced · Free Tier') : 'Syncs on sign-in';
        if (expiryEl) expiryEl.textContent = ent.expires_at ? String(ent.expires_at).slice(0, 10) : '—';
      } else {
        // Web subscription screen: load live plans & entitlement summary
        w.RankUpAPI.select('plans', { select: '*', is_active: 'eq.true', order: 'display_order.asc' }).then(function (plans) {
          var html = '<div style="margin-bottom:8px;">Current Plan: <strong>' + escapeHtml(ent.plan_name || (isPro ? 'Pro' : 'Free')) + '</strong></div>';
          if (plans && plans.length) {
            html += '<div style="display:flex;flex-wrap:wrap;gap:8px;">';
            for (var i = 0; i < plans.length; i++) {
              html +=
                '<div style="flex:1;min-width:180px;padding:10px;border-radius:10px;border:1px solid rgba(71,85,105,0.6);">' +
                '<div><strong>' + escapeHtml(plans[i].name) + '</strong></div>' +
                '<div style="font-size:12px;opacity:0.8;">NPR ' + escapeHtml(plans[i].price_npr) + ' · ' + escapeHtml(plans[i].duration_days) + ' days</div>' +
                (!isAndroid && Number(plans[i].price_npr) > 0
                  ? '<button type="button" data-go-plan="' + escapeHtml(plans[i].id) + '" style="margin-top:8px;padding:6px 10px;border:0;border-radius:6px;background:#0D9488;color:#fff;font-size:12px;font-weight:600;cursor:pointer;">Proceed to Checkout</button>'
                  : '') +
                '</div>';
            }
            html += '</div>';
          }
          var card = injectLiveCard('rk-live-plans', 'Live Plans & Entitlement', html);
          var btns = card.querySelectorAll('button[data-go-plan]');
          for (var j = 0; j < btns.length; j++) {
            btns[j].addEventListener('click', function () {
              w.RankUpBridge.navigate('payment-checkout', 'plan_id=' + encodeURIComponent(this.getAttribute('data-go-plan')));
            });
          }
        }).catch(function () {});
      }
    }).catch(function () {});
  }

  // ---------------------------------------------------------------------------
  // 2. Home — Live Daily Challenge, Streak & Announcements
  // ---------------------------------------------------------------------------
  function wireHome() {
    if (!ensureSetupNotice()) return;
    Promise.all([
      w.RankUpAPI.getEntitlement(false),
      w.RankUpAPI.select('daily_challenges', { select: '*', is_published: 'eq.true', order: 'challenge_date.desc', limit: 1 }),
      w.RankUpAPI.select('announcements', { select: '*', kind: 'eq.banner', is_active: 'eq.true', order: 'created_at.desc', limit: 1 }),
    ]).then(function (res) {
      var ent = res[0] || {};
      var dcs = res[1] || [];
      var anns = res[2] || [];
      if (anns.length) {
        showBanner(anns[0].title + ': ' + anns[0].body, 'success');
      }
      var dc = dcs[0];
      var html = '';
      if (dc) {
        html += '<div><strong>' + escapeHtml(dc.title) + '</strong> (' + escapeHtml(dc.code) + ') · ' + escapeHtml(dc.duration_minutes) + ' min · +' + escapeHtml(dc.xp_reward) + ' XP</div>';
      } else {
        html += '<div>No daily challenge published for today yet.</div>';
      }
      if (ent.authenticated) {
        html += '<div style="margin-top:6px;opacity:0.85;">Streak: <strong>' + escapeHtml(ent.streak_days || 0) + ' days</strong> · XP: <strong>' + escapeHtml(ent.xp_points || 0) + '</strong> · Plan: <strong>' + escapeHtml(ent.is_pro ? 'Pro' : 'Free') + '</strong></div>';
      }
      injectLiveCard('rk-live-home', 'Today on RankUp', html);
    }).catch(function (err) {
      showBanner('Unable to reach Supabase: ' + err.message, 'error');
    });
  }

  // ---------------------------------------------------------------------------
  // 3. Practice, Past Papers & Mock Hubs
  // ---------------------------------------------------------------------------
  function wireCatalog(kind) {
    if (!ensureSetupNotice()) return;
    if (kind === 'past_papers') {
      w.RankUpAPI.select('past_papers', { select: '*', status: 'eq.published', order: 'exam_year.desc', limit: 20 }).then(function (rows) {
        var html = rows && rows.length
          ? rows.map(function (r) {
              return '<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid rgba(71,85,105,0.35);">' +
                '<span><strong>' + escapeHtml(r.title) + '</strong> (' + escapeHtml(r.exam_year) + ')</span>' +
                '<button data-start-paper="' + escapeHtml(r.id) + '" style="padding:4px 10px;border:0;border-radius:6px;background:#0D9488;color:#fff;font-size:12px;cursor:pointer;">Start</button></div>';
            }).join('')
          : 'No published past papers yet.';
        var card = injectLiveCard('rk-live-papers', 'Live Past Papers', html);
        var btns = card.querySelectorAll('button[data-start-paper]');
        for (var i = 0; i < btns.length; i++) {
          btns[i].addEventListener('click', function () {
            w.RankUpBridge.navigate('exam-runner', 'mode=past_paper&paper_id=' + encodeURIComponent(this.getAttribute('data-start-paper')));
          });
        }
      }).catch(function (err) { showBanner(err.message, 'error'); });
      return;
    }

    w.RankUpAPI.select('tracks', { select: '*', is_active: 'eq.true', order: 'display_order.asc' }).then(function (tracks) {
      var html = tracks && tracks.length
        ? '<div style="display:flex;flex-wrap:wrap;gap:8px;">' + tracks.map(function (t) {
            return '<button data-start-track="' + escapeHtml(t.slug) + '" style="padding:7px 12px;border:1px solid rgba(13,148,136,0.5);border-radius:8px;background:rgba(13,148,136,0.14);color:inherit;font-size:12px;font-weight:600;cursor:pointer;">' +
              escapeHtml(t.name) + ' (' + escapeHtml(t.total_marks) + 'M)</button>';
          }).join('') + '</div>'
        : 'No active tracks published yet.';
      var card = injectLiveCard('rk-live-tracks', 'Live Exam Tracks (Weighted Mocks)', html);
      var btns = card.querySelectorAll('button[data-start-track]');
      for (var i = 0; i < btns.length; i++) {
        btns[i].addEventListener('click', function () {
          w.RankUpBridge.navigate('exam-runner', 'mode=mock&track=' + encodeURIComponent(this.getAttribute('data-start-track')));
        });
      }
    }).catch(function (err) { showBanner(err.message, 'error'); });
  }

  // ---------------------------------------------------------------------------
  // 4. Interactive Timed Exam Runner + Flag Modal
  // ---------------------------------------------------------------------------
  function formatClock(sec) {
    var s = Math.max(0, sec | 0);
    var mm = String(Math.floor(s / 60));
    var ss = String(s % 60);
    return (mm.length < 2 ? '0' : '') + mm + ':' + (ss.length < 2 ? '0' : '') + ss;
  }

  function wireExamRunner() {
    var q = parseQuery();
    if (!ensureSetupNotice()) return;
    var trackSlug = q.track || 'nec-license';
    var mode = q.mode || 'mock';
    var totalTarget = mode === 'daily' ? 10 : 50;

    var loaderP;
    if (mode === 'past_paper' && q.paper_id) {
      loaderP = w.RankUpAPI.select('past_papers', { select: '*', id: 'eq.' + q.paper_id, limit: 1 }).then(function (papers) {
        var paper = papers && papers[0];
        if (!paper || !paper.mcq_ids || !paper.mcq_ids.length) {
          return { track_name: (paper && paper.title) || 'Past Paper', duration_minutes: (paper && paper.duration_minutes) || 30, negative_marking_ratio: 0.2, past_paper_id: q.paper_id, questions: [] };
        }
        return w.RankUpAPI.select('mcqs', { select: 'id,chapter_id,question_text,option_a,option_b,option_c,option_d,diagram_path,difficulty', id: 'in.(' + paper.mcq_ids.join(',') + ')' }).then(function (qs) {
          return { track_id: paper.track_id, track_name: paper.title, duration_minutes: paper.duration_minutes || 30, negative_marking_ratio: 0.2, past_paper_id: paper.id, questions: qs || [] };
        });
      });
    } else {
      loaderP = w.RankUpAPI.rpc('sample_weighted_mock', { p_track_slug: trackSlug, p_total_questions: totalTarget });
    }

    loaderP.then(function (data) {
      var qs = (data && data.questions) || [];
      if (!qs.length) {
        injectLiveCard('rk-live-exam', 'Live Exam Session', 'No published MCQs found yet for <strong>' + escapeHtml(data && data.track_name ? data.track_name : trackSlug) + '</strong>. Add questions via Admin → Bulk Upload or Upload Questions.');
        return;
      }
      var state = { idx: 0, answers: {}, startedAt: Date.now(), secondsLeft: (data.duration_minutes || 30) * 60, submitted: false };
      var card = injectLiveCard('rk-live-exam', (data.track_name || 'Live Mock') + ' — Timed Runner', '<div id="rk-exam-mount"></div>');
      var mount = card.querySelector('#rk-exam-mount');
      var timer = setInterval(function () {
        if (state.submitted || !d.body.contains(mount)) {
          clearInterval(timer);
          return;
        }
        state.secondsLeft = Math.max(0, state.secondsLeft - 1);
        var tEl = d.getElementById('rk-exam-timer');
        if (tEl) tEl.textContent = formatClock(state.secondsLeft);
        if (state.secondsLeft === 0) {
          submitExam();
        }
      }, 1000);
      w.addEventListener('beforeunload', function () { clearInterval(timer); });

      function submitExam() {
        if (state.submitted) return;
        state.submitted = true;
        clearInterval(timer);
        var payloadAnswers = qs.map(function (item) {
          return { mcq_id: item.id, selected_option: state.answers[item.id] !== undefined ? state.answers[item.id] : null };
        });
        var elapsed = Math.floor((Date.now() - state.startedAt) / 1000);
        w.RankUpAPI.rpc('submit_exam_attempt', {
          p_mode: mode,
          p_title: data.track_name || 'Live Mock',
          p_track_id: data.track_id || null,
          p_blueprint_id: data.blueprint_id || null,
          p_daily_challenge_id: q.daily_id || null,
          p_past_paper_id: data.past_paper_id || q.paper_id || null,
          p_negative_ratio: data.negative_marking_ratio || 0,
          p_duration_seconds: elapsed,
          p_answers: payloadAnswers,
        }).then(function (res) {
          mount.innerHTML =
            '<div style="padding:10px 0;"><strong>Score: ' + escapeHtml(res.raw_score) + ' / ' + escapeHtml(res.total_questions) +
            ' (' + escapeHtml(res.percentage) + '%)</strong><div style="margin-top:4px;opacity:0.8;">Correct: ' +
            escapeHtml(res.correct_count) + ' · Wrong: ' + escapeHtml(res.wrong_count) + ' · Skipped: ' + escapeHtml(res.skipped_count) + '</div>' +
            '<button id="rk-view-review" style="margin-top:10px;padding:7px 12px;border:0;border-radius:8px;background:#0D9488;color:#fff;cursor:pointer;">View Review & Wrong Bank</button></div>';
          d.getElementById('rk-view-review').addEventListener('click', function () {
            w.RankUpBridge.navigate('review', 'attempt_id=' + encodeURIComponent(res.attempt_id));
          });
        }).catch(function (err) {
          state.submitted = false;
          showToast(err.message, true);
        });
      }

      function renderQ() {
        var cur = qs[state.idx];
        var opts = [cur.option_a, cur.option_b, cur.option_c, cur.option_d];
        var html =
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-family:JetBrains Mono,monospace;">' +
            '<span>Q ' + (state.idx + 1) + ' / ' + qs.length + '</span>' +
            '<span id="rk-exam-timer">' + formatClock(state.secondsLeft) + '</span>' +
          '</div>' +
          '<div style="font-size:15px;font-weight:600;margin-bottom:10px;">' + escapeHtml(cur.question_text) + '</div>' +
          '<div style="display:flex;flex-direction:column;gap:6px;margin-bottom:10px;">';
        for (var i = 0; i < opts.length; i++) {
          var sel = state.answers[cur.id] === i;
          html += '<button type="button" data-opt="' + i + '" style="text-align:left;padding:8px 10px;border-radius:8px;border:1px solid ' +
            (sel ? '#0D9488' : 'rgba(100,116,139,0.5)') + ';background:' + (sel ? 'rgba(13,148,136,0.22)' : 'transparent') + ';color:inherit;cursor:pointer;">' +
            String.fromCharCode(65 + i) + '. ' + escapeHtml(opts[i]) + '</button>';
        }
        html += '</div>' +
          '<div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">' +
            '<div style="display:flex;gap:6px;">' +
              '<button type="button" id="rk-prev" style="padding:6px 10px;border:1px solid #475569;border-radius:6px;background:transparent;color:inherit;cursor:pointer;">Prev</button>' +
              '<button type="button" id="rk-next" style="padding:6px 10px;border:1px solid #475569;border-radius:6px;background:transparent;color:inherit;cursor:pointer;">Next</button>' +
              '<button type="button" id="rk-flag" style="padding:6px 10px;border:1px solid #F59E0B;border-radius:6px;background:transparent;color:#FBBF24;cursor:pointer;">Flag Issue</button>' +
            '</div>' +
            '<button type="button" id="rk-submit" style="padding:6px 12px;border:0;border-radius:6px;background:#0D9488;color:#fff;font-weight:600;cursor:pointer;">Submit Exam</button>' +
          '</div>';
        mount.innerHTML = html;

        var optBtns = mount.querySelectorAll('button[data-opt]');
        for (var j = 0; j < optBtns.length; j++) {
          optBtns[j].addEventListener('click', function () {
            state.answers[cur.id] = Number(this.getAttribute('data-opt'));
            renderQ();
          });
        }
        d.getElementById('rk-prev').addEventListener('click', function () { if (state.idx > 0) { state.idx--; renderQ(); } });
        d.getElementById('rk-next').addEventListener('click', function () { if (state.idx < qs.length - 1) { state.idx++; renderQ(); } });
        d.getElementById('rk-flag').addEventListener('click', function () {
          var sess = w.RankUpAPI.getSession();
          var reporterId = (sess && sess.user && sess.user.id) || null;
          var payload = { mcq_id: cur.id, reason: 'Incorrect key / typo', source_screen: 'exam-runner', status: 'open' };
          if (reporterId) payload.reporter_id = reporterId;
          w.RankUpAPI.insert('reported_mcqs', payload)
            .then(function () { showToast('Question flagged for admin review.'); })
            .catch(function (err) { showToast(err.message, true); });
        });
        d.getElementById('rk-submit').addEventListener('click', submitExam);
      }

      renderQ();
    }).catch(function (err) {
      showBanner('Exam Runner error: ' + err.message, 'error');
    });
  }

  // ---------------------------------------------------------------------------
  // 5. Review, Wrong Bank & Bookmarks
  // ---------------------------------------------------------------------------
  function wireReviewOrWrong(kind) {
    if (!ensureSetupNotice()) return;
    if (kind === 'wrong_question_bank') {
      w.RankUpAPI.select('wrong_bank', { select: 'id,times_wrong,resolved,mcq_id', resolved: 'eq.false', order: 'last_wrong_at.desc', limit: 25 }).then(function (rows) {
        var html = rows && rows.length
          ? 'You have <strong>' + rows.length + '</strong> unresolved questions in your live Wrong Bank.'
          : 'Your Wrong Bank is empty — great job!';
        injectLiveCard('rk-live-wrong', 'Live Wrong Question Bank', html);
      }).catch(function (err) { showBanner(err.message, 'error'); });
    } else if (kind === 'bookmarks_notes') {
      w.RankUpAPI.select('bookmarks', { select: 'id,note,mcq_id', order: 'updated_at.desc', limit: 25 }).then(function (rows) {
        injectLiveCard('rk-live-bm', 'Live Bookmarks & Notes', 'Saved bookmarks: <strong>' + ((rows && rows.length) || 0) + '</strong>');
      }).catch(function (err) { showBanner(err.message, 'error'); });
    } else {
      w.RankUpAPI.select('attempts', { select: 'id,title,raw_score,max_score,percentage,completed_at', order: 'started_at.desc', limit: 10 }).then(function (rows) {
        var html = rows && rows.length
          ? rows.map(function (a) {
              return '<div style="padding:5px 0;border-bottom:1px solid rgba(71,85,105,0.3);"><strong>' + escapeHtml(a.title) + '</strong> — ' + escapeHtml(a.raw_score) + '/' + escapeHtml(a.max_score) + ' (' + escapeHtml(a.percentage) + '%)</div>';
            }).join('')
          : 'No attempts recorded yet.';
        injectLiveCard('rk-live-review', 'Recent Live Attempts', html);
      }).catch(function (err) { showBanner(err.message, 'error'); });
    }
  }

  // ---------------------------------------------------------------------------
  // 6. Realtime Study Rooms
  // ---------------------------------------------------------------------------
  function wireStudyRooms() {
    if (!ensureSetupNotice()) return;
    function renderRooms(rooms) {
      var html = rooms && rooms.length
        ? rooms.map(function (r) {
            return '<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid rgba(71,85,105,0.3);">' +
              '<span><strong>' + escapeHtml(r.title) + '</strong> (<code>' + escapeHtml(r.code) + '</code>)</span>' +
              '<span style="font-size:12px;color:#2DD4BF;">' + escapeHtml(r.active_count) + '/' + escapeHtml(r.max_members) + ' online</span></div>';
          }).join('')
        : 'No active study rooms right now.';
      injectLiveCard('rk-live-rooms', 'Live Study Rooms (Supabase Realtime)', html);
    }
    function loadRooms() {
      return w.RankUpAPI.select('study_rooms', { select: '*', is_active: 'eq.true', order: 'created_at.desc', limit: 15 }).then(renderRooms);
    }
    loadRooms().then(function () {
      var ch = w.RankUpAPI.subscribeRealtime(
        'realtime:public:study_rooms',
        function (msg) {
          if (msg && msg.event === 'postgres_changes') {
            loadRooms().catch(function () {});
            showToast('Study rooms updated live!');
          }
        },
        { event: '*', schema: 'public', table: 'study_rooms' }
      );
      w.addEventListener('beforeunload', function () { ch.close(); });
    }).catch(function (err) { showBanner(err.message, 'error'); });
  }

  // ---------------------------------------------------------------------------
  // 7. Upload Questions (Storage + Staging Queue)
  // ---------------------------------------------------------------------------
  function wireUploadQuestions() {
    if (!ensureSetupNotice()) return;
    var html =
      '<form id="rk-upload-form" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">' +
        '<input id="rk-pack-title" type="text" placeholder="Pack / book title" required style="flex:1;min-width:180px;padding:7px 10px;border-radius:8px;border:1px solid #475569;background:transparent;color:inherit;">' +
        '<input id="rk-pack-file" type="file" accept=".pdf,.doc,.docx,image/*" style="font-size:12px;">' +
        '<button type="submit" style="padding:7px 12px;border:0;border-radius:8px;background:#0D9488;color:#fff;font-weight:600;cursor:pointer;">Submit to Staging</button>' +
      '</form>';
    injectLiveCard('rk-live-upload', 'Submit Question Pack to Live Review Queue', html);
    var form = d.getElementById('rk-upload-form');
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var title = d.getElementById('rk-pack-title').value.trim();
      var file = d.getElementById('rk-pack-file').files[0];
      var slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) + '-' + Date.now();
      var sess = w.RankUpAPI.getSession();
      if (!sess || !sess.user || !sess.user.id) {
        showToast('Please sign in first to submit a question pack.', true);
        return;
      }
      var safeName = file ? w.RankUpAPI.sanitizeFilename(file.name) : '';
      var uploadP = file && file.type.indexOf('image/') === 0
        ? w.RankUpAPI.uploadFile('mcq-diagrams', sess.user.id + '/' + slug + '-' + safeName, file)
        : Promise.resolve(null);
      uploadP.then(function () {
        return w.RankUpAPI.insert('packs', {
          slug: slug,
          title: title,
          source_filename: safeName || null,
          status: 'pending_review',
          submitted_by: sess.user.id,
        });
      }).then(function () {
        showToast('Pack submitted to Admin Import Staging Queue!');
        form.reset();
      }).catch(function (err) { showToast(err.message, true); });
    });
  }

  // ---------------------------------------------------------------------------
  // 8. My Profile & NEC ID Submission
  // ---------------------------------------------------------------------------
  function wireProfile() {
    if (!ensureSetupNotice()) return;
    w.RankUpAPI.getEntitlement(true).then(function (ent) {
      var html = ent.authenticated
        ? '<div>Signed in as <strong>' + escapeHtml(ent.email) + '</strong> · Role: <strong>' + escapeHtml(ent.role) + '</strong> · NEC Verified: <strong>' + (ent.nec_verified ? 'Yes ✓' : 'No') + '</strong></div>' +
          '<form id="rk-nec-form" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;">' +
            '<input id="rk-nec-no" type="text" placeholder="NEC License No (e.g. 12345 Civil A)" required style="flex:1;min-width:180px;padding:7px 10px;border-radius:8px;border:1px solid #475569;background:transparent;color:inherit;">' +
            '<button type="submit" style="padding:7px 12px;border:0;border-radius:8px;background:#0D9488;color:#fff;font-weight:600;cursor:pointer;">Submit NEC Verification</button>' +
          '</form>'
        : 'Sign in to sync your profile, streaks, and NEC verification status.';
      injectLiveCard('rk-live-profile', 'Live Profile & NEC Verification', html);
      var f = d.getElementById('rk-nec-form');
      if (f) {
        f.addEventListener('submit', function (ev) {
          ev.preventDefault();
          var no = d.getElementById('rk-nec-no').value.trim();
          w.RankUpAPI.insert('nec_verifications', {
            user_id: ent.user_id,
            license_number: no,
            discipline: 'Civil Engineering',
            status: 'pending',
          }).then(function () {
            showToast('NEC verification submitted for review.');
            f.reset();
          }).catch(function (err) { showToast(err.message, true); });
        });
      }
    }).catch(function () {});
  }

  d.addEventListener('DOMContentLoaded', function () {
    if (!w.RankUpAPI) return;
    var s = screenName();
    if (s === 'subscription') wireSubscription();
    else if (s === 'home') wireHome();
    else if (s === 'practice' || s.indexOf('mock_hub_') === 0) wireCatalog('tracks');
    else if (s === 'past_papers') wireCatalog('past_papers');
    else if (s === 'exam_runner' || s.indexOf('exam_runner_flag') === 0) wireExamRunner();
    else if (s === 'review' || s.indexOf('result_report_flag') === 0) wireReviewOrWrong('review');
    else if (s === 'wrong_question_bank') wireReviewOrWrong('wrong_question_bank');
    else if (s === 'bookmarks_notes') wireReviewOrWrong('bookmarks_notes');
    else if (s === 'study_groups_friend_challenges') wireStudyRooms();
    else if (s === 'upload_questions') wireUploadQuestions();
    else if (s === 'my_profile' || s === 'my_hub') wireProfile();
  });
})(window, document);
