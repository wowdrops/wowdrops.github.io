// ==========================================
// ADMIN FIREBASE NOTIFICATIONS ENGINE
// ==========================================

window.messaging = null;
window.VAPID_PUBLIC_KEY = null;

window.initFirebaseSystem = function (configStr, vapidKey) {
  if (!configStr || !vapidKey) return;
  try {
    const config = JSON.parse(configStr);
    if (!firebase.apps.length) {
      firebase.initializeApp(config);
    }
    window.messaging = firebase.messaging();
    window.VAPID_PUBLIC_KEY = vapidKey;
  } catch (e) {
    console.error("Dynamic Firebase Init Failed:", e);
  }
};

window.checkAdminPushBlockedBanner = function () {
  var banner = document.getElementById('admin-push-blocked-banner');
  if (!banner) return;

  if ('Notification' in window && Notification.permission === 'denied') {
    banner.classList.remove('hidden');
  } else {
    banner.classList.add('hidden');
  }
};

function getAdminDeviceId() {
  var deviceId = localStorage.getItem('wowdrops_admin_device_id');
  if (!deviceId) {
    deviceId = crypto.randomUUID ? crypto.randomUUID() : 'admin_dev_' + Math.random().toString(36).substring(2) + '_' + Date.now();
    localStorage.setItem('wowdrops_admin_device_id', deviceId);
  }
  return deviceId;
}

function triggerAdminNotificationSetup() {
  if (!window.activeAdminSession) return alert("Please login first.");

  if ('serviceWorker' in navigator && 'PushManager' in window) {
    if (Notification.permission === 'denied') {
      showAdminUnblockGuide();
      window.checkAdminPushBlockedBanner(); // <--- Added here
      return;
    }

    Notification.requestPermission().then(function (permission) {
      if (permission === 'granted') {
        subscribeAdminToPush();
        window.checkAdminPushBlockedBanner(); // <--- Added here
      } else if (permission === 'denied') {
        showAdminUnblockGuide();
        window.checkAdminPushBlockedBanner(); // <--- Added here
      }
    });
  }
}

async function subscribeAdminToPush() {
  try {
    const sessionToken = localStorage.getItem('wowdrops_admin_token');
    if (!sessionToken) return;

    const registration = await navigator.serviceWorker.register('firebase-messaging-sw.js');
    await navigator.serviceWorker.ready;

    const token = await window.messaging.getToken({
      vapidKey: window.VAPID_PUBLIC_KEY,
      serviceWorkerRegistration: registration
    });

    if (token) {
      const deviceId = getAdminDeviceId();

      const { data: res, error } = await window.supabase1.rpc('rpc_500_manage_push', {
        p_session_token: sessionToken,
        p_action: 'UPSERT',
        p_device_id: deviceId,
        p_fcm_token: token
      });

      if (error || !res || !res.success) {
        console.error("Database Error:", error || res?.error);
        if (window.showToast) window.showToast("Failed to save admin registration.", "error");
        return;
      }

      if (window.showToast) window.showToast("✅ Admin alerts enabled on this device!", "success");
    }
  } catch (error) {
    console.error('Failed to subscribe admin: ', error);
  }
}

async function checkAdminNotificationStatus() {
  if (typeof window.checkAdminPushBlockedBanner === 'function') {
    window.checkAdminPushBlockedBanner();
  }

  if ('Notification' in window && Notification.permission === 'denied') return;
  const sessionToken = localStorage.getItem('wowdrops_admin_token');
  if (!sessionToken || !window.activeAdminSession || !window.activeAdminSession.username) return;

  const deviceId = getAdminDeviceId();

  try {
    const { data: res, error } = await window.supabase1.rpc('rpc_500_manage_push', {
      p_session_token: sessionToken,
      p_action: 'CHECK',
      p_device_id: deviceId
    });

    if (!error && res && res.registered) {
      return;
    }
  } catch (err) {
    console.error("Admin Push status check failed:", err);
  }

  var skippedTime = localStorage.getItem('admin_notification_skipped');
  if (skippedTime) {
    var minutesElapsed = (new Date().getTime() - parseInt(skippedTime)) / (1000 * 60);
    if (minutesElapsed < 1) return;
  }

  setTimeout(function () {
    var notifModal = document.getElementById('admin-notification-modal');
    if (notifModal) notifModal.classList.remove('hidden');
  }, 1000);
}

function skipAdminNotificationCapture() {
  localStorage.setItem('admin_notification_skipped', new Date().getTime().toString());
  document.getElementById('admin-notification-modal').classList.add('hidden');
}

function acceptAdminNotificationCapture() {
  document.getElementById('admin-notification-modal').classList.add('hidden');
  triggerAdminNotificationSetup();
}

function showAdminUnblockGuide() {
  var modal = document.getElementById('unblock-guide-modal');
  if (modal) modal.classList.remove('hidden');
}

function checkAdminPushBlockedBanner() {
  var banner = document.getElementById('admin-push-blocked-banner');
  if (!banner) return;
  if ('Notification' in window && Notification.permission === 'denied') {
    banner.classList.remove('hidden');
  } else {
    banner.classList.add('hidden');
  }
}