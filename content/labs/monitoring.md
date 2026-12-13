---
title: Unified Monitoring System
description: Architecture of a centralized observability stack using Prometheus time-series metrics, Node Exporter, cAdvisor, Alertmanager, Blackbox probes, and Grafana dashboards.
date: 2026-06-06
tags: [Monitoring, Observability, Proxmox, Netdata, Grafana]
---
Running 15+ virtualized workloads, bare-metal storage pools, and IoT appliances without centralized observability is flying blind. When a container leaks memory, an NVMe drive runs hot, or a Cloudflare Tunnel silently drops, you want to know within 30 seconds—not hours later when a service stops responding.

This article details the engineering behind a lightweight, centralized **observability and automated alerting stack** designed to run efficiently within tight bare-metal memory budgets.

---

## 1. Observability Pipeline Architecture

Production observability rests on three pillars: **Metrics & Probe Collection**, **Time-Series Storage**, and **Actionable Alert Routing**. To avoid heavy JVM-based collectors consuming gigabytes of RAM, the stack uses lean Go/C-based exporters feeding **Prometheus**, **Grafana**, and **Alertmanager**.

```mermaid
graph TD
    PM_Host[Proxmox Bare-Metal Host] --> |Node Exporter :9100 + Disk API| Prom[Prometheus TSDB]
    LXCs[LXC Containers & VMs] --> |Node Exporter :9100| Prom
    Endpoints[HTTP / TLS Endpoints] --> |Blackbox Exporter :9115| Prom
    HA[Home Assistant] --> |Power & Temp Sensors| Prom
    Prom --> |PromQL| Grafana[Grafana Dashboards]
    Prom --> |Alert Rules| AM[Alertmanager]
    AM --> |Deduplicated Alerts| Notify[Telegram / ntfy / Email]
```

### Core Pipeline Components

1. **Node Exporter & Host Telemetry**: Lightweight agents deployed across the Proxmox hypervisor and every running LXC container collect CPU, memory, swap pressure, disk I/O wait, filesystem capacity, and network interface errors every 15 seconds.
2. **Blackbox Exporter**: Continuously probes internal and public HTTPS endpoints (status codes, TLS certificate expiry, DNS resolution latency) from the outside in.
3. **Prometheus TSDB**: Scrapes targets on a deterministic 15-second interval, compresses time-series samples on NVMe storage, and evaluates recording/alerting rules in real time.
4. **Grafana**: Provides unified single-pane-of-glass dashboards for hypervisor health, container resource saturation, and historical trend analysis.
5. **Alertmanager**: Deduplicates, groups, and routes firing alerts based on severity and inhibition rules—preventing "alert storms" when a single upstream dependency restarts.

---

## 2. Infrastructure Metrics & SLO Matrix

Every alert in the stack is tied to a concrete failure mode or capacity threshold—eliminating noisy, non-actionable notifications:

| Target Layer | Exporter / Source | Critical Metrics Monitored | Alert Threshold |
|---|---|---|---|
| **Hypervisor (Proxmox)** | Node Exporter + Host API | CPU load, RAM + ZRAM swap saturation, NVMe SMART/wear, rootfs free space | Rootfs > 85%, Swap > 90%, Temp > 75°C |
| **Containers & VMs** | Node Exporter (per LXC) | Memory RSS vs. cgroup limit, OOM kill events, systemd unit state | Service down > 1m, Memory > 90% |
| **External Storage** | Host Mount Probe | `/mnt/hdd6tb` mount presence, SMART health, I/O latency | Mount missing or SMART error |
| **Web & Tunnel Ingress** | Blackbox Exporter | HTTP 2xx/3xx availability, TTFB latency, SSL cert days remaining | Probe fail > 2m, SSL < 14 days |
| **Physical / Power (UPS)** | Battery / Smart Plugs | AC power state, battery charge %, total rack wattage | On battery <= 20% (triggers graceful shutdown) |

