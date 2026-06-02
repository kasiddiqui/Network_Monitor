const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const db = require('./db');

const app = express();
const port = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'supersecretkey123';
const PROMETHEUS_URL = process.env.PROMETHEUS_URL || 'http://prometheus:9090';

app.use(cors());
app.use(express.json());

// ==========================================
// 1. IN-MEMORY FALLBACK DB (for testing/dev)
// ==========================================
const usersMemoryDb = [];
const assetsMemoryDb = [
  { id: 1, name: 'core-router-01', ip_address: '10.0.0.1', device_type: 'Router', status: 'Active', location: 'HQ-DataCenter-RackA', serial_number: 'SN-RT-90184', mac_address: '00:1A:2B:3C:4D:5E' },
  { id: 2, name: 'edge-switch-02', ip_address: '10.0.0.10', device_type: 'Switch', status: 'Active', location: 'HQ-DataCenter-RackB', serial_number: 'SN-SW-48201', mac_address: '00:1A:2B:3C:4D:5F' },
  { id: 3, name: 'db-server-primary', ip_address: '10.0.1.25', device_type: 'Server', status: 'Active', location: 'HQ-DataCenter-RackC', serial_number: 'SN-SRV-77112', mac_address: '00:1A:2B:3C:4D:60' },
  { id: 4, name: 'app-server-apex', ip_address: '10.0.2.50', device_type: 'Server', status: 'Active', location: 'HQ-DataCenter-RackC', serial_number: 'SN-SRV-98224', mac_address: '00:1A:2B:3C:4D:61' },
  { id: 5, name: 'backup-vault-01', ip_address: '10.0.4.100', device_type: 'Storage', status: 'Maintenance', location: 'Remote-DR-Site', serial_number: 'SN-ST-33829', mac_address: '00:1A:2B:3C:4D:62' }
];
const alertsMemoryDb = [
  { id: 1, asset_name: 'db-server-primary', metric_name: 'cpu_usage', severity: 'Warning', message: 'CPU usage exceeded threshold (87%)', triggered_at: new Date(Date.now() - 30 * 60 * 1000).toISOString() },
  { id: 2, asset_name: 'backup-vault-01', metric_name: 'ping_latency', severity: 'Info', message: 'Device scheduled maintenance mode initiated', triggered_at: new Date(Date.now() - 120 * 60 * 1000).toISOString() }
];

// Seed fallback admin
usersMemoryDb.push({
  id: 1,
  username: 'admin',
  password_hash: bcrypt.hashSync('adminpassword123', 10),
  role: 'Administrator',
  email: 'admin@networkmonitor.local'
});

// ==========================================
// 2. AUTHENTICATION MIDDLEWARE
// ==========================================
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Unauthorized', message: 'JWT access token is required' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Forbidden', message: 'Access token is invalid or expired' });
    }
    req.user = user;
    next();
  });
}

// ==========================================
// 3. USER MANAGEMENT & AUTHENTICATION
// ==========================================

// Register Route
app.post('/api/auth/register', async (req, res) => {
  const { username, password, email, role } = req.body;
  if (!username || !password || !email) {
    return res.status(400).json({ error: 'Bad Request', message: 'Missing required registration parameters' });
  }

  try {
    const passwordHash = await bcrypt.hash(password, 10);
    const userRole = role || 'Viewer';

    if (db.isConnected()) {
      const checkUser = await db.query('SELECT id FROM users WHERE username = $1', [username]);
      if (checkUser.rowCount > 0) {
        return res.status(409).json({ error: 'Conflict', message: 'Username is already taken' });
      }

      const insertQuery = `
        INSERT INTO users (username, password_hash, email, role)
        VALUES ($1, $2, $3, $4)
        RETURNING id, username, email, role, created_at
      `;
      const result = await db.query(insertQuery, [username, passwordHash, email, userRole]);
      res.status(201).json(result.rows[0]);
    } else {
      if (usersMemoryDb.find(u => u.username === username)) {
        return res.status(409).json({ error: 'Conflict', message: 'Username is already taken' });
      }

      const newUser = {
        id: usersMemoryDb.length + 1,
        username,
        password_hash: passwordHash,
        email,
        role: userRole,
        created_at: new Date().toISOString()
      };
      usersMemoryDb.push(newUser);
      res.status(201).json({ id: newUser.id, username: newUser.username, email: newUser.email, role: newUser.role, created_at: newUser.created_at });
    }
  } catch (err) {
    console.error('Error during registration:', err);
    res.status(500).json({ error: 'Internal Server Error', message: err.message });
  }
});

