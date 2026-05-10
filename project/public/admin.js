/**
 * public/admin.js — Admin console with bin levels, charts, alerts, activity.
 */
import { auth, apiFetch } from './firebase.js';
import { onAuthStateChanged, signOut }
  from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';

const $ = (id) => document.getElementById(id);
const toast = (msg, type = 'info') => {
  const el = $('toast');
  el.textContent = msg;
  el.className = `toast show ${type}`;
  setTimeout(() => (el.className = 'toast'), 2800);
};

/* Theme */
const themeToggle = $('themeToggle');
const applyTheme = (t) => {
  document.documentElement.setAttribute('data-theme', t);
  themeToggle.textContent = t === 'dark' ? '☀️' : '🌙';
};
applyTheme(localStorage.getItem('theme') || 'light');
themeToggle.addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  localStorage.setItem('theme', next);
  applyTheme(next);
  if (trendChart) renderTrend(lastInsights?.timeseries);
});

const fmtDate = (ts) => ts ? new Date(ts).toLocaleString() : '—';
const fmtAgo = (ts) => {
  if (!ts) return '—';
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return s + 's ago';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  return Math.floor(s / 86400) + 'd ago';
};
const shortId = (s) => s ? (s.slice(0, 6) + '…') : '—';
const statusBadge = (s) => {
  if (s === 'verified' || s === 'fulfilled' || s === 'issued') return `<span class="badge ok">${s}</span>`;
  if (s === 'pending') return `<span class="badge warn">${s}</span>`;
  if (s === 'expired' || s === 'cancelled') return `<span class="badge muted">${s}</span>`;
  return `<span class="badge muted">${s || '—'}</span>`;
};

/* Tabs */
document.querySelectorAll('.atab').forEach((b) => {
  b.addEventListener('click', () => {
    document.querySelectorAll('.atab').forEach((x) => x.classList.remove('active'));
    document.querySelectorAll('.apanel').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    $(b.dataset.tab).classList.add('active');
  });
});

$('logoutBtn').addEventListener('click', async () => {
  await signOut(auth);
  window.location.href = '/index.html';
});
$('refreshBtn').addEventListener('click', () => {
  toast('Refreshing…');
  loadAll().then(() => toast('Updated', 'success')).catch((e) => toast(e.message, 'error'));
});

/* ---------- Animated counter ---------- */
function animateCounter(el, to) {
  const from = Number(el.textContent.replace(/\D/g, '')) || 0;
  const dur = 600, start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / dur);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = Math.round(from + (to - from) * eased);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---------- Renderers ---------- */
function renderAlerts(alerts) {
  if (!alerts.length) { $('alertsBox').innerHTML = ''; return; }
  $('alertsBox').innerHTML = alerts.map((a) => `
    <div class="alert ${a.severity}">
      <span class="alert-icon">${a.icon}</span>
      <span>${a.msg}</span>
    </div>`).join('');
}

function renderBins(bins, capacity) {
  $('binCapHint').textContent = `Capacity: ${capacity} batteries each`;
  const grid = $('binsGrid');
  if (!bins.length) {
    grid.innerHTML = '<p class="muted center" style="grid-column:1/-1;">No bins yet. Submit a deposit to register one.</p>';
    return;
  }
  grid.innerHTML = bins.map((b) => {
    const fill = b.fillPercent;
    const stColor =
      b.status === 'full' ? 'danger' :
      b.status === 'high' ? 'warn' :
      b.status === 'idle' || b.status === 'never-seen' ? 'muted' : 'ok';
    const stLabel = {
      full: 'FULL', high: 'HIGH', idle: 'IDLE',
      'never-seen': 'NEVER SEEN', ok: 'OK'
    }[b.status] || 'OK';
    return `
      <div class="bin-card">
        <div class="bin-head">
          <strong>${b.binId}</strong>
          <span class="badge ${stColor}">${stLabel}</span>
        </div>
        <div class="bin-visual">
          <div class="battery-shell">
            <div class="battery-tip"></div>
            <div class="battery-fill" style="height:${fill}%;">
              <div class="wave"></div>
              <div class="wave wave2"></div>
            </div>
            <div class="battery-percent">${fill}%</div>
          </div>
        </div>
        <div class="bin-meta">
          <div><span class="muted small">Since pickup</span><b>${b.batteriesSinceReset}/${capacity}</b></div>
          <div><span class="muted small">Total ever</span><b>${b.totalBatteries}</b></div>
          <div><span class="muted small">Deposits</span><b>${b.deposits}</b></div>
          <div><span class="muted small">Last sensor</span><b>${fmtAgo(b.lastSensorAt)}</b></div>
        </div>
        <button class="btn btn-ghost btn-sm btn-block" data-empty="${b.binId}">
          🚮 Mark as emptied
        </button>
      </div>`;
  }).join('');

  grid.querySelectorAll('[data-empty]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm(`Reset level for ${btn.dataset.empty}?`)) return;
      try {
        await apiFetch(`/api/admin/bins/${btn.dataset.empty}/empty`, {
          method: 'POST', body: JSON.stringify({})
        });
        toast(`${btn.dataset.empty} reset`, 'success');
        loadInsights();
      } catch (e) { toast(e.message, 'error'); }
    });
  });
}

