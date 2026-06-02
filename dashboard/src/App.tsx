import { useState, useEffect } from 'react';
import {
  ConfigProvider,
  theme,
  Layout,
  Menu,
  Button,
  Card,
  Col,
  Row,
  Space,
  Switch,
  Table,
  Badge,
  Typography,
  Tag,
  Modal,
  Form,
  Input,
  Select,
  Progress,
  message,
  Avatar
} from 'antd';
import {
  DashboardOutlined,
  DatabaseOutlined,
  AlertOutlined,
  SettingOutlined,
  MenuUnfoldOutlined,
  MenuFoldOutlined,
  UserOutlined,
  BulbOutlined,
  GlobalOutlined,
  PlusOutlined,
  CheckCircleOutlined
} from '@ant-design/icons';

const { Header, Sider, Content } = Layout;
const { Title, Text } = Typography;

// ==============================================================================
// TYPE DEFINITIONS
// ==============================================================================
interface Asset {
  id: number;
  name: string;
  ip_address: string;
  device_type: string;
  status: string;
  location: string;
  serial_number: string;
  mac_address: string;
}

interface AlertLog {
  id: number;
  asset_name: string;
  metric_name: string;
  severity: string;
  message: string;
  triggered_at: string;
  resolved_at?: string;
}

interface TelemetryPoint {
  time: string;
  cpu: number;
  mem: number;
}

// ==============================================================================
// STATIC SEED DATA (MOCK FALLBACKS)
// ==============================================================================
const initialAssets: Asset[] = [
  { id: 1, name: 'core-router-01', ip_address: '10.0.0.1', device_type: 'Router', status: 'Active', location: 'HQ-DataCenter-RackA', serial_number: 'SN-RT-90184', mac_address: '00:1A:2B:3C:4D:5E' },
  { id: 2, name: 'edge-switch-02', ip_address: '10.0.0.10', device_type: 'Switch', status: 'Active', location: 'HQ-DataCenter-RackB', serial_number: 'SN-SW-48201', mac_address: '00:1A:2B:3C:4D:5F' },
  { id: 3, name: 'db-server-primary', ip_address: '10.0.1.25', device_type: 'Server', status: 'Active', location: 'HQ-DataCenter-RackC', serial_number: 'SN-SRV-77112', mac_address: '00:1A:2B:3C:4D:60' },
  { id: 4, name: 'app-server-apex', ip_address: '10.0.2.50', device_type: 'Server', status: 'Active', location: 'HQ-DataCenter-RackC', serial_number: 'SN-SRV-98224', mac_address: '00:1A:2B:3C:4D:61' },
  { id: 5, name: 'backup-vault-01', ip_address: '10.0.4.100', device_type: 'Storage', status: 'Maintenance', location: 'Remote-DR-Site', serial_number: 'SN-ST-33829', mac_address: '00:1A:2B:3C:4D:62' }
];

const initialAlerts: AlertLog[] = [
  { id: 1, asset_name: 'db-server-primary', metric_name: 'cpu_usage', severity: 'Critical', message: 'CPU usage exceeded threshold (87%)', triggered_at: new Date(Date.now() - 30 * 60 * 1000).toISOString() },
  { id: 2, asset_name: 'backup-vault-01', metric_name: 'ping_latency', severity: 'Warning', message: 'Device scheduled maintenance mode initiated', triggered_at: new Date(Date.now() - 120 * 60 * 1000).toISOString() },
  { id: 3, asset_name: 'edge-switch-02', metric_name: 'port_down', severity: 'Info', message: 'Interface GigabitEthernet0/1 link down', triggered_at: new Date(Date.now() - 180 * 60 * 1000).toISOString(), resolved_at: new Date(Date.now() - 120 * 60 * 1000).toISOString() }
];

