// ==========================================
// HISTORY & ACTIVITY LOG (Supabase Version)
// ==========================================

async function fetchDashboardActivity() {
  var activityContainer = document.getElementById('recent-activity-container');
  var activityIcon = document.getElementById('icon-toggle-activity');
  if (activityContainer) {
    activityContainer.classList.remove('hidden', 'opacity-0');
    activityContainer.classList.add('opacity-100');
  }
  if (activityIcon) {
    activityIcon.classList.add('rotate-180');
  }
  try {
    const sessionToken = localStorage.getItem('wowdrops_session_token');
    if (!sessionToken) return;

    const { data: result, error } = await supabase1.rpc('rpc_304_get_activity_summary', {
      p_session_token: sessionToken
    });

    if (error || !result.success) throw new Error(result?.error || "Fetch failed");

    const delData = result.delivery && result.delivery.cpn_no ? result.delivery : null;
    const saleData = result.sale && result.sale.cpn_no ? result.sale : null;
    const payData = result.payment && result.payment.cpn_no ? result.payment : null;

    // --- 1. RENDER DELIVERY WIDGET ---
    var ldCard = document.getElementById('widget-latest-delivery');
    if (delData) {
      var isOutForDelivery = String(delData.status || '').toUpperCase() === 'PENDING' || !delData.unload_on;
      if (!isOutForDelivery) {
        if (ldCard) ldCard.classList.remove('hidden');
        var elDate = document.getElementById('ld-date'); if (elDate) elDate.innerText = delData.del_date || delData.order_date || '';
        var elActD = document.getElementById('ld-actd'); if (elActD) elActD.innerText = delData.act_d || delData.ord_d || 0;
        var elActE = document.getElementById('ld-acte'); if (elActE) elActE.innerText = delData.act_e || delData.ord_e || 0;
        var elAmt = document.getElementById('ld-amt'); if (elAmt) elAmt.innerText = "₹" + (delData.amount || ((delData.act_d || delData.ord_d || 0) * (delData.rate || activeUserSession.defaultRate || 0)));

        var elThumb = document.getElementById('ld-thumb');
        if (elThumb) {
          var link = delData.door_delivery_link || '';
          var safeDelImg = getDriveDirectUrl(link);
          var thumbHtml = link ? "<button type='button' onclick='window.openLightbox(\"" + link + "\")' class='w-full h-full block focus:outline-none'><img src='" + safeDelImg + "' class='w-full h-full object-cover' onerror=\"this.parentElement.innerHTML='<div class=\\'w-full h-full flex items-center justify-center text-[8px] text-slate-400 font-bold p-1 text-center\\'>Image</div>'\"></button>" : "<div class='w-full h-full flex items-center justify-center text-[8px] text-slate-400 font-bold p-1 text-center'>No Photo</div>";
          elThumb.innerHTML = thumbHtml;
        }
      } else {
        if (ldCard) ldCard.classList.add('hidden');
        var poDetails = document.getElementById('po-details');
        var poEmpty = document.getElementById('po-empty-msg');
        var pendingBanner = document.getElementById('pending-alert-banner');
        if (poDetails) poDetails.classList.remove('hidden');
        if (poEmpty) poEmpty.classList.add('hidden');
        if (pendingBanner) pendingBanner.classList.add('hidden');

        var elPoDate = document.getElementById('po-date'); if (elPoDate) elPoDate.innerText = "Today";
        var elPoCans = document.getElementById('po-cans'); if (elPoCans) elPoCans.innerText = delData.ord_d || 1;
        var elPoEmpties = document.getElementById('po-empties'); if (elPoEmpties) elPoEmpties.innerText = delData.ord_e || 1;

        var statusBadge = document.getElementById('po-status-badge');
        if (statusBadge) {
          statusBadge.innerText = "🚚 Out for Delivery";
          statusBadge.className = "mt-2 text-[10px] font-bold text-amber-800 bg-amber-100 p-1.5 rounded-md inline-block shadow-sm";
        }
        var poRepContainer = document.getElementById('po-rep-container');
        var poRepText = document.getElementById('po-rep-text');
        if ((delData.replace_qty || 0) > 0 && poRepContainer && poRepText) {
          poRepText.innerText = delData.replace_qty + " Replacement(s) (" + (delData.replace_reason || '') + ")";
          poRepContainer.classList.remove('hidden');
        } else if (poRepContainer) {
          poRepContainer.classList.add('hidden');
        }
      }
    } else {
      if (ldCard) ldCard.classList.add('hidden');
    }

    // --- 2. RENDER SALES WIDGET ---
    var sHtml = saleData
      ? `<div class='flex justify-between items-end mt-1'>
          <div>
            <div class='text-sm'><span class='font-bold text-slate-800'>${saleData.del_date || saleData.order_date || ''}</span></div>
            <div class='flex gap-3 text-xs mt-1 font-medium text-slate-600'>
              <span>Dropped: <b class='text-indigo-600'>${saleData.act_d || 0}</b></span>
              <span>Empties: <b class='text-indigo-600'>${saleData.act_e || 0}</b></span>
            </div>
          </div>
          <div class='font-black text-indigo-700 text-lg'>₹${saleData.amount || 0}</div>
        </div>`
      : "<p class='text-xs text-slate-400 mt-2 font-medium'>No recent sales found.</p>";
    var elSales = document.getElementById('widget-sales');
    if (elSales) elSales.innerHTML = sHtml;

    // --- 3. RENDER PAYS WIDGET ---
    var pHtml = payData
      ? `<div class='flex justify-between items-end mt-1'>
          <div>
            <div class='text-sm'><span class='font-bold text-slate-800'>${payData.payment_date || ''}</span></div>
            <div class='text-xs mt-1 font-medium text-slate-500'>Payment successfully credited to ledger.</div>
          </div>
          <div class='font-black text-emerald-700 text-lg'>₹${payData.amount || 0}</div>
        </div>`
      : "<p class='text-xs text-slate-400 mt-2 font-medium'>No recent payments found.</p>";
    var elPays = document.getElementById('widget-pays');
    if (elPays) elPays.innerHTML = pHtml;

  } catch (err) {
    console.error("Dashboard Activity Error:", err);
  }
}

