// ==========================================================================
// STATE MANAGEMENT & CONFIG
// ==========================================================================
let sessionToken = sessionStorage.getItem('session_token') || null;
let currentUser = null;
let currentOTPPhone = '';

const API_BASE = '';

// ==========================================================================
// SOUND SYNTHESIZER (Web Audio API)
// ==========================================================================
class SoundEffects {
  constructor() {
    this.ctx = null;
  }

  init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
  }

  // Play a simulated mechanical stamp sound
  playStamp() {
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    
    // First element: low-mid thump
    const osc1 = this.ctx.createOscillator();
    const gain1 = this.ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(150, now);
    osc1.frequency.exponentialRampToValueAtTime(40, now + 0.15);
    gain1.gain.setValueAtTime(0.5, now);
    gain1.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
    
    // Second element: paper slap noise (white noise burst)
    const bufferSize = this.ctx.sampleRate * 0.05; // 50ms burst
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    
    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 1000;
    noiseFilter.Q.value = 3;
    
    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(0.3, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.01, now + 0.05);

    // Connections
    osc1.connect(gain1);
    gain1.connect(this.ctx.destination);

    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(this.ctx.destination);

    // Play
    osc1.start(now);
    osc1.stop(now + 0.16);
    noise.start(now);
    noise.stop(now + 0.06);
  }

  // Play a chime/fanfare for unlocking rewards
  playFanfare() {
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const notes = [261.63, 329.63, 392.00, 523.25]; // C4, E4, G4, C5

    notes.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      
      osc.type = 'triangle';
      osc.frequency.value = freq;
      
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.15, now + idx * 0.1);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.1 + 0.6);
      
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      
      osc.start(now + idx * 0.1);
      osc.stop(now + idx * 0.1 + 0.7);
    });
  }

  // Play SMS Chime
  playSMSChime() {
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(800, now);
    osc.frequency.setValueAtTime(1000, now + 0.08);

    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    osc.stop(now + 0.3);
  }
}

const sounds = new SoundEffects();

// ==========================================================================
// CONFETTI CELEBRATION SYSTEM
// ==========================================================================
class ConfettiEffect {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas.getContext('2d');
    this.particles = [];
    this.animationId = null;
    this.colors = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#3b82f6'];

    window.addEventListener('resize', () => this.resizeCanvas());
    this.resizeCanvas();
  }

  resizeCanvas() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  spawn() {
    this.resizeCanvas();
    this.particles = [];
    for (let i = 0; i < 150; i++) {
      this.particles.push({
        x: Math.random() * this.canvas.width,
        y: Math.random() * this.canvas.height - this.canvas.height,
        r: Math.random() * 6 + 4,
        d: Math.random() * this.canvas.height,
        color: this.colors[Math.floor(Math.random() * this.colors.length)],
        tilt: Math.random() * 10 - 5,
        tiltAngleIncremental: Math.random() * 0.07 + 0.02,
        tiltAngle: 0
      });
    }

    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
    }
    this.draw();
  }

  draw() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    let active = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.tiltAngle += p.tiltAngleIncremental;
      p.y += (Math.cos(p.d) + 3 + p.r / 2) / 2;
      p.x += Math.sin(p.tiltAngle);
      p.tilt = Math.sin(p.tiltAngle - i / 3) * 15;

      if (p.y <= this.canvas.height) {
        active = true;
      }

      this.ctx.beginPath();
      this.ctx.lineWidth = p.r;
      this.ctx.strokeStyle = p.color;
      this.ctx.moveTo(p.x + p.tilt + p.r / 2, p.y);
      this.ctx.lineTo(p.x + p.tilt, p.y + p.tilt + p.r / 2);
      this.ctx.stroke();
    }

    if (active) {
      this.animationId = requestAnimationFrame(() => this.draw());
    } else {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }
}

let confetti;
function startApp() {
  confetti = new ConfettiEffect('confetti-canvas');
  initApp();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', startApp);
} else {
  startApp();
}

// ==========================================================================
// CORE INITIALIZATION
// ==========================================================================
async function initApp() {
  setupOTPInputs();
  
  if (sessionToken) {
    // Attempt auto-login
    const success = await checkActiveSession();
    if (success) return;
  }
  
  showView('login');
}

