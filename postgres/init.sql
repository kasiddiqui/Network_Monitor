-- PostgreSQL metadata DB initialization script

CREATE TABLE IF NOT EXISTS network_devices (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) UNIQUE NOT NULL,
    ip_address VARCHAR(45) NOT NULL,
    device_type VARCHAR(50) NOT NULL, -- 'Router', 'Switch', 'Database Server', 'App Server'
    status VARCHAR(20) DEFAULT 'Active', -- 'Active', 'Inactive', 'Maintenance'
    location VARCHAR(100) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS alerts (
    id SERIAL PRIMARY KEY,
    device_id INTEGER REFERENCES network_devices(id) ON DELETE CASCADE,
    metric_name VARCHAR(100) NOT NULL,
    severity VARCHAR(20) NOT NULL, -- 'Critical', 'Warning', 'Info'
    message TEXT NOT NULL,
    triggered_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    resolved_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE IF NOT EXISTS user_profiles (
    id SERIAL PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    role VARCHAR(30) NOT NULL, -- 'Administrator', 'Operator', 'Viewer'
    email VARCHAR(100) NOT NULL,
    last_login TIMESTAMP WITH TIME ZONE
);

CREATE TABLE IF NOT EXISTS app_configurations (
    config_key VARCHAR(100) PRIMARY KEY,
    config_value VARCHAR(255) NOT NULL,
    description TEXT
);

-- Seed network devices
INSERT INTO network_devices (name, ip_address, device_type, status, location) VALUES
('core-router-01', '10.0.0.1', 'Router', 'Active', 'HQ-DataCenter-RackA'),
('edge-switch-02', '10.0.0.10', 'Switch', 'Active', 'HQ-DataCenter-RackB'),
('db-server-primary', '10.0.1.25', 'Database Server', 'Active', 'HQ-DataCenter-RackC'),
('app-server-apex', '10.0.2.50', 'App Server', 'Active', 'HQ-DataCenter-RackC'),
('backup-vault-01', '10.0.4.100', 'Storage Server', 'Maintenance', 'Remote-DR-Site')
ON CONFLICT (name) DO NOTHING;

-- Seed initial unresolved alert
INSERT INTO alerts (device_id, metric_name, severity, message, triggered_at) VALUES
((SELECT id FROM network_devices WHERE name='db-server-primary'), 'cpu_usage', 'Warning', 'CPU usage exceeded threshold (87%)', CURRENT_TIMESTAMP - INTERVAL '30 minutes'),
((SELECT id FROM network_devices WHERE name='backup-vault-01'), 'ping_latency', 'Info', 'Device scheduled maintenance mode initiated', CURRENT_TIMESTAMP - INTERVAL '2 hours')
ON CONFLICT DO NOTHING;

-- Seed resolved alerts
INSERT INTO alerts (device_id, metric_name, severity, message, triggered_at, resolved_at) VALUES
((SELECT id FROM network_devices WHERE name='edge-switch-02'), 'port_down', 'Critical', 'Interface GigabitEthernet0/1 link down', CURRENT_TIMESTAMP - INTERVAL '3 hours', CURRENT_TIMESTAMP - INTERVAL '2 hours')
ON CONFLICT DO NOTHING;

-- Seed user profiles
INSERT INTO user_profiles (username, role, email, last_login) VALUES
('admin_user', 'Administrator', 'admin@netmonitor.local', CURRENT_TIMESTAMP - INTERVAL '5 minutes'),
('operator_john', 'Operator', 'john.doe@netmonitor.local', CURRENT_TIMESTAMP - INTERVAL '1 day'),
('guest_viewer', 'Viewer', 'guest@netmonitor.local', CURRENT_TIMESTAMP - INTERVAL '10 days')
ON CONFLICT (username) DO NOTHING;

-- Seed configurations
INSERT INTO app_configurations (config_key, config_value, description) VALUES
('scraping_interval_seconds', '5', 'Frequency of background metric pollers'),
('alert_retention_days', '30', 'Days to preserve resolved alerts in PostgreSQL'),
('apex_sim_mode', 'standard', 'Simulation strategy mode for mock Oracle APEX application')
ON CONFLICT (config_key) DO NOTHING;
