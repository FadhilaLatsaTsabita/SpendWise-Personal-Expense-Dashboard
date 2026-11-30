/* ============================================================
   SpendWise – Personal Expense Analyzer
   script.js
   ============================================================ */

'use strict';

/* ── Constants ──────────────────────────────────────────── */
const CATEGORIES = [
  'Makanan dan Minuman',
  'Transportasi',
  'Belanja',
  'Pendidikan',
  'Hiburan',
  'Kesehatan',
  'Tagihan',
  'Lainnya',
];

const CAT_COLORS = {
  'Makanan dan Minuman': { bg: '#dcfce7', text: '#15803d', chart: '#22c55e' },
  'Transportasi':        { bg: '#dbeafe', text: '#1d4ed8', chart: '#3b82f6' },
  'Belanja':             { bg: '#fef9c3', text: '#854d0e', chart: '#eab308' },
  'Pendidikan':          { bg: '#ede9fe', text: '#6d28d9', chart: '#8b5cf6' },
  'Hiburan':             { bg: '#fee2e2', text: '#b91c1c', chart: '#ef4444' },
  'Kesehatan':           { bg: '#cffafe', text: '#0e7490', chart: '#06b6d4' },
  'Tagihan':             { bg: '#ffedd5', text: '#9a3412', chart: '#f97316' },
  'Lainnya':             { bg: '#f3f4f6', text: '#374151', chart: '#6b7280' },
};

/* ── State ──────────────────────────────────────────────── */
let transactions = [];    // { id, date, name, category, amount }
let budgets = {};          // { 'YYYY-MM': number }
let editingId = null;
let dashboardMonth = '';   // '' = all
let insightsMonth  = '';   // '' = all

let donutChart = null;
let barChart   = null;
let lineChart  = null;

/* ── LocalStorage helpers ───────────────────────────────── */
function saveData() {
  localStorage.setItem('sw_transactions', JSON.stringify(transactions));
  localStorage.setItem('sw_budgets',      JSON.stringify(budgets));
}
function loadData() {
  try { transactions = JSON.parse(localStorage.getItem('sw_transactions')) || []; } catch { transactions = []; }
  try { budgets      = JSON.parse(localStorage.getItem('sw_budgets'))      || {}; } catch { budgets = {}; }
}

/* ── Utilities ──────────────────────────────────────────── */
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
function formatRp(n) {
  return 'Rp ' + Number(n).toLocaleString('id-ID');
}
function formatDate(str) {
  if (!str) return '–';
  const [y, m, d] = str.split('-');
  const months = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agt','Sep','Okt','Nov','Des'];
  return `${parseInt(d)} ${months[parseInt(m)-1]} ${y}`;
}
function getYearMonth(dateStr) {
  return dateStr ? dateStr.slice(0, 7) : '';
}
function monthLabel(ym) {
  if (!ym) return '';
  const [y, m] = ym.split('-');
  const months = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  return `${months[parseInt(m)-1]} ${y}`;
}

/* ── Filtered data helpers ──────────────────────────────── */
function getFilteredForDashboard() {
  if (!dashboardMonth) return transactions;
  return transactions.filter(t => getYearMonth(t.date) === dashboardMonth);
}

function getFilteredForTable() {
  const start = document.getElementById('filter-date-start').value;
  const end   = document.getElementById('filter-date-end').value;
  const cat   = document.getElementById('filter-category').value;
  return transactions.filter(t => {
    if (start && t.date < start) return false;
    if (end   && t.date > end)   return false;
    if (cat   && t.category !== cat) return false;
    return true;
  });
}

function categoryTotals(list) {
  const totals = {};
  list.forEach(t => {
    totals[t.category] = (totals[t.category] || 0) + t.amount;
  });
  return totals;
}

