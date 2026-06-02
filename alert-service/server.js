const fs = require('fs');
const path = require('path');
const axios = require('axios');

const RULES_PATH = path.join(__dirname, 'rules.json');
const PROMETHEUS_URL = process.env.PROMETHEUS_URL || 'http://prometheus:9090';
const SCRAPE_INTERVAL_MS = 30000; // 30 seconds

// Read rules
let rules = [];
try {
  rules = JSON.parse(fs.readFileSync(RULES_PATH, 'utf8'));
  console.log(`Alerting service loaded ${rules.length} rules.`);
} catch (err) {
  console.error('Failed to read rules.json config file:', err.message);
  process.exit(1);
}

// Track active alerts to avoid notification spam
const activeAlerts = {};

// ==========================================
// 1. PAYLOAD FORMATTING ENGINES
// ==========================================

// Slack Block Kit Formatter
function formatSlackPayload(rule, value, instanceDetails) {
  const color = rule.severity === 'Critical' ? '#ff007f' : '#ff9f43';
  const emoji = rule.severity === 'Critical' ? '🚨' : '⚠️';
  
  return {
    text: `${emoji} ALERT FIRED: ${rule.name}`,
    attachments: [
      {
        color: color,
        fallback: `Alert: ${rule.name} - Current Value: ${value}`,
        blocks: [
          {
            type: "header",
            text: {
              type: "plain_text",
              text: `${emoji} Telemetry Alarm Triggered`,
              emoji: true
            }
          },
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: `*Rule:* \`${rule.name}\`\n*Description:* ${rule.description}`
            }
          },
          {
            type: "section",
            fields: [
              { "type": "mrkdwn", "text": `*Current Value:* \`${value}\`` },
              { "type": "mrkdwn", "text": `*Threshold:* \`${rule.operator} ${rule.threshold}\`` },
              { "type": "mrkdwn", "text": `*Severity:* \`${rule.severity}\`` },
              { "type": "mrkdwn", "text": `*Triggered Time:* \`${new Date().toISOString()}\`` }
            ]
          },
          {
            type: "context",
            elements: [
              {
                type: "mrkdwn",
                text: `*Target instance details:* ${JSON.stringify(instanceDetails)}`
              }
            ]
          }
        ]
      }
    ]
  };
}

