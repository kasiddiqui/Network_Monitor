import argparse
import sys

# ==============================================================================
# DEFAULT PARAMETERS & MAPPINGS
# ==============================================================================
DEFAULT_INTERVALS = {
    "vsphere": "60s",
    "oracledb": "15s",
    "snmp": "30s",
    "blackbox": "15s"
}

SNMP_COMMUNITY = "public"
SNMP_OIDS = {
    "hostname": ".1.3.6.1.2.1.1.5.0",
    "cisco_cpu_5sec": ".1.3.6.1.4.1.9.9.109.1.1.1.1.5",
    "cisco_mem_used": ".1.3.6.1.4.1.9.9.48.1.1.1.5",
    "cisco_mem_free": ".1.3.6.1.4.1.9.9.48.1.1.1.6",
    "hp_cpu_1min": ".1.3.6.1.4.1.11.2.14.11.5.1.9.6.1.0",
    "hp_mem_free": ".1.3.6.1.4.1.11.2.14.11.5.1.9.6.2.0",
    "ifName": ".1.3.6.1.2.1.31.1.1.1.1",
    "ifInOctets": ".1.3.6.1.2.1.2.2.1.10",
    "ifOutOctets": ".1.3.6.1.2.1.2.2.1.16"
}

# ==============================================================================
# CONFIG GENERATION LOGIC
# ==============================================================================

def generate_prometheus_config(args):
    """
    Generates a YAML string representing the Prometheus configuration.
    """
    snmp_targets_yaml = "\n".join([f"          - '{t}'" for t in args.snmp_targets])
    
    yaml_str = f"""# ==============================================================================
# Prometheus Dynamic Scrape Configuration File
# Generated dynamically via config_generator.py
# ==============================================================================

global:
  scrape_interval: 15s
  evaluation_interval: 15s

scrape_configs:
  # 1) VMware vSphere Exporter Scrape
  - job_name: 'vmware-vsphere'
    scrape_interval: {args.vsphere_interval}
    static_configs:
      - targets: ['{args.vsphere_exporter}']

  # 2) OracleDB Exporter Scrape
  - job_name: 'oracledb'
    scrape_interval: {args.oracledb_interval}
    static_configs:
      - targets: ['{args.oracledb_exporter}']

  # 3) Cisco/HP SNMP Metrics (via snmp_exporter)
  - job_name: 'snmp'
    scrape_interval: {args.snmp_interval}
    metrics_path: /snmp
    static_configs:
      - targets:
{snmp_targets_yaml}
        labels:
          community: '{args.snmp_community}'
    relabel_configs:
      - source_labels: [__address__]
        target_label: __param_target
      - source_labels: [__param_target]
        target_label: instance
      - target_label: __address__
        replacement: '{args.snmp_exporter}'

  # 4) HTTP Blackbox Exporter (pointing to APEX)
  - job_name: 'blackbox-apex-http'
    scrape_interval: {args.blackbox_interval}
    metrics_path: /probe
    params:
      module: [http_2xx]
    static_configs:
      - targets:
          - '{args.apex_url}'
    relabel_configs:
      - source_labels: [__address__]
        target_label: __param_target
      - source_labels: [__param_target]
        target_label: instance
      - target_label: __address__
        replacement: '{args.blackbox_exporter}'
"""
    return yaml_str


def generate_telegraf_config(args):
    """
    Generates a TOML string representing the Telegraf configuration.
    """
    snmp_targets_toml = ", ".join([f'"{t}"' for t in args.snmp_targets])
    
    toml = f"""# ==============================================================================
# Telegraf Dynamic Configuration File
# Generated dynamically via config_generator.py
# ==============================================================================

[agent]
  interval = "15s"
  round_interval = true
  metric_batch_size = 1000
  metric_buffer_limit = 10000
  collection_jitter = "0s"
  flush_interval = "10s"
  flush_jitter = "0s"
  precision = ""
  hostname = ""
  omit_hostname = false

# ==============================================================================
# OUTPUT PLUGINS (Dual-TSDB Target Outputs)
# ==============================================================================

# 1. Prometheus Client Listener (for scraper)
[[outputs.prometheus_client]]
  listen = ":9273"
  path = "/metrics"
  expiration_interval = "60s"

# 2. InfluxDB v2 output
[[outputs.influxdb_v2]]
  urls = ["{args.influx_url}"]
  token = "{args.influx_token}"
  organization = "{args.influx_org}"
  bucket = "{args.influx_bucket}"

# ==============================================================================
# INPUT PLUGINS
# ==============================================================================

# 1. VMware vSphere Plugin (Scrapes vCenter API directly)
[[inputs.vsphere]]
  vcenters = ["{args.vcenter_sdk_url}"]
  username = "{args.vcenter_user}"
  password = "{args.vcenter_pass}"
  insecure_skip_verify = true
  force_discover_on_init = true
  interval = "{args.vsphere_interval}"

  # Collect host and vm summaries (standard vSphere configuration)
  host_metric_include = [
    "cpu.usage.average",
    "mem.usage.average",
    "net.transmitted.average",
    "net.received.average"
  ]
  vm_metric_exclude = ["*"]
  datastore_metric_exclude = ["*"]

# 2. Oracle Database Plugin
[[inputs.oracle]]
  servers = ["{args.oracle_dsn}"]
  interval = "{args.oracledb_interval}"

# 3. SNMP Plugin (Configured with specific Cisco/HP OIDs)
[[inputs.snmp]]
  agents = [{snmp_targets_toml}]
  version = 2
  community = "{args.snmp_community}"
  interval = "{args.snmp_interval}"
  timeout = "5s"
  retries = 3

  # System Hostname Tag
  [[inputs.snmp.field]]
    name = "hostname"
    oid = "{SNMP_OIDS['hostname']}"
    is_tag = true

  # Cisco CPU and Memory Fields
  [[inputs.snmp.field]]
    name = "cisco_cpu_5sec"
    oid = "{SNMP_OIDS['cisco_cpu_5sec']}"

  [[inputs.snmp.field]]
    name = "cisco_mem_used"
    oid = "{SNMP_OIDS['cisco_mem_used']}"

  [[inputs.snmp.field]]
    name = "cisco_mem_free"
    oid = "{SNMP_OIDS['cisco_mem_free']}"

  # HP Switch CPU and Memory Fields
  [[inputs.snmp.field]]
    name = "hp_cpu_1min"
    oid = "{SNMP_OIDS['hp_cpu_1min']}"

  [[inputs.snmp.field]]
    name = "hp_mem_free"
    oid = "{SNMP_OIDS['hp_mem_free']}"

  # MIB-II Interface Stats
  [[inputs.snmp.table]]
    name = "interface"
    inherit_tags = ["hostname"]
    [[inputs.snmp.table.field]]
      name = "ifName"
      oid = "{SNMP_OIDS['ifName']}"
      is_tag = true
    [[inputs.snmp.table.field]]
      name = "ifInOctets"
      oid = "{SNMP_OIDS['ifInOctets']}"
    [[inputs.snmp.table.field]]
      name = "ifOutOctets"
      oid = "{SNMP_OIDS['ifOutOctets']}"

# 4. HTTP Response Plugin (Synthetic endpoint checks pointing to Oracle APEX)
[[inputs.http_response]]
  urls = ["{args.apex_url}"]
  interval = "{args.blackbox_interval}"
  response_timeout = "5s"
  method = "GET"
  follow_redirects = true
  response_status_code = 200
"""
    return toml

