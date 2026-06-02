const express = require('express');
const { Pool } = require('pg');
const { InfluxDB, Point } = require('@influxdata/influxdb-client');
const client = require('prom-client');
const path = require('path');

const app = express();
const port = process.env.PORT || 8080;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ==========================================
// 1. DATABASE SETUP & RETRY LOGIC
// ==========================================
const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgrespassword123',
  database: process.env.DB_NAME || 'metadata_db',
  port: 5432,
});

let dbConnected = false;
async function connectDbWithRetry(retries = 10, delay = 3000) {
  for (let i = 0; i < retries; i++) {
    try {
      const clientConn = await pool.connect();
      console.log('Successfully connected to PostgreSQL');
      clientConn.release();
      dbConnected = true;
      return;
    } catch (err) {
      console.error(`PostgreSQL connection attempt ${i + 1} failed: ${err.message}. Retrying in ${delay / 1000}s...`);
      await new Promise(res => setTimeout(res, delay));
    }
  }
  console.warn('PostgreSQL connection could not be established. Falling back to mock memory metadata.');
}

// ==========================================
// 2. INFLUXDB SETUP
// ==========================================
const influxUrl = process.env.INFLUX_URL || 'http://localhost:8086';
const influxToken = process.env.INFLUX_TOKEN || 'network-monitor-secret-admin-token';
const influxOrg = process.env.INFLUX_ORG || 'network_monitor_org';
const influxBucket = process.env.INFLUX_BUCKET || 'network_monitor_bucket';

let writeApi;
let queryApi;
try {
  const influxClient = new InfluxDB({ url: influxUrl, token: influxToken });
  writeApi = influxClient.getWriteApi(influxOrg, influxBucket, 'ns');
  queryApi = influxClient.getQueryApi(influxOrg);
  console.log(`InfluxDB client initialized towards org: ${influxOrg}, bucket: ${influxBucket}`);
} catch (e) {
  console.error('Failed to initialize InfluxDB client:', e.message);
}

// ==========================================
// 3. PROMETHEUS METRICS SETUP
// ==========================================
const register = new client.Registry();
client.collectDefaultMetrics({ register });

// Custom TSDB metrics
const deviceCpuGauge = new client.Gauge({
  name: 'device_cpu_utilization',
  help: 'CPU utilization percentage of the network device',
  labelNames: ['device_name', 'device_type', 'location'],
});
const deviceMemGauge = new client.Gauge({
  name: 'device_memory_utilization',
  help: 'Memory utilization percentage of the network device',
  labelNames: ['device_name', 'device_type', 'location'],
});
const deviceStatusGauge = new client.Gauge({
  name: 'device_status_active',
  help: 'Status representing if the device is active (1) or inactive/maintenance (0)',
  labelNames: ['device_name', 'device_type', 'location'],
});

register.registerMetric(deviceCpuGauge);
register.registerMetric(deviceMemGauge);
register.registerMetric(deviceStatusGauge);

// ==========================================
// 4. MEMORY BACKUP (if DB is missing)
// ==========================================
const fallbackDevices = [
  { id: 1, name: 'core-router-01', ip_address: '10.0.0.1', device_type: 'Router', status: 'Active', location: 'HQ-DataCenter-RackA' },
  { id: 2, name: 'edge-switch-02', ip_address: '10.0.0.10', device_type: 'Switch', status: 'Active', location: 'HQ-DataCenter-RackB' },
  { id: 3, name: 'db-server-primary', ip_address: '10.0.1.25', device_type: 'Database Server', status: 'Active', location: 'HQ-DataCenter-RackC' },
  { id: 4, name: 'app-server-apex', ip_address: '10.0.2.50', device_type: 'App Server', status: 'Active', location: 'HQ-DataCenter-RackC' },
  { id: 5, name: 'backup-vault-01', ip_address: '10.0.4.100', device_type: 'Storage Server', status: 'Maintenance', location: 'Remote-DR-Site' }
];

const fallbackAlerts = [
  { id: 1, device_name: 'db-server-primary', metric_name: 'cpu_usage', severity: 'Warning', message: 'CPU usage exceeded threshold (87%)', triggered_at: new Date(Date.now() - 30 * 60 * 1000).toISOString() },
  { id: 2, device_name: 'backup-vault-01', metric_name: 'ping_latency', severity: 'Info', message: 'Device scheduled maintenance mode initiated', triggered_at: new Date(Date.now() - 120 * 60 * 1000).toISOString() }
];

// Cache to keep track of metric values for smoother simulation (random walk)
const metricCache = {};

