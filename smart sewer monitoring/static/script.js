let healthChart;
let gasChart;
let waterChart;
let loggedIn = false;
const UPDATE_INTERVAL = 5000;
const $ = id => document.getElementById(id);

function initCharts() {
  const clayFont = { family: "Segoe UI", size: 11 };
  const grid = { color: "rgba(0,0,0,0.05)" };

  healthChart = new Chart($("healthChart"), {
    type: "line",
    data: { labels: [], datasets: [{
      label: "Health", data: [], borderColor: "#5b7cff",
      backgroundColor: "rgba(91,124,255,0.15)", fill: true,
      tension: 0.4, pointRadius: 0, borderWidth: 3
    }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: { min: 0, max: 100, grid, ticks: { color: "#7c8aa0", font: clayFont } },
        x: { grid: { display: false }, ticks: { color: "#7c8aa0", font: clayFont } }
      }
    }
  });

  gasChart = new Chart($("gasChart"), {
    type: "bar",
    data: { labels: ["CH₄", "CO", "H₂S"], datasets: [{
      label: "ppm", data: [0, 0, 0],
      backgroundColor: ["rgba(91,124,255,0.7)", "rgba(255,179,92,0.8)", "rgba(255,107,129,0.8)"],
      borderRadius: 10, borderSkipped: false
    }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: { beginAtZero: true, grid, ticks: { color: "#7c8aa0", font: clayFont } },
        x: { grid: { display: false }, ticks: { color: "#7c8aa0", font: clayFont } }
      }
    }
  });

  waterChart = new Chart($("waterChart"), {
    type: "line",
    data: { labels: [], datasets: [{
      label: "Water %", data: [], borderColor: "#37c08f",
      backgroundColor: "rgba(55,192,143,0.15)", fill: true,
      tension: 0.4, pointRadius: 0, borderWidth: 3
    }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: { min: 0, max: 100, grid, ticks: { color: "#7c8aa0", font: clayFont } },
        x: { grid: { display: false }, ticks: { color: "#7c8aa0", font: clayFont } }
      }
    }
  });
}

function healthColor(score) {
  if (score >= 70) return "linear-gradient(90deg,#37c08f,#7adcb6)";
  if (score >= 40) return "linear-gradient(90deg,#ffb35c,#ffd79a)";
  return "linear-gradient(90deg,#ff6b81,#ff9aa9)";
}

function setSensorStatus(elId, value, warn, danger) {
  const el = $(elId);
  if (value === -1) {
    el.textContent = "Failure";
    el.className = "sensor-status status-danger";
  } else if (value >= danger) {
    el.textContent = "Danger";
    el.className = "sensor-status status-danger";
  } else if (value >= warn) {
    el.textContent = "Warning";
    el.className = "sensor-status status-warning";
  } else {
    el.textContent = "Safe";
    el.className = "sensor-status status-safe";
  }
}

function setSensorIcon(iconId, value) {
  const icon = $(iconId);
  icon.className = value === -1
    ? "fas fa-triangle-exclamation text-danger ms-1"
    : "fas fa-circle text-success ms-1";
}

async function fetchDashboard() {
  try {
    const res = await fetch("/api/dashboard");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    updateDashboard(data);
    $("liveStatus").innerHTML = '<i class="fas fa-circle me-1"></i> Live';
    $("liveStatus").className = "clay-pill clay-pill-live";
    $("liveStatus").style.color = "";
  } catch (err) {
    console.error(err);
    $("liveStatus").innerHTML = '<i class="fas fa-circle me-1"></i> Offline';
    $("liveStatus").style.color = "var(--danger)";
  }
}

function updateDashboard(data) {
  const latest = data.latest;
  if (!latest) return;

  $("healthScore").textContent = latest.health_score;
  $("healthBar").style.width = `${latest.health_score}%`;
  $("healthBar").style.background = healthColor(latest.health_score);

  let icon = "fa-circle-check";
  let color = "var(--success)";
  let text = "Safe";
  if (latest.health_score < 40) {
    icon = "fa-circle-xmark";
    color = "var(--danger)";
    text = "Danger";
  } else if (latest.health_score < 70) {
    icon = "fa-triangle-exclamation";
    color = "var(--warning)";
    text = "Warning";
  }
  $("statusIcon").className = `fas ${icon} clay-status-icon`;
  $("statusIcon").style.color = color;
  $("statusText").textContent = text;

  const sensors = [
    ["mq4", "mq4Value", "mq4Status", "mq4SensorIcon", 500, 2000],
    ["mq7", "mq7Value", "mq7Status", "mq7SensorIcon", 30, 100],
    ["mq135", "mq135Value", "mq135Status", "mq135SensorIcon", 5, 20]
  ];
  for (const [key, valueId, statusId, iconId, warn, danger] of sensors) {
    const value = latest[key];
    $(valueId).textContent = value === -1 ? "Error" : `${value.toFixed(1)} ppm`;
    setSensorStatus(statusId, value, warn, danger);
    setSensorIcon(iconId, value);
  }

  const water = latest.water_level;
  $("waterValue").textContent = water === -1 ? "Error" : `${water.toFixed(1)} %`;
  $("waterBar").style.width = water === -1 ? "0%" : `${water}%`;
  setSensorIcon("waterSensorIcon", water);
  $("alertCount").textContent = data.alerts.length;

  const history = data.history.slice().reverse();
  const labels = history.map(row =>
    new Date(row.created_at.replace(" ", "T") + "Z")
      .toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  );
  healthChart.data.labels = labels;
  healthChart.data.datasets[0].data = history.map(row => row.health_score);
  healthChart.update("none");

  waterChart.data.labels = labels;
  waterChart.data.datasets[0].data = history.map(
    row => row.water_level === -1 ? null : row.water_level
  );
  waterChart.update("none");

  if (history.length) {
    const last = history[history.length - 1];
    gasChart.data.datasets[0].data = [last.mq4, last.mq7, last.mq135]
      .map(value => value === -1 ? null : value);
    gasChart.update("none");
  }

  updateAlertsTable(data.alerts);
  $("lastUpdated").textContent = `Last updated: ${new Date().toLocaleTimeString()}`;
}