// Check if currently saved session is active
async function checkActiveSession() {
  try {
    const res = await fetch(`${API_BASE}/api/auth/session`, {
      headers: { 'Authorization': `Bearer ${sessionToken}` }
    });
    
    if (res.ok) {
      const data = await res.json();
      currentUser = data.user;
      redirectToDashboard();
      return true;
    } else {
      sessionStorage.removeItem('session_token');
      sessionToken = null;
      currentUser = null;
      return false;
    }
  } catch (err) {
    console.error('Session validation error:', err);
    return false;
  }
}

// Switch UI Panels
function showView(viewName) {
  const targetView = document.getElementById(`view-${viewName}`);
  if (!targetView) {
    console.error(`View "view-${viewName}" not found!`);
    return;
  }

  // Deactivate all views
  document.querySelectorAll('.view-card').forEach(card => card.classList.remove('active'));
  
  // Activate target view
  targetView.classList.add('active');
  
  // Custom screen entrance animations logic or logs triggers
  if (viewName === 'customer') {
    loadCustomerDashboard();
  } else if (viewName === 'admin') {
    loadAdminDashboard();
  }
}

// Redirect client to appropriate dash
function redirectToDashboard() {
  if (currentUser.role === 'admin') {
    showView('admin');
  } else {
    showView('customer');
  }
}

// ==========================================================================
// LOGIN & OTP SIMULATION HANDLERS
// ==========================================================================

// Auto-tabbing for OTP inputs
function setupOTPInputs() {
  const digits = document.querySelectorAll('.otp-digit');
  digits.forEach((input, index) => {
    // Focus next on input
    input.addEventListener('input', (e) => {
      if (e.target.value.length === 1 && index < digits.length - 1) {
        digits[index + 1].focus();
      }
    });

    // Delete goes backward
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && e.target.value.length === 0 && index > 0) {
        digits[index - 1].focus();
      }
    });
  });
}

// Submit Name & Phone to trigger simulated SMS OTP
async function handleSendOTP(event) {
  event.preventDefault();
  
  const nameInput = document.getElementById('login-name');
  const phoneInput = document.getElementById('login-phone');
  const submitBtn = document.getElementById('btn-login-submit');
  const spinner = document.getElementById('login-spinner');

  const name = nameInput.value;
  const phone = phoneInput.value;

  if (!name || !phone) return;

  // Toggle Loading
  submitBtn.disabled = true;
  spinner.style.display = 'block';

  try {
    const response = await fetch(`${API_BASE}/api/auth/otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, phone })
    });

    const data = await response.json();

    if (response.ok) {
      currentOTPPhone = phone;
      
      // Slide Down simulated SMS Notification with generated OTP
      document.getElementById('sms-otp').innerText = data.otp;
      const portal = document.getElementById('sms-portal');
      portal.classList.add('show');
      sounds.playSMSChime();

      // Switch panels to OTP inputs
      document.getElementById('login-form-container').classList.add('hidden');
      const otpContainer = document.getElementById('otp-form-container');
      otpContainer.classList.remove('hidden');
      
      // Clear and focus first OTP digit
      const digits = document.querySelectorAll('.otp-digit');
      digits.forEach(d => d.value = '');
      digits[0].focus();
    } else {
      alert(data.error || 'Failed to send verification code');
    }
  } catch (err) {
    console.error('Error during OTP request:', err);
    alert('Server communication error. Make sure server is running.');
  } finally {
    submitBtn.disabled = false;
    spinner.style.display = 'none';
  }
}

// Verify entered OTP
async function handleVerifyOTP(event) {
  event.preventDefault();
  
  const submitBtn = document.getElementById('btn-otp-submit');
  const spinner = document.getElementById('otp-spinner');
  
  // Collect 6-digit OTP code
  const digits = document.querySelectorAll('.otp-digit');
  let otp = '';
  digits.forEach(d => otp += d.value);

  if (otp.length < 6) return;

  const name = document.getElementById('login-name').value;

  submitBtn.disabled = true;
  spinner.style.display = 'block';

  try {
    const response = await fetch(`${API_BASE}/api/auth/otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, phone: currentOTPPhone, otp })
    });

    const data = await response.json();

    if (response.ok) {
      // Hide simulated SMS
      document.getElementById('sms-portal').classList.remove('show');

      // Save token and user details
      sessionToken = data.token;
      sessionStorage.setItem('session_token', sessionToken);
      currentUser = data.user;

      // Navigate to Dashboard
      redirectToDashboard();
    } else {
      alert(data.error || 'Verification failed');
      digits.forEach(d => d.value = '');
      digits[0].focus();
    }
  } catch (err) {
    console.error('Error during verification:', err);
    alert('Server communication error.');
  } finally {
    submitBtn.disabled = false;
    spinner.style.display = 'none';
  }
}