// ==========================================
// 5. METRIC SIMULATION LOOP (Runs every 5s)
// ==========================================
async function runMetricSimulation() {
  try {
    let devices = [];
    if (dbConnected) {
      const res = await pool.query('SELECT name, ip_address, device_type, status, location FROM network_devices');
      devices = res.rows;
    } else {
      devices = fallbackDevices;
    }

    devices.forEach(dev => {
      // Initialize caches if not present
      if (!metricCache[dev.name]) {
        metricCache[dev.name] = {
          cpu: 25 + Math.random() * 30, // 25 - 55
          mem: 40 + Math.random() * 20  // 40 - 60
        };
      }

      const active = dev.status === 'Active' ? 1 : 0;
      let cpuVal = 0;
      let memVal = 0;

      if (active === 1) {
        // Random walk CPU/Memory
        let cpuDelta = (Math.random() - 0.5) * 10;
        let memDelta = (Math.random() - 0.5) * 6;
        
        metricCache[dev.name].cpu = Math.max(10, Math.min(99, metricCache[dev.name].cpu + cpuDelta));
        metricCache[dev.name].mem = Math.max(15, Math.min(98, metricCache[dev.name].mem + memDelta));
        
        // Occasional spike for db-server-primary
        if (dev.name === 'db-server-primary' && Math.random() > 0.85) {
          metricCache[dev.name].cpu = 85 + Math.random() * 12; // Spike to 85-97%
        }

        cpuVal = parseFloat(metricCache[dev.name].cpu.toFixed(2));
        memVal = parseFloat(metricCache[dev.name].mem.toFixed(2));
      } else {
        // Inactive or maintenance
        cpuVal = dev.status === 'Maintenance' ? parseFloat((5 + Math.random() * 5).toFixed(2)) : 0;
        memVal = dev.status === 'Maintenance' ? parseFloat((20 + Math.random() * 5).toFixed(2)) : 0;
      }

      // 1. Update Prometheus gauges
      const labels = { device_name: dev.name, device_type: dev.device_type, location: dev.location };
      deviceCpuGauge.labels(labels.device_name, labels.device_type, labels.location).set(cpuVal);
      deviceMemGauge.labels(labels.device_name, labels.device_type, labels.location).set(memVal);
      deviceStatusGauge.labels(labels.device_name, labels.device_type, labels.location).set(active);

      // 2. Write points to InfluxDB
      if (writeApi) {
        try {
          const point = new Point('device_telemetry')
            .tag('device_name', dev.name)
            .tag('device_type', dev.device_type)
            .tag('location', dev.location)
            .floatField('cpu_utilization', cpuVal)
            .floatField('memory_utilization', memVal)
            .intField('status_active', active);
          writeApi.writePoint(point);
        } catch (influxErr) {
          console.error(`InfluxDB write error for ${dev.name}:`, influxErr.message);
        }
      }
    });

    if (writeApi) {
      writeApi.flush().catch(err => {
        // Prevent uncaught promise rejection crashes when InfluxDB is offline
        console.warn('InfluxDB flush failed (database offline):', err.message);
      });
    }
  } catch (err) {
    console.error('Error during metric simulation iteration:', err.message);
  }
}

// Start polling simulation loop
setInterval(runMetricSimulation, 5000);

// ==========================================
// 6. ENDPOINTS
// ==========================================

// Core Health Check
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'healthy',
    postgres: dbConnected ? 'connected' : 'disconnected',
    influxdb: writeApi ? 'initialized' : 'failed',
    time: new Date().toISOString()
  });
});

// Prometheus Scrape Endpoint
app.get('/metrics', async (req, res) => {
  try {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
  } catch (err) {
    res.status(500).end(err);
  }
});

// Simulated APEX REST Service (ORDS) - Fetch Devices Metadata
app.get('/ords/workspace/monitor/devices', async (req, res) => {
  try {
    if (dbConnected) {
      const result = await pool.query('SELECT * FROM network_devices ORDER BY id ASC');
      res.json({ items: result.rows, hasMore: false, limit: 100, offset: 0, count: result.rowCount });
    } else {
      res.json({ items: fallbackDevices, hasMore: false, limit: 100, offset: 0, count: fallbackDevices.length });
    }
  } catch (err) {
    console.error('Error fetching devices metadata:', err.message);
    res.status(500).json({ error: 'Internal Server Error', message: err.message });
  }
});

// Simulated APEX REST Service (ORDS) - Fetch Active Alerts Metadata
app.get('/ords/workspace/monitor/alerts', async (req, res) => {
  try {
    if (dbConnected) {
      const query = `
        SELECT a.id, d.name as device_name, a.metric_name, a.severity, a.message, a.triggered_at, a.resolved_at
        FROM alerts a
        JOIN network_devices d ON a.device_id = d.id
        ORDER BY a.triggered_at DESC
      `;
      const result = await pool.query(query);
      res.json({ items: result.rows, count: result.rowCount });
    } else {
      res.json({ items: fallbackAlerts, count: fallbackAlerts.length });
    }
  } catch (err) {
    console.error('Error fetching alerts metadata:', err.message);
    res.status(500).json({ error: 'Internal Server Error', message: err.message });
  }
});