function loadActivityLogLazy() {
  if (isServerBusy()) return;
  var activityContainer = document.getElementById('recent-activity-container');
  var toggleIcon = document.getElementById('icon-toggle-activity');
  var toggleText = document.getElementById('text-toggle-activity');

  // FIX: Check for BOTH 'hidden' and 'opacity-0' to accurately know if it is closed
  if (activityContainer.classList.contains('hidden') || activityContainer.classList.contains('opacity-0')) {
    toggleIcon.classList.add('rotate-180');
    if (toggleText) toggleText.innerText = "FETCHING DATA...";
    
    activityContainer.classList.remove('hidden');

    setTimeout(() => {
      activityContainer.classList.remove('opacity-0');
      activityContainer.classList.add('opacity-100');
    }, 50);

    fetchDashboardActivity();

    setTimeout(() => {
      if (toggleText) toggleText.innerText = "RECENT ACTIVITY LOG";
    }, 800);
  } else {
    // If it is currently open, close it smoothly
    activityContainer.classList.remove('opacity-100');
    activityContainer.classList.add('opacity-0');
    toggleIcon.classList.remove('rotate-180');

    setTimeout(() => {
      activityContainer.classList.add('hidden');
    }, 300);
  }
}

function openSalesHistory() {
  switchView('view-sales-history');
  var dates = getDefaultDateRange();
  document.getElementById('sales-start').value = dates.start;
  document.getElementById('sales-end').value = dates.end;
  loadSalesData();
}

