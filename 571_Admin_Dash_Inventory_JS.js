window.loadInventoryDashboard = async function() {
    const token = localStorage.getItem('wowdrops_admin_token');
    if (!token) return window.logoutAdmin("Session expired.");

    try {
        const { data: res, error } = await window.supabase1.rpc('rpc_571_get_inventory_dashboard', {
            p_session_token: token
        });

        if (error) throw error;
        if (!res || !res.success) {
            if (res && res.error === 'INVALID_SESSION') return window.logoutAdmin("Session expired.");
            throw new Error(res?.error || "Failed to load inventory dashboard.");
        }

        const masterData = res.master;
        const batchData = res.batches || [];
        
        if (masterData) {
            document.getElementById('dash-tot-vj').innerText = masterData.total_vj_owned || 0;
            document.getElementById('dash-tot-nvj').innerText = masterData.total_nvj_owned || 0;
            
            document.getElementById('dash-gd-fvj').innerText = masterData.godown_full_vj || 0;
            document.getElementById('dash-gd-fnvj').innerText = masterData.godown_full_nvj || 0;
            document.getElementById('dash-gd-evj').innerText = masterData.godown_empty_vj || 0;
            document.getElementById('dash-gd-envj').innerText = masterData.godown_empty_nvj || 0;
            
            document.getElementById('dash-tr-fvj').innerText = masterData.transit_full_vj || 0;
            document.getElementById('dash-tr-fnvj').innerText = masterData.transit_full_nvj || 0;
            document.getElementById('dash-tr-evj').innerText = masterData.transit_empty_vj || 0;
            document.getElementById('dash-tr-envj').innerText = masterData.transit_empty_nvj || 0;
            
            document.getElementById('dash-cu-vj').innerText = masterData.customer_vj || 0;
            document.getElementById('dash-cu-nvj').innerText = masterData.customer_nvj || 0;
        }

        var radarContainer = document.getElementById('dash-expiry-list');
        if (batchData.length === 0) {
            radarContainer.innerHTML = '<p class="text-center py-6 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">No active batches.</p>';
            return;
        }

        var html = '';
        var today = new Date();
        today.setHours(0,0,0,0);

        batchData.forEach(b => {
            if (!b.qty_active || b.qty_active <= 0) return;

            var expDate = new Date(b.expiry_date);
            var diffTime = expDate - today;
            var diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

            var styleClass = "bg-emerald-50 dark:bg-emerald-900/10 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400";
            var icon = "✅";
            var statusText = diffDays + " days left";

            if (diffDays <= 0) {
                styleClass = "bg-rose-50 dark:bg-rose-900/20 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400";
                icon = "🚨";
                statusText = "EXPIRED";
            } else if (diffDays <= 45) {
                styleClass = "bg-amber-50 dark:bg-amber-900/20 border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-400";
                icon = "⚠️";
            }

            html += `
            <div class="flex items-center justify-between p-3 border rounded-xl shadow-sm transition-colors ${styleClass}">
              <div>
                <p class="font-black text-sm uppercase tracking-widest">${b.batch_no}</p>
                <p class="text-[9px] font-bold uppercase tracking-widest mt-0.5 opacity-80">${b.qty_active} ${b.can_type} Active</p>
              </div>
              <div class="text-right">
                <p class="font-black text-xs">${icon} ${statusText}</p>
                <p class="text-[9px] font-bold opacity-80 mt-0.5">${b.expiry_date}</p>
              </div>
            </div>`;
        });

        if(html === '') html = '<p class="text-center py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest">All active batches safe.</p>';
        radarContainer.innerHTML = html;

    } catch (err) {
        console.error("Dashboard Load Error:", err);
        if(window.showToast) window.showToast("Failed to load dashboard data.", "error");
    }
};

window.tabActions['inventory-dash'] = function() {
    window.loadInventoryDashboard();
};