// Simulated APEX REST Service (ORDS) - Fetch Analytics Stats (Aggregations)
app.get('/ords/workspace/monitor/stats', async (req, res) => {
  try {
    let activeCount = 0;
    let totalCount = 0;
    let criticalAlerts = 0;

    if (dbConnected) {
      const devRes = await pool.query("SELECT COUNT(*) as total, SUM(CASE WHEN status='Active' THEN 1 ELSE 0 END) as active FROM network_devices");
      totalCount = parseInt(devRes.rows[0].total || 0);
      activeCount = parseInt(devRes.rows[0].active || 0);

      const alertRes = await pool.query("SELECT COUNT(*) as count FROM alerts WHERE resolved_at IS NULL AND severity='Critical'");
      criticalAlerts = parseInt(alertRes.rows[0].count || 0);
    } else {
      totalCount = fallbackDevices.length;
      activeCount = fallbackDevices.filter(d => d.status === 'Active').length;
      criticalAlerts = 0;
    }

    res.json({
      total_devices: totalCount,
      active_devices: activeCount,
      maintenance_devices: totalCount - activeCount,
      active_critical_alerts: criticalAlerts,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    console.error('Error fetching analytics stats:', err.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Simulated APEX REST Service (ORDS) - Register New Device
app.post('/ords/workspace/monitor/devices', async (req, res) => {
  const { name, ip_address, device_type, status, location } = req.body;
  if (!name || !ip_address || !device_type || !location) {
    return res.status(400).json({ error: 'Bad Request', message: 'Missing required device fields' });
  }

  try {
    if (dbConnected) {
      const query = `
        INSERT INTO network_devices (name, ip_address, device_type, status, location)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING *
      `;
      const values = [name, ip_address, device_type, status || 'Active', location];
      const result = await pool.query(query, values);
      res.status(201).json(result.rows[0]);
    } else {
      const newDev = { id: fallbackDevices.length + 1, name, ip_address, device_type, status: status || 'Active', location };
      fallbackDevices.push(newDev);
      res.status(201).json(newDev);
    }
  } catch (err) {
    console.error('Error registering new device:', err.message);
    res.status(500).json({ error: 'Internal Server Error', message: err.message });
  }
});

// Simulated APEX REST Service (ORDS) - Trigger New Alert
app.post('/ords/workspace/monitor/alerts', async (req, res) => {
  const { device_name, metric_name, severity, message } = req.body;
  if (!device_name || !metric_name || !severity || !message) {
    return res.status(400).json({ error: 'Bad Request', message: 'Missing required alert fields' });
  }

  try {
    if (dbConnected) {
      // Find device
      const devRes = await pool.query('SELECT id FROM network_devices WHERE name = $1', [device_name]);
      if (devRes.rowCount === 0) {
        return res.status(404).json({ error: 'Not Found', message: `Device '${device_name}' not found` });
      }
      const deviceId = devRes.rows[0].id;

      const query = `
        INSERT INTO alerts (device_id, metric_name, severity, message)
        VALUES ($1, $2, $3, $4)
        RETURNING *
      `;
      const result = await pool.query(query, [deviceId, metric_name, severity, message]);
      res.status(201).json(result.rows[0]);
    } else {
      const newAlert = {
        id: fallbackAlerts.length + 1,
        device_name,
        metric_name,
        severity,
        message,
        triggered_at: new Date().toISOString()
      };
      fallbackAlerts.push(newAlert);
      res.status(201).json(newAlert);
    }
  } catch (err) {
    console.error('Error inserting mock alert:', err.message);
    res.status(500).json({ error: 'Internal Server Error', message: err.message });
  }
});

// Query Timeseries metrics directly from InfluxDB using Flux
app.get('/api/query/influx', async (req, res) => {
  if (!queryApi) {
    return res.status(503).json({ error: 'Service Unavailable', message: 'InfluxDB querying is not initialized' });
  }

  const fluxQuery = `
    from(bucket: "${influxBucket}")
      |> range(start: -5m)
      |> filter(fn: (r) => r._measurement == "device_telemetry")
      |> last()
  `;

  const results = [];
  try {
    queryApi.queryRows(fluxQuery, {
      next(row, tableMeta) {
        const o = tableMeta.toObject(row);
        results.push({
          time: o._time,
          device: o.device_name,
          type: o.device_type,
          location: o.location,
          metric: o._field,
          value: o._value
        });
      },
      error(error) {
        console.error('Influx Flux query execution error:', error);
        res.status(500).json({ error: 'Failed to execute Flux query', details: error.message });
      },
      complete() {
        res.json({ results });
      }
    });
  } catch (err) {
    console.error('Influx query exception:', err.message);
    res.status(500).json({ error: 'Failed to initiate Flux query', details: err.message });
  }
});

// Start Server & Connect to DB
app.listen(port, async () => {
  console.log(`Mock Oracle APEX Web Server running on port ${port}`);
  await connectDbWithRetry();
  // Fire initial simulation immediately
  runMetricSimulation();
});
