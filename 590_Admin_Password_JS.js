window.updatePasswordInternal = async function () { 
  var cur = document.getElementById('cp-current').value; 
  var nPass = document.getElementById('cp-new').value; 
  var cPass = document.getElementById('cp-confirm').value; 
  var fb = document.getElementById('cp-msg'); 
  
  if (!cur || !nPass || !cPass) return window.showNotif(fb, "All fields are mandatory.", false); 
  if (nPass !== cPass) return window.showNotif(fb, "Passwords mismatch.", false); 
  
  const token = localStorage.getItem('wowdrops_admin_token');
  if (!token) {
      window.logoutAdmin("Session missing. Please sign in again.");
      return;
  }

  document.getElementById('btn-change-pass').innerText = "Saving..."; 
  
  try {
      const hashedCur = await window.hashPassword(cur);
      const hashedNew = await window.hashPassword(nPass);

      const { data: res, error } = await window.supabase1.rpc('rpc_590_change_password', {
          p_session_token: token,
          p_current_hash: hashedCur,
          p_new_hash: hashedNew
      });

      if (error) throw error;
      if (!res || !res.success) {
          throw new Error(res?.error || "Current password validation failed.");
      }

      window.showNotif(fb, "Password updated successfully.", true); 
      document.getElementById('cp-current').value = ""; 
      document.getElementById('cp-new').value = ""; 
      document.getElementById('cp-confirm').value = "";

  } catch (err) {
      window.showNotif(fb, err.message, false);
  } finally {
      document.getElementById('btn-change-pass').innerText = "Save Password"; 
  }
};

window.tabActions['password'] = function() {
    document.getElementById('cp-current').value = ""; 
    document.getElementById('cp-new').value = ""; 
    document.getElementById('cp-confirm').value = "";
    document.getElementById('cp-msg').classList.add('hidden');
};