# ==============================================================================
# MAIN COMMAND LINE CLI
# ==============================================================================

def main():
    parser = argparse.ArgumentParser(
        description="Telemetry configuration generator for Telegraf & Prometheus.",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter
    )

    # VMware Exporter Parameters
    parser.add_argument("--vsphere-exporter", default="vsphere-exporter:9273", help="vSphere Prometheus Exporter host:port")
    parser.add_argument("--vcenter-sdk-url", default="https://vcenter.local/sdk", help="vSphere SDK endpoint URL")
    parser.add_argument("--vcenter-user", default="administrator@vsphere.local", help="vCenter username")
    parser.add_argument("--vcenter-pass", default="password123", help="vCenter password")
    parser.add_argument("--vsphere-interval", default=DEFAULT_INTERVALS["vsphere"], help="vSphere scrape interval")

    # OracleDB Parameters
    parser.add_argument("--oracledb-exporter", default="oracledb-exporter:9161", help="OracleDB Prometheus Exporter host:port")
    parser.add_argument("--oracle-dsn", default="system/oraclepassword123@oracle-db:1521/XE", help="OracleDB connection string (Telegraf DSN format)")
    parser.add_argument("--oracledb-interval", default=DEFAULT_INTERVALS["oracledb"], help="OracleDB scrape interval")

    # SNMP Parameters
    parser.add_argument("--snmp-exporter", default="snmp-exporter:9116", help="SNMP Prometheus Exporter host:port")
    parser.add_argument("--snmp-targets", nargs="+", default=["10.0.0.1", "10.0.0.10"], help="List of SNMP agent IP addresses")
    parser.add_argument("--snmp-community", default=SNMP_COMMUNITY, help="SNMP Read Community string")
    parser.add_argument("--snmp-interval", default=DEFAULT_INTERVALS["snmp"], help="SNMP scrape interval")

    # HTTP / APEX Blackbox Parameters
    parser.add_argument("--blackbox-exporter", default="blackbox-exporter:9115", help="Prometheus Blackbox Exporter host:port")
    parser.add_argument("--apex-url", default="http://mock-apex:8080/ords/workspace/monitor/devices", help="Target APEX URL for HTTP checks")
    parser.add_argument("--blackbox-interval", default=DEFAULT_INTERVALS["blackbox"], help="HTTP probe interval")

    # InfluxDB Destination Parameters
    parser.add_argument("--influx-url", default="http://influxdb:8086", help="InfluxDB API target URL")
    parser.add_argument("--influx-token", default="network-monitor-secret-admin-token", help="InfluxDB admin/write token")
    parser.add_argument("--influx-org", default="network_monitor_org", help="InfluxDB target organization")
    parser.add_argument("--influx-bucket", default="network_monitor_bucket", help="InfluxDB target bucket")

    # Output filenames
    parser.add_argument("--prom-output", default="prometheus.generated.yml", help="Path to save generated Prometheus config")
    parser.add_argument("--tele-output", default="telegraf.generated.conf", help="Path to save generated Telegraf config")

    args = parser.parse_args()

    # Generate configs
    prom_yaml = generate_prometheus_config(args)
    tele_toml = generate_telegraf_config(args)

    # Write Prometheus Config File
    try:
        with open(args.prom_output, 'w') as pf:
            pf.write(prom_yaml)
        print(f"Successfully generated Prometheus configuration: {args.prom_output}")
    except Exception as e:
        print(f"Error writing Prometheus config: {e}", file=sys.stderr)
        sys.exit(1)

    # Write Telegraf Config File
    try:
        with open(args.tele_output, 'w') as tf:
            tf.write(tele_toml)
        print(f"Successfully generated Telegraf configuration: {args.tele_output}")
    except Exception as e:
        print(f"Error writing Telegraf config: {e}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