// Go back to details input on login
function showLoginForm() {
  document.getElementById('sms-portal').classList.remove('show');
  document.getElementById('otp-form-container').classList.add('hidden');
  document.getElementById('login-form-container').classList.remove('hidden');
}

// Log out user
async function handleLogout() {
  try {
    await fetch(`${API_BASE}/api/auth/logout`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${sessionToken}` }
    });
  } catch (e) {
    console.error('Logout request failed', e);
  }

  sessionStorage.removeItem('session_token');
  sessionToken = null;
  currentUser = null;
  
  // Clear forms
  document.getElementById('login-name').value = '';
  document.getElementById('login-phone').value = '';
  document.getElementById('login-form-container').classList.remove('hidden');
  document.getElementById('otp-form-container').classList.add('hidden');
  
  showView('login');
}

// ==========================================================================
// CUSTOMER PANELS CLIENT LOGIC
// ==========================================================================

async function loadCustomerDashboard() {
  try {
    const res = await fetch(`${API_BASE}/api/customer/status`, {
      headers: { 'Authorization': `Bearer ${sessionToken}` }
    });

    if (!res.ok) {
      if (res.status === 401) return handleLogout();
      throw new Error('Failed to fetch user status');
    }

    const data = await res.json();
    
    // Bind profile details
    document.getElementById('customer-welcome-name').innerText = `Hello, ${data.name}`;
    document.getElementById('customer-welcome-phone').innerText = `Phone: ${data.phone}`;
    
    // Update Stamp Loyalty Card Slots
    renderLoyaltyCard(data.activeStamps);
    
    // Update Reward Active UI Banner
    const rewardBanner = document.getElementById('reward-banner');
    if (data.rewardUnlocked) {
      rewardBanner.classList.remove('hidden');
    } else {
      rewardBanner.classList.add('hidden');
    }

    // Bind History Logs List
    renderCustomerLogs(data.history);

  } catch (err) {
    console.error('Error loading customer dashboard:', err);
  }
}

// Renders the 7 stamps card
function renderLoyaltyCard(stampCount) {
  const stampGrid = document.getElementById('stamp-grid');
  stampGrid.innerHTML = '';

  const totalSlots = 7;
  
  for (let i = 1; i <= totalSlots; i++) {
    const slot = document.createElement('div');
    slot.className = 'stamp-slot';
    slot.setAttribute('data-number', i);

    if (i <= stampCount) {
      slot.classList.add('stamped');
      
      const icon = document.createElement('span');
      icon.className = 'material-symbols-rounded stamp-icon';
      icon.innerText = 'star';
      slot.appendChild(icon);
    }

    stampGrid.appendChild(slot);
  }

  // Update progress text & bar length
  document.getElementById('stamps-count').innerText = stampCount;
  const progressPercent = Math.min((stampCount / totalSlots) * 100, 100);
  document.getElementById('stamps-progress-bar').style.width = `${progressPercent}%`;
}

// Renders claimed tokens timeline list
function renderCustomerLogs(history) {
  const logsList = document.getElementById('customer-logs-list');
  logsList.innerHTML = '';

  if (history.length === 0) {
    logsList.innerHTML = `<li style="justify-content: center; color: var(--text-muted); font-size: 13px;">No stamps collected yet. Ask the owner for a ticket code!</li>`;
    return;
  }

  history.forEach(log => {
    const li = document.createElement('li');
    
    const formattedDate = new Date(log.claimed_at).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    });

    li.innerHTML = `
      <div class="log-status-dot ${log.reward_redeemed === 1 ? 'redeemed' : ''}"></div>
      <div class="log-details">
        <div class="log-title">Claimed Ticket Code: <strong>${log.code}</strong></div>
        <div class="log-time">${formattedDate}</div>
      </div>
      <span class="log-badge ${log.reward_redeemed === 1 ? 'redeemed' : 'active'}">
        ${log.reward_redeemed === 1 ? 'Redeemed' : 'Active Stamp'}
      </span>
    `;
    logsList.appendChild(li);
  });
}

// Claim code submission handler
async function handleClaimToken(event) {
  event.preventDefault();
  const codeInput = document.getElementById('claim-code');
  const code = codeInput.value;

  if (!code || code.length < 6) return;

  try {
    const res = await fetch(`${API_BASE}/api/customer/claim`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${sessionToken}`
      },
      body: JSON.stringify({ code })
    });

    const data = await res.json();

    if (res.ok) {
      codeInput.value = '';
      
      // Stamp audio and visual confetti
      sounds.playStamp();
      confetti.spawn();
      
      // If the claim unlocked the 7th stamp reward, play extra fanfare!
      if (data.rewardUnlocked) {
        setTimeout(() => {
          sounds.playFanfare();
        }, 300);
      }

      // Reload
      loadCustomerDashboard();
    } else {
      alert(data.error || 'Failed to claim code');
    }
  } catch (err) {
    console.error('Error claiming code:', err);
    alert('Server communication error.');
  }
}

