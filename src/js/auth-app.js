/*
 * RankUp Auth Screen Controller (ES5 + Android 6+ safe)
 * Wires login-sign-in, create-account, and forgot-password-otp-reset to Supabase Auth.
 */
(function (w, d) {
  'use strict';

  function getScreenKind() {
    var p = (w.location.pathname || '').toLowerCase();
    if (p.indexOf('login_sign_in') !== -1) return 'login';
    if (p.indexOf('create_account') !== -1) return 'signup';
    if (p.indexOf('forgot_password_otp_reset') !== -1) return 'reset';
    return null;
  }

  function showStatus(form, text, isError) {
    if (!form) return;
    var box = d.getElementById('rankup-auth-status');
    if (!box) {
      box = d.createElement('div');
      box.id = 'rankup-auth-status';
      box.setAttribute('role', 'status');
      box.style.cssText = 'margin:10px 0;padding:10px 12px;border-radius:10px;font-size:13px;line-height:1.4;border:1px solid transparent;';
      form.insertBefore(box, form.firstChild);
    }
    box.textContent = text;
    if (isError) {
      box.style.backgroundColor = 'rgba(220,38,38,0.16)';
      box.style.borderColor = 'rgba(220,38,38,0.5)';
      box.style.color = d.documentElement.classList.contains('dark') ? '#FFB4AB' : '#991B1B';
    } else {
      box.style.backgroundColor = 'rgba(13,148,136,0.16)';
      box.style.borderColor = 'rgba(13,148,136,0.5)';
      box.style.color = d.documentElement.classList.contains('dark') ? '#CCFBF1' : '#115E59';
    }
  }

  function showConfigHint(form) {
    if (!w.RankUpAPI || w.RankUpAPI.isConfigured()) return;
    showStatus(
      form,
      'Live Supabase keys are not set yet. Copy .env.example to .env, add SUPABASE_URL & SUPABASE_ANON_KEY, then rebuild to activate sign-in.',
      false
    );
  }

  function navigateAfterAuth(entitlement) {
    var isAndroid = w.RankUpBridge && w.RankUpBridge.isAndroid && w.RankUpBridge.isAndroid();
    var role = (entitlement && entitlement.role) || 'learner';
    var dest = !isAndroid && w.RankUpAPI.isAdminRole(role) ? 'admin-overview' : 'home';
    if (w.RankUpBridge && w.RankUpBridge.navigate) {
      w.RankUpBridge.navigate(dest);
    } else {
      w.location.href = '../index.html#/' + dest;
    }
  }

  function wireGoogleButtons(form) {
    var buttons = d.querySelectorAll('button');
    for (var i = 0; i < buttons.length; i++) {
      var txt = (buttons[i].textContent || '').trim().toLowerCase();
      if (txt === 'google') {
        buttons[i].addEventListener('click', function (ev) {
          ev.preventDefault();
          w.RankUpAPI.signInWithGoogle().catch(function (err) {
            showStatus(form, err.message || 'Unable to start Google sign-in.', true);
          });
        });
      }
    }
  }

  function wireLogin() {
    var form = d.querySelector('form');
    if (!form) return;
    showConfigHint(form);
    wireGoogleButtons(form);

    // Wire Create Account & Forgot Password links inside screen
    var buttons = d.querySelectorAll('button');
    for (var i = 0; i < buttons.length; i++) {
      var t = (buttons[i].textContent || '').trim().toLowerCase();
      if (t.indexOf('create account') !== -1) {
        buttons[i].addEventListener('click', function (ev) {
          ev.preventDefault();
          w.RankUpBridge.navigate('create-account');
        });
      } else if (t.indexOf('forgot password') !== -1) {
        buttons[i].addEventListener('click', function (ev) {
          ev.preventDefault();
          w.RankUpBridge.navigate('forgot-password-otp-reset');
        });
      }
    }

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var emailInput = form.querySelector('input[type="email"], input[name*="email" i], #input-field-icon');
      var pwdInput = d.getElementById('web-password-input') || d.getElementById('password-input') || form.querySelector('input[type="password"]');
      var email = emailInput ? emailInput.value.trim() : '';
      var password = pwdInput ? pwdInput.value : '';

      if (!email || !password) {
        showStatus(form, 'Please enter both your email address and password.', true);
        return;
      }

      showStatus(form, 'Signing in with Supabase Auth...', false);
      w.RankUpAPI.signInWithPassword(email, password).then(function (res) {
        showStatus(form, 'Signed in! Redirecting...', false);
        navigateAfterAuth(res.entitlement);
      }).catch(function (err) {
        showStatus(form, err.message || 'Sign-in failed.', true);
      });
    });
  }

  function wireSignup() {
    var form = d.querySelector('form');
    if (!form) return;
    showConfigHint(form);
    wireGoogleButtons(form);

    var buttons = d.querySelectorAll('button');
    for (var i = 0; i < buttons.length; i++) {
      var t = (buttons[i].textContent || '').trim().toLowerCase();
      if (t === 'sign in') {
        buttons[i].addEventListener('click', function (ev) {
          ev.preventDefault();
          w.RankUpBridge.navigate('login-sign-in');
        });
      }
    }

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var textInputs = form.querySelectorAll('input[type="text"], input[type="email"]');
      var nameVal = textInputs[0] ? textInputs[0].value.trim() : '';
      var emailInput = form.querySelector('input[type="email"]') || textInputs[1];
      var email = emailInput ? emailInput.value.trim() : '';
      var pwdInput = d.getElementById('signup-password-input') || form.querySelector('input[type="password"]');
      var password = pwdInput ? pwdInput.value : '';
      var phoneInput = d.getElementById('signup-phone-input');
      var deptSelect = d.getElementById('signup-department-select');
      var necInput = d.getElementById('signup-nec-number-input');

      if (!email || !password || password.length < 6) {
        showStatus(form, 'Please enter a valid email and a password of at least 6 characters.', true);
        return;
      }

      showStatus(form, 'Creating your RankUp account...', false);
      w.RankUpAPI.signUp(email, password, {
        full_name: nameVal || email.split('@')[0],
        phone: phoneInput ? phoneInput.value.trim() : '',
        department: deptSelect ? deptSelect.value : 'Civil Engineering',
        nec_license_no: necInput ? necInput.value.trim() : '',
      }).then(function (data) {
        if (data && data.access_token) {
          if (necInput && necInput.value.trim()) {
            w.RankUpAPI.insert('nec_verifications', {
              user_id: data.user ? data.user.id : null,
              license_number: necInput.value.trim(),
              discipline: deptSelect ? deptSelect.value : 'Civil Engineering',
              status: 'pending',
            }, false).catch(function () {});
          }
          showStatus(form, 'Account created! Redirecting to Home...', false);
          w.RankUpBridge.navigate('home');
        } else {
          showStatus(form, 'Account created! Check your email to verify your address before signing in.', false);
        }
      }).catch(function (err) {
        showStatus(form, err.message || 'Could not create account.', true);
      });
    });
  }

  function wireReset() {
    var form = d.getElementById('otp-reset-form') || d.querySelector('form');
    if (!form) return;
    showConfigHint(form);

    var sendBtn = d.getElementById('send-otp-btn');
    var contactInput = d.getElementById('recovery-contact-input');
    var newPwdInput = d.getElementById('new-password-input');

    if (sendBtn) {
      sendBtn.addEventListener('click', function (ev) {
        ev.preventDefault();
        var contact = contactInput ? contactInput.value.trim() : '';
        if (!contact || contact.indexOf('@') === -1) {
          showStatus(form, 'Please enter your registered email address to receive a recovery OTP.', true);
          return;
        }
        w.RankUpAPI.resetPasswordForEmail(contact).then(function () {
          showStatus(form, 'Recovery link / OTP sent to ' + contact + '. Enter the code and new password below.', false);
        }).catch(function (err) {
          showStatus(form, err.message || 'Could not send OTP.', true);
        });
      });
    }

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var contact = contactInput ? contactInput.value.trim() : '';
      var otpInputs = form.querySelectorAll('input[maxlength="1"], input[name*="otp" i]');
      var code = '';
      for (var i = 0; i < otpInputs.length; i++) {
        code += (otpInputs[i].value || '').trim();
      }
      var newPwd = newPwdInput ? newPwdInput.value : '';

      if (!contact || !code || newPwd.length < 6) {
        showStatus(form, 'Enter your email, OTP code, and a new password (min 6 characters).', true);
        return;
      }

      showStatus(form, 'Verifying OTP & updating password...', false);
      w.RankUpAPI.verifyOtp(contact, code, 'recovery').then(function () {
        return w.RankUpAPI.updatePassword(newPwd);
      }).then(function () {
        showStatus(form, 'Password updated! Redirecting to Sign In...', false);
        setTimeout(function () {
          w.RankUpBridge.navigate('login-sign-in');
        }, 900);
      }).catch(function (err) {
        showStatus(form, err.message || 'OTP verification failed.', true);
      });
    });
  }

  d.addEventListener('DOMContentLoaded', function () {
    var kind = getScreenKind();
    if (!kind || !w.RankUpAPI) return;
    if (kind === 'login') wireLogin();
    else if (kind === 'signup') wireSignup();
    else if (kind === 'reset') wireReset();
  });
})(window, document);