// Login Route (Issues JWT)
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Bad Request', message: 'Username and password required' });
  }

  try {
    let user;
    if (db.isConnected()) {
      const result = await db.query('SELECT * FROM users WHERE username = $1', [username]);
      if (result.rowCount > 0) {
        user = result.rows[0];
      }
    } else {
      user = usersMemoryDb.find(u => u.username === username);
    }

    if (!user) {
      return res.status(401).json({ error: 'Unauthorized', message: 'Invalid credentials' });
    }

    const validPassword = await bcrypt.compare(password, user.password_hash);
    if (!validPassword) {
      return res.status(401).json({ error: 'Unauthorized', message: 'Invalid credentials' });
    }

    // Issue Token (expires in 1 hour)
    const token = jwt.sign(
      { username: user.username, role: user.role },
      JWT_SECRET,
      { expiresIn: '1h' }
    );

    res.json({
      token,
      username: user.username,
      role: user.role,
      expires_in: '3600 seconds'
    });
  } catch (err) {
    console.error('Error during login:', err);
    res.status(500).json({ error: 'Internal Server Error', message: err.message });
  }
});

// ==========================================
// 4. ASSETS ENDPOINTS (JWT Protected)
// ==========================================

// Get Assets
app.get('/api/assets', authenticateToken, async (req, res) => {
  try {
    if (db.isConnected()) {
      const result = await db.query('SELECT * FROM assets ORDER BY id ASC');
      res.json(result.rows);
    } else {
      res.json(assetsMemoryDb);
    }
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error', message: err.message });
  }
});

// Create Asset
app.post('/api/assets', authenticateToken, async (req, res) => {
  const { name, ip_address, device_type, status, location, serial_number, mac_address } = req.body;
  if (!name || !ip_address || !device_type || !location) {
    return res.status(400).json({ error: 'Bad Request', message: 'Missing required hardware configuration fields' });
  }

  try {
    if (db.isConnected()) {
      const insertQuery = `
        INSERT INTO assets (name, ip_address, device_type, status, location, serial_number, mac_address)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING *
      `;
      const result = await db.query(insertQuery, [
        name, ip_address, device_type, status || 'Active', location, serial_number || null, mac_address || null
      ]);
      res.status(201).json(result.rows[0]);
    } else {
      const newAsset = {
        id: assetsMemoryDb.length + 1,
        name, ip_address, device_type, status: status || 'Active', location, serial_number: serial_number || null, mac_address: mac_address || null
      };
      assetsMemoryDb.push(newAsset);
      res.status(201).json(newAsset);
    }
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error', message: err.message });
  }
});

// ==========================================
// 5. ALERTS ENDPOINTS (JWT Protected)
// ==========================================

// Get Active Alerts
app.get('/api/alerts/active', authenticateToken, async (req, res) => {
  try {
    if (db.isConnected()) {
      const activeAlertsQuery = `
        SELECT al.id, ast.name as asset_name, al.metric_name, al.severity, al.message, al.triggered_at
        FROM asset_alerts al
        JOIN assets ast ON al.asset_id = ast.id
        WHERE al.resolved_at IS NULL
        ORDER BY al.triggered_at DESC
      `;
      const result = await db.query(activeAlertsQuery);
      res.json(result.rows);
    } else {
      res.json(alertsMemoryDb);
    }
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error', message: err.message });
  }
});

// ==========================================
// 6. PROMETHEUS TSDB PROXY & SHAPER (JWT Protected)
// ==========================================

