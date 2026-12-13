---
title: Network & Infrastructure Lab
description: Technical breakdown of a self-hosted bare-metal R&D environment using Proxmox VE virtualization, OpenWrt/OPNsense firewall segmentation, VLANs, DNS sinkholing, and Cloudflare Tunnels.
date: 2026-06-06
tags: [Networking, Homelab, Proxmox, OPNsense, Infrastructure]
---
Running a bare-metal virtualization and networking lab is one of the highest-leverage ways for a platform architect to stay sharp on first-principles systems engineering. Instead of treating DNS, TLS termination, BGP/routing, kernel memory pressure, and storage IOPS as abstract cloud checkboxes, a self-hosted lab forces you to own the entire stack—from physical NICs and NVMe wear-leveling up to containerized microservices and zero-trust ingress.

This document details the architecture of my self-hosted infrastructure lab used for DevOps automation, distributed telemetry testing, and local AI workloads.

---

## 1. Virtualization Topology (Proxmox VE)

The compute core runs on **Proxmox VE** on bare-metal x86 hardware, combining **LXC containers** (near-zero overhead, shared kernel, fast snapshots) for lightweight services with full **KVM Virtual Machines** where strict kernel isolation is required.

```mermaid
graph TD
    Hardware[Bare-Metal x86 Host / NVMe + SATA] --> Hypervisor[Proxmox VE Hypervisor]
    Hypervisor --> Router[Edge Gateway / Firewall]
    Hypervisor --> LXC_DNS[AdGuard Home LXC - DNS Sinkhole]
    Hypervisor --> LXC_Central[Central Hub LXC - Reverse Proxy & Observability]
    Hypervisor --> LXC_Apps[Workload LXCs - AI / DevOps / Media]
    Hypervisor --> VM_HA[Home Assistant OS VM]
```

### Storage Tiering & Host Discipline

Mixing high-IOPS databases with bulk archival media on the same spindle destroys system responsiveness. The lab enforces strict **storage tiering**:

- **NVMe Thin Pool (`local-nvme`)**: Reserved for latency-sensitive guest root filesystems, PostgreSQL/SQLite WAL databases, vector indexes, and container build caches.
- **LVM-Thin (`local-lvm`)**: General-purpose VM/LXC disks and OS templates.
- **External USB 3.1 / NAS Archive (Mounted by UUID)**: Bulk photo archives, backups, and media libraries—always mounted by filesystem `UUID` in `/etc/fstab` with `nofail` so a disconnected external drive never blocks hypervisor boot.
- **Memory & Swap Guardrails**: Preserving a dedicated RAM buffer for the hypervisor kernel alongside ZRAM compression prevents guest memory spikes from triggering host-level OOM kills.

---

## 2. Network Segmentation & VLAN Structure

A flat home or lab network is a security liability: a compromised IoT smart plug or experimental container should never be able to reach hypervisor management interfaces. Traffic is segmented across isolated zones with **default-deny inter-VLAN policies**:

| Zone / VLAN | Subnet | Purpose | Device Types | Access Policy |
|---|---|---|---|---|
| **Management** | `10.10.10.0/24` | Infrastructure control plane | Proxmox host, switches, AP management | Restricted; SSH/HTTPS only from Trusted Admin |
| **Trusted LAN** | `10.10.20.0/24` | Primary workstations | Developer laptops, admin devices | Controlled access to lab services |
| **R&D / Lab** | `10.10.30.0/24` | Experimental workloads | CI/CD runners, Docker hosts, AI sandboxes | Outbound internet allowed; blocked from Management |
| **IoT / Appliances** | `10.10.40.0/24` | Smart home & hardware | Cameras, tablets, smart displays | Isolated; local MQTT/RTSP to Home Assistant only |
| **Guest** | `10.10.50.0/24` | Untrusted devices | Visitor phones & laptops | Internet only; zero lateral visibility |

---

## 3. Ingress, DNS & Zero-Trust Remote Access

