---
title: Salesforce ↔ SAP Integration Architecture
description: Enterprise integration patterns, event-driven orchestration, and decoupled queueing mechanisms to connect Salesforce CRM and SAP ERP (ECC & S/4HANA) without transaction locks or governor limit failures.
date: 2026-06-06
tags: [Salesforce, SAP, Integration, Architecture, Event-Driven]
---
Connecting **Salesforce CRM** with **SAP ERP** (whether legacy **SAP ECC** or modern **SAP S/4HANA**) is one of the highest-stakes integration challenges in enterprise architecture. Salesforce operates as a multi-tenant, governor-limited cloud platform optimized for customer engagement, while SAP serves as the system of record for financials, inventory, pricing, and fulfillment.

When these two systems are wired together with naive point-to-point synchronous calls, a single SAP maintenance window, slow BAPI response, or sudden order spike cascades directly into Apex CPU timeouts, row-locking exceptions (`UNABLE_TO_LOCK_ROW`), and lost revenue. This architectural blueprint outlines the production patterns used to decouple Salesforce and SAP at enterprise scale while preserving strict transactional integrity.

---

## 1. Architectural Topology & Event-Driven Patterns

Direct point-to-point connections between Salesforce and SAP create tight coupling, making the system fragile, difficult to scale, and prone to failures during ERP maintenance windows. The production-grade architecture leverages an **Event-Driven Integration Layer** utilizing middleware (e.g., MuleSoft Anypoint, SAP Integration Suite, or Azure Integration Services) backed by a durable message broker (Apache Kafka or AWS EventBridge / SQS).

```mermaid
graph LR
    Salesforce[Salesforce CRM] --> |Publish Event| PlatformEvents[Salesforce Platform Events / CDC]
    PlatformEvents --> |gRPC / Pub/Sub API| Middleware[Integration Middleware]
    Middleware --> |Publish Event| Kafka[Message Broker / Kafka]
    Kafka --> |Subscribe & Process| SAP_Adapter[SAP OData / RFC Connector]
    SAP_Adapter --> SAP[SAP ECC / S/4HANA]
    SAP --> |IDoc / Event Mesh| Middleware
    Middleware --> |Composite / Bulk API 2.0| Salesforce
```

### Strategic Integration Patterns

- **Pub/Sub (Publish-Subscribe) via Salesforce Pub/Sub API**: Salesforce publishes **Platform Events** (e.g., `Order_Created__e`) or **Change Data Capture (CDC)** events when business records commit. Middleware subscribes via the gRPC-based Pub/Sub API using replay IDs, ensuring zero message loss even if the middleware restarts.
- **Asynchronous Fire-and-Forget**: For non-blocking processes (customer master updates, order submission to fulfillment, invoice status sync), Salesforce fires the event after database commit (`EventBus.publish`) and immediately releases thread and callout resources without waiting for SAP's acknowledgement.
- **Synchronous Request-Reply (OData / RFC)**: Reserved strictly for interactive UI moments where real-time ERP truth is mandatory—such as live Available-to-Promise (ATP) inventory checks or real-time credit limit checks during checkout. These use RESTful **OData v4/v2 services** exposed via **SAP Gateway** (or SAP Integration Suite) with aggressive timeouts and fallback UI states.
- **Claim Check Pattern for Large Payloads**: Platform Events have a 1 MB payload limit and daily event allocation limits. For complex orders with hundreds of line items or attachments, the event carries only the `OrderId`, `EventType`, and `CorrelationId`. The middleware then calls back into Salesforce's REST/Composite API to hydrate the full payload.

---

## 2. SAP ECC vs. S/4HANA: Choosing the Right Protocol

Enterprise landscapes rarely run a single uniform version of SAP. Many global organizations run hybrid estates during multi-year S/4HANA migrations. Your middleware abstraction layer must shield Salesforce from underlying SAP protocol differences:

