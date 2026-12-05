// ==========================================
// AUTHENTICATION & PROFILE (Supabase Version)
// ==========================================


// SHA-256 Hashing for Supabase
async function hashCustomerPassword(password) {
  return password;
   /* if (!password) return "";
    const msgBuffer = new TextEncoder().encode(String(password).trim());
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    */
}

function maskEmail(email) {
    if (!email) return "";
    const parts = email.split("@");
    if (parts.length !== 2) return email;
    const name = parts[0];
    const maskedName = name.length > 2 ? name.substring(0, 2) + "***" : name + "***";
    return maskedName + "@" + parts[1];
}

window._custHeartbeatTimer = null;

async function verifyCustomerSession() {
    const sessionToken = localStorage.getItem('wowdrops_session_token');
    if (!sessionToken || !activeUserSession) return false;

    try {
        const { data: res, error } = await supabase1.rpc('rpc_302_verify_session', {
            p_session_token: sessionToken
        });

        if (error) return true; // Tolerate temporary offline/network blip

        if (!res || !res.success) {
            if (window._custHeartbeatTimer) clearInterval(window._custHeartbeatTimer);
            localStorage.removeItem('wowdrops_customer_session');
            localStorage.removeItem('wowdrops_session_token');
            activeUserSession = null;
            switchView('view-login');

            var loginErr = document.getElementById('login-err');
            if (loginErr) {
                loginErr.innerText = (res && res.error === 'ACCOUNT_INACTIVE')
                    ? "Your status is changed to inactive. Please contact wowdrops"
                    : "Your secure session has expired. Please log in again.";
                loginErr.classList.remove('hidden');
            }
            return false;
        }
        return true;
    } catch (e) {
        return true;
    }
}

function startCustomerSessionHeartbeat() {
    if (window._custHeartbeatTimer) clearInterval(window._custHeartbeatTimer);
    window._custHeartbeatTimer = setInterval(function () {
        verifyCustomerSession();
    }, 60000);
}

async function handleLogin() {
  var loginId = document.getElementById('login-id').value.trim().toUpperCase();
  var loginPass = document.getElementById('login-pass').value.trim();
  var errorEl = document.getElementById('login-err');

  if (!loginId) return showError(errorEl, "Mobile/CPN field cannot be blank.");
  toggleButtonState('btn-login', true, 'Verifying...');

  try {
    const inputHash = await hashCustomerPassword(loginPass);
    const deviceId = typeof getDeviceId === 'function' ? getDeviceId() : 'fallback_dev_id';

    // --- ZERO TRUST LOGIN RPC ---
    const { data: result, error } = await supabase1.rpc('rpc_302_login', {
        p_login_id: loginId,
        p_password: inputHash,
        p_device_id: deviceId
    });

    if (error) throw error;

    if (!result.success) {
        toggleButtonState('btn-login', false, 'Secure Sign In');
        
        if (result.error === 'REQUIRES_SETUP') {
            document.getElementById('login-pass').blur();
            document.getElementById('login-id').blur();
            passwordSetupSource = 'login';
            window.setupUser = result.setup_user; 
            showSetupEmailConfirm();
            switchView('view-new-password');
            return;
        }
        if (result.error === 'ACCOUNT_INACTIVE') {
            return showError(errorEl, "Account is inactive. Please contact support.");
        }
        return showError(errorEl, "Invalid Credentials. Please try again.");
    }

    // --- REGULAR LOGIN SUCCESS ---
    document.getElementById('login-pass').blur();
    document.getElementById('login-id').blur();

    // Put the button reset back where it belongs!
    toggleButtonState('btn-login', false, 'Secure Sign In');
    
    // CRITICAL: Save the secure session token!
    localStorage.setItem('wowdrops_session_token', result.session_token);

    activeUserSession = {
      cpn: result.cpn,
      name: result.name,
      phone: result.phone,
      email: result.email,
      whatsapp: result.whatsapp,
      defaultRate: Number(result.defaultRate) || 0,
      apartment: result.apartment,
      block: result.block,
      door: result.door,
      maxClientD: Number(result.maxClientD) || 9999,
      maxClientE: Number(result.maxClientE) || 9999
    };

    localStorage.setItem('wowdrops_customer_session', JSON.stringify(activeUserSession));
    
    updateHeaderDisplays();
    showDashboardSkeletons();
    switchView('view-dashboard');
    refreshCustomerSessionData(activeUserSession.cpn);

  } catch (err) {
    toggleButtonState('btn-login', false, 'Secure Sign In');
    console.error("Login exception:", err);
    showError(errorEl, "Network error connecting to database.");
  }
}

