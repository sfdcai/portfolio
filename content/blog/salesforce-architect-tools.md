---
title: Free Salesforce Architect & Developer Tools (ID Converter, Apex Cron, SOQL & Error Decoder)
date: 2026-12-12
tags: [Salesforce, Tools, Apex, SOQL, DevOps]
description: A practical guide to five free, zero-login Salesforce engineering utilities—15-to-18 ID Converter, Apex Error Decoder, Apex Cron Generator, SOQL Formatter, and sfdx-toolkit—built for daily architecture and debugging workflows.
---
Every Salesforce Technical Architect and Senior Developer loses hours each month to small, repetitive friction: converting 15-character report IDs to 18-character API IDs, decoding cryptic `System.LimitException` stack traces, debugging why a 7-field Apex `System.schedule` cron expression rejected a valid Unix cron, or untangling a 40-line nested SOQL query in a Pull Request.

To eliminate that daily friction without pasting sensitive enterprise metadata into ad-heavy third-party sites, I built a suite of **free, 100% client-side Salesforce engineering utilities** at [tools.amitbhardwaj.co.uk](https://tools.amitbhardwaj.co.uk/) alongside the open-architecture [sfdx-toolkit Internal Developer Platform](https://toolkit.amitbhardwaj.co.uk/). Nothing is sent to a backend server—every calculation runs locally in your browser.

---

## 1. Salesforce 15-to-18 Character ID Converter

Salesforce uses two representations for every record ID: a **15-character case-sensitive ID** (commonly exported from classic reports and URLs) and an **18-character case-insensitive ID** (returned by SOAP/REST APIs, Data Loader, and Apex).

### Why 15-Character IDs Break Excel & External Integrations
Standard spreadsheet tools like Microsoft Excel `VLOOKUP` / `XLOOKUP`, SQL Server default collations, and case-insensitive dictionaries treat `0015g00000AbCdE` and `0015g00000abcde` as identical. If you match records on 15-character IDs in Excel or an external warehouse, you risk **silent data corruption and mismatched parent-child lookups**.

The 18-character version appends a 3-character Base32 checksum computed from the uppercase positions of the three 5-character chunks in the 15-character ID.

- **Launch the tool:** [Salesforce 15 ↔ 18 ID Converter](https://tools.amitbhardwaj.co.uk/salesforce/id-converter/)
- **Key features:** Bulk paste hundreds of IDs from CSV/Excel, instant checksum validation, automatic detection of invalid characters, and one-click copy for Data Loader or `IN (...)` SOQL clauses.

---

## 2. Salesforce Apex Error & Governor Limit Decoder

When a production batch job or Lightning Web Component fails with `System.LimitException: Apex CPU time limit exceeded` or `UNABLE_TO_LOCK_ROW`, junior teams often guess at fixes—increasing batch sizes (which makes locks worse) or wrapping code in `@future` (which hits async limits).

### Decoding `Apex CPU time limit exceeded`
Salesforce enforces a strict **10,000 ms synchronous CPU limit** (60,000 ms asynchronous). Common hidden culprits include:
- Nested `for` loops iterating over child lists instead of `Map<Id, SObject>` lookups.
- Multiple declarative Record-Triggered Flows, Process Builders, and Apex Triggers firing recursively on the same `Account` or `Opportunity` save without recursion guards.
- Expensive `JSON.deserialize` or `Pattern.compile` calls inside bulk loops.

- **Launch the guide & decoder:** [Salesforce Error Decoder](https://tools.amitbhardwaj.co.uk/salesforce/errors/) and the dedicated [Apex CPU Time Limit Exceeded Diagnostic](https://tools.amitbhardwaj.co.uk/salesforce/errors/cpu-time-limit-exceeded/)
- **How to use it:** Look up exact Salesforce runtime and deployment errors, inspect root causes across Apex, Flows, and integrations, and apply tested remediation patterns.

---

## 3. Salesforce Apex Cron Expression Generator

Unlike standard 5-field Linux/Unix cron (`minute hour day month weekday`), Salesforce `System.schedule(jobName, cronExp, schedulableClass)` requires a **6- or 7-field Quartz-style cron expression**:

```text
Seconds  Minutes  Hours  Day_of_month  Month  Day_of_week  Optional_year
0        0        2      ?             *      MON-FRI      *
```

### Common Apex Cron Pitfalls
1. **The `?` vs `*` rule:** You cannot specify `*` for both `Day_of_month` and `Day_of_week` in Salesforce—one of them *must* be `?` ("no specific value"), or `System.schedule` throws `StringException: Support for specifying both a day-of-week AND a day-of-month parameter is not implemented`.
2. **Sub-hourly jobs:** Salesforce does not allow `0 */15 * * * ?` in a single scheduled job; you must schedule 4 separate jobs at `:00`, `:15`, `:30`, and `:45`, or chain a `Schedulable` / `Queueable` self-rescheduler.

- **Launch the tool:** [Salesforce Apex Cron Generator](https://tools.amitbhardwaj.co.uk/salesforce/apex-cron/)
- **Key features:** Visual schedule builder, human-readable English translation, next-run preview, and copy-pasteable `System.schedule(...)` Anonymous Apex snippets.

---

## 4. SOQL Formatter & Query Beautifier

Unformatted single-line SOQL queries inside Apex strings, VS Code logs, or Workbench sessions make code reviews painful—especially when debugging parent-to-child subqueries, polymorphic `TYPEOF` clauses, or `WITH SECURITY_ENFORCED` / `WITH USER_MODE` filters.

- **Launch the tool:** [SOQL Formatter](https://tools.amitbhardwaj.co.uk/salesforce/soql-formatter/)
- **Key features:** Clean indentation for `SELECT`, nested subqueries, `WHERE` boolean groups, `ORDER BY`, `LIMIT`, and `GROUP BY ROLLUP/CUBE` clauses. Paste raw debug-log SOQL and get review-ready formatting in one click.

---

## 5. `sfdx-toolkit`: Salesforce Internal Developer Platform (IDP)

Beyond single-purpose browser utilities, enterprise Salesforce teams need visibility across **metadata dependencies, permission set diffs, and deployment manifests**. That is why I built [sfdx-toolkit](https://toolkit.amitbhardwaj.co.uk/)—a full-stack TypeScript/React Internal Developer Platform for Salesforce release engineering.

### What `sfdx-toolkit` Solves
- **Metadata Dependency Visualization:** Understand which Flows, Apex Classes, and Custom Fields reference a component before deleting or refactoring it.
- **Permission Set & Profile Diffing:** Spot security drift between QA, UAT, and Production in seconds instead of diffing 10,000-line XML files manually.
- **Package Manifest (`package.xml`) Generation:** Assemble clean delta deployment manifests aligned with your Git workflow.

Explore the live platform at [toolkit.amitbhardwaj.co.uk](https://toolkit.amitbhardwaj.co.uk/) and read the companion [Salesforce DevOps Best Practices](/salesforce-devops) guide.

---

## 6. Frequently Asked Questions (FAQ)

### Are my Salesforce record IDs or SOQL queries sent to any server?
No. All utilities on [tools.amitbhardwaj.co.uk](https://tools.amitbhardwaj.co.uk/) run **100% client-side in your browser** using JavaScript. Your org IDs, object names, and SOQL queries never leave your machine, making them safe for regulated Financial Services and Healthcare environments.

### How is an 18-character Salesforce ID calculated from a 15-character ID?
The 15-character ID is split into three 5-character chunks. For each chunk, a 5-bit binary mask is built where `1` marks an uppercase letter (`A–Z`) and `0` marks lowercase or digits. Reversing the bits and mapping each 5-bit value (`0–31`) to `A–Z0–5` produces the 3-character case-insensitive suffix.

### Can I use the Apex Cron Generator for Salesforce Flow scheduled paths?
No—Flow Scheduled Paths use declarative UI offsets. The [Apex Cron Generator](https://tools.amitbhardwaj.co.uk/salesforce/apex-cron/) is specifically built for `System.schedule()` Apex classes, batch schedulers, and `CronTrigger` expressions.

---

*Have an enterprise Salesforce architecture, DevOps turnaround, or integration challenge? [Explore my case studies](/case-studies) or [get in touch](/#contact).*
