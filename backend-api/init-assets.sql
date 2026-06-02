-- Schema for Asset Inventory & Authentication

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(30) DEFAULT 'Viewer', -- 'Administrator', 'Operator', 'Viewer'
    email VARCHAR(100) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS assets (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) UNIQUE NOT NULL,
    ip_address VARCHAR(45) NOT NULL,
    device_type VARCHAR(50) NOT NULL, -- 'Router', 'Switch', 'Server', 'Storage'
    status VARCHAR(20) DEFAULT 'Active', -- 'Active', 'Inactive', 'Maintenance'
    location VARCHAR(100) NOT NULL,
    serial_number VARCHAR(100) UNIQUE,
    mac_address VARCHAR(50),
    owner VARCHAR(100) DEFAULT 'IT Operations',
    purchase_date DATE DEFAULT CURRENT_DATE,
    last_seen TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS asset_alerts (
    id SERIAL PRIMARY KEY,
    asset_id INTEGER REFERENCES assets(id) ON DELETE CASCADE,
    metric_name VARCHAR(100) NOT NULL,
    severity VARCHAR(20) NOT NULL, -- 'Critical', 'Warning', 'Info'
    message TEXT NOT NULL,
    triggered_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    resolved_at TIMESTAMP WITH TIME ZONE
);

-- Seed an admin user (password: 'adminpassword123')
-- Bcrypt hash for 'adminpassword123'
INSERT INTO users (username, password_hash, role, email) VALUES
('admin', '$2b$10$zR/dpeQyZfT1f/OspR2GbuN8H0qXq12H8k.wM1jVf1mQZ211477l2', 'Administrator', 'admin@networkmonitor.local')
ON CONFLICT (username) DO NOTHING;

-- Seed some default assets
INSERT INTO assets (name, ip_address, device_type, status, location, serial_number, mac_address) VALUES
('core-router-01', '10.0.0.1', 'Router', 'Active', 'HQ-DataCenter-RackA', 'SN-RT-90184', '00:1A:2B:3C:4D:5E'),
('edge-switch-02', '10.0.0.10', 'Switch', 'Active', 'HQ-DataCenter-RackB', 'SN-SW-48201', '00:1A:2B:3C:4D:5F'),
('db-server-primary', '10.0.1.25', 'Server', 'Active', 'HQ-DataCenter-RackC', 'SN-SRV-77112', '00:1A:2B:3C:4D:60'),
('app-server-apex', '10.0.2.50', 'Server', 'Active', 'HQ-DataCenter-RackC', 'SN-SRV-98224', '00:1A:2B:3C:4D:61'),
('backup-vault-01', '10.0.4.100', 'Storage', 'Maintenance', 'Remote-DR-Site', 'SN-ST-33829', '00:1A:2B:3C:4D:62')
ON CONFLICT (name) DO NOTHING;

-- Seed some active alerts linked to assets
INSERT INTO asset_alerts (asset_id, metric_name, severity, message, triggered_at) VALUES
((SELECT id FROM assets WHERE name='db-server-primary'), 'cpu_usage', 'Warning', 'CPU usage exceeded threshold (87%)', CURRENT_TIMESTAMP - INTERVAL '30 minutes'),
((SELECT id FROM assets WHERE name='backup-vault-01'), 'ping_latency', 'Info', 'Device scheduled maintenance mode initiated', CURRENT_TIMESTAMP - INTERVAL '2 hours')
ON CONFLICT DO NOTHING;