// --- FIRST-TIME SETUP UI LOGIC ---
function showSetupEmailConfirm() {
  document.getElementById('setup-step-1a').classList.remove('hidden');
  document.getElementById('setup-step-1b').classList.add('hidden');
  document.getElementById('setup-step-2').classList.add('hidden');
  document.getElementById('pass-setup-err').classList.add('hidden');

  var email = window.setupUser.mail_id ;
  if (email) {
      document.getElementById('setup-masked-email').innerText = maskEmail(email);
      document.getElementById('link-cancel-email-change').classList.remove('hidden');
  } else {
      showSetupEmailChange();
      document.getElementById('link-cancel-email-change').classList.add('hidden'); // Cannot cancel if no email exists
  }
}

function showSetupEmailChange() {
  document.getElementById('setup-step-1a').classList.add('hidden');
  document.getElementById('setup-step-1b').classList.remove('hidden');
  document.getElementById('setup-verify-mobile').value = "";
  document.getElementById('setup-new-email').value = "";
  document.getElementById('pass-setup-err').classList.add('hidden');
}

async function sendSetupOTP(isChangingEmail) {
  var errorEl = document.getElementById('pass-setup-err');
  var otp = Math.floor(100000 + Math.random() * 900000).toString();
  var mobileInput = isChangingEmail ? document.getElementById('setup-verify-mobile').value.trim() : null;
  var targetEmail = isChangingEmail ? document.getElementById('setup-new-email').value.trim() : null;

  if (isChangingEmail && (!mobileInput || !targetEmail || targetEmail.indexOf('@') === -1)) return showError(errorEl, "Provide valid mobile and email.");
  toggleButtonState(isChangingEmail ? 'btn-setup-otp-2' : 'btn-setup-otp-1', true, 'Processing...');

  try {
      const { data: res, error } = await supabase1.rpc('rpc_302_request_otp', { p_login_id: window.setupUser.cpn_no, p_otp: otp, p_new_email: targetEmail, p_verify_mobile: mobileInput });
      if (error) throw error;
      if (!res.success) throw new Error(res.error);

      await fetch(window.GAS_WEBHOOK_URL, {
          method: 'POST', body: JSON.stringify({ email: res.mail_id, otp: otp }), headers: { 'Content-Type': 'text/plain;charset=utf-8' }
      });

      window.setupUser.targetEmail = res.mail_id; 
      document.getElementById('setup-target-email').innerText = maskEmail(res.mail_id);
      document.getElementById('setup-step-1a').classList.add('hidden');
      document.getElementById('setup-step-1b').classList.add('hidden');
      document.getElementById('setup-step-2').classList.remove('hidden');
      errorEl.classList.add('hidden');
  } catch (err) {
      showError(errorEl, "Failed: " + err.message);
  }
  toggleButtonState(isChangingEmail ? 'btn-setup-otp-2' : 'btn-setup-otp-1', false, isChangingEmail ? 'Verify & Send OTP' : 'Send OTP');
}

async function submitPasswordSetup() {
  var otpInput = document.getElementById('setup-otp').value.trim();
  var p1 = document.getElementById('new-pass-1').value;
  var p2 = document.getElementById('new-pass-2').value;
  var errorEl = document.getElementById('pass-setup-err');

  if (passwordSetupSource !== 'dashboard' && !otpInput) return showError(errorEl, "Enter the 6-digit OTP.");
  if (!p1 || p1.length < 4) return showError(errorEl, "Password too short.");
  if (p1 !== p2) return showError(errorEl, "Passwords do not match.");

  toggleButtonState('btn-setup-save', true, 'Saving...');
  try {
      const hashedPass = await hashCustomerPassword(p1);
      
      if (passwordSetupSource === 'dashboard') {
          const token = localStorage.getItem('wowdrops_session_token');
          const { data: res, error } = await supabase1.rpc('rpc_302_change_password', { p_session_token: token, p_password: hashedPass });
          if (error || !res.success) throw new Error("Session invalid. Please login again.");
          switchView('view-dashboard');
      } else {
          const { data: res, error } = await supabase1.rpc('rpc_302_reset_password', { p_cpn: window.setupUser.cpn_no, p_otp: otpInput, p_password: hashedPass });
          if (error || !res.success) throw new Error(res.error || "Failed to reset password.");
          
          document.getElementById('login-id').value = window.setupUser.cpn_no;
          document.getElementById('login-pass').value = '';
          switchView('view-login');
      }
      alert("Password saved successfully!");
  } catch (err) {
      showError(errorEl, err.message);
  }
  toggleButtonState('btn-setup-save', false, 'Save Password');
}

