import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.url}`);
  next();
});
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Database setup
const db = new DatabaseSync('database.db');

// Initialize database schema
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT UNIQUE NOT NULL,
    role TEXT CHECK(role IN ('admin', 'customer')) NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS tokens (
    code TEXT PRIMARY KEY,
    created_by INTEGER NOT NULL,
    status TEXT CHECK(status IN ('active', 'claimed')) DEFAULT 'active',
    claimed_by INTEGER DEFAULT NULL,
    claimed_at DATETIME DEFAULT NULL,
    reward_redeemed INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (created_by) REFERENCES users(id),
    FOREIGN KEY (claimed_by) REFERENCES users(id)
  );
`);

// Seed Admin User
const insertUserStmt = db.prepare('INSERT OR IGNORE INTO users (name, phone, role) VALUES (?, ?, ?)');
insertUserStmt.run('yashodeep', '8605060204', 'admin');

// In-memory Session Store (token -> { id, name, phone, role })
const sessions = new Map();

// In-memory OTP Store (phone -> { otp, expiresAt, name })
const otpStore = new Map();

// Helpers
function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

function generateTokenCode() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

// Authentication Middleware
const authenticate = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: No token provided' });
  }
  const token = authHeader.split(' ')[1];
  const session = sessions.get(token);
  if (!session) {
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
  }
  req.user = session;
  next();
};

const requireRole = (role) => {
  return (req, res, next) => {
    if (req.user.role !== role) {
      return res.status(403).json({ error: `Forbidden: Requires ${role} role` });
    }
    next();
  };
};

// --- AUTH API ENDPOINTS ---

// Send OTP
app.post('/api/auth/otp/send', (req, res) => {
  const { name, phone } = req.body;

  if (!name || !phone) {
    return res.status(400).json({ error: 'Name and Phone Number are required' });
  }

  const cleanPhone = phone.trim();
  const cleanName = name.trim();

  // Admin validation
  if (cleanPhone === '8605060204' && cleanName.toLowerCase() !== 'yashodeep') {
    return res.status(400).json({ error: 'Invalid name for admin phone number' });
  }

  // Generate simulated OTP
  const otp = generateOTP();
  const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes validity

  otpStore.set(cleanPhone, { name: cleanName, otp, expiresAt });

  return res.json({
    success: true,
    otp, // Returning OTP in response for visual simulation in front-end
    message: 'OTP sent successfully (simulated)'
  });
});

// Verify OTP & Login
app.post('/api/auth/otp/verify', (req, res) => {
  const { name, phone, otp } = req.body;

  if (!name || !phone || !otp) {
    return res.status(400).json({ error: 'Name, Phone, and OTP are required' });
  }

  const cleanPhone = phone.trim();
  const cleanName = name.trim();
  const otpRecord = otpStore.get(cleanPhone);

  if (!otpRecord) {
    return res.status(400).json({ error: 'OTP request not found. Send OTP first' });
  }

  if (Date.now() > otpRecord.expiresAt) {
    otpStore.delete(cleanPhone);
    return res.status(400).json({ error: 'OTP has expired' });
  }

  if (otpRecord.otp !== otp.trim()) {
    return res.status(400).json({ error: 'Invalid OTP code' });
  }

  // OTP verified! Clear it.
  otpStore.delete(cleanPhone);

  // Determine user role
  const isAdmin = cleanPhone === '8605060204' && cleanName.toLowerCase() === 'yashodeep';
  const role = isAdmin ? 'admin' : 'customer';

  // Get or Create user in SQLite
  try {
    let user;
    const findUserQuery = db.prepare('SELECT * FROM users WHERE phone = ?');
    user = findUserQuery.get(cleanPhone);

    if (!user) {
      const insertQuery = db.prepare('INSERT INTO users (name, phone, role) VALUES (?, ?, ?)');
      const runResult = insertQuery.run(cleanName, cleanPhone, role);
      user = {
        id: runResult.lastInsertRowid,
        name: cleanName,
        phone: cleanPhone,
        role: role
      };
    } else {
      // Ensure name is up to date (for customers)
      if (user.name !== cleanName && !isAdmin) {
        const updateNameQuery = db.prepare('UPDATE users SET name = ? WHERE id = ?');
        updateNameQuery.run(cleanName, user.id);
        user.name = cleanName;
      }
    }

    // Create a new session token
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, user);

    return res.json({
      success: true,
      token,
      user
    });
  } catch (error) {
    console.error('Database Error during verification:', error);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Check Session / Verify Authentication State
app.get('/api/auth/session', authenticate, (req, res) => {
  res.json({ success: true, user: req.user });
});

// Logout
app.post('/api/auth/logout', (req, res) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    sessions.delete(token);
  }
  res.json({ success: true, message: 'Logged out successfully' });
});