/* ── Navigation ─────────────────────────────────────────── */
const SECTIONS = {
  dashboard:    { title: 'Dashboard',   subtitle: 'Ringkasan pengeluaran Anda' },
  transactions: { title: 'Transaksi',   subtitle: 'Kelola riwayat transaksi Anda' },
  budget:       { title: 'Anggaran',    subtitle: 'Pantau penggunaan anggaran bulanan' },
  insights:     { title: 'Insights',    subtitle: 'Analisis pola pengeluaran Anda' },
};

function showSection(name) {
  Object.keys(SECTIONS).forEach(k => {
    document.getElementById('section-' + k).classList.toggle('hidden', k !== name);
  });
  document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
  const idx = Object.keys(SECTIONS).indexOf(name);
  document.querySelectorAll('.nav-btn')[idx]?.classList.add('active');

  document.getElementById('page-title').textContent    = SECTIONS[name].title;
  document.getElementById('page-subtitle').textContent = SECTIONS[name].subtitle;

  if (name === 'dashboard')    refreshDashboard();
  if (name === 'transactions') renderTransactionTable();
  if (name === 'budget')       renderBudgetSection();
  if (name === 'insights')     renderInsights();

  // Close sidebar on mobile
  closeSidebar();
}

function toggleSidebar() {
  const sb = document.getElementById('sidebar');
  const ov = document.getElementById('sidebar-overlay');
  sb.classList.toggle('open');
  ov.classList.toggle('hidden', !sb.classList.contains('open'));
}
function closeSidebar() {
  const sb = document.getElementById('sidebar');
  const ov = document.getElementById('sidebar-overlay');
  sb.classList.remove('open');
  ov.classList.add('hidden');
}

/* ── FORM: Add / Edit transaction ──────────────────────── */
document.getElementById('transaction-form').addEventListener('submit', function(e) {
  e.preventDefault();
  const dateVal   = document.getElementById('f-date').value.trim();
  const nameVal   = document.getElementById('f-name').value.trim();
  const catVal    = document.getElementById('f-category').value;
  const amountVal = parseFloat(document.getElementById('f-amount').value);

  const errEl = document.getElementById('form-error');
  errEl.classList.add('hidden');

  if (!dateVal)                   { showError('Tanggal wajib diisi.'); return; }
  if (!nameVal)                   { showError('Nama transaksi wajib diisi.'); return; }
  if (!catVal)                    { showError('Pilih kategori terlebih dahulu.'); return; }
  if (isNaN(amountVal) || amountVal <= 0) { showError('Nominal harus lebih dari 0.'); return; }

  if (editingId) {
    const idx = transactions.findIndex(t => t.id === editingId);
    if (idx !== -1) {
      transactions[idx] = { id: editingId, date: dateVal, name: nameVal, category: catVal, amount: amountVal };
    }
    cancelEdit();
  } else {
    transactions.push({ id: uid(), date: dateVal, name: nameVal, category: catVal, amount: amountVal });
  }

  saveData();
  this.reset();
  renderTransactionTable();
  refreshDashboard();
});

function showError(msg) {
  const el = document.getElementById('form-error');
  el.textContent = msg;
  el.classList.remove('hidden');
}