| SAP System | Recommended Outbound (SAP → SF) | Recommended Inbound (SF → SAP) | Key Tradeoff |
|---|---|---|---|
| **SAP S/4HANA Cloud / On-Prem** | SAP Event Mesh / Business Events | OData v4 / v2 REST APIs | Clean REST semantics, native JSON, easier cloud auth (OAuth 2.0) |
| **SAP ECC 6.0** | IDocs (ALE/EDI) or SAP PI/PO | BAPI / RFC over JCo or OData via Gateway | Stateful RFC connections require strict connection pooling |
| **SAP BW / Analytics** | ODP / CDS Views | Bulk Data Extract (Azure Data Factory / Snowflake) | Never route analytical queries through transactional CRM APIs |

By terminating SAP-specific protocols (IDocs, BAPIs, RFCs) inside the integration middleware and exposing canonical JSON schemas to Salesforce, you can migrate from SAP ECC to S/4HANA without rewriting a single line of Salesforce Apex or Lightning Web Component code.

---

## 3. Real-Time vs. Batch Sync Matrix

Enterprise data synchronization requires balancing low latency with system resource preservation. Over-engineering everything as "real-time" exhausts Salesforce API limits and saturates SAP dialog work processes.

| Data Domain | Synchronization Type | Trigger Mechanism | Middleware Pattern | Key Concern |
|---|---|---|---|---|
| **Customer Master (Account)** | Bi-directional, Near-Real-Time | Account Save / SAP DEBMAS IDoc | ESB + MDM Survivorship Rules | Duplicate prevention & golden-record ownership |
| **Inventory / ATP Status** | Synchronous Query (Cached) | LWC Load / Checkout Event | OData API Gateway + Redis TTL Cache | High concurrency & SAP dialog process saturation |
| **Sales Orders & Fulfillment** | Event-Driven Async | Platform Event (`Order_Submitted__e`) | Apache Kafka + Idempotent Consumer | Out-of-order execution & partial line-item failures |
| **Pricing & Material Catalog** | Batch Job (Nightly / Delta) | Cron Trigger / SFTP / CDS View | Salesforce Bulk API 2.0 | Large payload volume & `UNABLE_TO_LOCK_ROW` |
| **Invoices & Credit Memos** | Event-Driven / Micro-Batch | SAP Billing Document Event | Middleware Upsert by External ID | Currency precision & fiscal period locks |

### Avoiding Salesforce Governor Limits & Row Locks

A classic failure mode in Salesforce–SAP integrations is triggering **row-locking errors** when SAP sends parallel updates for multiple child records (e.g., 50 `OrderItem` updates) that all roll up to the same parent `Account` or `Order`:

1. **Never make synchronous HTTP callouts inside Apex Triggers**: Triggers cannot perform callouts directly, and queuing `@future` or `Queueable` jobs per record quickly hits the 50-callout-per-transaction or async queue depth limits during bulk loads. Publish Platform Events in bulk instead.
2. **Use Salesforce Bulk API 2.0 for >2,000 records**: For nightly product catalog, pricebook, or historical invoice loads, Bulk API 2.0 automatically chunks batches and manages parallel vs. serial mode to prevent parent-record lock contention.
3. **Cache volatile SAP reads at the middleware layer**: If 500 sales reps open the same high-demand SKU in Lightning Experience, cache the SAP ATP inventory response in Redis (with a 30–60 second TTL) inside the middleware instead of firing 500 identical RFC calls into SAP.

---

## 4. Resilience, Idempotency & Error Recovery

In a distributed architecture across two enterprise clouds, partial failures are guaranteed. Resilience must be engineered into the messaging and persistence layers—never left to manual spreadsheet reconciliation.

### The Recovery Pipeline

```mermaid
flowchart TD
    Event[Incoming Sync Event] --> Idempotency{Already Processed?}
    Idempotency -->|Yes| Skip[Return 200 / Ack Duplicate]
    Idempotency -->|No| Process[Transform & Call Target API]
    Process -->|Success| StoreKey[Persist Idempotency Key + Ack]
    Process -->|Transient 5xx / Timeout| Retry[Retry Queue with Exponential Backoff]
    Retry --> Process
    Process -->|4xx Validation / Max Retries| DLQ[Dead Letter Queue - DLQ]
    DLQ --> Alert[PagerDuty / Slack / Jira Alert]
    Alert --> Replay[Fix Data & Replay Event]
```