// --- ADMIN API ENDPOINTS ---

// Get Admin Stats
app.get('/api/admin/stats', authenticate, requireRole('admin'), (req, res) => {
  try {
    // Total registered customers
    const custCountQuery = db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'customer'");
    const totalCustomers = custCountQuery.get().count;

    // Total generated tokens
    const tokenCountQuery = db.prepare('SELECT COUNT(*) as count FROM tokens');
    const totalTokens = tokenCountQuery.get().count;

    // Total claimed tokens
    const claimedCountQuery = db.prepare("SELECT COUNT(*) as count FROM tokens WHERE status = 'claimed'");
    const totalClaimed = claimedCountQuery.get().count;

    // Total active claims (unredeemed loyalty stamps)
    const activeStampsQuery = db.prepare("SELECT COUNT(*) as count FROM tokens WHERE status = 'claimed' AND reward_redeemed = 0");
    const activeStamps = activeStampsQuery.get().count;

    // Total redeemed rewards
    const redeemedQuery = db.prepare("SELECT COUNT(*) as count FROM tokens WHERE status = 'claimed' AND reward_redeemed = 1");
    // Since 7 stamps = 1 reward, the number of rewards redeemed is total redeemed stamps divided by 7
    const totalRedeemedRewards = Math.floor(redeemedQuery.get().count / 7);

    res.json({
      totalCustomers,
      totalTokens,
      totalClaimed,
      activeStamps,
      totalRedeemedRewards
    });
  } catch (error) {
    console.error('Database Error (Admin Stats):', error);
    res.status(500).json({ error: 'Failed to retrieve stats' });
  }
});

// Generate a new Loyalty Token
app.post('/api/admin/tokens/generate', authenticate, requireRole('admin'), (req, res) => {
  try {
    let code;
    let codeExists = true;
    const checkStmt = db.prepare('SELECT 1 FROM tokens WHERE code = ?');

    // Make sure we generate a unique code
    while (codeExists) {
      code = generateTokenCode();
      const exists = checkStmt.get(code);
      if (!exists) {
        codeExists = false;
      }
    }

    const insertStmt = db.prepare('INSERT INTO tokens (code, created_by) VALUES (?, ?)');
    insertStmt.run(code, req.user.id);

    res.json({ success: true, code });
  } catch (error) {
    console.error('Database Error (Generate Token):', error);
    res.status(500).json({ error: 'Failed to generate token' });
  }
});

// Get all generated tokens
app.get('/api/admin/tokens', authenticate, requireRole('admin'), (req, res) => {
  try {
    const tokensQuery = db.prepare(`
      SELECT t.code, t.status, t.claimed_at, t.created_at, u.name as customer_name, u.phone as customer_phone
      FROM tokens t
      LEFT JOIN users u ON t.claimed_by = u.id
      ORDER BY t.created_at DESC
    `);
    const list = tokensQuery.all();
    res.json(list);
  } catch (error) {
    console.error('Database Error (Get Tokens):', error);
    res.status(500).json({ error: 'Failed to fetch tokens' });
  }
});

// Get all customers and their status
app.get('/api/admin/customers', authenticate, requireRole('admin'), (req, res) => {
  try {
    // Select all customers
    const usersQuery = db.prepare("SELECT id, name, phone, created_at FROM users WHERE role = 'customer' ORDER BY name ASC");
    const customers = usersQuery.all();

    const stampsQuery = db.prepare(`
      SELECT 
        COUNT(CASE WHEN reward_redeemed = 0 THEN 1 END) as active_stamps,
        COUNT(CASE WHEN reward_redeemed = 1 THEN 1 END) as redeemed_stamps,
        COUNT(*) as total_claims,
        MAX(claimed_at) as last_claim_at
      FROM tokens 
      WHERE claimed_by = ? AND status = 'claimed'
    `);

    const result = customers.map(cust => {
      const stats = stampsQuery.get(cust.id);
      return {
        ...cust,
        activeStamps: stats.active_stamps || 0,
        totalClaims: stats.total_claims || 0,
        lastClaimAt: stats.last_claim_at || null,
        regularStatus: (stats.active_stamps >= 7) ? 'unlocked' : (stats.total_claims >= 7 ? 'regular' : 'standard')
      };
    });

    res.json(result);
  } catch (error) {
    console.error('Database Error (Get Customers):', error);
    res.status(500).json({ error: 'Failed to fetch customers' });
  }
});

