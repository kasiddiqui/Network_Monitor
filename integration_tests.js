/**
 * Programmatic Integration Test Suite
 * Verifies backend API services, authentication guards, asset lists, and Prometheus query shaping.
 * Run with: node integration_tests.js
 */

const API_BASE = 'http://localhost:5000/api';

async function runTests() {
  console.log('================================================================');
  console.log('🚀 STARTING SYSTEM INTEGRATION TEST SUITE');
  console.log('================================================================');

  let token = '';

  // Test 1: User Login & Token Generation
  try {
    console.log('Test 1: Querying authentication endpoint (POST /api/auth/login)...');
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'adminpassword123' })
    });

    if (!res.ok) {
      throw new Error(`Login failed with status: ${res.status}`);
    }

    const data = await res.json();
    if (!data.token) {
      throw new Error('Authentication response did not return a JWT token.');
    }

    token = data.token;
    console.log('✅ Test 1 Passed: JWT Token successfully generated.');
  } catch (err) {
    console.error('❌ Test 1 Failed:', err.message);
    process.exit(1);
  }

  const authHeaders = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  };

  // Test 2: Fetch Asset Registers (Protected)
  try {
    console.log('\nTest 2: Querying protected asset inventory (GET /api/assets)...');
    const res = await fetch(`${API_BASE}/assets`, {
      headers: authHeaders
    });

    if (!res.ok) {
      throw new Error(`Asset retrieval failed with status: ${res.status}`);
    }

    const assets = await res.json();
    if (!Array.isArray(assets)) {
      throw new Error('Asset list response is not an array.');
    }

    console.log(`✅ Test 2 Passed: Retrieved ${assets.length} assets successfully.`);
    console.log('   Assets found:', assets.map(a => a.name).join(', '));
  } catch (err) {
    console.error('❌ Test 2 Failed:', err.message);
    process.exit(1);
  }

  // Test 3: Register New Hardware Asset
  const mockAsset = {
    name: `edge-switch-test-${Math.floor(Math.random() * 900 + 100)}`,
    ip_address: '10.0.0.99',
    device_type: 'Switch',
    status: 'Active',
    location: 'HQ-DataCenter-RackD',
    serial_number: `SN-TEST-${Math.floor(Math.random() * 90000 + 10000)}`,
    mac_address: '00:1A:2B:CC:DD:EE'
  };

  try {
    console.log(`\nTest 3: Registering new asset via API (POST /api/assets) [Name: ${mockAsset.name}]...`);
    const res = await fetch(`${API_BASE}/assets`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify(mockAsset)
    });

    if (!res.ok) {
      throw new Error(`Asset creation failed with status: ${res.status}`);
    }

    const createdAsset = await res.json();
    if (createdAsset.name !== mockAsset.name) {
      throw new Error(`Returned asset name '${createdAsset.name}' does not match registered name.`);
    }

    console.log('✅ Test 3 Passed: Asset successfully registered and validated.');
  } catch (err) {
    console.error('❌ Test 3 Failed:', err.message);
    process.exit(1);
  }

  // Test 4: Query Prometheus Telemetry Proxy (Shaping check)
  try {
    console.log('\nTest 4: Querying metric proxy API & checking timeseries shaping (GET /api/metrics/proxy)...');
    const res = await fetch(`${API_BASE}/metrics/proxy?metric=device_cpu_utilization&duration=2m`, {
      headers: authHeaders
    });

    if (!res.ok) {
      throw new Error(`Proxy metrics retrieval failed with status: ${res.status}`);
    }

    const shapedData = await res.json();
    
    // Assert structural formatting
    if (shapedData.metric !== 'device_cpu_utilization') {
      throw new Error(`Expected metric 'device_cpu_utilization' but got '${shapedData.metric}'`);
    }
    if (!shapedData.query_range || !shapedData.query_range.start || !shapedData.query_range.end) {
      throw new Error('Metric payload lacks query_range window timestamps.');
    }
    if (!Array.isArray(shapedData.series)) {
      throw new Error('Shaped metric output series is not an array.');
    }

    console.log('✅ Test 4 Passed: Telemetry proxy response structure holds valid shape.');
    console.log('   Metadata summary:', JSON.stringify(shapedData.query_range));
    console.log(`   Series count: ${shapedData.series.length} data streams detected.`);
    
    // Display sample packet details
    if (shapedData.series.length > 0) {
      const sample = shapedData.series[0];
      console.log(`   Sample Stream Tags:`, JSON.stringify(sample.tags));
      console.log(`   Datapoints length: ${sample.datapoints.length} points returned.`);
    }
  } catch (err) {
    console.error('❌ Test 4 Failed:', err.message);
    process.exit(1);
  }

  console.log('\n================================================================');
  console.log('🎉 INTEGRATION TESTS COMPLETED SUCCESSFULLY: ALL CHECKS PASSED');
  console.log('================================================================');
}

// Execute tests
runTests();