function editTransaction(id) {
  const t = transactions.find(t => t.id === id);
  if (!t) return;
  editingId = id;
  document.getElementById('f-date').value     = t.date;
  document.getElementById('f-name').value     = t.name;
  document.getElementById('f-category').value = t.category;
  document.getElementById('f-amount').value   = t.amount;
  document.getElementById('form-title').textContent    = 'Edit Transaksi';
  document.getElementById('form-submit-btn').textContent = 'Simpan Perubahan';
  document.getElementById('cancel-btn').classList.remove('hidden');
  document.getElementById('transaction-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function cancelEdit() {
  editingId = null;
  document.getElementById('transaction-form').reset();
  document.getElementById('form-error').classList.add('hidden');
  document.getElementById('form-title').textContent    = 'Tambah Transaksi';
  document.getElementById('form-submit-btn').textContent = 'Tambah Transaksi';
  document.getElementById('cancel-btn').classList.add('hidden');
}

function deleteTransaction(id) {
  if (!confirm('Hapus transaksi ini?')) return;
  transactions = transactions.filter(t => t.id !== id);
  saveData();
  renderTransactionTable();
  refreshDashboard();
}

function clearFilters() {
  document.getElementById('filter-date-start').value = '';
  document.getElementById('filter-date-end').value   = '';
  document.getElementById('filter-category').value   = '';
  renderTransactionTable();
}

/* ── Render transaction table ───────────────────────────── */
function renderTransactionTable() {
  const list = getFilteredForTable().sort((a, b) => b.date.localeCompare(a.date));
  const tbody = document.getElementById('transaction-tbody');
  const empty = document.getElementById('table-empty');

  if (list.length === 0) {
    tbody.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');

  tbody.innerHTML = list.map(t => {
    const c = CAT_COLORS[t.category] || CAT_COLORS['Lainnya'];
    return `<tr class="fade-up">
      <td class="px-4 py-3 text-sm text-gray-600 whitespace-nowrap">${formatDate(t.date)}</td>
      <td class="px-4 py-3 text-sm font-medium text-gray-800">${escHtml(t.name)}</td>
      <td class="px-4 py-3">
        <span class="cat-badge" style="background:${c.bg};color:${c.text}">${escHtml(t.category)}</span>
      </td>
      <td class="px-4 py-3 text-sm font-semibold text-right text-gray-800 whitespace-nowrap">${formatRp(t.amount)}</td>
      <td class="px-4 py-3 text-center whitespace-nowrap">
        <button class="btn-edit mr-1" onclick="editTransaction('${t.id}')">Edit</button>
        <button class="btn-danger" onclick="deleteTransaction('${t.id}')">Hapus</button>
      </td>
    </tr>`;
  }).join('');
}

function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

/* ── Dashboard ──────────────────────────────────────────── */
function resetDashboardMonth() {
  dashboardMonth = '';
  document.getElementById('dashboard-month').value = '';
  refreshDashboard();
}

function refreshDashboard() {
  const list = getFilteredForDashboard();
  updateKPIs(list);
  updateCharts(list);
  updateHeaderMonthLabel();
}

function updateHeaderMonthLabel() {
  const el = document.getElementById('header-month-label');
  el.textContent = dashboardMonth ? monthLabel(dashboardMonth) : 'Semua Periode';
}

function updateKPIs(list) {
  const total = list.reduce((s, t) => s + t.amount, 0);
  const count = list.length;
  const avg   = count > 0 ? total / count : 0;
  const totals = categoryTotals(list);
  const topCat = Object.entries(totals).sort((a,b) => b[1]-a[1])[0];

  document.getElementById('kpi-total').textContent   = formatRp(total);
  document.getElementById('kpi-count').textContent   = count;
  document.getElementById('kpi-avg').textContent     = formatRp(Math.round(avg));
  document.getElementById('kpi-top-cat').textContent = topCat ? topCat[0] : '–';
}

function updateCharts(list) {
  updateDonut(list);
  updateBar(list);
  updateLine(list);
}

/* ── Donut chart ────────────────────────────────────────── */
function updateDonut(list) {
  const totals   = categoryTotals(list);
  const labels   = Object.keys(totals);
  const data     = Object.values(totals);
  const colors   = labels.map(l => (CAT_COLORS[l] || CAT_COLORS['Lainnya']).chart);
  const emptyEl  = document.getElementById('donut-empty');
  const canvas   = document.getElementById('donutChart');

  if (labels.length === 0) {
    emptyEl.classList.remove('hidden');
    canvas.classList.add('hidden');
    if (donutChart) { donutChart.destroy(); donutChart = null; }
    return;
  }
  emptyEl.classList.add('hidden');
  canvas.classList.remove('hidden');

  if (donutChart) donutChart.destroy();
  donutChart = new Chart(canvas, {
    type: 'doughnut',
    data: { labels, datasets: [{ data, backgroundColor: colors, borderWidth: 2, borderColor: '#fff', hoverOffset: 6 }] },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      cutout: '62%',
      plugins: {
        legend: { position: 'bottom', labels: { font: { size: 11 }, padding: 12, usePointStyle: true, pointStyleWidth: 8 } },
        tooltip: {
          callbacks: {
            label: ctx => ` ${ctx.label}: ${formatRp(ctx.parsed)} (${((ctx.parsed / ctx.dataset.data.reduce((a,b)=>a+b,0))*100).toFixed(1)}%)`
          }
        }
      }
    }
  });
}

/* ── Bar chart ──────────────────────────────────────────── */
function updateBar(list) {
  const totals   = categoryTotals(list);
  const labels   = CATEGORIES.filter(c => totals[c]);
  const data     = labels.map(l => totals[l]);
  const colors   = labels.map(l => (CAT_COLORS[l] || CAT_COLORS['Lainnya']).chart);
  const emptyEl  = document.getElementById('bar-empty');
  const canvas   = document.getElementById('barChart');

  if (labels.length === 0) {
    emptyEl.classList.remove('hidden');
    canvas.classList.add('hidden');
    if (barChart) { barChart.destroy(); barChart = null; }
    return;
  }
  emptyEl.classList.add('hidden');
  canvas.classList.remove('hidden');

  if (barChart) barChart.destroy();
  barChart = new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Total (Rp)',
        data,
        backgroundColor: colors,
        borderRadius: 7,
        borderSkipped: false,
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: ctx => ` ${formatRp(ctx.parsed.y)}` } }
      },
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: 10 }, maxRotation: 35 } },
        y: {
          grid: { color: '#f1f5f9' },
          ticks: {
            font: { size: 10 },
            callback: v => 'Rp ' + (v >= 1000000 ? (v/1000000).toFixed(1)+'jt' : v >= 1000 ? (v/1000).toFixed(0)+'rb' : v)
          }
        }
      }
    }
  });
}