async function loadSalesData() {
  var start = document.getElementById('sales-start').value;
  var end = document.getElementById('sales-end').value;
  var listEl = document.getElementById('sales-list');
  listEl.innerHTML = "<div class='flex justify-center py-10'><p class='text-sm text-indigo-600 font-bold animate-pulse'>Fetching sales records...</p></div>";

  try {
    const sessionToken = localStorage.getItem('wowdrops_session_token');
    if (!sessionToken) throw new Error("SESSION_EXPIRED");

    const { data: result, error } = await supabase1.rpc('rpc_304_get_history', {
      p_session_token: sessionToken,
      p_type: 'SALES',
      p_start: start,
      p_end: end
    });

    if (error) throw error;
    if (!result.success) throw new Error(result.error);

    const data = result.data;
    if (!data || data.length === 0) {
      listEl.innerHTML = "<p class='text-center text-sm text-slate-500 py-10 font-bold'>No sales records found.</p>";
      return;
    }

    var html = '';
    data.forEach(function (r) {
      var link = r.door_delivery_link || '';
      var safeImg = getDriveDirectUrl(link);
      var imgHtml = link ? "<button type='button' onclick='window.openLightbox(\"" + link + "\")' class='shrink-0 focus:outline-none'><img src='" + safeImg + "' class='w-14 h-16 object-cover rounded border shadow-sm' onerror=\"this.parentElement.innerHTML='<div class=\\'w-14 h-16 bg-slate-100 flex items-center justify-center rounded border text-[8px] text-center text-slate-400 font-bold p-1\\'>Image</div>'\"></button>" : "";
      html += "<div class='bg-white p-3 rounded-xl shadow-sm border border-slate-100 flex gap-3'>" + imgHtml +
        "<div class='flex-1 flex justify-between items-center'>" +
        "<div><p class='text-[11px] text-slate-500 font-black mb-1.5 uppercase tracking-wide'>" + (r.del_date || r.order_date || '') + "</p>" +
        "<div class='flex space-x-2 text-[10px] font-bold'><span class='bg-indigo-50 text-indigo-700 px-2 py-1 rounded'>Delivered: " + (r.act_d || 0) + "</span>" +
        "<span class='bg-emerald-50 text-emerald-700 px-2 py-1 rounded'>Empties: " + (r.act_e || 0) + "</span></div></div>" +
        "<div class='text-right'><p class='text-[9px] text-slate-400 font-bold uppercase mb-0.5'>Amount</p>" +
        "<span class='text-lg font-black text-slate-800'>₹" + (r.amount || 0) + "</span></div>" +
        "</div></div>";
    });
    listEl.innerHTML = html;

  } catch (err) {
    if (err.message === 'SESSION_EXPIRED') {
      alert("Session expired. Please log in again.");
      if (typeof logoutCustomer === 'function') logoutCustomer();
    } else {
      listEl.innerHTML = "<p class='text-center text-sm text-red-500 py-10 font-bold'>Failed to load sales history.</p>";
    }
  }
}

function openPaymentHistory() {
  switchView('view-payment-history');
  var dates = getDefaultDateRange();
  document.getElementById('pays-start').value = dates.start;
  document.getElementById('pays-end').value = dates.end;
  loadPaymentData();
}