---

## 3. Physical, Power & Environmental Telemetry

Hardware reliability starts with physical conditions. Bare-metal servers running in compact spaces are vulnerable to thermal throttling and unexpected power loss:

- **Battery / UPS Watchdog**: A dedicated host systemd service monitors battery discharge state when AC power drops, sending immediate push notifications and triggering an orderly hypervisor shutdown of all guests before battery exhaustion—preventing filesystem corruption.
- **Thermal & Power Monitoring**: Tracking CPU package temperatures, NVMe temperatures, and real-time wattage draw reveals runaway background jobs (e.g., stuck media indexers or heavy container builds) immediately.
- **Auto-Discovery Integration**: A periodic discovery script scans running Proxmox guests, ensures `node_exporter` is active on each container, and dynamically updates dashboards and service catalogs without manual YAML edits.

---

## 4. Alert Routing & Noise Reduction

Dashboards are passive; critical incidents require immediate, low-noise delivery. **Alertmanager** enforces strict routing tiers:

1. **Informational / Warning (Disk > 80%, high transient load)**: Batched and routed to a low-priority notification channel (`ntfy` / digest) with `group_wait: 5m` so transient spikes resolve without waking anyone.
2. **High Severity (Endpoint down, container OOM, tunnel offline)**: Dispatched immediately to Telegram / `ntfy` with exact host, instance, and failing metric values.
3. **Critical Severity (AC power loss, root disk > 92%, thermal threshold)**: High-priority alert with short repeat intervals until resolved, paired with automated remediation scripts (such as graceful shutdown at critical battery levels).

### Keeping Observability Lean

A common mistake in self-hosted monitoring is letting the monitoring stack consume more RAM than the workloads it observes. By disabling redundant log-ingestion agents where `journald` suffices, setting explicit Prometheus retention limits (`--storage.tsdb.retention.time=15d`), and keeping scrape intervals balanced, the entire observability stack runs comfortably inside a modest memory footprint.

---

## 5. Runbook-Driven Incident Response

An alert without a clear remediation path only creates stress. Every high-severity Alertmanager rule in the lab maps to a documented runbook and, where safe, an automated self-healing action:

- **Container Memory Pressure / OOM**: Alert includes the exact LXC ID and RSS memory consumer, allowing immediate `pct exec` inspection or automated service restart via systemd `MemoryMax=` limits.
- **Tunnel / Public Endpoint Down**: Blackbox probe failures distinguish between local service crashes (502 Bad Gateway) and upstream tunnel disconnects, enabling fast recovery without guessing which layer failed.
- **Storage Pool Saturation**: Automated alerts at 80% and 90% give days of runway to prune stale Docker build caches, vacuum SQLite WAL files, or archive cold snapshots to bulk storage before any database write fails.
- **Power & Thermal Protection**: When AC power drops and battery capacity crosses the critical threshold, an automated shutdown sequence cleanly stops running LXCs and VMs before halting the host—eliminating dirty journal replays on reboot.

---

## 6. Frequently Asked Questions (FAQ)

### Why choose Prometheus + Grafana over heavier all-in-one APM suites for homelabs?
Prometheus and Node Exporter are compiled Go binaries with predictable, tiny memory footprints (often tens of megabytes per exporter) and zero JVM overhead. Combined with Grafana and Alertmanager, you get industry-standard PromQL querying and alerting without dedicating 8 GB of RAM just to monitoring.

### How do you prevent alert fatigue in Alertmanager?
Use **`group_by`**, **`group_wait`**, and **`inhibit_rules`**. For example, if the Proxmox host or gateway goes offline, an inhibition rule suppresses downstream "container unreachable" alerts so you receive one root-cause alert instead of twenty symptoms.

---

*Want to see how this infrastructure design translates to enterprise cloud SRE and platform engineering? [Explore my case studies](/case-studies) or [get in touch](/#contact).*