### Four Non-Negotiable Resilience Controls

1. **Idempotency Keys**: Networks retry, and Pub/Sub guarantees *at-least-once* delivery. Every outbound message must carry a deterministic `CorrelationId` / `IdempotencyKey` (for example, `SF-{OrderId}-{EventUuid}`). Middleware and SAP Z-tables or BAPI wrappers check this key before creating a Sales Order, preventing duplicate orders in SAP if an acknowledgement times out.
2. **Sequence Numbers for Out-of-Order Events**: When a customer updates an address twice in 3 seconds, network jitter can deliver Event #2 before Event #1. Include a monotonic `LastModifiedTimestamp` or sequence counter in the payload so the consumer discards stale updates instead of overwriting newer data.
3. **Exponential Backoff with Jitter**: If SAP is temporarily unreachable (e.g., Sunday maintenance), the middleware retries at increasing intervals (2s, 4s, 8s, 16s, 32s) with randomized jitter to prevent a thundering herd when SAP comes back online.
4. **Dead Letter Queue (DLQ) & Circuit Breakers**: Events that fail schema validation or exhaust max retries route to a DLQ with full payload context and error codes, triggering an actionable alert. If SAP error rates exceed 50% over 60 seconds, a **Circuit Breaker** trips—pausing outbound calls and buffering events safely in Kafka until SAP health recovers.

---

## 5. Security, Governance & Compliance

Data exchanged between CRM and ERP contains PII, banking details, tax identifiers, and commercial pricing. Security is enforced across transport, identity, and observability:

- **OAuth 2.0 + Mutual TLS (mTLS)**: Service-to-service handshakes between Salesforce (via Named Credentials), Middleware, and SAP Gateway enforce X.509 client certificates alongside short-lived OAuth 2.0 JWT Bearer tokens.
- **Private Network Peering**: SAP ERP should never be exposed to the public internet. Middleware connects to on-premise or private-cloud SAP instances over **AWS Direct Connect**, **Azure ExpressRoute**, or redundant **IPSec VPNs** with strict IP allowlisting.
- **External IDs as Immutable Keys**: Store the SAP Customer Number (`KUNNR`) and SAP Order Number (`VBELN`) as indexed **External ID** fields in Salesforce. Never match records on mutable fields like Account Name or Email.
- **PII Redaction in Logs**: Middleware and SIEM logs must mask IBANs, tax IDs, and customer emails before shipping telemetry to Datadog, Splunk, or Elastic.

---

## 6. Frequently Asked Questions (FAQ)

### Can SAP integrate with Salesforce without middleware?
Technically, Salesforce can call SAP Gateway OData endpoints directly using Apex HTTP callouts and Named Credentials. However, for anything beyond simple read-only lookups, skipping middleware creates severe risks: you lose durable queuing during SAP downtime, lack dead-letter replay, cannot easily transform IDocs/RFCs, and risk hitting Salesforce concurrent callout limits. A lightweight event broker or middleware layer is strongly recommended for production workloads.

### Should Salesforce or SAP own the Customer Master record?
In most B2B enterprises, **SAP owns financial/billing master data** (Sold-To, Bill-To, Payer, Credit Limit, Tax Classification), while **Salesforce owns sales/engagement data** (Leads, Contacts, Opportunities, Marketing Consent). Use a clear **field-level survivorship matrix** so each system only overwrites the fields it owns, avoiding infinite bi-directional update loops.

### How do you prevent infinite sync loops in bi-directional integrations?
Use a dedicated **Integration User** profile in Salesforce and a dedicated service user in SAP. Configure Salesforce triggers/CDC filters and SAP change pointers to ignore updates originated by the Integration User, or stamp an `Origin_System__c` / correlation flag on the transaction.

---

*Designing a Salesforce–SAP integration or rescuing a struggling ERP–CRM rollout? [Explore my enterprise case studies](/case-studies) or [get in touch](/#contact) to discuss your architecture.*