/* ── Line chart ─────────────────────────────────────────── */
function updateLine(list) {
  const emptyEl = document.getElementById('line-empty');
  const canvas  = document.getElementById('lineChart');

  if (list.length === 0) {
    emptyEl.classList.remove('hidden');
    canvas.classList.add('hidden');
    if (lineChart) { lineChart.destroy(); lineChart = null; }
    return;
  }
  emptyEl.classList.add('hidden');
  canvas.classList.remove('hidden');

  // Group by date
  const byDate = {};
  list.forEach(t => {
    byDate[t.date] = (byDate[t.date] || 0) + t.amount;
  });
  const sorted = Object.entries(byDate).sort((a,b) => a[0].localeCompare(b[0]));
  const labels = sorted.map(([d]) => formatDate(d));
  const data   = sorted.map(([,v]) => v);

  if (lineChart) lineChart.destroy();
  lineChart = new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Pengeluaran (Rp)',
        data,
        borderColor: '#22c55e',
        backgroundColor: 'rgba(34,197,94,0.08)',
        borderWidth: 2.5,
        fill: true,
        tension: 0.4,
        pointBackgroundColor: '#22c55e',
        pointRadius: 4,
        pointHoverRadius: 6,
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: ctx => ` ${formatRp(ctx.parsed.y)}` } }
      },
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: 10 }, maxRotation: 45 } },
        y: {
          grid: { color: '#f1f5f9' },
          ticks: {
            font: { size: 10 },
            callback: v => 'Rp ' + (v >= 1000000 ? (v/1000000).toFixed(1)+'jt' : v >= 1000 ? (v/1000).toFixed(0)+'rb' : v)
          }
        }
      }
    }
  });
}