// ==========================================================================
// ADMIN DASHBOARD CLIENT LOGIC
// ==========================================================================
let adminCustomers = []; // Stores customer array globally for searching

async function loadAdminDashboard() {
  try {
    // 1. Load Stats
    const statsRes = await fetch(`${API_BASE}/api/admin/stats`, {
      headers: { 'Authorization': `Bearer ${sessionToken}` }
    });
    
    if (statsRes.ok) {
      const stats = await statsRes.json();
      document.getElementById('stat-customers').innerText = stats.totalCustomers;
      document.getElementById('stat-tokens').innerText = stats.totalTokens;
      document.getElementById('stat-claimed').innerText = stats.totalClaimed;
      document.getElementById('stat-rewards').innerText = stats.totalRedeemedRewards;
    }

    // 2. Load Customers Directory
    const custRes = await fetch(`${API_BASE}/api/admin/customers`, {
      headers: { 'Authorization': `Bearer ${sessionToken}` }
    });
    
    if (custRes.ok) {
      adminCustomers = await custRes.json();
      renderCustomerTable(adminCustomers);
    }

    // 3. Load Token Log Table
    const tokenRes = await fetch(`${API_BASE}/api/admin/tokens`, {
      headers: { 'Authorization': `Bearer ${sessionToken}` }
    });
    
    if (tokenRes.ok) {
      const tokens = await tokenRes.json();
      renderTokenLogTable(tokens);
    }

  } catch (err) {
    console.error('Error loading admin dashboard:', err);
  }
}

// Render customers directory
function renderCustomerTable(customers) {
  const tbody = document.getElementById('admin-customer-table-body');
  tbody.innerHTML = '';

  if (customers.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--text-muted);">No customers registered yet.</td></tr>`;
    return;
  }

  customers.forEach(cust => {
    const tr = document.createElement('tr');
    
    // Visual indicators for stamps (0 to 7 circles)
    let dotsHtml = '';
    const activeStamps = cust.activeStamps;
    for (let i = 1; i <= 7; i++) {
      dotsHtml += `<div class="mini-stamp-dot ${i <= activeStamps ? 'active' : ''}"></div>`;
    }

    const formattedDate = cust.lastClaimAt 
      ? new Date(cust.lastClaimAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
      : 'Never';

    // Status Badge classes
    let statusClass = 'standard';
    let statusLabel = 'Standard Customer';
    if (cust.regularStatus === 'unlocked') {
      statusClass = 'unlocked';
      statusLabel = '7/7 UNLOCKED';
    } else if (cust.regularStatus === 'regular') {
      statusClass = 'regular';
      statusLabel = 'Regular Customer';
    }

    // Action button
    const actionButtonHtml = cust.activeStamps >= 7
      ? `<button class="btn-action-redeem" onclick="handleRedeemReward(${cust.id}, '${cust.name}')">
           <span class="material-symbols-rounded" style="font-size: 14px">check_circle</span>
           <span>Redeem</span>
         </button>`
      : `<span style="color: var(--text-muted); font-size: 12px; font-style: italic;">Need 7 stamps</span>`;

    tr.innerHTML = `
      <td>
        <div style="font-weight: 600; color: white;">${cust.name}</div>
        <div style="font-size: 12px; color: var(--text-secondary); margin-top: 2px;">${cust.phone}</div>
        <span class="cust-badge ${statusClass}">${statusLabel}</span>
      </td>
      <td>
        <div class="mini-stamps" title="${cust.activeStamps} stamps collected">${dotsHtml}</div>
        <div style="font-size: 11px; color: var(--text-muted); margin-top: 6px;">${cust.activeStamps} active stamps</div>
      </td>
      <td style="font-weight: 500;">${cust.totalClaims} claims</td>
      <td style="color: var(--text-secondary);">${formattedDate}</td>
      <td>${actionButtonHtml}</td>
    `;
    tbody.appendChild(tr);
  });
}