function updateAlertsTable(alerts) {
  const tbody = $("alertsTable");
  if (!alerts.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-3">No active alerts 🎉</td></tr>';
    return;
  }

  tbody.innerHTML = alerts.slice(0, 15).map(alert => {
    const severityClass = alert.severity === "danger" ? "status-danger" : "status-warning";
    const action = alert.acknowledged
      ? '<span class="text-muted small">Acknowledged</span>'
      : (loggedIn
        ? `<button class="clay-btn clay-btn-sm" onclick="acknowledge(${alert.id})">Acknowledge</button>`
        : '<span class="text-muted small">Login required</span>');
    return `<tr>
      <td class="small">${new Date(alert.created_at.replace(" ", "T") + "Z").toLocaleString()}</td>
      <td>${escapeHtml(alert.node_id)}</td>
      <td><span class="sensor-status">${escapeHtml(alert.type.replace(/_/g, " "))}</span></td>
      <td class="small">${escapeHtml(alert.message)}</td>
      <td><span class="sensor-status ${severityClass}">${escapeHtml(alert.severity)}</span></td>
      <td>${action}</td>
    </tr>`;
  }).join("");
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

async function fetchNodes() {
  try {
    const res = await fetch("/api/nodes");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const nodes = await res.json();
    const container = $("nodesContainer");
    if (!nodes.length) {
      container.innerHTML = '<div class="col-12 text-center text-muted py-3">No nodes reporting yet</div>';
      return;
    }
    container.innerHTML = nodes.map(node => {
      const offline = node.status !== "active";
      const badge = offline
        ? '<span class="sensor-status status-danger">offline</span>'
        : '<span class="sensor-status status-safe">active</span>';
      const lastSeen = node.last_seen
        ? new Date(node.last_seen.replace(" ", "T") + "Z").toLocaleString()
        : "Never";
      return `<div class="col-md-4 col-lg-3">
        <div class="node-card ${offline ? "offline" : ""}">
          <div class="d-flex justify-content-between align-items-start">
            <h6 class="fw-bold mb-1">${escapeHtml(node.node_id)}</h6>${badge}
          </div>
          <div class="small text-muted">${escapeHtml(node.location)}</div>
          <div class="small text-muted mt-2"><i class="fas fa-clock me-1"></i>${escapeHtml(lastSeen)}</div>
        </div>
      </div>`;
    }).join("");
  } catch (err) {
    console.error("Nodes fetch failed", err);
  }
}

async function acknowledge(id) {
  if (!loggedIn) {
    alert("Please log in first");
    return;
  }
  const res = await fetch(`/api/alerts/${id}/acknowledge`, { method: "POST" });
  if (res.ok) await fetchDashboard();
  else alert("Failed to acknowledge");
}

$("exportBtn").addEventListener("click", async () => {
  if (!loggedIn) {
    alert("Please log in to export");
    return;
  }
  const res = await fetch("/api/export");
  if (!res.ok) {
    alert("Export failed");
    return;
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "sewer_data.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
});

const loginModal = new bootstrap.Modal($("loginModal"));
$("loginBtn").addEventListener("click", () => loginModal.show());

$("loginForm").addEventListener("submit", async event => {
  event.preventDefault();
  const body = {
    username: $("username").value,
    password: $("password").value
  };
  try {
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      alert("Invalid credentials");
      return;
    }
    loggedIn = true;
    loginModal.hide();
    $("loginBtn").innerHTML = '<i class="fas fa-check me-1"></i> Logged in';
    $("loginBtn").disabled = true;
    await fetchDashboard();
  } catch (err) {
    console.error(err);
    alert("Login error");
  }
});

async function checkLogin() {
  try {
    const res = await fetch("/api/check-login");
    loggedIn = res.ok;
    if (loggedIn) {
      $("loginBtn").innerHTML = '<i class="fas fa-check me-1"></i> Logged in';
      $("loginBtn").disabled = true;
    }
  } catch (err) {
    console.error(err);
    loggedIn = false;
  }
}

(async () => {
  initCharts();
  await checkLogin();
  fetchDashboard();
  fetchNodes();
  setInterval(fetchDashboard, UPDATE_INTERVAL);
  setInterval(fetchNodes, UPDATE_INTERVAL * 3);
})();
