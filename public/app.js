// Aquarium IoT Dashboard - Application Script

document.addEventListener('DOMContentLoaded', () => {
  // Global States
  let pumpActive = false;
  let aeratorActive = false;
  let systemOnline = false;
  let autoMode = false;

  // Uptime millisecond trackers
  let sysUptimeMs = 0;
  let pumpUptimeMs = 0;
  let aeratorUptimeMs = 0;

  // DOM Elements
  const statusDot = document.getElementById('system-status-dot');
  const statusText = document.getElementById('system-status-text');

  const btnMode = document.getElementById('btn-mode');
  const btnPump = document.getElementById('btn-pump');
  const btnAerator = document.getElementById('btn-aerator');

  const cardUptimeSys = document.getElementById('card-uptime-sys');
  const cardUptimePump = document.getElementById('card-uptime-pump');
  const cardUptimeAerator = document.getElementById('card-uptime-aerator');

  const textSysUptime = document.getElementById('time-sys');
  const textPumpUptime = document.getElementById('time-pump');
  const textAeratorUptime = document.getElementById('time-aerator');

  // Chart Setup
  const ctx = document.getElementById('telemetryChart').getContext('2d');
  const maxChartPoints = 20;

  const telemetryChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [
        {
          label: 'Temperature (°C)',
          borderColor: '#ef4444',
          backgroundColor: 'rgba(239, 68, 68, 0.05)',
          borderWidth: 2,
          pointRadius: 2,
          data: [],
          yAxisID: 'y-temp',
          tension: 0.3,
        },
        {
          label: 'pH Level',
          borderColor: '#10b981',
          backgroundColor: 'rgba(16, 185, 129, 0.05)',
          borderWidth: 2,
          pointRadius: 2,
          data: [],
          yAxisID: 'y-ph',
          tension: 0.3,
        },
        {
          label: 'Water level (cm)',
          borderColor: '#38bdf8',
          backgroundColor: 'rgba(56, 189, 248, 0.05)',
          borderWidth: 2,
          pointRadius: 0,
          borderDash: [4, 4],
          data: [],
          yAxisID: 'y-temp',
          tension: 0.2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          grid: { color: 'rgba(255, 255, 255, 0.03)' },
          ticks: { color: '#94a3b8', font: { size: 10 } },
        },
        'y-temp': {
          type: 'linear',
          position: 'left',
          grid: { color: 'rgba(255, 255, 255, 0.05)' },
          ticks: { color: '#ef4444' },
          title: { display: true, text: 'Temp & Distance', color: '#ef4444' },
        },
        'y-ph': {
          type: 'linear',
          position: 'right',
          grid: { drawOnChartArea: false },
          ticks: { color: '#10b981' },
          title: { display: true, text: 'pH Scale', color: '#10b981' },
          min: 0,
          max: 14,
        },
      },
      plugins: {
        legend: {
          labels: { color: '#f8fafc', font: { family: 'Outfit', size: 11 } },
        },
      },
    },
  });

  // REST API: Load historical telemetry data
  async function fetchHistory() {
    try {
      const res = await fetch('/api/telemetry/history');
      if (res.ok) {
        const history = await res.json();
        // Load the last 20 records to populate the chart
        const initialData = history.slice(-maxChartPoints);
        initialData.forEach((item) => {
          const label = new Date(item.timestamp).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          });
          telemetryChart.data.labels.push(label);
          telemetryChart.data.datasets[0].data.push(item.temperature);
          telemetryChart.data.datasets[1].data.push(item.ph);
          telemetryChart.data.datasets[2].data.push(item.distance);
        });
        telemetryChart.update();
      }
    } catch (err) {
      console.error('Error fetching telemetry history:', err);
    }
  }

  // REST API: Load initial device states
  async function fetchInitialState() {
    try {
      const res = await fetch('/api/devices/state');
      if (res.ok) {
        const state = await res.json();
        updateDeviceState(state);
      }
    } catch (err) {
      console.error('Error fetching device states:', err);
    }
  }

  // Socket.io Connection
  const socket = io();

  socket.on('connect', () => {
    console.log('Connected to NestJS WebSocket Gateway!');
  });

  // Telemetry real-time updates
  socket.on('telemetry.update', (reading) => {
    console.log('Telemetry update:', reading);

    // Update individual values
    document.getElementById('val-temp').innerText = `${reading.temperature.toFixed(1)}°C`;
    document.getElementById('val-ph').innerText = `${reading.ph.toFixed(2)}`;
    document.getElementById('val-distance').innerText = `${reading.distance.toFixed(1)} cm`;
    document.getElementById('val-turbidity').innerText = `${reading.turbidity.toFixed(0)} NTU`;

    // Update progress bars
    // Temperature: map 0-40°C to 0-100%
    document.getElementById('fill-temp').style.width = `${Math.min(100, Math.max(0, (reading.temperature / 40) * 100))}%`;
    // pH: map 0-14 to 0-100%
    document.getElementById('fill-ph').style.width = `${(reading.ph / 14) * 100}%`;
    // Distance: map 0-30cm to 0-100%
    document.getElementById('fill-distance').style.width = `${Math.min(100, Math.max(0, (reading.distance / 30) * 100))}%`;
    // Turbidity: map 0-500 NTU to 0-100%
    document.getElementById('fill-turbidity').style.width = `${Math.min(100, Math.max(0, (reading.turbidity / 500) * 100))}%`;

    // Add reading to the chart
    const label = new Date(reading.timestamp).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    telemetryChart.data.labels.push(label);
    telemetryChart.data.datasets[0].data.push(reading.temperature);
    telemetryChart.data.datasets[1].data.push(reading.ph);
    telemetryChart.data.datasets[2].data.push(reading.distance);

    if (telemetryChart.data.labels.length > maxChartPoints) {
      telemetryChart.data.labels.shift();
      telemetryChart.data.datasets.forEach((dataset) => dataset.data.shift());
    }
    telemetryChart.update();
  });

  // Device state and uptime real-time updates
  socket.on('devices.state', (state) => {
    console.log('Devices state update:', state);
    updateDeviceState(state);
  });

  // Update UI based on Device State payload
  function updateDeviceState(state) {
    pumpActive = state.pump;
    aeratorActive = state.aerator;
    systemOnline = state.online;
    autoMode = state.mode === 'auto';

    // Update status dot and text
    if (systemOnline) {
      statusDot.className = 'status-dot online';
      statusText.innerText = 'SYSTEM ONLINE';
      cardUptimeSys.classList.add('active');
    } else {
      statusDot.className = 'status-dot offline';
      statusText.innerText = 'SYSTEM OFFLINE';
      cardUptimeSys.classList.remove('active');
    }

    // Set switches state
    btnMode.checked = autoMode;
    btnPump.checked = pumpActive;
    btnAerator.checked = aeratorActive;

    // In auto mode, manual control is disabled
    btnPump.disabled = autoMode;
    btnAerator.disabled = autoMode;

    // Add/remove active classes for device cards
    if (pumpActive) {
      cardUptimePump.classList.add('active');
    } else {
      cardUptimePump.classList.remove('active');
    }

    if (aeratorActive) {
      cardUptimeAerator.classList.add('active');
    } else {
      cardUptimeAerator.classList.remove('active');
    }

    // Sync uptimes
    sysUptimeMs = state.systemUptime;
    pumpUptimeMs = state.pumpUptime;
    aeratorUptimeMs = state.aeratorUptime;

    renderUptimeTexts();
  }

  // Format milliseconds to HH:MM:SS
  function formatTime(ms) {
    if (ms < 0) ms = 0;
    const totalSecs = Math.floor(ms / 1000);
    const secs = totalSecs % 60;
    const totalMins = Math.floor(totalSecs / 60);
    const mins = totalMins % 60;
    const hours = Math.floor(totalMins / 60);

    return [
      hours.toString().padStart(2, '0'),
      mins.toString().padStart(2, '0'),
      secs.toString().padStart(2, '0'),
    ].join(':');
  }

  function renderUptimeTexts() {
    textSysUptime.innerText = formatTime(sysUptimeMs);
    textPumpUptime.innerText = formatTime(pumpUptimeMs);
    textAeratorUptime.innerText = formatTime(aeratorUptimeMs);
  }

  // Client-side local ticker to increment timers every 1s for smoother UI
  setInterval(() => {
    let changed = false;

    if (systemOnline) {
      sysUptimeMs += 1000;
      changed = true;
    }
    if (pumpActive) {
      pumpUptimeMs += 1000;
      changed = true;
    }
    if (aeratorActive) {
      aeratorUptimeMs += 1000;
      changed = true;
    }

    if (changed) {
      renderUptimeTexts();
    }
  }, 1000);

  // Click Handlers for Controls
  btnMode.addEventListener('change', async () => {
    const desiredMode = btnMode.checked ? 'auto' : 'manual';
    try {
      const res = await fetch('/api/devices/mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: desiredMode }),
      });
      if (!res.ok) {
        btnMode.checked = !btnMode.checked; // revert
      }
    } catch (err) {
      console.error(err);
      btnMode.checked = !btnMode.checked; // revert
    }
  });

  btnPump.addEventListener('change', async () => {
    try {
      const res = await fetch('/api/devices/pump', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: btnPump.checked }),
      });
      if (!res.ok) {
        btnPump.checked = !btnPump.checked; // revert
      }
    } catch (err) {
      console.error(err);
      btnPump.checked = !btnPump.checked; // revert
    }
  });

  btnAerator.addEventListener('change', async () => {
    try {
      const res = await fetch('/api/devices/aerator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: !btnAerator.checked }),
      });
      if (!res.ok) {
        btnAerator.checked = !btnAerator.checked; // revert
      }
    } catch (err) {
      console.error(err);
      btnAerator.checked = !btnAerator.checked; // revert
    }
  });

  // Initial Data Loads
  fetchHistory();
  fetchInitialState();
});