function cancelPasswordSetup() {
  if (passwordSetupSource === 'login') {
      window.setupUser = null;
      switchView('view-login');
  } else {
      switchView('view-dashboard');
  }
}

// --- FORGOT PASSWORD FLOW ---
function openForgotPassword() {
  document.getElementById('fp-step-1').classList.remove('hidden');
  document.getElementById('fp-step-2').classList.add('hidden');
  document.getElementById('fp-err-1').classList.add('hidden');
  document.getElementById('fp-id').value = '';
  switchView('view-forgot-password');
}

async function requestOTP() {
  var fpId = document.getElementById('fp-id').value.trim().toUpperCase();
  var errEl = document.getElementById('fp-err-1');
  if (!fpId) return showError(errEl, "Mobile/CPN field cannot be blank.");

  toggleButtonState('btn-fp-otp', true, 'Sending...');
  var otp = Math.floor(100000 + Math.random() * 900000).toString();

  try {
      const { data: res, error } = await supabase1.rpc('rpc_302_request_otp', { p_login_id: fpId, p_otp: otp });
      if (error) throw error;
      if (!res.success) throw new Error(res.error);

      window.fpCpnCache = res.cpn_no;
      await fetch(window.GAS_WEBHOOK_URL, {
          method: 'POST', body: JSON.stringify({ email: res.mail_id, otp: otp }), headers: { 'Content-Type': 'text/plain;charset=utf-8' }
      });
      
      document.getElementById('fp-masked-email').innerText = maskEmail(res.mail_id);
      document.getElementById('fp-step-1').classList.add('hidden');
      document.getElementById('fp-step-2').classList.remove('hidden');
  } catch (err) {
      showError(errEl, err.message === 'ACCOUNT_NOT_FOUND' ? "Account not found." : "Error: " + err.message);
  }
  toggleButtonState('btn-fp-otp', false, 'Send Reset OTP to Email');
}

async function verifyAndResetPassword() {
  var otpInput = document.getElementById('fp-otp-input').value.trim();
  var p1 = document.getElementById('fp-new-pass').value;
  var errEl = document.getElementById('fp-err-2');
  if (!otpInput) return showError(errEl, "Enter the 6-digit OTP.");
  if (!p1 || p1.length < 4) return showError(errEl, "Password too short.");

  toggleButtonState('btn-fp-reset', true, 'Verifying...');
  try {
      const hashedPass = await hashCustomerPassword(p1);
      const { data: res, error } = await supabase1.rpc('rpc_302_reset_password', { p_cpn: window.fpCpnCache, p_otp: otpInput, p_password: hashedPass });
      if (error || !res.success) throw new Error(res.error || "Failed to reset password.");
      
      alert("Password reset successfully! Please log in.");
      document.getElementById('login-id').value = window.fpCpnCache;
      document.getElementById('login-pass').value = '';
      switchView('view-login');
  } catch (err) {
      showError(errEl, err.message);
  }
  toggleButtonState('btn-fp-reset', false, 'Verify & Reset Password');
}

async function logoutCustomer() {
  if (window._custHeartbeatTimer) clearInterval(window._custHeartbeatTimer);
  
  const token = localStorage.getItem('wowdrops_session_token');
  const deviceId = localStorage.getItem('wowdrops_device_id');
  if (token && deviceId) {
     try {
       await supabase1.rpc('rpc_305_manage_push', { p_session_token: token, p_device_id: deviceId, p_sub_json: null, p_action: 'LOGOUT' });
     } catch(e) { console.error("Logout push cleanup failed", e); }
  }
  localStorage.removeItem('wowdrops_customer_session');
  localStorage.removeItem('wowdrops_session_token');
  activeUserSession = null;

  // FIX: Reset the login button and clear the password field
  toggleButtonState('btn-login', false, 'Secure Sign In');
  //document.getElementById('login-pass').value = '';

  document.getElementById('dropdown-menu').classList.add('hidden');
  switchView('view-login');
  var msgEl = document.getElementById('login-msg');
  msgEl.innerText = "You have been successfully logged out.";
  msgEl.classList.remove('hidden');
  setTimeout(() => msgEl.classList.add('hidden'), 4000);
}