/* ── Budget section ─────────────────────────────────────── */
function saveBudget() {
  const ym  = document.getElementById('budget-month-input').value;
  const amt = parseFloat(document.getElementById('budget-amount-input').value);

  if (!ym)                    { alert('Pilih bulan terlebih dahulu.'); return; }
  if (isNaN(amt) || amt <= 0) { alert('Nominal anggaran harus lebih dari 0.'); return; }

  budgets[ym] = amt;
  saveData();

  const msg = document.getElementById('budget-save-msg');
  msg.classList.remove('hidden');
  setTimeout(() => msg.classList.add('hidden'), 2500);

  renderBudgetSummary(ym);
}

function renderBudgetSection() {
  const ym = document.getElementById('budget-month-input').value;
  if (ym && budgets[ym]) renderBudgetSummary(ym);
}

// Also trigger when the month input changes
document.getElementById('budget-month-input').addEventListener('change', function() {
  const ym = this.value;
  if (ym && budgets[ym]) {
    document.getElementById('budget-amount-input').value = budgets[ym];
    renderBudgetSummary(ym);
  } else {
    document.getElementById('budget-summary').classList.add('hidden');
  }
});

function renderBudgetSummary(ym) {
  const budget  = budgets[ym] || 0;
  const spent   = transactions.filter(t => getYearMonth(t.date) === ym).reduce((s,t) => s + t.amount, 0);
  const remaining = budget - spent;
  const pct     = budget > 0 ? (spent / budget) * 100 : 0;
  const barPct  = Math.min(pct, 100);
  const over    = spent > budget;

  document.getElementById('budget-summary').classList.remove('hidden');
  document.getElementById('budget-summary-month').textContent = monthLabel(ym);
  document.getElementById('b-budget').textContent    = formatRp(budget);
  document.getElementById('b-spent').textContent     = formatRp(spent);
  document.getElementById('b-remaining').textContent = formatRp(remaining);
  document.getElementById('b-pct').textContent       = pct.toFixed(1) + '%';

  const bar = document.getElementById('b-bar');
  bar.style.width = barPct + '%';
  bar.classList.toggle('over', over);

  document.getElementById('budget-warning').classList.toggle('hidden', !over);
  document.getElementById('budget-ok').classList.toggle('hidden', over);
}

/* ── Insights ───────────────────────────────────────────── */
function resetInsightsMonth() {
  insightsMonth = '';
  document.getElementById('insights-month').value = '';
  renderInsights();
}

function renderInsights() {
  const container = document.getElementById('insights-container');
  const emptyEl   = document.getElementById('insights-empty');

  const list = insightsMonth
    ? transactions.filter(t => getYearMonth(t.date) === insightsMonth)
    : transactions;

  if (list.length === 0) {
    container.innerHTML = '';
    emptyEl.classList.remove('hidden');
    return;
  }
  emptyEl.classList.add('hidden');

  const insights = generateInsights(list);
  container.innerHTML = insights.map(ins => `
    <div class="insight-card fade-up">
      <div class="insight-icon" style="background:${ins.iconBg}">
        <span>${ins.icon}</span>
      </div>
      <div>
        <p class="insight-title">${ins.title}</p>
        <p class="insight-text">${ins.text}</p>
      </div>
    </div>
  `).join('');
}