// Rich Email HTML Formatter
function formatEmailPayload(rule, value, instanceDetails) {
  const color = rule.severity === 'Critical' ? '#ff007f' : '#ff9f43';
  const severityLabel = rule.severity.toUpperCase();

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        .card { font-family: 'Inter', Arial, sans-serif; max-width: 600px; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; }
        .header { background-color: ${color}; color: #ffffff; padding: 20px; font-size: 1.5rem; font-weight: bold; }
        .content { padding: 20px; color: #2d3748; line-height: 1.6; }
        .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 20px 0; background-color: #f7fafc; padding: 15px; border-radius: 6px; }
        .grid-item { font-size: 0.9rem; }
        .footer { background-color: #f7fafc; padding: 15px; text-align: center; font-size: 0.75rem; color: #a0aec0; border-top: 1px solid #e2e8f0; }
        code { background-color: #edf2f7; padding: 2px 6px; border-radius: 4px; font-family: monospace; font-size: 0.9rem; }
      </style>
    </head>
    <body>
      <div class="card">
        <div class="header">
          [NOC ALARM] ${severityLabel}: ${rule.name}
        </div>
        <div class="content">
          <p>Dear System Operator,</p>
          <p>The alerting engine has detected a telemetry threshold violation on your network interface:</p>
          <blockquote><strong>${rule.description}</strong></blockquote>
          <div class="grid">
            <div class="grid-item"><strong>Current Value:</strong> <code>${value}</code></div>
            <div class="grid-item"><strong>Rule Condition:</strong> <code>${rule.operator} ${rule.threshold}</code></div>
            <div class="grid-item"><strong>Severity:</strong> <code>${rule.severity}</code></div>
            <div class="grid-item"><strong>Triggered At:</strong> <code>${new Date().toISOString()}</code></div>
          </div>
          <p><strong>Device Context:</strong></p>
          <pre style="background: #edf2f7; padding: 10px; border-radius: 6px; font-size: 0.85rem;">${JSON.stringify(instanceDetails, null, 2)}</pre>
          <p>Please check the network management panel and Grafana graphs to mitigate this issue immediately.</p>
        </div>
        <div class="footer">
          Automated Alarm System &bull; Network Control Operations
        </div>
      </div>
    </body>
    </html>
  `;

  return {
    to: "noc-alerts@networkmonitor.local",
    subject: `[ALERT] ${severityLabel}: ${rule.name}`,
    html: html,
    text: `ALERT FIRED: ${rule.name}\nValue: ${value}\nSeverity: ${rule.severity}\nTime: ${new Date().toISOString()}\nDetails: ${JSON.stringify(instanceDetails)}`
  };
}

// WhatsApp API Formatter
function formatWhatsAppPayload(rule, value, instanceDetails) {
  const emoji = rule.severity === 'Critical' ? '🚨' : '⚠️';
  const instanceSummary = instanceDetails.device_name || instanceDetails.instance || 'network-node';
  
  const body = `*${emoji} NETWORK ALARM DETECTED*
  
*Alarm:* ${rule.name}
*Target:* ${instanceSummary}
*Value:* \`${value}\`
*Condition:* \`${rule.operator} ${rule.threshold}\`
*Severity:* *${rule.severity.toUpperCase()}*

*Details:* ${rule.description}
*Time:* ${new Date().toISOString()}`;

  return {
    to: "whatsapp:+14155250000", // target NOC WhatsApp number
    body: body
  };
}

// Dispatch Alarms (Logs them nicely in mock-style)
function dispatchAlerts(rule, value, instanceDetails) {
  const alertId = `${rule.id}_${instanceDetails.device_name || instanceDetails.instance || 'global'}`;
  
  // Prevent spamming notification if it's already active
  if (activeAlerts[alertId]) {
    return;
  }
  
  activeAlerts[alertId] = {
    rule,
    value,
    instanceDetails,
    triggeredAt: new Date()
  };

  console.log(`\n=============================================================================`);
  console.log(`🔥 ALERT DETECTED: [${rule.severity}] ${rule.name} (Value: ${value})`);
  console.log(`=============================================================================`);

  if (rule.channels.includes('slack')) {
    const slackPayload = formatSlackPayload(rule, value, instanceDetails);
    console.log(`💬 [SLACK WEBHOOK PAYLOAD]`);
    console.log(JSON.stringify(slackPayload, null, 2));
  }

  if (rule.channels.includes('email')) {
    const emailPayload = formatEmailPayload(rule, value, instanceDetails);
    console.log(`\n📧 [EMAIL SMTP PAYLOAD]`);
    console.log(JSON.stringify(emailPayload, null, 2));
  }

  if (rule.channels.includes('whatsapp')) {
    const whatsappPayload = formatWhatsAppPayload(rule, value, instanceDetails);
    console.log(`\n🟢 [WHATSAPP TWILIO PAYLOAD]`);
    console.log(whatsappPayload.body);
  }
  console.log(`=============================================================================\n`);
}

// Dispatch Alert Resolution
function dispatchResolution(alertId) {
  const alertInfo = activeAlerts[alertId];
  if (!alertInfo) return;

  console.log(`\n=============================================================================`);
  console.log(`✅ ALERT RESOLVED: ${alertInfo.rule.name}`);
  console.log(`Resolved At: ${new Date().toISOString()}`);
  console.log(`=============================================================================\n`);

  delete activeAlerts[alertId];
}

// ==========================================
// 2. CORE EVALUATOR ENGINES
// ==========================================

// Checks value comparison against rule operator
defCheckValue = (val, operator, threshold) => {
  switch (operator) {
    case '>': return val > threshold;
    case '<': return val < threshold;
    case '==': return val === threshold;
    case '>=': return val >= threshold;
    case '<=': return val <= threshold;
    default: return false;
  }
};

// Main Scrape Poller Function
async function checkTelemetryAlerts() {
  console.log(`[${new Date().toISOString()}] Initiating Prometheus alert check...`);

  for (const rule of rules) {
    try {
      const promUrl = `${PROMETHEUS_URL}/api/v1/query`;
      const response = await axios.get(promUrl, {
        params: { query: rule.query },
        timeout: 2500
      });

      const results = response.data.data.result;
      
      // Keep track of evaluated IDs to clear resolved ones later
      const evaluatedIdsThisRun = new Set();

      if (results && results.length > 0) {
        results.forEach(res => {
          const value = parseFloat(res.value[1]);
          const metricTags = res.metric;
          const alertId = `${rule.id}_${metricTags.device_name || metricTags.instance || 'global'}`;
          evaluatedIdsThisRun.add(alertId);

          if (defCheckValue(value, rule.operator, rule.threshold)) {
            dispatchAlerts(rule, value, metricTags);
          } else if (activeAlerts[alertId]) {
            dispatchResolution(alertId);
          }
        });
      }

      // Check if any active alerts of this rule type disappeared completely (implied resolution)
      Object.keys(activeAlerts).forEach(activeId => {
        if (activeId.startsWith(rule.id) && !evaluatedIdsThisRun.has(activeId)) {
          dispatchResolution(activeId);
        }
      });

    } catch (err) {
      console.warn(`Prometheus API down at ${PROMETHEUS_URL} (${err.message}). Executing synthetic threshold simulation...`);
      runSyntheticSimulation(rule);
    }
  }
}

// Fallback Synthetic Rule Simulation
function runSyntheticSimulation(rule) {
  // Mock data simulation that violates thresholds to display payload formatting
  let mockValue = 0;
  let mockTags = {};

  if (rule.id === 'sophos_firewall_cpu_high') {
    mockValue = 94.65; // Violates > 90% CPU limit
    mockTags = { device_name: 'sophos-fw-primary', device_type: 'Firewall', brand: 'Sophos', location: 'HQ-DataCenter-RackA' };
  } else if (rule.id === 'apex_otp_failure_rate_high') {
    mockValue = 6.84; // Violates > 5% failure limit
    mockTags = { instance: 'apex-otp-gateway-rds', brand: 'OracleAPEX', workspace: 'HR_PROD' };
  } else if (rule.id === 'hp_storage_pool_capacity_low') {
    mockValue = 8.35; // Violates < 10% free limit
    mockTags = { pool_name: 'hp-san-pool-01', brand: 'HP', device_type: 'Storage', location: 'Remote-DR-Site' };
  }

  const alertId = `${rule.id}_${mockTags.device_name || mockTags.instance || 'global'}`;
  
  if (defCheckValue(mockValue, rule.operator, rule.threshold)) {
    dispatchAlerts(rule, mockValue, mockTags);
  }
}

// Bootstrapping the Alert Loop
console.log('Telemetry Alerting Microservice started.');
checkTelemetryAlerts(); // Run immediately on start
setInterval(checkTelemetryAlerts, SCRAPE_INTERVAL_MS);
