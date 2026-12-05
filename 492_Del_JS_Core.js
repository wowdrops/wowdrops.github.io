// ==========================================
// WOWDROPS DELIVERY - CORE & AUTH (SUPABASE)
// ==========================================

(function () {
    window.onerror = function (msg, url, line) { alert("App Script Error: " + msg + " (Line " + line + ")"); return false; };

    window.APP_CONFIG = {
        AUTO_SYNC: true,
        LBL_VAN_TO_BLOCK: 'Van to Block (Unload)',
        LBL_BLOCK_TO_VAN: 'Block to Van (Load)',
        ROLE_DRIVER: 'DRIVER',
        ROLE_DELIVERY: 'DELIVERY',
        ROLE_BOTH: 'DRIVERDELIVERY',
        ROLE_BOTH_ADMIN: 'DRIVERDELIVERYADMIN',
        VJ_PRICE: 100
    };

    window.currentUser = null;
    window.pendingData = {};
    window.allData = {};
    window.selectedApt = "";
    window.selectedBlock = "";
    window.db = null;

    var driverSVG = '<svg class="w-5 h-5 driver-icon text-emerald-400 inline-block mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"></path></svg>';

    async function hashDeliveryPassword(password) {
        if (!password) return "";
        const msgBuffer = new TextEncoder().encode(String(password).trim());
        const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    }

    // NEW: RBAC JSON Parser
    function parseAppRoles(appRolesObj) {
        if (!appRolesObj) return "UNDEFINED";
        let roleStr = "";

        let delRoles = appRolesObj.DELIVERY || [];
        //let admRoles = appRolesObj.ADMIN || [];

        let safeDel = delRoles.map(r => String(r).toUpperCase());

        if (safeDel.includes("DRIVER")) roleStr += "DRIVER";
        if (safeDel.includes("DELIVERY")) roleStr += "DELIVERY";
        //if (admRoles.length > 0) roleStr += "ADMIN";

        return roleStr || "UNDEFINED";
    }

    document.addEventListener("DOMContentLoaded", function () {
        var unloads = document.querySelectorAll('.conf-lbl-unload');
        for (var i = 0; i < unloads.length; i++) { unloads[i].innerHTML = driverSVG + window.APP_CONFIG.LBL_VAN_TO_BLOCK; }
        var unloadsS = document.querySelectorAll('.conf-lbl-unload-short');
        for (var is = 0; is < unloadsS.length; is++) { unloadsS[is].innerText = window.APP_CONFIG.LBL_VAN_TO_BLOCK; }

        var loads = document.querySelectorAll('.conf-lbl-load');
        for (var j = 0; j < loads.length; j++) { loads[j].innerHTML = driverSVG + window.APP_CONFIG.LBL_BLOCK_TO_VAN; }
        var loadsS = document.querySelectorAll('.conf-lbl-load-short');
        for (var js = 0; js < loadsS.length; js++) { loadsS[js].innerText = window.APP_CONFIG.LBL_BLOCK_TO_VAN; }
    });

    window.onload = function () {
        if (window.initDB) {
            window.initDB().then(async function () {
                var today = new Date(); var past = new Date(); past.setDate(today.getDate() - 7);
                var startInput = document.getElementById('filter-start-date'); if (startInput) startInput.value = past.toISOString().split('T')[0];
                var endInput = document.getElementById('filter-end-date'); if (endInput) endInput.value = today.toISOString().split('T')[0];

                var savedUser = localStorage.getItem('wd_staff_user');
                var token = localStorage.getItem('wd_session_token');
                if (savedUser && token) {
                    try { window.currentUser = JSON.parse(savedUser); } catch (e) { window.currentUser = null; }
                    if (window.currentUser) {
                        try {
                            const { data: res, error } = await window.supabase1.rpc('rpc_401_verify_session', {
                                p_session_token: token
                            });

                            if (error) throw error;

                            if (!res || !res.success) {
                                window.logout();
                                window.showToast("Session expired or account deactivated.", false);
                                return;
                            }

                            // Live-update roles based on JSON
                            let updatedRole = parseAppRoles(res.app_roles);
                            if (updatedRole === "UNDEFINED") {
                                window.logout();
                                window.showToast("Delivery App access revoked.", false);
                                return;
                            }

                            window.currentUser.role = updatedRole;
                            localStorage.setItem('wd_staff_user', JSON.stringify(window.currentUser));

                            var nameDisplay = document.getElementById('driver-name-display');
                            if (nameDisplay) nameDisplay.innerText = window.currentUser.username;
                            var header = document.getElementById('main-header'); if (header) header.classList.remove('hidden');

                            window.setupRoleBasedUI();
                            if (window.loadLocalData) window.loadLocalData();
                            if (window.updateSyncCount) window.updateSyncCount();
                            window.switchView('view-dashboard');
                        } catch (e) {
                            // Offline fallback: allow local operations if network is down
                            var nameDisplay = document.getElementById('driver-name-display');
                            if (nameDisplay) nameDisplay.innerText = window.currentUser.username;
                            var header = document.getElementById('main-header'); if (header) header.classList.remove('hidden');

                            window.setupRoleBasedUI();
                            if (window.loadLocalData) window.loadLocalData();
                            if (window.updateSyncCount) window.updateSyncCount();
                            window.switchView('view-dashboard');
                        }
                    }
                } else if (savedUser && !token) {
                    // Force clean re-login if old session lacks a token
                    window.logout();
                }
            });
        }
    };

    window.addEventListener('online', function () { document.body.classList.remove('is-offline'); if (window.APP_CONFIG.AUTO_SYNC && window.currentUser && window.syncData) { window.syncData(); } if (window.updateSyncCount) window.updateSyncCount(); });
    window.addEventListener('offline', function () { document.body.classList.add('is-offline'); var banner = document.getElementById('sync-reminder-banner'); if (banner) banner.classList.add('hidden'); });

    window.showLoader = function (text) {
        var loader = document.getElementById('global-loader');
        var txt = document.getElementById('global-loader-text');
        if (txt) txt.innerText = text || "Processing...";
        if (loader) { loader.classList.remove('hidden'); loader.classList.add('flex'); }
    };

    window.hideLoader = function () {
        var loader = document.getElementById('global-loader');
        if (loader) { loader.classList.add('hidden'); loader.classList.remove('flex'); }
    };

    window.handleLogin = async function () {
        try {
            var userEl = document.getElementById('login-user');
            var passEl = document.getElementById('login-pass');
            if (!userEl || !passEl) { alert("Error: Inputs missing"); return; }

            var id = userEl.value.trim().toLowerCase();
            var pass = passEl.value;
            if (!id || !pass) { window.showToast("Enter credentials.", false); return; }

            window.showLoader('Authenticating...');
            const inputHash = await hashDeliveryPassword(pass);

            // Generate or fetch a persistent Device ID for this driver's phone
            let deviceId = localStorage.getItem('wd_device_id');
            if (!deviceId) {
                deviceId = 'del_' + Math.random().toString(36).substr(2, 9);
                localStorage.setItem('wd_device_id', deviceId);
            }

            // --- SECURE ZERO-TRUST RPC CALL ---
            const { data: result, error } = await window.supabase1.rpc('rpc_401_login', {
                p_username: id,
                p_password_hash: inputHash,
                p_device_id: deviceId,
                p_module: 'DELIVERY'
            });

            window.hideLoader();

            if (error) throw error;

            // --- HANDLE RPC RESPONSES ---
            if (!result.success) {
                if (result.error === 'REQUIRES_SETUP') {
                    window.showForgotPassword();
                    //document.getElementById('fp-step-1').classList.add('hidden');
                    //document.getElementById('fp-step-2').classList.remove('hidden');
                    document.getElementById('fp-user').value = result.mail_id;
                    return window.showToast("Account activation required. Setup access via OTP.", true);
                }
                
                if (result.error === 'ACCOUNT_INACTIVE') return window.showToast("Account is disabled or terminated.", false);
                if (result.error === 'NO_ROLE_ASSIGNED') return window.showToast("Access Denied: You do not have Delivery App permissions.", false);

                return window.showToast("Invalid Username or Password.", false);
            }

            // --- SUCCESS! BUILD DELIVERY SESSION ---
            let roleString = parseAppRoles(result.app_roles);

            if (roleString === "UNDEFINED") {
                window.showToast("Access Denied: Role parsing failed.", false);
                return;
            }

            // SAVE THE SECURE SESSION TOKEN
            localStorage.setItem('wd_session_token', result.session_token);

            var sessionData = {
                username: result.username,
                role: roleString,
                mailid: result.mail_id
            };

            window.currentUser = sessionData;
            localStorage.setItem('wd_staff_user', JSON.stringify(sessionData));

            document.getElementById('driver-name-display').innerText = sessionData.username;
            document.getElementById('main-header').classList.remove('hidden');
            window.setupRoleBasedUI();
            window.switchView('view-dashboard');

            if (window.fetchOrdersFromServer) window.fetchOrdersFromServer();

        } catch (e) {
            window.hideLoader();
            alert("Login Error: " + e.message);
        }
    };

    window.logout = async function () {
        const token = localStorage.getItem('wd_session_token');

        // 1. Kill the session securely in the database
        if (token) {
            try {
                await window.supabase1.rpc('rpc_405_logout', { p_session_token: token });
            } catch (e) {
                console.error("DB session cleanup failed", e);
            }
        }

        // 2. Wipe the local storage
        localStorage.removeItem('wd_staff_user');
        localStorage.removeItem('wd_pending_data');
        localStorage.removeItem('wd_all_data');
        localStorage.removeItem('wd_session_token'); // <-- SECURE TOKEN REMOVED

        document.getElementById('main-header').classList.add('hidden');
        window.switchView('view-login');
    };

    window.factoryResetApp = async function () {
        if (confirm("⚠️ WARNING: This will delete any pending offline data, clear your route cache, and log you out. Use this only if the app is stuck.\n\nContinue with Reset?")) {

            // Kill DB session before clearing local storage
            const token = localStorage.getItem('wd_session_token');
            if (token) {
                try { await window.supabase1.rpc('rpc_405_logout', { p_session_token: token }); } catch (e) { }
            }

            localStorage.clear(); // Wipes wd_session_token and everything else

            if (window.indexedDB) {
                var req = window.indexedDB.deleteDatabase("WOWDROPS_Ops");
                req.onsuccess = function () { window.location.reload(true); };
                req.onerror = function () { window.location.reload(true); };
                req.onblocked = function () { window.location.reload(true); };
            } else {
                window.location.reload(true);
            }
        }
    };
    
    window.showForgotPassword = function () {
        var currentUserInput = document.getElementById('login-user').value;
        document.getElementById('fp-user').value = currentUserInput;
        document.getElementById('fp-step-1').classList.remove('hidden');
        document.getElementById('fp-step-2').classList.add('hidden');
        document.getElementById('fp-otp').value = '';
        document.getElementById('fp-new-pass').value = '';
        window.switchView('view-forgot-password');
    };

    window.requestOtp = async function () {
        var user = document.getElementById('fp-user').value.trim().toLowerCase();
        if (!user) { window.showToast("Please enter your Username / Email.", false); return; }

        window.showLoader('Sending OTP...');
        try {
            const otp = Math.floor(100000 + Math.random() * 900000).toString();

            const { data: res, error } = await window.supabase1.rpc('rpc_402_request_otp', {
                p_user_input: user,
                p_otp: otp
            });

            if (error) throw error;
            if (!res || !res.success) {
                window.hideLoader();
                return window.showToast(res?.error || "Email address not found in database.", false);
            }

            const webhookUrl = res.webhook_url;
            if (!webhookUrl) {
                window.hideLoader();
                return window.showToast("Webhook URL is missing in system setup.", false);
            }

            await fetch(webhookUrl, {
                method: 'POST',
                body: JSON.stringify({ email: res.mail_id, otp: otp }),
                headers: { 'Content-Type': 'text/plain;charset=utf-8' }
            });

            window.hideLoader();
            window.showToast("Verification OTP code has been sent.", true);
            document.getElementById('fp-step-1').classList.add('hidden');
            document.getElementById('fp-step-2').classList.remove('hidden');
        } catch (err) {
            window.hideLoader();
            window.showToast("Server Error: " + err.message, false);
        }
    };

    window.verifyOtpAndReset = async function () {
        var user = document.getElementById('fp-user').value.trim().toLowerCase();
        var otp = document.getElementById('fp-otp').value.trim();
        var newPass = document.getElementById('fp-new-pass').value;

        if (!otp || !newPass) { window.showToast("Please enter OTP and New Password.", false); return; }

        window.showLoader('Verifying...');
        try {
            const hashedPass = await hashDeliveryPassword(newPass);

            const { data: res, error } = await window.supabase1.rpc('rpc_402_reset_password', {
                p_user_input: user,
                p_otp: otp,
                p_new_password_hash: hashedPass
            });

            window.hideLoader();
            if (error) throw error;
            if (!res || !res.success) {
                return window.showToast(res?.error || "Password reset failed.", false);
            }

            window.showToast("Password configured successfully! Please login.", true);
            document.getElementById('login-user').value = user;
            document.getElementById('login-pass').value = '';
            window.switchView('view-login');
        } catch (err) {
            window.hideLoader();
            window.showToast("Server Error: " + err.message, false);
        }
    };

    window.setupRoleBasedUI = function () {
        var r = String(window.currentUser.role || "").toUpperCase();

        // Safety Fallback
        if (r === "UNDEFINED" || r === "NULL" || r === "") {
            r = window.APP_CONFIG.ROLE_BOTH_ADMIN;
        }

        var mDrv = document.getElementById('menu-report-driver'); var mDel = document.getElementById('menu-report-delivery');
        var mBVar = document.getElementById('menu-report-block-var'); var mDVar = document.getElementById('menu-report-door-var');
        var mAud = document.getElementById('menu-report-audit'); var mEod = document.getElementById('menu-report-eod');

        //if (r.includes('DRIVER') || r.includes('ADMIN')) {
        if (r.includes('DRIVER')) {
            if (mDrv) mDrv.classList.remove('hidden'); if (mBVar) mBVar.classList.remove('hidden'); if (mEod) mEod.classList.remove('hidden');
            var sUnload = document.getElementById('section-unload'); if (sUnload) sUnload.classList.remove('hidden');
            var sLoad = document.getElementById('section-load'); if (sLoad) sLoad.classList.remove('hidden');
        }
        //if (r.includes('DELIVERY') || r.includes('ADMIN')) {
        if (r.includes('DELIVERY')) {
            if (mDel) mDel.classList.remove('hidden'); if (mDVar) mDVar.classList.remove('hidden');
            var sDoors = document.getElementById('section-doors'); if (sDoors) sDoors.classList.remove('hidden');
        }
        if (r.includes('DRIVER') && r.includes('DELIVERY')) {
            if (mAud) mAud.classList.remove('hidden');
        }

        if (r === window.APP_CONFIG.ROLE_DRIVER) { document.getElementById('tab-btn-delivery').classList.add('hidden'); window.switchDashTab('driver'); }
        else if (r === window.APP_CONFIG.ROLE_DELIVERY) { document.getElementById('tab-btn-driver').classList.add('hidden'); window.switchDashTab('delivery'); }
        else { window.switchDashTab('driver'); }
    };

    window.switchDashTab = function (tab) {
        document.getElementById('tab-content-driver').classList.add('hidden');
        document.getElementById('tab-content-delivery').classList.add('hidden');
        document.getElementById('tab-content-summary').classList.add('hidden');

        var inactiveClass = "flex-1 py-3.5 text-xs font-black border-b-[3px] border-transparent text-slate-400 flex items-center justify-center gap-1.5 transition hover:text-slate-600 bg-slate-50";
        var activeClass = "flex-1 py-3.5 text-xs font-black border-b-[3px] border-emerald-600 text-emerald-700 flex items-center justify-center gap-1.5 transition bg-white";

        document.getElementById('tab-btn-driver').className = inactiveClass;
        document.getElementById('tab-btn-delivery').className = inactiveClass;
        document.getElementById('tab-btn-summary').className = inactiveClass;

        document.getElementById('tab-content-' + tab).classList.remove('hidden');
        document.getElementById('tab-btn-' + tab).className = activeClass;
    };

    window.switchView = function (viewId) {
        var views = ['view-shifts', 'view-report-master', 'view-forgot-password', 'view-login', 'view-dashboard', 'view-operations', 'view-processed', 'view-change-password', 'view-report-driver', 'view-report-delivery', 'view-report-block-variance', 'view-report-door-variance', 'view-report-pending-audit', 'view-report-eod', 'view-report-exceptions'];
        for (var i = 0; i < views.length; i++) {
            var v = document.getElementById(views[i]);
            if (v) v.classList.add('hidden');
        }
        var target = document.getElementById(viewId);
        if (target) target.classList.remove('hidden');

        // Guarantee header stays visible on all authenticated views
        var header = document.getElementById('main-header');
        if (header) {
            if (viewId === 'view-login' || viewId === 'view-forgot-password') {
                header.classList.add('hidden');
            } else if (window.currentUser) {
                header.classList.remove('hidden');
            }
        }
        window.scrollTo(0, 0);
    };

    window.showToast = function (msg, isSuccess) {
        var toast = document.getElementById('toast'); toast.innerText = msg;
        toast.className = 'mx-4 mt-4 p-3 rounded-xl text-sm font-bold text-center shadow-md fade-in z-[300] fixed top-2 left-0 right-0 max-w-sm mx-auto ' + (isSuccess ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-red-100 text-red-800 border border-red-200');
        toast.classList.remove('hidden'); setTimeout(function () { toast.classList.add('hidden'); }, 4000);
    };

    window.toggleNavMenu = function (e) { e.stopPropagation(); document.getElementById('dropdown-menu').classList.toggle('hidden'); };
    window.addEventListener('click', function () { var menu = document.getElementById('dropdown-menu'); if (menu) menu.classList.add('hidden'); });

    window.parseImgUrl = function (url) {
        if (!url || String(url).trim() === "") return 'https://via.placeholder.com/100?text=No+Photo';
        if (String(url).startsWith('data:image')) return url;
        if (String(url).includes('supabase.co')) return url; // FIX: Protect Supabase URLs!
        if (String(url).includes('via.placeholder.com')) return url; // FIX: Protect Error Images!
        var match = String(url).match(/[-\w]{25,}/);
        if (match && match[0]) return 'https://lh3.googleusercontent.com/d/' + match[0];
        return url;
    };

    window.initLightbox = function () {
        if (document.getElementById('del-lightbox')) return;
        var lb = document.createElement('div');
        lb.id = 'del-lightbox';
        lb.className = 'fixed inset-0 z-[300] bg-slate-900/95 hidden flex flex-col items-center justify-center backdrop-blur-sm transition-opacity opacity-0';
        lb.innerHTML = '<div class="absolute top-4 right-4 flex gap-4 z-50"><button onclick="window.resetZoom()" class="bg-white/10 text-white font-bold px-4 py-2 rounded-lg hover:bg-white/20 transition">Reset Zoom</button><button onclick="window.closeLightbox()" class="bg-rose-500 text-white font-black px-4 py-2 rounded-lg hover:bg-rose-600 transition shadow-lg">CLOSE [X]</button></div><div id="lb-img-container" class="relative w-full h-full overflow-hidden cursor-grab flex items-center justify-center touch-none"><img id="lb-img" class="max-w-full max-h-full object-contain transition-transform duration-75 origin-center select-none shadow-2xl"></div><p class="absolute bottom-6 text-slate-400 font-bold text-sm bg-slate-900/50 px-4 py-2 rounded-xl pointer-events-none">Pinch to Zoom &bull; Drag to Pan</p>';
        document.body.appendChild(lb);

        var container = document.getElementById('lb-img-container');
        window.lbScale = 1; window.lbPointX = 0; window.lbPointY = 0;
        var isDragging = false, startX, startY;
        var initialPinchDistance = null, initialScale = 1;

        container.onwheel = function (e) {
            e.preventDefault();
            window.lbScale += (e.deltaY < 0 ? 1 : -1) * 0.1;
            if (window.lbScale < 0.5) window.lbScale = 0.5;
            if (window.lbScale > 5) window.lbScale = 5;
            window.applyZoomPan();
        };

        container.onmousedown = function (e) {
            e.preventDefault(); isDragging = true; container.classList.replace('cursor-grab', 'cursor-grabbing');
            startX = e.clientX - window.lbPointX; startY = e.clientY - window.lbPointY;
        };
        container.onmousemove = function (e) {
            if (!isDragging) return;
            window.lbPointX = e.clientX - startX; window.lbPointY = e.clientY - startY; window.applyZoomPan();
        };
        container.onmouseup = function (e) { isDragging = false; container.classList.replace('cursor-grabbing', 'cursor-grab'); };
        container.onmouseleave = function (e) { isDragging = false; container.classList.replace('cursor-grabbing', 'cursor-grab'); };

        container.ontouchstart = function (e) {
            if (e.touches.length === 1) {
                isDragging = true;
                startX = e.touches[0].clientX - window.lbPointX;
                startY = e.touches[0].clientY - window.lbPointY;
            } else if (e.touches.length === 2) {
                isDragging = false;
                initialPinchDistance = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
                initialScale = window.lbScale;
            }
        };

        container.ontouchmove = function (e) {
            e.preventDefault();
            if (isDragging && e.touches.length === 1) {
                window.lbPointX = e.touches[0].clientX - startX; window.lbPointY = e.touches[0].clientY - startY;
                window.applyZoomPan();
            } else if (e.touches.length === 2 && initialPinchDistance) {
                var currentDistance = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
                var zoomFactor = currentDistance / initialPinchDistance;
                window.lbScale = initialScale * zoomFactor;
                if (window.lbScale < 0.5) window.lbScale = 0.5;
                if (window.lbScale > 5) window.lbScale = 5;
                window.applyZoomPan();
            }
        };

        container.ontouchend = function (e) { isDragging = false; initialPinchDistance = null; };
    };

    window.applyZoomPan = function () {
        var img = document.getElementById('lb-img');
        if (img) img.style.transform = 'translate(' + window.lbPointX + 'px, ' + window.lbPointY + 'px) scale(' + window.lbScale + ')';
    };

    window.resetZoom = function () { window.lbScale = 1; window.lbPointX = 0; window.lbPointY = 0; window.applyZoomPan(); };

    window.openLightbox = function (url) {
        if (!url || url.trim() === "") return window.showToast("No photo available.", false);
        window.initLightbox();
        document.getElementById('lb-img').src = window.parseImgUrl(url);
        window.resetZoom();
        var lb = document.getElementById('del-lightbox');
        lb.classList.remove('hidden');
        setTimeout(function () { lb.classList.remove('opacity-0'); }, 10);
    };

    window.closeLightbox = function () {
        var lb = document.getElementById('del-lightbox');
        lb.classList.add('opacity-0');
        setTimeout(function () { lb.classList.add('hidden'); }, 300);
    };

    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') {
            var lb = document.getElementById('del-lightbox');
            if (lb && !lb.classList.contains('hidden')) window.closeLightbox();
        }
    });

    window.openChangePasswordView = function () {
        document.getElementById('cp-current-pass').value = "";
        document.getElementById('new-driver-pass').value = "";
        window.switchView('view-change-password');
    };

    window.handlePasswordModificationSubmit = async function () {
        const currentPass = document.getElementById('cp-current-pass').value;
        const newPass = document.getElementById('new-driver-pass').value;

        if (!currentPass || newPass.length < 4) return window.showToast("Provide current and new secure password.", false);

        const token = localStorage.getItem('wd_session_token');
        if (!token) {
            window.logout();
            return window.showToast("Session missing. Please log in again.", false);
        }

        window.showLoader('Updating Password...');
        try {
            const inputHash = await hashDeliveryPassword(currentPass);
            const newHash = await hashDeliveryPassword(newPass);

            const { data: res, error } = await window.supabase1.rpc('rpc_402_change_password', {
                p_session_token: token,
                p_current_hash: inputHash,
                p_new_hash: newHash
            });

            window.hideLoader();
            if (error) throw error;

            if (!res || !res.success) {
                return window.showToast(res?.error || "Current password validation failed.", false);
            }

            window.showToast("Password updated successfully.", true);
            window.switchView('view-dashboard');
        } catch (err) {
            window.hideLoader();
            window.showToast("Error updating password.", false);
        }
    };

    // ===============================================
    // SHIFT_LOG AUTO-CLOCK-IN & GATEKEEPER LOGIC
    // ===============================================
    // ===============================================
    // SHIFT_LOG AUTO-CLOCK-IN & GATEKEEPER LOGIC
    // ===============================================
    window.fetchOrdersFromServer = async function () {
        if (!navigator.onLine) { window.showToast("Offline mode.", false); return; }

        const token = localStorage.getItem('wd_session_token');
        if (!token || !window.currentUser) {
            window.logout();
            return window.showToast("Session missing. Please log in again.", false);
        }

        window.showLoader('Checking Route & Shift...');

        try {
            const todayStr = new Date().toISOString().split('T')[0];

            const { data: res, error } = await window.supabase1.rpc('rpc_403_get_route', {
                p_session_token: token,
                p_today_str: todayStr,
                p_role: window.currentUser.role || ''
            });

            if (error) throw error;

            if (!res || !res.success) {
                window.hideLoader();
                if (res && res.error === 'INVALID_SESSION') {
                    window.logout();
                    return window.showToast("Session expired. Please log in again.", false);
                }
                if (res && res.error === 'GATEKEEPER_ACTIVE') {
                    alert("⛔ GATEKEEPER ACTIVE\n\nYou have an open shift from a previous date (" + res.oldest_shift_date + ").\n\nYou must enter the EOD Handshake PIN to close that shift before you can load a new route.");
                    return;
                }
                if (res && res.error === 'ROUTE_BLOCKED_QC') {
                    alert("🛑 ROUTE BLOCKED\n\nYour previous trip is completed but is waiting for Admin QC processing. You cannot start a new trip until the admin moves these to sales.");
                    return;
                }
                throw new Error(res?.error || "Route check failed.");
            }

            // If the table is empty, the driver is done for now.
            if (res.empty_route) {
                window.hideLoader();

                localStorage.removeItem('wd_pending_data');
                localStorage.removeItem('wd_all_data');
                localStorage.removeItem('wd_server_summary');
                window.pendingData = {}; window.allData = {}; window.serverSummary = null;
                if (window.populateApts) window.populateApts();
                if (window.calculateDashboardStats) window.calculateDashboardStats();

                return window.showToast("✅ No active route found. You are off duty.", true);
            }

            let vjPrice = Number(res.vj_price) || window.APP_CONFIG.VJ_PRICE;
            window.APP_CONFIG.VJ_PRICE = vjPrice;
            localStorage.setItem('wd_sys_config', JSON.stringify({ vjPrice: vjPrice }));

            const routeData = res.route_data || [];

            window.showLoader('Processing Route...');

            var pendingOrders = {};
            var allOrders = {};
            var summary = {
                totalBlocks: 0, completedBlocks: 0, pendingBlocks: 0,
                totalDoors: 0, completedDoors: 0, pendingDoors: 0,
                actualDVj: 0, actualDNvj: 0, actualEVj: 0, actualENvj: 0,
                pendingDVj: 0, pendingDNvj: 0, pendingE: 0,
                totalOrdDVj: 0, totalOrdDNvj: 0, totalOrdE: 0
            };

            var uniqueBlocks = {};
            var pendingBlocksSet = {};

            (routeData || []).forEach(row => {
                var apt = String(row.apartment || "").trim();
                var blk = String(row.block || "").trim();
                if (!apt || !blk) return;

                var blockKey = apt + "_" + blk;
                uniqueBlocks[blockKey] = true;

                var v2bLink = String(row.van_to_block_link || "").trim();
                var b2vLink = String(row.block_to_van_link || "").trim();
                var deliveryEnterOn = row.delivery_entered_at;

                var isPending = (!deliveryEnterOn || v2bLink === "" || b2vLink === "");
                if (isPending) pendingBlocksSet[blockKey] = true;

                var doorDone = !!deliveryEnterOn;
                summary.totalDoors++;

                var ordD = Number(row.ord_d || 0);
                var ordE = Number(row.ord_e || 0);
                var advance = Number(row.can_deposit || row.advance_amount || 0);

                var maxVj = Math.floor(advance / vjPrice);
                var expVj = Math.min(maxVj, ordD);
                var expNvj = ordD - expVj;

                summary.totalOrdDVj += expVj;
                summary.totalOrdDNvj += expNvj;
                summary.totalOrdE += ordE;

                var actVj = 0, actNvj = 0, actEVj = 0, actENvj = 0;

                if (doorDone) {
                    summary.completedDoors++;
                    actVj = Number(row.act_d_vj || 0);
                    actNvj = Number(row.act_d_nvj || 0);
                    actEVj = Number(row.act_e_vj || 0);
                    actENvj = Number(row.act_e_nvj || 0);

                    summary.actualDVj += actVj; summary.actualDNvj += actNvj;
                    summary.actualEVj += actEVj; summary.actualENvj += actENvj;
                } else {
                    summary.pendingDoors++;
                    summary.pendingDVj += expVj; summary.pendingDNvj += expNvj;
                    summary.pendingE += ordE;
                }

                var formatTime = (ts) => ts ? new Date(ts).toLocaleString('en-US', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : "";

                var doorObj = {
                    sno: row.id,
                    door: row.door || "",
                    cpnno: row.cpn_no || "",
                    ordDate: formatTime(row.order_date),
                    ordD: ordD,
                    ordE: ordE,
                    replaceQty: Number(row.replace_qty || 0),
                    replaceReason: row.replace_reason || "",
                    replaceActVj: Number(row.replace_act_vj || 0),
                    replaceActNvj: Number(row.replace_act_nvj || 0),
                    ordComment: row.order_comment || "",
                    uniqueNo: String(row.unique_no || "").trim(),
                    advance: advance,
                    expVj: expVj,
                    expNvj: expNvj,
                    actDVj: actVj, actDNvj: actNvj, actEVj: actEVj, actENvj: actENvj,
                    actD: Number(row.act_d || 0), actE: Number(row.act_e || 0),
                    delComment: row.delivery_comment || "",
                    doorLink: row.door_delivery_link || "",
                    unloadOn: formatTime(row.unload_on), unloadBy: row.unload_by || "",
                    loadOn: formatTime(row.load_on), loadBy: row.load_by || "",
                    delOn: formatTime(deliveryEnterOn), delBy: row.delivery_entered_by || "",
                    doorDone: doorDone,
                    v2bDone: (v2bLink !== ""),
                    b2vDone: (b2vLink !== ""),
                    v2bLink: v2bLink,
                    b2vLink: b2vLink,
                    v2bFulls: Number(row.van_to_block_full_can_count || 0),
                    b2vFulls: Number(row.block_to_van_full_count || 0),
                    b2vEmpties: Number(row.block_to_van_empty_count || 0)
                };

                if (!allOrders[apt]) allOrders[apt] = {};
                if (!allOrders[apt][blk]) allOrders[apt][blk] = [];
                allOrders[apt][blk].push(doorObj);

                if (isPending) {
                    if (!pendingOrders[apt]) pendingOrders[apt] = {};
                    if (!pendingOrders[apt][blk]) pendingOrders[apt][blk] = [];
                    pendingOrders[apt][blk].push(doorObj);
                }
            });

            summary.totalBlocks = Object.keys(uniqueBlocks).length;
            summary.pendingBlocks = Object.keys(pendingBlocksSet).length;
            summary.completedBlocks = summary.totalBlocks - summary.pendingBlocks;

            window.pendingData = pendingOrders;
            window.allData = allOrders;
            window.serverSummary = summary;

            localStorage.setItem('wd_pending_data', JSON.stringify(window.pendingData));
            localStorage.setItem('wd_all_data', JSON.stringify(window.allData));
            localStorage.setItem('wd_server_summary', JSON.stringify(window.serverSummary));
            localStorage.setItem('wd_last_sync_ts', new Date().toLocaleTimeString());

            window.loadLocalData();

            window.hideLoader();
            window.showToast("Route Synced & Trip Active!", true);
        } catch (err) {
            window.hideLoader();
            alert("Failed to fetch route: " + err.message);
        }
    };

    // ===============================================
    // TRANSPARENT HANDSHAKE, QUEUE CLEAR & SHIFT LOGS
    // ===============================================
    window.discardLocalQueue = async function () {
        if (!window.db) return;
        var d = await window.getFromDB('deliveries');
        var u = await window.getFromDB('unloads');
        var l = await window.getFromDB('loads');
        var total = d.length + u.length + l.length;

        if (total === 0) {
            return window.showToast("Pending Sync Queue is already empty.", true);
        }

        if (!confirm("⚠️ Discard " + total + " unsynced local item(s)?\n\nOnly do this if another team member already completed and synced these deliveries on their phone.")) return;

        var txn = window.db.transaction(["deliveries", "unloads", "loads"], "readwrite");
        txn.objectStore("deliveries").clear();
        txn.objectStore("unloads").clear();
        txn.objectStore("loads").clear();
        txn.oncomplete = function () {
            window.updateSyncCount();
            window.calculateDashboardStats();
            window.showToast("Pending local queue cleared.", true);

            // If Handshake modal is currently open, refresh it
            var modal = document.getElementById('modal-handshake');
            if (modal && !modal.classList.contains('hidden')) {
                window.openHandshakeModal();
            }
        };
    };

    window.openHandshakeModal = async function () {
        var pinEl = document.getElementById('hs-pin');
        if (pinEl) pinEl.value = '';
        var modal = document.getElementById('modal-handshake');
        var summaryEl = document.getElementById('hs-live-summary');
        var pinSection = document.getElementById('hs-pin-section');
        if (modal) modal.classList.remove('hidden');
        if (summaryEl) summaryEl.innerHTML = '<p class="text-center text-slate-400 font-bold py-4 animate-pulse">Checking shift & route status...</p>';

        // 1. Check local IndexedDB for unsynced offline data
        var d = window.db ? await window.getFromDB('deliveries') : [];
        var u = window.db ? await window.getFromDB('unloads') : [];
        var l = window.db ? await window.getFromDB('loads') : [];
        var unsyncedCount = d.length + u.length + l.length;

        // 2. Calculate Live Truck Tally & Pending Doors
        var eodF = 0, eodE = 0, pendDoors = 0, totalDoors = 0;
        for (var apt in window.allData) {
            for (var blk in window.allData[apt]) {
                var doors = window.allData[apt][blk];
                var bId = apt + '_' + blk;
                var lMatch = l.find(x => x.blockId === bId);
                var uMatch = u.find(x => x.blockId === bId);

                var effDelD = 0, effDelE = 0, effRepCol = 0, ordDSum = 0;
                for (var k = 0; k < doors.length; k++) {
                    var dr = doors[k];
                    totalDoors++;
                    ordDSum += dr.ordD;
                    var dMatch = d.find(x => String(x.uniqueNo) === String(dr.uniqueNo));
                    if (dMatch) {
                        effDelD += (dMatch.actDVj || 0) + (dMatch.actDNvj || 0);
                        effDelE += (dMatch.actEVj || 0) + (dMatch.actENvj || 0);
                        effRepCol += (dMatch.repActVj || 0) + (dMatch.repActNvj || 0);
                    } else if (dr.doorDone) {
                        effDelD += (dr.actDVj || 0) + (dr.actDNvj || 0);
                        effDelE += (dr.actEVj || 0) + (dr.actENvj || 0);
                        effRepCol += (dr.replaceActVj || 0) + (dr.replaceActNvj || 0);
                    } else {
                        pendDoors++;
                        effDelD += dr.ordD;
                        effDelE += dr.ordE;
                    }
                }

                if (lMatch) {
                    eodF += lMatch.fullCount; eodE += lMatch.emptyCount;
                } else if (doors[0].b2vDone) {
                    eodF += (doors[0].b2vFulls || 0); eodE += (doors[0].b2vEmpties || 0);
                } else {
                    var actUnl = uMatch ? uMatch.fullCount : ordDSum;
                    eodF += Math.max(0, actUnl - effDelD - effRepCol);
                    eodE += (effDelE + effRepCol);
                }
            }
        }

        // 3. Fetch server shift state (only set 'Pending Handover' if unsyncedCount === 0)
        const token = localStorage.getItem('wd_session_token');
        const todayStr = new Date().toISOString().split('T')[0];
        const isDriver = !!(window.currentUser && window.currentUser.role && window.currentUser.role.includes('DRIVER'));
        let activeShift = null;
        let alreadyClosedTripId = null;
        let recentShifts = [];

        if (token && navigator.onLine) {
            try {
                const { data: res } = await window.supabase1.rpc('rpc_403_get_handshake_status', {
                    p_session_token: token,
                    p_today_str: todayStr,
                    p_is_driver: isDriver,
                    p_set_pending: (unsyncedCount === 0)
                });
                if (res && res.success) {
                    activeShift = res.active_shift;
                    alreadyClosedTripId = res.already_closed_trip_id;
                    recentShifts = res.recent_shifts || [];
                }
            } catch (e) {}
        }

        var html = '';

        // 4. Block PIN entry if unsynced items exist OR if shift is already closed
        if (unsyncedCount > 0) {
            if (pinSection) pinSection.classList.add('hidden');
            html += `<div class="bg-rose-50 border border-rose-200 p-3.5 rounded-2xl text-rose-900 space-y-2">
                <p class="font-black text-rose-700 uppercase tracking-wide">⚠️ ${unsyncedCount} Unsynced Offline Item(s)</p>
                <p class="text-[11px] font-bold text-rose-600 leading-relaxed">You have saved entries on this phone that haven't been synced to the server yet.</p>
                <div class="flex gap-2 pt-1">
                    <button onclick="window.closeHandshakeModal(); window.syncData();" class="flex-1 bg-emerald-600 text-white font-black py-2.5 rounded-xl text-xs shadow">🔄 Sync Now</button>
                    <button onclick="window.discardLocalQueue()" class="flex-1 bg-white text-rose-600 border border-rose-300 font-black py-2.5 rounded-xl text-[10px]">🗑️ Discard Local</button>
                </div>
            </div>`;
        } else if (!activeShift && alreadyClosedTripId) {
            if (pinSection) pinSection.classList.add('hidden');
            html += `<div class="bg-emerald-50 border border-emerald-200 p-4 rounded-2xl text-emerald-900 text-center space-y-1">
                <span class="text-2xl block">✅</span>
                <p class="font-black text-emerald-800 text-sm uppercase">Shift Already Closed</p>
                <p class="text-[11px] font-bold text-emerald-600">You have already completed your handshake for Trip #${alreadyClosedTripId}.</p>
            </div>`;
        } else {
            if (pinSection) pinSection.classList.remove('hidden');
        }

        // 5. Show Active Shift & Truck Tally Card
        var shiftBadge = activeShift
            ? `Trip #${activeShift.trip_id} &bull; Clocked In: ${new Date(activeShift.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}`
            : (alreadyClosedTripId ? `Trip #${alreadyClosedTripId} (Closed)` : 'No Open Shift Found');

        html += `<div class="bg-slate-50 border border-slate-200 p-3 rounded-2xl space-y-2">
            <div class="flex justify-between items-center border-b border-slate-200 pb-1.5">
                <span class="text-[10px] font-black text-slate-500 uppercase">Closing Shift</span>
                <span class="text-[10px] font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">${shiftBadge}</span>
            </div>
            <div class="grid grid-cols-2 gap-2 text-center pt-1">
                <div class="bg-blue-50 p-2 rounded-xl border border-blue-100">
                    <p class="text-[9px] font-black text-blue-500 uppercase">Fulls To Return</p>
                    <p class="text-xl font-black text-blue-700">${eodF}</p>
                </div>
                <div class="bg-emerald-50 p-2 rounded-xl border border-emerald-100">
                    <p class="text-[9px] font-black text-emerald-500 uppercase">Empties Collected</p>
                    <p class="text-xl font-black text-emerald-700">${eodE}</p>
                </div>
            </div>
            ${pendDoors > 0 ? `<p class="text-[10px] font-black text-amber-700 bg-amber-50 p-2 rounded-lg border border-amber-200 text-center">⚠️ ${pendDoors} of ${totalDoors} Doors Still Pending on Route</p>` : (totalDoors > 0 ? `<p class="text-[10px] font-black text-emerald-700 bg-emerald-50 p-1.5 rounded-lg text-center">✅ All ${totalDoors} Doors Completed</p>` : '')}
        </div>`;

        // 6. Recent Shifts Mini-List
        if (recentShifts.length > 0) {
            var sRows = recentShifts.map(s => {
                var inTime = new Date(s.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
                var outTime = s.clock_out ? new Date(s.clock_out).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : 'Active';
                var badgeCls = s.status === 'Completed' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800';
                return `<div class="flex justify-between items-center text-[10px] font-bold bg-white p-2 rounded-lg border border-slate-100">
                    <span>Trip #${s.trip_id} (${inTime} &rarr; ${outTime})</span>
                    <span class="px-1.5 py-0.5 rounded font-black text-[9px] ${badgeCls}">${s.status}</span>
                </div>`;
            }).join('');
            html += `<div class="bg-slate-50 border border-slate-200 p-2.5 rounded-2xl space-y-1.5">
                <p class="text-[9px] font-black text-slate-400 uppercase tracking-widest">Recent Attendance</p>
                ${sRows}
            </div>`;
        }

        if (summaryEl) summaryEl.innerHTML = html;
    };

    window.closeHandshakeModal = async function () {
        var modal = document.getElementById('modal-handshake');
        if (modal) modal.classList.add('hidden');

        // Revert 'Pending Handover' back to 'Active' if Driver cancelled without submitting PIN
        const token = localStorage.getItem('wd_session_token');
        if (token && window.currentUser && window.currentUser.role && window.currentUser.role.includes('DRIVER')) {
            const todayStr = new Date().toISOString().split('T')[0];
            try {
                await window.supabase1.rpc('rpc_403_cancel_handshake', {
                    p_session_token: token,
                    p_today_str: todayStr
                });
            } catch (e) {}
        }
    };

    window.submitHandshake = async function () {
        var btn = document.getElementById('btn-submit-handshake');
        var pin = document.getElementById('hs-pin').value.trim();

        if (pin === '') return window.showToast("Admin PIN is mandatory.", false);

        const token = localStorage.getItem('wd_session_token');
        if (!token || !window.currentUser) {
            window.logout();
            return window.showToast("Session missing. Please log in again.", false);
        }

        if (btn) { btn.disabled = true; btn.innerText = 'VERIFYING...'; btn.classList.replace('bg-emerald-600', 'bg-slate-400'); }
        window.showLoader('Verifying Handshake...');

        try {
            const todayStr = new Date().toISOString().split('T')[0];

            const { data: res, error } = await window.supabase1.rpc('rpc_403_submit_handshake', {
                p_session_token: token,
                p_pin: pin,
                p_today_str: todayStr,
                p_role: window.currentUser.role || ''
            });

            if (error) throw error;
            if (!res || !res.success) {
                throw new Error(res?.error || "Handshake verification failed.");
            }

            // Clear cached route data so dashboard resets cleanly after shift close
            localStorage.removeItem('wd_pending_data');
            localStorage.removeItem('wd_all_data');
            localStorage.removeItem('wd_server_summary');
            localStorage.setItem('wd_last_sync_ts', 'Shift Closed');
            window.pendingData = {};
            window.allData = {};
            window.serverSummary = null;

            window.hideLoader();
            var modal = document.getElementById('modal-handshake');
            if (modal) modal.classList.add('hidden');
            window.showToast("Shift Closed! You are clocked out.", true);

            setTimeout(function () { window.location.reload(true); }, 1500);

        } catch (err) {
            window.hideLoader();
            window.showToast(err.message, false);
        } finally {
            if (btn) { btn.disabled = false; btn.innerText = 'CONFIRM HANDOVER'; btn.classList.replace('bg-slate-400', 'bg-emerald-600'); }
        }
    };

    // ===============================================
    // MY SHIFTS / ATTENDANCE HISTORY VIEW
    // ===============================================
    window.openShiftHistoryView = function () {
        window.switchView('view-shifts');
        var startInput = document.getElementById('shift-start-date');
        var endInput = document.getElementById('shift-end-date');
        var today = new Date();
        var firstDay = new Date(today.getFullYear(), today.getMonth(), 1);

        if (startInput && !startInput.value) startInput.value = firstDay.toISOString().split('T')[0];
        if (endInput && !endInput.value) endInput.value = today.toISOString().split('T')[0];

        window.loadShiftHistory();
    };

    window.loadShiftHistory = async function () {
        var start = document.getElementById('shift-start-date').value;
        var end = document.getElementById('shift-end-date').value;
        var container = document.getElementById('shift-list-container');
        var banner = document.getElementById('shift-summary-banner');

        if (!start || !end) return window.showToast("Please select From and To dates.", false);

        const token = localStorage.getItem('wd_session_token');
        if (!token) { window.logout(); return; }

        window.showLoader('Loading Attendance...');
        container.innerHTML = '';

        try {
            const { data: res, error } = await window.supabase1.rpc('rpc_404_get_shift_history', {
                p_session_token: token,
                p_start_date: start,
                p_end_date: end
            });

            window.hideLoader();
            if (error) throw error;
            if (!res || !res.success) {
                if (res && res.error === 'INVALID_SESSION') { window.logout(); return; }
                throw new Error(res?.error || "Failed to load shift history.");
            }

            var shifts = res.data || [];
            var completedCount = shifts.filter(s => s.status === 'Completed').length;
            var activeCount = shifts.filter(s => s.status !== 'Completed').length;

            if (banner) {
                banner.classList.remove('hidden');
                banner.innerHTML = `<div class="bg-emerald-700 text-white p-4 rounded-2xl shadow flex justify-around text-center">
                    <div><p class="text-[10px] font-bold text-emerald-200 uppercase">Total Shifts</p><p class="text-2xl font-black">${shifts.length}</p></div>
                    <div class="border-l border-emerald-600 pl-6"><p class="text-[10px] font-bold text-emerald-200 uppercase">Completed</p><p class="text-2xl font-black">${completedCount}</p></div>
                    <div class="border-l border-emerald-600 pl-6"><p class="text-[10px] font-bold text-amber-200 uppercase">Open / Active</p><p class="text-2xl font-black text-amber-300">${activeCount}</p></div>
                </div>`;
            }

            if (shifts.length === 0) {
                container.innerHTML = '<div class="text-center py-10"><span class="text-4xl">📭</span><p class="text-sm font-bold text-slate-500 mt-3">No shifts found for this date range.</p></div>';
                return;
            }

            container.innerHTML = shifts.map(s => {
                var cIn = new Date(s.created_at);
                var cOut = s.clock_out ? new Date(s.clock_out) : null;
                var dateStr = cIn.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
                var inStr = cIn.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
                var outStr = cOut ? cOut.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : 'Still Active';

                var durStr = 'In Progress';
                if (cOut) {
                    var diffMins = Math.max(1, Math.round((cOut - cIn) / 60000));
                    var hrs = Math.floor(diffMins / 60);
                    var mins = diffMins % 60;
                    durStr = (hrs > 0 ? hrs + 'h ' : '') + mins + 'm';
                }

                var badge = s.status === 'Completed'
                    ? '<span class="text-[9px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-1 rounded font-black uppercase">Completed</span>'
                    : '<span class="text-[9px] bg-amber-50 text-amber-700 border border-amber-200 px-2 py-1 rounded font-black uppercase">Active Shift</span>';

                return `<div class="bg-white p-4 rounded-2xl shadow-sm border border-slate-200">
                    <div class="flex justify-between items-center border-b border-slate-100 pb-2 mb-2">
                        <div>
                            <span class="font-black text-slate-800 text-sm block">${dateStr}</span>
                            <span class="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Trip #${s.trip_id} &bull; ${s.role || 'STAFF'}</span>
                        </div>
                        ${badge}
                    </div>
                    <div class="grid grid-cols-3 gap-2 text-[10px] bg-slate-50 p-2.5 rounded-xl font-bold border border-slate-100 text-center">
                        <div><span class="text-slate-400 block uppercase text-[8px]">Clock In</span><span class="text-slate-800 font-black">${inStr}</span></div>
                        <div class="border-x border-slate-200"><span class="text-slate-400 block uppercase text-[8px]">Clock Out</span><span class="text-slate-800 font-black">${outStr}</span></div>
                        <div><span class="text-slate-400 block uppercase text-[8px]">Duration</span><span class="text-emerald-700 font-black">${durStr}</span></div>
                    </div>
                </div>`;
            }).join('');

        } catch (err) {
            window.hideLoader();
            container.innerHTML = '<p class="text-center text-red-500 font-bold p-4">Server Error: ' + err.message + '</p>';
        }
    };

})();