Exposing raw ports (`22`, `8006`, `3000`) on a residential WAN IP invites constant automated scanning and credential stuffing. The lab uses a **zero-open-inbound-ports** posture:

```text
                  ┌────────────────────┐
                  │      Internet      │
                  └─────────┬──────────┘
                            │ (Zero Open Inbound Ports)
            ┌───────────────┴───────────────┐
            ▼                               ▼
  ┌──────────────────┐            ┌──────────────────┐
  │ Cloudflare Tunnel│            │  WireGuard VPN   │
  │ (Public HTTPS +  │            │ (Private Admin   │
  │  Access/WAF)     │            │  Management)     │
  └────────┬─────────┘            └────────┬─────────┘
           │                               │
           ▼                               ▼
  ┌──────────────────────────────────────────────────┐
  │       Internal Bridge & DNS (AdGuard Home)       │
  └──────────────────────────────────────────────────┘
```

### Core Network Security Controls

- **Local DNS Sinkholing & Split-Horizon Rewrites (AdGuard Home)**: All LAN/LXC DNS queries route through AdGuard Home for ad/tracker blocking and clean internal hostname resolution, with upstream queries encrypted over DNS-over-TLS (DoT) / DNS-over-HTTPS (DoH).
- **Cloudflare Tunnels (`cloudflared`)**: Publicly reachable lab dashboards and prototypes are published via outbound-only Cloudflare Tunnels. The home WAN IP stays hidden behind Cloudflare's Anycast edge, WAF, and Access policies.
- **WireGuard VPN**: Full administrative access to Proxmox, SSH, and internal subnets uses WireGuard with hardware-backed keys—no exposed SSH ports on the internet.
- **Infrastructure-as-Code Monorepo**: Every systemd unit, udev rule, firewall config, and container manifest is version-controlled in a central Git repository so the entire host configuration is auditable and reproducible.

---

## 4. Lessons Learned Operating Bare-Metal Infrastructure

Running a 24/7 bare-metal Proxmox cluster on finite consumer/workstation hardware teaches operational discipline that translates directly to cloud cost and reliability engineering:

- **Never Bind-Mount Unverified External Paths**: If an external USB or NAS drive disconnects and a container writes to the mountpoint directory, it silently fills the host root filesystem (`/`) and crashes the hypervisor. Always use `nofail`, verify mount presence before starting sync jobs, and monitor root disk usage aggressively.
- **RAM Oversubscription Discipline**: Over-allocating memory across 15+ containers eventually forces the host into swap thrashing and unpredictable OOM kills. Set explicit cgroup memory caps per LXC, disable unused prototypes (`onboot=0`), and reserve at least 2.5 GB of unallocated RAM for the Linux kernel and ZRAM.
- **Automate Documentation & Config Snapshots**: Manual wiki pages rot within weeks. A scheduled systemd timer that snapshots `/etc/pve/lxc/*.conf`, network UCI configs, and systemd units into a private Git monorepo guarantees you can rebuild any service from scratch after a hardware failure.

---

## 5. Frequently Asked Questions (FAQ)

### Why use LXC containers alongside VMs on Proxmox VE?
**LXC containers** share the host Linux kernel and boot in ~2 seconds with minimal RAM overhead, making them ideal for running 15+ isolated Linux services on a single host. **KVM VMs** are reserved for workloads that require their own kernel or OS appliance image (like Home Assistant OS or router firewalls).

### How do you expose homelab services safely without port forwarding?
Use **Cloudflare Tunnels** (`cloudflared`) for HTTP/HTTPS web apps—because the tunnel initiates an *outbound* connection to Cloudflare's edge, you leave zero inbound ports open on your router. For raw SSH or private admin access, use **WireGuard** or Tailscale.

---

*Interested in bare-metal systems engineering, Proxmox automation, or resilient cloud-hybrid architectures? Check out the [Unified Monitoring System](/monitoring/) or [get in touch](/#contact).*