let trendChart = null;
function renderTrend(days) {
  if (!days) return;
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const grid = isDark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.06)';
  const text = isDark ? '#aac0b6' : '#566';
  const cfg = {
    type: 'line',
    data: {
      labels: days.map((d) => d.label),
      datasets: [
        { label: 'Batteries', data: days.map((d) => d.batteries), borderColor: '#16a34a', backgroundColor: 'rgba(22,163,74,.15)', tension: .4, fill: true, borderWidth: 2 },
        { label: 'Points',    data: days.map((d) => d.points),    borderColor: '#0ea5e9', backgroundColor: 'rgba(14,165,233,.10)', tension: .4, fill: true, borderWidth: 2 },
        { label: 'Deposits',  data: days.map((d) => d.deposits),  borderColor: '#f59e0b', backgroundColor: 'rgba(245,158,11,.10)', tension: .4, fill: false, borderWidth: 2, borderDash: [4,3] }
      ]
    },
    options: {
      responsive: true,
      plugins: { legend: { labels: { color: text } } },
      scales: {
        x: { grid: { color: grid }, ticks: { color: text } },
        y: { grid: { color: grid }, ticks: { color: text }, beginAtZero: true }
      }
    }
  };
  if (trendChart) { trendChart.destroy(); }
  trendChart = new Chart($('trendChart'), cfg);
}

function renderLeaderboard(list) {
  if (!list.length) { $('leaderboard').innerHTML = '<li class="muted">No users yet</li>'; return; }
  const medals = ['🥇', '🥈', '🥉'];
  $('leaderboard').innerHTML = list.map((u, i) => `
    <li>
      <span class="lb-rank">${medals[i] || (i + 1)}</span>
      <span class="lb-name">${u.name}</span>
      <span class="lb-points">${u.points} pts</span>
    </li>`).join('');
}

function renderActivity(items) {
  $('activityFeed').innerHTML = items.length ? items.map((a) => `
    <li class="activity-item">
      <span class="act-icon">${a.icon}</span>
      <span class="act-msg">${a.msg}</span>
      <span class="act-time muted small">${fmtAgo(a.ts)}</span>
    </li>`).join('') : '<li class="muted">No activity yet</li>';
}

/* ---------- Stats counters ---------- */
function setStat(id, v) { animateCounter($(id), v); }

async function loadStats() {
  const { stats } = await apiFetch('/api/admin/stats');
  setStat('sUsers', stats.users);
  setStat('sBatteries', stats.batteriesCollected);
  setStat('sPointsIssued', stats.pointsIssued);
  setStat('sPointsSpent', stats.pointsSpent);
  setStat('sVerified', stats.depositsVerified);
  setStat('sPending', stats.depositsPending);
  setStat('sRedemptions', stats.redemptions);
  setStat('sSensor', stats.sensorEvents);
}

let lastInsights = null;
async function loadInsights() {
  const data = await apiFetch('/api/admin/insights');
  lastInsights = data;
  renderAlerts(data.alerts || []);
  renderBins(data.bins || [], data.capacity);
  renderTrend(data.timeseries);
  renderLeaderboard(data.leaderboard || []);
  renderActivity(data.activity || []);
  setStat('sBins', (data.bins || []).length);
}