// Get a single customer's detailed claim history
app.get('/api/admin/customers/:id/history', authenticate, requireRole('admin'), (req, res) => {
  const customerId = req.params.id;
  try {
    const historyQuery = db.prepare(`
      SELECT code, claimed_at, reward_redeemed 
      FROM tokens 
      WHERE claimed_by = ? AND status = 'claimed' 
      ORDER BY claimed_at DESC
    `);
    const history = historyQuery.all(customerId);
    res.json(history);
  } catch (error) {
    console.error('Database Error (Get Customer History):', error);
    res.status(500).json({ error: 'Failed to fetch history' });
  }
});

// Redeem Customer's Loyalty Reward (resets their current stamp progress)
app.post('/api/admin/customers/:id/redeem', authenticate, requireRole('admin'), (req, res) => {
  const customerId = req.params.id;
  try {
    // Check if the user has at least 7 active stamps
    const checkQuery = db.prepare("SELECT COUNT(*) as count FROM tokens WHERE claimed_by = ? AND status = 'claimed' AND reward_redeemed = 0");
    const activeStamps = checkQuery.get(customerId).count;

    if (activeStamps < 7) {
      return res.status(400).json({ error: 'Customer does not have enough stamps to redeem a reward (requires 7)' });
    }

    // Update the tokens, setting reward_redeemed = 1 for the oldest 7 unredeemed tokens claimed by this user
    // In SQLite, we can update using a subquery or a CTE
    const updateStmt = db.prepare(`
      UPDATE tokens 
      SET reward_redeemed = 1 
      WHERE code IN (
        SELECT code FROM tokens 
        WHERE claimed_by = ? AND status = 'claimed' AND reward_redeemed = 0 
        ORDER BY claimed_at ASC 
        LIMIT 7
      )
    `);
    updateStmt.run(customerId);

    res.json({ success: true, message: 'Reward redeemed successfully!' });
  } catch (error) {
    console.error('Database Error (Redeem Customer):', error);
    res.status(500).json({ error: 'Failed to redeem reward' });
  }
});

// --- CUSTOMER API ENDPOINTS ---

// Get customer status, active stamps, claim history, and reward status
app.get('/api/customer/status', authenticate, (req, res) => {
  try {
    const userId = req.user.id;

    // Get active stamps (reward_redeemed = 0)
    const activeQuery = db.prepare("SELECT COUNT(*) as count FROM tokens WHERE claimed_by = ? AND status = 'claimed' AND reward_redeemed = 0");
    const activeStamps = activeQuery.get(userId).count;

    // Get claim history
    const historyQuery = db.prepare(`
      SELECT code, claimed_at, reward_redeemed 
      FROM tokens 
      WHERE claimed_by = ? AND status = 'claimed' 
      ORDER BY claimed_at DESC
    `);
    const history = historyQuery.all(userId);

    res.json({
      name: req.user.name,
      phone: req.user.phone,
      activeStamps,
      totalClaims: history.length,
      history,
      rewardUnlocked: activeStamps >= 7
    });
  } catch (error) {
    console.error('Database Error (Customer Status):', error);
    res.status(500).json({ error: 'Failed to retrieve loyalty status' });
  }
});

// Claim a token
app.post('/api/customer/claim', authenticate, (req, res) => {
  const { code } = req.body;

  if (!code) {
    return res.status(400).json({ error: 'Token code is required' });
  }

  const cleanCode = code.trim().toUpperCase();

  try {
    // Find the token
    const tokenQuery = db.prepare('SELECT * FROM tokens WHERE code = ?');
    const token = tokenQuery.get(cleanCode);

    if (!token) {
      return res.status(404).json({ error: 'Invalid token code. Please check and try again.' });
    }

    if (token.status === 'claimed') {
      return res.status(400).json({ error: 'This token has already been claimed.' });
    }

    // Claim the token
    const claimStmt = db.prepare(`
      UPDATE tokens 
      SET status = 'claimed', claimed_by = ?, claimed_at = CURRENT_TIMESTAMP 
      WHERE code = ?
    `);
    claimStmt.run(req.user.id, cleanCode);

    // Get new count of active stamps
    const activeQuery = db.prepare("SELECT COUNT(*) as count FROM tokens WHERE claimed_by = ? AND status = 'claimed' AND reward_redeemed = 0");
    const newActiveStamps = activeQuery.get(req.user.id).count;

    res.json({
      success: true,
      message: 'Token claimed successfully! Stamp added to your card.',
      activeStamps: newActiveStamps,
      rewardUnlocked: newActiveStamps >= 7
    });
  } catch (error) {
    console.error('Database Error (Claim Token):', error);
    res.status(500).json({ error: 'Failed to claim token' });
  }
});

// Fallback to serve index.html for UI client-side routing if any
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start Server
app.listen(PORT, () => {
  console.log(`Stationery Shop Loyalty Server is running on http://localhost:${PORT}`);
});