async function loadPaymentData() {
  var start = document.getElementById('pays-start').value;
  var end = document.getElementById('pays-end').value;
  var listEl = document.getElementById('payment-list');
  listEl.innerHTML = "<div class='flex justify-center py-10'><p class='text-sm text-indigo-600 font-bold animate-pulse'>Fetching payment records...</p></div>";

  try {
    const sessionToken = localStorage.getItem('wowdrops_session_token');
    if (!sessionToken) throw new Error("SESSION_EXPIRED");

    const { data: result, error } = await supabase1.rpc('rpc_304_get_history', {
      p_session_token: sessionToken,
      p_type: 'PAYS',
      p_start: start,
      p_end: end
    });

    if (error) throw error;
    if (!result.success) throw new Error(result.error);

    const data = result.data;
    if (!data || data.length === 0) {
      listEl.innerHTML = "<p class='text-center text-sm text-slate-500 py-10 font-bold'>No payments found.</p>";
      return;
    }

    var html = '';
    data.forEach(function (r) {
      var details = [];
      if (r.comment) details.push("<span class='text-slate-700 font-semibold'>" + r.comment + "</span>");
      if (r.unique_no) details.push("<span class='text-[10px] text-slate-500 font-mono break-all'>ID: " + r.unique_no + "</span>");
      if (r.ref_no) details.push("<span class='text-[10px] text-indigo-600 font-mono font-bold'>Ref: " + r.ref_no + "</span>");

      var detailsUI = details.length > 0
        ? "<div class='text-[11px] text-slate-600 mt-1.5 bg-slate-50 p-2 rounded-lg border border-slate-100 space-y-0.5'>" + details.join("<br>") + "</div>"
        : "";

      html += "<div class='bg-white p-4 rounded-xl shadow-sm border border-slate-100 flex justify-between items-start gap-3'>" +
        "<div class='min-w-0 flex-1'><p class='text-[11px] text-slate-500 font-black mb-0.5 uppercase tracking-wide'>" + (r.payment_date || '') + "</p>" + detailsUI + "</div>" +
        "<div class='text-right shrink-0'><p class='text-[9px] text-slate-400 font-bold uppercase mb-0.5'>Paid</p>" +
        "<span class='text-lg font-black text-emerald-600'>₹" + (r.amount || 0) + "</span></div></div>";
    });
    listEl.innerHTML = html;

  } catch (err) {
    if (err.message === 'SESSION_EXPIRED') {
      alert("Session expired. Please log in again.");
      if (typeof logoutCustomer === 'function') logoutCustomer();
    } else {
      listEl.innerHTML = "<p class='text-center text-sm text-red-500 py-10 font-bold'>Failed to load payment history.</p>";
    }
  }
}

function getDriveDirectUrl(url) {
  if (!url) return '';
  var fileId = '';
  var matchD = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (matchD && matchD[1]) { fileId = matchD[1]; } else {
    var matchId = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (matchId && matchId[1]) fileId = matchId[1];
  }
  if (fileId) return 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w200';
  return url;
}


// ==========================================
// IMAGE LIGHTBOX VIEWER (Ported from Delivery App)
// ==========================================

window.lbScale = 1; window.lbPointX = 0; window.lbPointY = 0;

window.initLightbox = function () {
  if (document.getElementById('cust-lightbox')) return;
  var lb = document.createElement('div');
  lb.id = 'cust-lightbox';
  lb.className = 'fixed inset-0 z-[9999] bg-slate-900/95 hidden flex flex-col items-center justify-center backdrop-blur-sm transition-opacity opacity-0';
  lb.innerHTML = '<div class="absolute top-4 right-4 flex gap-4 z-50"><button onclick="window.resetZoom()" class="bg-white/10 text-white font-bold px-4 py-2 rounded-lg hover:bg-white/20 transition text-sm">Reset Zoom</button><button onclick="window.closeLightbox()" class="bg-rose-500 text-white font-black px-4 py-2 rounded-lg hover:bg-rose-600 transition shadow-lg text-sm">CLOSE [X]</button></div><div id="lb-img-container" class="relative w-full h-full overflow-hidden cursor-grab flex items-center justify-center touch-none"><img id="lb-img" class="max-w-full max-h-full object-contain transition-transform duration-75 origin-center select-none shadow-2xl"></div><p class="absolute bottom-6 text-slate-400 font-bold text-xs bg-slate-900/50 px-4 py-2 rounded-xl pointer-events-none">Pinch to Zoom &bull; Drag to Pan</p>';
  document.body.appendChild(lb);

  var container = document.getElementById('lb-img-container');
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
  if (!url || url.trim() === "") return;
  window.initLightbox();
  document.getElementById('lb-img').src = url;
  window.resetZoom();
  var lb = document.getElementById('cust-lightbox');
  lb.classList.remove('hidden');
  lb.classList.add('flex');
  setTimeout(function () { lb.classList.remove('opacity-0'); }, 10);
};

window.closeLightbox = function () {
  var lb = document.getElementById('cust-lightbox');
  lb.classList.add('opacity-0');
  setTimeout(function () { lb.classList.remove('flex'); lb.classList.add('hidden'); }, 300);
};

document.addEventListener('keydown', function (event) {
  if (event.key === 'Escape') {
    var lb = document.getElementById('cust-lightbox');
    if (lb && !lb.classList.contains('hidden')) window.closeLightbox();
  }
});