/* ---------- Tables ---------- */
async function loadUsers() {
  const { users } = await apiFetch('/api/admin/users');
  $('usersBody').innerHTML = users.length ? users.map((u) => `
    <tr>
      <td>${u.name || '—'}</td>
      <td>${u.email || u.phone || '—'}</td>
      <td><b>${u.totalPoints}</b></td>
      <td class="code-cell">${shortId(u.uid)}</td>
      <td>${fmtDate(u.createdAt)}</td>
    </tr>`).join('') : '<tr><td colspan="5" class="muted center">No users</td></tr>';
}
async function loadDeposits() {
  const { deposits } = await apiFetch('/api/admin/deposits');
  $('depositsBody').innerHTML = deposits.length ? deposits.map((d) => `
    <tr>
      <td>${fmtDate(d.timestamp)}</td>
      <td class="code-cell">${shortId(d.userId)}</td>
      <td>${d.binId || '—'}</td>
      <td>${d.batteryCount}</td>
      <td>${d.detectedCount ?? '—'}</td>
      <td>${d.pointsEarned || 0}</td>
      <td class="code-cell">${d.generatedCode}</td>
      <td>${statusBadge(d.status)}</td>
    </tr>`).join('') : '<tr><td colspan="8" class="muted center">No deposits</td></tr>';
}
async function loadRedemptions() {
  const { redemptions } = await apiFetch('/api/admin/redemptions');
  $('redemptionsBody').innerHTML = redemptions.length ? redemptions.map((r) => `
    <tr>
      <td>${fmtDate(r.createdAt)}</td>
      <td class="code-cell">${shortId(r.userId)}</td>
      <td>${r.rewardName}</td>
      <td>${r.cost}</td>
      <td class="code-cell">${r.redeemCode}</td>
      <td>${statusBadge(r.status)}</td>
      <td>${r.status === 'issued' ? `<button class="btn btn-primary btn-sm" data-fulfill="${r.id}">Mark Fulfilled</button>` : ''}</td>
    </tr>`).join('') : '<tr><td colspan="7" class="muted center">No redemptions</td></tr>';

  document.querySelectorAll('[data-fulfill]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await apiFetch(`/api/admin/redemptions/${btn.dataset.fulfill}/fulfill`, {
          method: 'POST', body: JSON.stringify({ status: 'fulfilled' })
        });
        toast('Marked fulfilled', 'success');
        loadRedemptions();
      } catch (e) { toast(e.message, 'error'); }
    });
  });
}
async function loadSensors() {
  const { events } = await apiFetch('/api/admin/sensor-events');
  $('sensorsBody').innerHTML = events.length ? events.map((e) => `
    <tr>
      <td>${fmtDate(e.receivedAt)}</td>
      <td>${e.binId || '—'}</td>
      <td class="code-cell">${e.code || '—'}</td>
      <td>${e.detectedCount ?? '—'}</td>
      <td>${e.deviceId || '—'}</td>
    </tr>`).join('') : '<tr><td colspan="5" class="muted center">No sensor events yet</td></tr>';
}

async function loadAll() {
  await Promise.all([loadStats(), loadInsights(), loadUsers(), loadDeposits(), loadRedemptions(), loadSensors()]);
}

/* ---------- Auth gate ---------- */
onAuthStateChanged(auth, async (user) => {
  if (!user) { window.location.href = '/index.html'; return; }
  try {
    await apiFetch('/api/admin/check');
    $('gate').classList.add('hidden');
    $('panel').classList.remove('hidden');
    await loadAll();
    setInterval(loadStats,    10000);
    setInterval(loadInsights, 5000);
  } catch (e) {
    $('gateMsg').innerHTML = `
      <b>Access denied.</b><br/>
      Your UID:<br/>
      <code style="display:inline-block;margin:8px 0;padding:8px 12px;background:var(--surface-2);border-radius:8px;user-select:all;">${user.uid}</code><br/>
      <button id="copyUid" class="btn btn-primary btn-sm" style="margin-top:6px;">📋 Copy UID</button>
      <button id="retryAdmin" class="btn btn-ghost btn-sm" style="margin-top:6px;">↻ Retry</button>
      <p class="muted small" style="margin-top:14px;">
        Sign in via the login page with the Admin tab + invite code, or add this UID
        to the <code>admins</code> Firestore collection.
      </p>`;
    document.getElementById('copyUid').onclick = async () => {
      await navigator.clipboard.writeText(user.uid);
      toast('UID copied', 'success');
    };
    document.getElementById('retryAdmin').onclick = () => location.reload();
  }
});