export default function App() {
  // UI states
  const [collapsed, setCollapsed] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form] = Form.useForm();

  // Dynamic telemetry states
  const [assets, setAssets] = useState<Asset[]>(initialAssets);
  const [alerts] = useState<AlertLog[]>(initialAlerts);
  const [selectedDevice, setSelectedDevice] = useState<string>('core-router-01');
  const [telemetryHistory, setTelemetryHistory] = useState<{ [key: string]: TelemetryPoint[] }>({});

  // Sync dark class on body element
  useEffect(() => {
    if (isDarkMode) {
      document.body.classList.add('dark-mode');
    } else {
      document.body.classList.remove('dark-mode');
    }
  }, [isDarkMode]);

  // Seed live time-series simulation data
  useEffect(() => {
    const history: { [key: string]: TelemetryPoint[] } = {};
    assets.forEach(dev => {
      history[dev.name] = [];
      const baseCpu = dev.status === 'Active' ? 30 + Math.random() * 30 : 5;
      const baseMem = dev.status === 'Active' ? 45 + Math.random() * 20 : 15;
      
      // Seed 10 past points
      for (let i = 9; i >= 0; i--) {
        const timeStr = new Date(Date.now() - i * 10000).toLocaleTimeString();
        history[dev.name].push({
          time: timeStr,
          cpu: Math.round(baseCpu + (Math.random() - 0.5) * 8),
          mem: Math.round(baseMem + (Math.random() - 0.5) * 4)
        });
      }
    });
    setTelemetryHistory(history);
  }, []);

  // background loop to update time-series data
  useEffect(() => {
    const interval = setInterval(() => {
      setTelemetryHistory(prev => {
        const updated = { ...prev };
        Object.keys(updated).forEach(name => {
          const dev = assets.find(d => d.name === name);
          if (!dev) return;

          const points = [...updated[name]];
          const lastPoint = points[points.length - 1];
          const active = dev.status === 'Active';

          let nextCpu = active ? Math.round(lastPoint.cpu + (Math.random() - 0.5) * 12) : 0;
          let nextMem = active ? Math.round(lastPoint.mem + (Math.random() - 0.5) * 6) : 0;

          // Clamping
          nextCpu = Math.max(active ? 10 : 0, Math.min(99, nextCpu));
          nextMem = Math.max(active ? 15 : 0, Math.min(98, nextMem));

          points.push({
            time: new Date().toLocaleTimeString(),
            cpu: nextCpu,
            mem: nextMem
          });

          if (points.length > 12) points.shift();
          updated[name] = points;
        });
        return updated;
      });
    }, 4000);

    return () => clearInterval(interval);
  }, [assets]);

  // Handler to register hardware asset
  const handleRegisterAsset = (values: any) => {
    const newAsset: Asset = {
      id: assets.length + 1,
      name: values.name,
      ip_address: values.ip_address,
      device_type: values.device_type,
      status: values.status,
      location: values.location,
      serial_number: values.serial_number || `SN-REG-${Math.floor(Math.random() * 90000 + 10000)}`,
      mac_address: values.mac_address || '00:1A:2B:XX:XX:XX'
    };

    setAssets([...assets, newAsset]);
    
    // Add default empty history for new device
    setTelemetryHistory(prev => ({
      ...prev,
      [newAsset.name]: [{ time: new Date().toLocaleTimeString(), cpu: 20, mem: 35 }]
    }));

    message.success(`Asset '${values.name}' registered in PostgreSQL repository!`);
    setIsModalOpen(false);
    form.resetFields();
  };

  // Ant Design Table Columns for Asset Inventory
  const assetColumns = [
    {
      title: 'Name',
      dataIndex: 'name',
      key: 'name',
      render: (text: string) => <Text strong>{text}</Text>,
      sorter: (a: Asset, b: Asset) => a.name.localeCompare(b.name)
    },
    {
      title: 'IP Address',
      dataIndex: 'ip_address',
      key: 'ip_address',
      render: (text: string) => <code>{text}</code>
    },
    {
      title: 'Device Type',
      dataIndex: 'device_type',
      key: 'device_type',
      filters: [
        { text: 'Router', value: 'Router' },
        { text: 'Switch', value: 'Switch' },
        { text: 'Server', value: 'Server' },
        { text: 'Storage', value: 'Storage' }
      ],
      onFilter: (value: any, record: Asset) => record.device_type === value,
      render: (text: string) => <Tag color="blue">{text}</Tag>
    },
    {
      title: 'Serial Number',
      dataIndex: 'serial_number',
      key: 'serial_number',
      render: (text: string) => <Text type="secondary">{text}</Text>
    },
    {
      title: 'Location',
      dataIndex: 'location',
      key: 'location'
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (text: string) => {
        let color = 'default';
        if (text === 'Active') color = 'success';
        if (text === 'Maintenance') color = 'warning';
        if (text === 'Inactive') color = 'error';
        return <Badge status={color as any} text={text} />;
      }
    }
  ];

  // Table Columns for Active Alerts
  const alertColumns = [
    {
      title: 'Alert ID',
      dataIndex: 'id',
      key: 'id',
      render: (id: number) => <code>#{id}</code>
    },
    {
      title: 'Asset',
      dataIndex: 'asset_name',
      key: 'asset_name',
      render: (text: string) => <Text strong>{text}</Text>
    },
    {
      title: 'Metric',
      dataIndex: 'metric_name',
      key: 'metric_name',
      render: (text: string) => <code>{text}</code>
    },
    {
      title: 'Severity',
      dataIndex: 'severity',
      key: 'severity',
      render: (text: string) => {
        let color = 'blue';
        if (text === 'Critical') color = 'volcano';
        if (text === 'Warning') color = 'gold';
        return <Tag color={color}>{text.toUpperCase()}</Tag>;
      }
    },
    {
      title: 'Message',
      dataIndex: 'message',
      key: 'message'
    },
    {
      title: 'Triggered Time',
      dataIndex: 'triggered_at',
      key: 'triggered_at',
      render: (text: string) => new Date(text).toLocaleTimeString()
    },
    {
      title: 'Status',
      dataIndex: 'resolved_at',
      key: 'resolved_at',
      render: (resolved: string) => resolved 
        ? <Tag color="green">RESOLVED</Tag>
        : <Tag color="red" className="pulse-active">ACTIVE</Tag>
    }
  ];

  // Render SVG Sparklines for telemetry charts
  const renderSvgChart = (device: string, metric: 'cpu' | 'mem') => {
    const data = telemetryHistory[device] || [];
    if (data.length === 0) return null;

    const width = 500;
    const height = 200;
    const padding = 20;

    const maxVal = 100;
    
    // Map datapoints to SVG coords
    const coords = data.map((pt, idx) => {
      const val = metric === 'cpu' ? pt.cpu : pt.mem;
      const x = padding + (idx / (data.length - 1)) * (width - 2 * padding);
      const y = height - padding - (val / maxVal) * (height - 2 * padding);
      return { x, y, val };
    });

    // Create Path String
    let d = `M ${coords[0].x} ${coords[0].y}`;
    for (let i = 1; i < coords.length; i++) {
      d += ` L ${coords[i].x} ${coords[i].y}`;
    }

    const fillPath = `${d} L ${coords[coords.length - 1].x} ${height - padding} L ${coords[0].x} ${height - padding} Z`;
    const color = metric === 'cpu' ? '#64ffda' : '#00b4d8';
    
    return (
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" height="100%">
        {/* Grid lines */}
        <line x1={padding} y1={padding} x2={width - padding} y2={padding} stroke="rgba(255,255,255,0.05)" strokeDasharray="5" />
        <line x1={padding} y1={height/2} x2={width - padding} y2={height/2} stroke="rgba(255,255,255,0.05)" strokeDasharray="5" />
        <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="rgba(255,255,255,0.1)" />

        {/* Gradient fill */}
        <defs>
          <linearGradient id={`grad-${metric}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.25" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>

        <path d={fillPath} fill={`url(#grad-${metric})`} />
        <path d={d} fill="none" stroke={color} strokeWidth="3" className="chart-line" />

        {/* Coords dots */}
        {coords.map((c, i) => (
          <circle key={i} cx={c.x} cy={c.y} r="4" fill={isDarkMode ? '#0a192f' : '#ffffff'} stroke={color} strokeWidth="2" />
        ))}
      </svg>
    );
  };

  const criticalCount = alerts.filter(a => !a.resolved_at && a.severity === 'Critical').length;

  return (
    <ConfigProvider
      theme={{
        algorithm: isDarkMode ? theme.darkAlgorithm : theme.defaultAlgorithm,
        token: {
          colorPrimary: '#64ffda',
          borderRadius: 8,
          colorBgBase: isDarkMode ? '#0a192f' : '#ffffff',
          colorBgContainer: isDarkMode ? '#112240' : '#ffffff'
        }
      }}
    >
      <Layout style={{ minHeight: '100vh' }}>
        
        {/* ================= SIDEBAR ================= */}
        <Sider
          collapsible
          collapsed={collapsed}
          onCollapse={(value: boolean) => setCollapsed(value)}
          trigger={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
          theme={isDarkMode ? 'dark' : 'light'}
          style={{ borderRight: `1px solid ${isDarkMode ? '#1d2d50' : '#f0f0f0'}` }}
        >
          <div style={{
            height: '70px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: collapsed ? 'center' : 'flex-start',
            padding: '0 24px',
            gap: '12px',
            borderBottom: `1px solid ${isDarkMode ? '#1d2d50' : '#f0f0f0'}`
          }}>
            <Avatar size="small" shape="square" icon={<GlobalOutlined />} style={{ backgroundColor: '#e04a08' }} />
            {!collapsed && (
              <span style={{ fontSize: '0.95rem', fontWeight: 700, letterSpacing: '-0.5px' }}>
                Oracle APEX <span style={{ color: '#64ffda', fontWeight: 300 }}>Console</span>
              </span>
            )}
          </div>

          <Menu
            theme={isDarkMode ? 'dark' : 'light'}
            defaultSelectedKeys={['dashboard']}
            mode="inline"
            onClick={({ key }: { key: string }) => setActiveTab(key)}
            items={[
              { key: 'dashboard', icon: <DashboardOutlined />, label: 'Dashboard' },
              { key: 'assets', icon: <DatabaseOutlined />, label: 'Asset Inventory' },
              { key: 'alerts', icon: <AlertOutlined />, label: 'Alert History' },
              { key: 'settings', icon: <SettingOutlined />, label: 'Settings' }
            ]}
          />
        </Sider>

        <Layout>
          {/* ================= HEADER ================= */}
          <Header style={{
            padding: '0 24px',
            background: isDarkMode ? '#020c1b' : '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            height: '70px',
            borderBottom: `1px solid ${isDarkMode ? '#1d2d50' : '#f0f0f0'}`
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <Title level={4} style={{ margin: 0 }}>Network Monitoring Shell</Title>
              <Tag color="cyan">ORDS REST v1.2</Tag>
            </div>

            {/* Global Health status Indicators */}
            <Space size="large" align="center">
              <Space className="scannable-health" size="middle" style={{ marginRight: '24px' }}>
                <Badge count="PostgreSQL" color="green" />
                <Badge count="InfluxDB" color="green" />
                <Badge count="Prometheus" color="cyan" />
                <Badge count="Alerting" color="green" />
              </Space>

              <Switch
                checkedChildren={<BulbOutlined />}
                unCheckedChildren={<BulbOutlined style={{ opacity: 0.6 }} />}
                checked={isDarkMode}
                onChange={(checked: boolean) => setIsDarkMode(checked)}
              />

              <Space>
                <Avatar icon={<UserOutlined />} style={{ backgroundColor: '#64ffda', color: '#0a192f' }} />
                <span style={{ fontSize: '0.85rem', fontWeight: 500 }}>Admin</span>
              </Space>
            </Space>
          </Header>

          {/* ================= CONTENT PANES ================= */}
          <Content style={{ padding: '24px', overflowY: 'auto' }}>
            
            {/* 1. TAB: DASHBOARD */}
            {activeTab === 'dashboard' && (
              <Space direction="vertical" size="large" style={{ width: '100%' }}>
                
                {/* Stats Row */}
                <Row gutter={[16, 16]}>
                  <Col xs={24} sm={12} lg={6}>
                    <Card bordered={false} className="glass-panel" hoverable>
                      <Progress type="dashboard" percent={assets.length * 10} strokeColor="#64ffda" size={70} />
                      <div style={{ display: 'inline-block', verticalAlign: 'top', marginLeft: '16px' }}>
                        <Text type="secondary">TOTAL ASSETS</Text>
                        <Title level={3} style={{ margin: 0, fontFamily: 'monospace' }}>{assets.length}</Title>
                      </div>
                    </Card>
                  </Col>
                  <Col xs={24} sm={12} lg={6}>
                    <Card bordered={false} className="glass-panel" hoverable>
                      <Progress type="dashboard" percent={assets.filter(a => a.status === 'Active').length * 20} strokeColor="#00b4d8" size={70} />
                      <div style={{ display: 'inline-block', verticalAlign: 'top', marginLeft: '16px' }}>
                        <Text type="secondary">ACTIVE SCANS</Text>
                        <Title level={3} style={{ margin: 0, fontFamily: 'monospace' }}>
                          {assets.filter(a => a.status === 'Active').length}
                        </Title>
                      </div>
                    </Card>
                  </Col>
                  <Col xs={24} sm={12} lg={6}>
                    <Card bordered={false} className="glass-panel" hoverable>
                      <Progress type="dashboard" percent={42} strokeColor="#ff9f43" size={70} />
                      <div style={{ display: 'inline-block', verticalAlign: 'top', marginLeft: '16px' }}>
                        <Text type="secondary">SYSTEM ALERTS</Text>
                        <Title level={3} style={{ margin: 0, fontFamily: 'monospace', color: '#ff9f43' }}>
                          {alerts.filter(a => !a.resolved_at && a.severity === 'Warning').length}
                        </Title>
                      </div>
                    </Card>
                  </Col>
                  <Col xs={24} sm={12} lg={6}>
                    <Card bordered={false} className="glass-panel" hoverable>
                      <Progress type="dashboard" percent={criticalCount * 25} strokeColor="#ff007f" size={70} status={criticalCount > 0 ? "exception" : "normal"} />
                      <div style={{ display: 'inline-block', verticalAlign: 'top', marginLeft: '16px' }}>
                        <Text type="secondary">CRITICAL ALERTS</Text>
                        <Title level={3} style={{ margin: 0, fontFamily: 'monospace', color: '#ff007f' }} className={criticalCount > 0 ? "pulse-active" : ""}>
                          {criticalCount}
                        </Title>
                      </div>
                    </Card>
                  </Col>
                </Row>

                {/* Telemetry Charts & Alerts List */}
                <Row gutter={[16, 16]}>
                  {/* Graph Card */}
                  <Col xs={24} lg={16}>
                    <Card
                      title="Real-Time Telemetry TSDB Stream"
                      bordered={false}
                      className="glass-panel"
                      extra={
                        <Select
                          defaultValue={selectedDevice}
                          style={{ width: 180 }}
                          onChange={(val: string) => setSelectedDevice(val)}
                          options={assets.map(a => ({ label: a.name, value: a.name }))}
                        />
                      }
                    >
                      <Row gutter={[16, 16]}>
                        <Col xs={24} md={12}>
                          <Title level={5} style={{ textAlign: 'center', margin: '0 0 16px 0' }}>CPU Utilization (%)</Title>
                          <div style={{ height: '200px' }}>
                            {renderSvgChart(selectedDevice, 'cpu')}
                          </div>
                        </Col>
                        <Col xs={24} md={12}>
                          <Title level={5} style={{ textAlign: 'center', margin: '0 0 16px 0' }}>Memory Utilization (%)</Title>
                          <div style={{ height: '200px' }}>
                            {renderSvgChart(selectedDevice, 'mem')}
                          </div>
                        </Col>
                      </Row>
                    </Card>
                  </Col>

                  {/* Active Alerts log */}
                  <Col xs={24} lg={8}>
                    <Card title="Active Systems Alarms Log" bordered={false} className="glass-panel">
                      <div style={{ maxHeight: '250px', overflowY: 'auto' }}>
                        {alerts.filter(a => !a.resolved_at).length === 0 ? (
                          <div style={{ textAlign: 'center', padding: '24px' }}>
                            <CheckCircleOutlined style={{ fontSize: '32px', color: '#2ecc71', marginBottom: '8px' }} />
                            <p>No active alerts. Systems healthy.</p>
                          </div>
                        ) : (
                          alerts.filter(a => !a.resolved_at).map(alt => (
                            <div key={alt.id} style={{
                              padding: '12px',
                              borderBottom: `1px solid ${isDarkMode ? 'rgba(255,255,255,0.05)' : '#f0f0f0'}`,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '4px'
                            }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <Text strong>{alt.asset_name}</Text>
                                <Tag color={alt.severity === 'Critical' ? 'red' : 'orange'}>{alt.severity}</Tag>
                              </div>
                              <Text type="secondary" style={{ fontSize: '0.85rem' }}>{alt.message}</Text>
                              <Text type="secondary" style={{ fontSize: '0.75rem', alignSelf: 'flex-end' }}>
                                {new Date(alt.triggered_at).toLocaleTimeString()}
                              </Text>
                            </div>
                          ))
                        )}
                      </div>
                    </Card>
                  </Col>
                </Row>
              </Space>
            )}

            {/* 2. TAB: ASSET INVENTORY */}
            {activeTab === 'assets' && (
              <Card
                title="PostgreSQL Hardware Inventory Registers"
                bordered={false}
                className="glass-panel"
                extra={
                  <Button type="primary" icon={<PlusOutlined />} onClick={() => setIsModalOpen(true)}>
                    Register Node
                  </Button>
                }
              >
                <Table
                  dataSource={assets}
                  columns={assetColumns}
                  rowKey="id"
                  pagination={{ pageSize: 5 }}
                />
              </Card>
            )}

            {/* 3. TAB: ALERTS HISTORY */}
            {activeTab === 'alerts' && (
              <Card title="System Telemetry Alerts Logs" bordered={false} className="glass-panel">
                <Table
                  dataSource={alerts}
                  columns={alertColumns}
                  rowKey="id"
                  pagination={{ pageSize: 8 }}
                />
              </Card>
            )}

            {/* 4. TAB: SETTINGS */}
            {activeTab === 'settings' && (
              <Card title="Admin configurations" bordered={false} className="glass-panel">
                <Row gutter={[16, 16]}>
                  <Col span={24}>
                    <Text strong>Telegraf Dynamic Scrape rate:</Text> <code>5 seconds</code>
                  </Col>
                  <Col span={24}>
                    <Text strong>Prometheus Config File target:</Text> <code>prometheus.yml</code>
                  </Col>
                  <Col span={24}>
                    <Text strong>PostgreSQL Metadata Pools:</Text> <code>connected (5 active pools)</code>
                  </Col>
                </Row>
              </Card>
            )}

          </Content>
        </Layout>
      </Layout>

      {/* ================= MODAL: REGISTER HARDWARE ================= */}
      <Modal
        title="Register Telemetry Node in PostgreSQL"
        open={isModalOpen}
        onCancel={() => setIsModalOpen(false)}
        footer={null}
        destroyOnClose
      >
        <Form form={form} layout="vertical" onFinish={handleRegisterAsset}>
          <Form.Item name="name" label="Device Name" rules={[{ required: true, message: 'Please enter a device identifier' }]}>
            <Input placeholder="e.g., edge-switch-03" />
          </Form.Item>

          <Form.Item name="ip_address" label="IP Address" rules={[{ required: true, message: 'Please enter IP address' }]}>
            <Input placeholder="e.g., 10.0.0.30" />
          </Form.Item>

          <Form.Item name="device_type" label="Device Type" rules={[{ required: true, message: 'Please select device class' }]}>
            <Select placeholder="Select device class">
              <Select.Option value="Router">Router</Select.Option>
              <Select.Option value="Switch">Switch</Select.Option>
              <Select.Option value="Server">Server</Select.Option>
              <Select.Option value="Storage">Storage</Select.Option>
            </Select>
          </Form.Item>

          <Form.Item name="location" label="Physical Rack Location" rules={[{ required: true, message: 'Please specify location' }]}>
            <Input placeholder="e.g., HQ-DataCenter-RackD" />
          </Form.Item>

          <Form.Item name="status" label="Initial Status" initialValue="Active">
            <Select>
              <Select.Option value="Active">Active</Select.Option>
              <Select.Option value="Maintenance">Maintenance</Select.Option>
              <Select.Option value="Inactive">Inactive</Select.Option>
            </Select>
          </Form.Item>

          <Form.Item name="serial_number" label="Serial Number (Optional)">
            <Input placeholder="Leave blank to auto-generate" />
          </Form.Item>

          <Form.Item name="mac_address" label="MAC Address (Optional)">
            <Input placeholder="e.g., 00:1A:2B:3C:4D:63" />
          </Form.Item>

          <Form.Item style={{ textAlign: 'right', marginTop: '24px', marginBottom: 0 }}>
            <Space>
              <Button onClick={() => setIsModalOpen(false)}>Cancel</Button>
              <Button type="primary" htmlType="submit">Register Asset</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

    </ConfigProvider>
  );
}