// Duration Parser Helper (converts duration string e.g. "5m", "1h" to seconds)
function parseDuration(durationStr) {
  const match = durationStr.match(/^(\d+)([smhd])$/);
  if (!match) return 300; // default 5 minutes
  
  const val = parseInt(match[1]);
  const unit = match[2];
  
  switch (unit) {
    case 's': return val;
    case 'm': return val * 60;
    case 'h': return val * 3600;
    case 'd': return val * 86400;
    default: return 300;
  }
}

// Shapes standard Prometheus query_range output into flat time-series records
function shapePrometheusOutput(promData, metric, start, end) {
  const packet = {
    metric: metric,
    query_range: {
      start: new Date(start * 1000).toISOString(),
      end: new Date(end * 1000).toISOString()
    },
    series: []
  };

  if (promData && promData.data && promData.data.result) {
    promData.data.result.forEach(resultSeries => {
      const tags = { ...resultSeries.metric };
      delete tags.__name__; // remove internal name tag

      const datapoints = resultSeries.values.map(point => ({
        time: new Date(parseFloat(point[0]) * 1000).toISOString(),
        value: parseFloat(point[1])
      }));

      packet.series.push({
        tags,
        datapoints
      });
    });
  }

  return packet;
}

// Fallback Synthetic Telemetry Generator
function generateSyntheticTelemetry(metric, start, end, step = 15) {
  const devices = [
    { name: 'core-router-01', type: 'Router', loc: 'HQ-DataCenter-RackA', base: 45 },
    { name: 'edge-switch-02', type: 'Switch', loc: 'HQ-DataCenter-RackB', base: 32 },
    { name: 'db-server-primary', type: 'Server', loc: 'HQ-DataCenter-RackC', base: 82 },
    { name: 'app-server-apex', type: 'Server', loc: 'HQ-DataCenter-RackC', base: 51 },
    { name: 'backup-vault-01', type: 'Storage', loc: 'Remote-DR-Site', base: 10 }
  ];

  const series = [];

  devices.forEach(dev => {
    const datapoints = [];
    let curVal = dev.base;

    for (let t = start; t <= end; t += step) {
      const delta = (Math.random() - 0.5) * 6;
      curVal = Math.max(2, Math.min(100, curVal + delta));

      datapoints.push({
        time: new Date(t * 1000).toISOString(),
        value: parseFloat(curVal.toFixed(2))
      });
    }

    series.push({
      tags: {
        device_name: dev.name,
        device_type: dev.type,
        location: dev.loc
      },
      datapoints
    });
  });

  return {
    metric: metric,
    query_range: {
      start: new Date(start * 1000).toISOString(),
      end: new Date(end * 1000).toISOString()
    },
    series: series,
    source: 'synthetic-proxy-fallback'
  };
}

// Proxy Endpoint
app.get('/api/metrics/proxy', authenticateToken, async (req, res) => {
  const metric = req.query.metric || 'device_cpu_utilization';
  const durationStr = req.query.duration || '5m';
  const durationSeconds = parseDuration(durationStr);

  const end = Math.floor(Date.now() / 1000);
  const start = end - durationSeconds;
  
  // Choose step relative to duration to keep response packets lightweight
  let step = 15;
  if (durationSeconds > 3600) step = 60; // 1 min steps for > 1 hour
  if (durationSeconds > 86400) step = 300; // 5 min steps for > 1 day

  try {
    const promQueryUrl = `${PROMETHEUS_URL}/api/v1/query_range`;
    console.log(`Proxying metrics query to Prometheus: ${promQueryUrl} for metric '${metric}'`);
    
    const response = await axios.get(promQueryUrl, {
      params: {
        query: metric,
        start: start,
        end: end,
        step: step
      },
      timeout: 3000 // 3 seconds timeout
    });

    const shapedData = shapePrometheusOutput(response.data, metric, start, end);
    res.json(shapedData);
  } catch (err) {
    console.warn(`Failed to connect to Prometheus at ${PROMETHEUS_URL} (${err.message}). Falling back to synthetic telemetry data.`);
    const syntheticData = generateSyntheticTelemetry(metric, start, end, step);
    res.json(syntheticData);
  }
});

// ==========================================
// 7. BOOTSTRAPPING
// ==========================================
app.listen(port, async () => {
  console.log(`Backend API Service running on port ${port}`);
  await db.checkDbConnection();
});
