---
title: Free AI, Cloud & Security Tools for Architects (Token Cost Calculator, PII Redactor & JWT Decoder)
date: 2026-12-12
tags: [AI, LLMOps, Security, Cloud, Tools]
description: Five privacy-first, client-side engineering utilities for AI and Cloud Architects—LLM Token Cost Calculator, PII Redactor, JWT Decoder, CIDR Subnet Calculator, and JSON-to-Code Converter.
---
Modern Platform Architects and AI Engineers spend half their week estimating LLM unit economics, scrubbing sensitive customer PII before testing prompts, inspecting OAuth JWT claims, and carving VPC/VLAN CIDR blocks. Most free online utilities for these tasks either inject intrusive ads, break on modern models, or—worse—**log your JWTs, API payloads, and PII on a remote server**.

To solve this cleanly, I built a collection of **zero-login, 100% client-side AI, API, and Cloud utilities** at [tools.amitbhardwaj.co.uk](https://tools.amitbhardwaj.co.uk/). Every calculation executes locally in your browser with zero backend telemetry on your payloads.

---

## 1. AI & LLM Token Cost Calculator (Claude, GPT, Gemini)

When designing an enterprise AI feature—such as a RAG support copilot, an email triage pipeline, or an agentic workflow—guessing API spend leads to painful surprises at scale. A prompt that costs $0.004 per call in a prototype becomes **$12,000/month** at 100,000 daily turns if you ignore system-prompt caching, output-to-input token ratios, or tiered model routing.

### Modeling Real-World LLM Unit Economics
Accurate cost modeling requires separating:
- **Input vs. Output Token Pricing:** Output tokens typically cost 3×–5× more than input tokens.
- **Prompt Caching Hits:** Long system prompts and static RAG context drop dramatically in cost when cached across turns.
- **Model Tiering:** Routing classification and re-ranking to fast models (Haiku / Flash / Mini) while reserving frontier models (Sonnet / Opus / Pro) for synthesis.

- **Launch the calculator:** [AI & LLM Token Cost Calculator](https://tools.amitbhardwaj.co.uk/ai-llm/token-cost-calculator/)
- **Use cases:** Compare monthly/annual spend across Claude, OpenAI, and Gemini models, estimate token counts from sample text, and justify tiered routing in architecture reviews.

---

## 2. Client-Side PII Redactor for Prompts & Logs

Before pasting a production stack trace, customer support email, or Salesforce payload into an LLM or a Jira ticket, you must strip **Personally Identifiable Information (PII)**: email addresses, phone numbers, IBANs, credit card patterns, IPv4 addresses, and API keys.

Sending raw data to a server-side "redaction API" defeats the entire purpose of privacy. Our **PII Redactor** runs deterministic regex and pattern matching **strictly inside your browser's memory**.

- **Launch the tool:** [Client-Side PII Redactor](https://tools.amitbhardwaj.co.uk/api-data/pii-redactor/)
- **Key features:** Instant detection and masking (`[EMAIL_1]`, `[IP_1]`, `[SECRET_1]`), toggleable entity categories, and zero network requests—verified in DevTools.

---

## 3. Zero-Upload JWT Decoder (OAuth 2.0 & OIDC)

Debugging Salesforce Connected Apps, Azure AD / Entra ID, Cognito, or Supabase Auth almost always involves inspecting a Base64Url-encoded **JSON Web Token (JWT)**. Pasting live production Bearer tokens into random web decoders is a classic security anti-pattern.

- **Launch the tool:** [Client-Side JWT Decoder](https://tools.amitbhardwaj.co.uk/cloud-devops/jwt-decoder/)
- **Key features:** Instant header and payload decoding, human-readable `iat` / `exp` / `nbf` timestamp conversion, expiration countdown warnings, and full offline/client-side execution.

---

## 4. CIDR & IPv4 Subnet Calculator

Whether you are carving AWS VPC subnets, configuring Proxmox VLANs (`10.10.10.0/24` vs `/26`), or auditing firewall allowlists, off-by-one CIDR math wastes hours.

- **Launch the tool:** [CIDR & Subnet Calculator](https://tools.amitbhardwaj.co.uk/cloud-devops/cidr-subnet-calculator/)
- **Key features:** Instant network address, broadcast address, usable host range, total usable IPs, wildcard mask, and binary representation for any `/0`–`/32` prefix.

---

## 5. JSON-to-Code Generator (TypeScript, Python, Apex)

Integrating a new REST webhook or SAP OData endpoint means writing typed DTOs/interfaces before you can write business logic.

- **Launch the tool:** [JSON-to-Code Converter](https://tools.amitbhardwaj.co.uk/api-data/json-to-code/)
- **Key features:** Paste any nested JSON response and immediately generate clean **TypeScript interfaces**, **Python dataclasses / Pydantic models**, or **Salesforce Apex wrapper classes**.

---

## 6. Frequently Asked Questions (FAQ)

### Is it safe to paste production JWTs or logs into tools.amitbhardwaj.co.uk?
Yes. Every tool—including the [JWT Decoder](https://tools.amitbhardwaj.co.uk/cloud-devops/jwt-decoder/) and [PII Redactor](https://tools.amitbhardwaj.co.uk/api-data/pii-redactor/)—executes **100% locally in browser JavaScript**. No payloads are transmitted to or logged by any backend server. (Still, as a best practice, never paste live secret signing keys anywhere.)

### How accurate is the AI Token Cost Calculator?
The [Token Cost Calculator](https://tools.amitbhardwaj.co.uk/ai-llm/token-cost-calculator/) models current per-million input/output token rates across major Anthropic, OpenAI, and Google models, allowing you to adjust expected daily request volume and average prompt/completion sizes to forecast monthly spend accurately.

### Can I bookmark individual tools for my engineering team?
Yes—all utilities at [tools.amitbhardwaj.co.uk](https://tools.amitbhardwaj.co.uk/) are free, require zero login, and have clean, shareable URLs.

---

*Designing an AI platform, LLMOps eval pipeline, or secure cloud architecture? Read the [AI Agent Architecture Blueprint](/ai-agents-arch) or [get in touch](/#contact).*