function generateInsights(list) {
  const insights = [];
  const total    = list.reduce((s, t) => s + t.amount, 0);
  const totals   = categoryTotals(list);
  const count    = list.length;

  // Sort by month (used only in "all" mode for trend insight)
  const byMonth = {};
  list.forEach(t => {
    const ym = getYearMonth(t.date);
    byMonth[ym] = (byMonth[ym] || 0) + t.amount;
  });
  const monthEntries = Object.entries(byMonth).sort((a,b) => a[0].localeCompare(b[0]));

  /* 1. Kategori dominan */
  const sorted = Object.entries(totals).sort((a,b) => b[1]-a[1]);
  if (sorted.length > 0) {
    const [topCat, topAmt] = sorted[0];
    const pct = ((topAmt / total) * 100).toFixed(1);
    insights.push({
      icon: '🏆', iconBg: '#fef9c3',
      title: 'Kategori Dominan',
      text: `Pengeluaran terbesar Anda ada di kategori <strong>${topCat}</strong> sebesar <strong>${formatRp(topAmt)}</strong> (${pct}% dari total). Pertimbangkan untuk mengatur batas pengeluaran di kategori ini.`
    });
  }

  /* 2. Distribusi kategori */
  if (sorted.length >= 2) {
    const top3 = sorted.slice(0, 3).map(([c, a]) => `${c} (${formatRp(a)})`).join(', ');
    insights.push({
      icon: '📊', iconBg: '#ede9fe',
      title: 'Distribusi Pengeluaran',
      text: `Total <strong>${count}</strong> transaksi dengan total <strong>${formatRp(total)}</strong>. Tiga kategori teratas: <strong>${top3}</strong>.`
    });
  }

  /* 3. Rata-rata harian / transaksi */
  const avg = count > 0 ? total / count : 0;
  insights.push({
    icon: '📈', iconBg: '#dcfce7',
    title: 'Rata-rata Pengeluaran',
    text: `Rata-rata pengeluaran per transaksi Anda adalah <strong>${formatRp(Math.round(avg))}</strong>. ${avg > 100000 ? 'Pertimbangkan untuk memilah pengeluaran besar agar lebih terkontrol.' : 'Pengeluaran per transaksi masih cukup terkendali.'}`
  });

  /* 4. Tren bulan — hanya tampil jika data mencakup lebih dari 1 bulan */
  if (!insightsMonth && monthEntries.length >= 2) {
    const last   = monthEntries[monthEntries.length - 1];
    const second = monthEntries[monthEntries.length - 2];

    // Check that the two months are consecutive calendar months
    const isConsecutive = (() => {
      const [ly, lm] = last[0].split('-').map(Number);
      const [sy, sm] = second[0].split('-').map(Number);
      return (ly * 12 + lm) - (sy * 12 + sm) === 1;
    })();

    if (!isConsecutive) {
      insights.push({
        icon: '📉', iconBg: '#f3f4f6',
        title: 'Tren Bulanan',
        text: `Tren pengeluaran belum bisa dianalisis karena data tidak mencakup dua bulan berturut-turut. Tambahkan transaksi pada bulan-bulan yang berurutan untuk melihat perbandingannya.`
      });
    } else {
      const diff    = last[1] - second[1];
      const diffPct = Math.abs((diff / second[1]) * 100).toFixed(1);
      if (diff > 0) {
        insights.push({
          icon: '⚠️', iconBg: '#fee2e2',
          title: 'Tren Meningkat',
          text: `Pengeluaran bulan <strong>${monthLabel(last[0])}</strong> naik <strong>${diffPct}%</strong> dibanding ${monthLabel(second[0])} (${formatRp(second[1])} → ${formatRp(last[1])}). Pantau pengeluaran Anda lebih ketat bulan ini.`
        });
      } else if (diff < 0) {
        insights.push({
          icon: '✅', iconBg: '#dcfce7',
          title: 'Tren Menurun',
          text: `Pengeluaran bulan <strong>${monthLabel(last[0])}</strong> turun <strong>${diffPct}%</strong> dibanding ${monthLabel(second[0])} (${formatRp(second[1])} → ${formatRp(last[1])}). Kerja bagus! Pertahankan kebiasaan hemat ini.`
        });
      } else {
        insights.push({
          icon: '➡️', iconBg: '#eff6ff',
          title: 'Tren Stabil',
          text: `Pengeluaran bulan <strong>${monthLabel(last[0])}</strong> sama dengan bulan ${monthLabel(second[0])}, yaitu <strong>${formatRp(last[1])}</strong>. Pola pengeluaran Anda konsisten.`
        });
      }
    }
  }

  /* 5. Rekomendasi hemat berdasarkan kategori */
  const recs = {
    'Makanan dan Minuman': 'Coba meal-prep di rumah beberapa hari dalam seminggu untuk mengurangi pengeluaran makan.',
    'Transportasi':        'Pertimbangkan menggunakan transportasi umum atau carpooling untuk memangkas biaya transportasi.',
    'Belanja':             'Buat daftar belanja sebelum pergi dan hindari belanja impulsif. Manfaatkan promo atau diskon.',
    'Hiburan':             'Batasi pengeluaran hiburan dengan menetapkan anggaran bulanan khusus untuk kategori ini.',
    'Tagihan':             'Periksa apakah ada langganan yang jarang digunakan. Batalkan layanan yang tidak diperlukan.',
  };
  const topForRec = sorted[0]?.[0];
  if (topForRec && recs[topForRec]) {
    insights.push({
      icon: '💡', iconBg: '#fef9c3',
      title: 'Rekomendasi Hemat',
      text: recs[topForRec]
    });
  }

  /* 6. Anggaran check */
  // Scope: bulan yang dipilih saja (jika filter aktif), atau semua bulan yang punya anggaran
  const monthsToCheck = insightsMonth
    ? (budgets[insightsMonth] ? [insightsMonth] : [])
    : Object.keys(budgets);

  const exceeded = monthsToCheck.filter(ym => {
    const spent = transactions.filter(t => getYearMonth(t.date) === ym).reduce((s,t) => s+t.amount, 0);
    return spent > budgets[ym];
  });
  if (exceeded.length > 0) {
    insights.push({
      icon: '🚨', iconBg: '#fee2e2',
      title: 'Anggaran Terlampaui',
      text: insightsMonth
        ? `Pengeluaran bulan <strong>${monthLabel(insightsMonth)}</strong> sebesar <strong>${formatRp(total)}</strong> melebihi anggaran <strong>${formatRp(budgets[insightsMonth])}</strong>. Tinjau ulang pengeluaran Anda.`
        : `Pengeluaran melebihi anggaran pada: <strong>${exceeded.map(monthLabel).join(', ')}</strong>. Tinjau ulang anggaran atau kurangi pengeluaran di bulan-bulan tersebut.`
    });
  } else if (monthsToCheck.length > 0) {
    insights.push({
      icon: '🎉', iconBg: '#dcfce7',
      title: 'Anggaran Terjaga',
      text: insightsMonth
        ? `Pengeluaran bulan <strong>${monthLabel(insightsMonth)}</strong> sebesar <strong>${formatRp(total)}</strong> masih dalam batas anggaran <strong>${formatRp(budgets[insightsMonth])}</strong>. Kerja bagus!`
        : `Selamat! Pengeluaran Anda masih dalam batas anggaran di semua bulan yang telah ditetapkan. Teruskan kebiasaan baik ini!`
    });
  }

  return insights;
}

/* ── Dashboard month filter ─────────────────────────────── */
document.getElementById('dashboard-month').addEventListener('change', function() {
  dashboardMonth = this.value;
  refreshDashboard();
});

/* ── Insights month filter ──────────────────────────────── */
document.getElementById('insights-month').addEventListener('change', function() {
  insightsMonth = this.value;
  renderInsights();
});

/* ── Init ───────────────────────────────────────────────── */
function init() {
  loadData();

  // Set default date in form to today
  const today = new Date().toISOString().slice(0, 10);
  document.getElementById('f-date').value = today;

  // Set default dashboard month to current
  const thisMonth = today.slice(0, 7);
  dashboardMonth = thisMonth;
  document.getElementById('dashboard-month').value = thisMonth;

  // Set default insights month to current
  insightsMonth = thisMonth;
  document.getElementById('insights-month').value = thisMonth;

  // Set default budget month to current
  document.getElementById('budget-month-input').value = thisMonth;
  if (budgets[thisMonth]) {
    document.getElementById('budget-amount-input').value = budgets[thisMonth];
  }

  showSection('dashboard');
}

init();