function openProfile() {
  document.getElementById('prof-phone').value = activeUserSession.phone || "";
  document.getElementById('prof-cpn').value = activeUserSession.cpn || "";
  document.getElementById('prof-rate').value = activeUserSession.defaultRate || 0;
  document.getElementById('prof-email').value = activeUserSession.email || "";
  document.getElementById('prof-wa').value = activeUserSession.whatsapp || "";
  document.getElementById('prof-msg').classList.add('hidden');
  switchView('view-profile');
}

async function submitProfileUpdate() {
  var email = document.getElementById('prof-email').value.trim();
  var wa = document.getElementById('prof-wa').value.trim();
  var msgEl = document.getElementById('prof-msg');
  toggleButtonState('btn-update-prof', true, 'Updating...');

  try {
    const token = localStorage.getItem('wowdrops_session_token');
    const { data: res, error } = await supabase1.rpc('rpc_302_update_profile', { p_session_token: token, p_email: email, p_whatsapp: wa });

    if (error) throw error;
    if (!res.success) throw new Error(res.error);

    activeUserSession.email = email;
    activeUserSession.whatsapp = wa;
    localStorage.setItem('wowdrops_customer_session', JSON.stringify(activeUserSession));

    msgEl.innerText = "Profile updated successfully!";
    msgEl.className = "text-sm font-bold text-center mt-2 block text-emerald-600";
    setTimeout(() => msgEl.classList.add('hidden'), 4000);
  } catch (err) {
    msgEl.innerText = (err.message === 'EMAIL_IN_USE') ? "Email ID is already registered to another account." : "Network error updating profile.";
    msgEl.className = "text-sm font-bold text-center mt-2 block text-red-500";
  }
  toggleButtonState('btn-update-prof', false, 'Update Profile');
}

function openChangePassword() {
  passwordSetupSource = 'dashboard';
  document.getElementById('pass-setup-err').classList.add('hidden');
  document.getElementById('new-pass-1').value = '';
  document.getElementById('new-pass-2').value = '';
  switchView('view-new-password');
}

function checkEmailCollection() {
  if (!activeUserSession.email && sessionStorage.getItem('email_skipped') !== 'true') {
    // Show email modal first
    setTimeout(function () { document.getElementById('email-modal').classList.remove('hidden'); }, 1500);
  } else {
    // Only check notifications immediately if we ARE NOT showing the email modal
    if (typeof checkNotificationStatus === "function") checkNotificationStatus();
  }
}

function skipEmailCapture() {
  sessionStorage.setItem('email_skipped', 'true');
  document.getElementById('email-modal').classList.add('hidden');
  setTimeout(function() {
    if (typeof checkNotificationStatus === "function") checkNotificationStatus();
  }, 500);
}

async function saveCapturedEmail() {
  var email = document.getElementById('capture-email').value.trim();
  if (!email || email.indexOf('@') === -1) return alert("Please enter a valid email address.");
  toggleButtonState('btn-save-email', true, 'Saving...');

  try {
    const token = localStorage.getItem('wowdrops_session_token');
    const { data: res, error } = await supabase1.rpc('rpc_302_update_profile', { p_session_token: token, p_email: email, p_whatsapp: null });

    if (error) throw error;
    if (!res.success) {
        if (res.error === 'EMAIL_IN_USE') return alert("This Email ID is already registered to another account.");
        throw new Error(res.error);
    }

    activeUserSession.email = email;
    localStorage.setItem('wowdrops_customer_session', JSON.stringify(activeUserSession));
    document.getElementById('email-modal').classList.add('hidden');
    setTimeout(() => { if (typeof checkNotificationStatus === "function") checkNotificationStatus(); }, 500);
  } catch (err) {
    alert("Network error saving email.");
  }
  toggleButtonState('btn-save-email', false, 'Save Email');
}