// Render generated tokens logs
function renderTokenLogTable(tokens) {
  const tbody = document.getElementById('admin-token-log-body');
  tbody.innerHTML = '';

  const maxToShow = 25; // limit rows
  const sliceTokens = tokens.slice(0, maxToShow);

  if (sliceTokens.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--text-muted);">No tokens generated yet.</td></tr>`;
    return;
  }

  sliceTokens.forEach(t => {
    const tr = document.createElement('tr');
    
    const createdDate = new Date(t.created_at).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    const claimedDate = t.claimed_at 
      ? new Date(t.claimed_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
      : '-';

    const statusPill = t.status === 'claimed'
      ? `<span class="status-pill claimed">Claimed</span>`
      : `<span class="status-pill active">Active</span>`;

    tr.innerHTML = `
      <td style="font-family: var(--font-display); font-weight: 700; color: var(--color-accent);">${t.code}</td>
      <td style="color: var(--text-secondary);">${createdDate}</td>
      <td>${statusPill}</td>
      <td style="font-weight: 500;">${t.customer_name || '-'}</td>
      <td style="color: var(--text-secondary);">${claimedDate}</td>
    `;
    
    tbody.appendChild(tr);
  });
}

// Handle ticket code generation
async function handleGenerateToken() {
  try {
    const res = await fetch(`${API_BASE}/api/admin/tokens/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${sessionToken}`
      }
    });

    const data = await res.json();

    if (res.ok) {
      document.getElementById('generated-token').innerText = data.code;
      document.getElementById('token-display-box').classList.remove('hidden');
      
      // Reset copy button status
      const copyIcon = document.getElementById('copy-icon');
      copyIcon.innerText = 'content_copy';

      // Reload admin views
      loadAdminDashboard();
    } else {
      alert(data.error || 'Failed to generate token');
    }
  } catch (err) {
    console.error('Error generating token:', err);
    alert('Server communication error.');
  }
}

// Copy token helper
function copyTokenToClipboard() {
  const code = document.getElementById('generated-token').innerText;
  if (!code || code === '------') return;

  navigator.clipboard.writeText(code).then(() => {
    const copyIcon = document.getElementById('copy-icon');
    copyIcon.innerText = 'check'; // Toggle to success checkmark
    setTimeout(() => {
      copyIcon.innerText = 'content_copy';
    }, 2000);
  }).catch(err => {
    console.error('Failed to copy to clipboard', err);
  });
}

// Search customer table filter
function filterCustomerTable() {
  const query = document.getElementById('admin-search-customers').value.toLowerCase().trim();
  
  if (!query) {
    renderCustomerTable(adminCustomers);
    return;
  }

  const filtered = adminCustomers.filter(cust => {
    return cust.name.toLowerCase().includes(query) || cust.phone.includes(query);
  });

  renderCustomerTable(filtered);
}

// Redeem loyalty reward action
async function handleRedeemReward(customerId, customerName) {
  const confirmRedeem = confirm(`Are you sure you want to redeem the 15% discount for ${customerName}? This will reset their stamp progress.`);
  if (!confirmRedeem) return;

  try {
    const res = await fetch(`${API_BASE}/api/admin/customers/${customerId}/redeem`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${sessionToken}`
      }
    });

    const data = await res.json();

    if (res.ok) {
      alert(`Reward successfully redeemed for ${customerName}! Stamps progress reset.`);
      loadAdminDashboard();
    } else {
      alert(data.error || 'Failed to redeem reward');
    }
  } catch (err) {
    console.error('Error redeeming customer reward:', err);
    alert('Server communication error.');
  }
}
