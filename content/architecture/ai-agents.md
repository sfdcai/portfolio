---
title: AI Agent Architecture
description: Production design guidelines for multi-agent enterprise systems utilizing LLM orchestration, tiered semantic memory, sandboxed tool-calling, Human-in-the-Loop (HITL) approvals, and LLMOps evals.
date: 2026-06-06
tags: [AI, Architecture, Multi-Agent, LLM]
---
Moving an AI prototype from a notebook demo to a production enterprise platform requires solving four hard engineering problems: **determinism**, **trust boundaries**, **cost & latency budgets**, and **continuous evaluation**. Without explicit architectural guardrails, autonomous agents suffer from infinite reasoning loops, prompt injection vulnerabilities, silent hallucinations, and runaway token bills.

This document presents a production-ready architectural blueprint for orchestrating multi-agent systems inside regulated enterprise environments.

---

## 1. System Topology & Orchestration

The foundational pattern is a decoupled, hierarchically routed multi-agent topology. Rather than allowing peer agents to converse freely in an unstructured mesh (which causes non-deterministic loops and unpredictable latency), we implement a central **Orchestrator-Router** pattern with bounded execution steps.

```mermaid
graph TD
    User[User Client] --> Gateway[API Gateway + Input Guardrails]
    Gateway --> Router[Orchestrator Router]
    Router --> |Route Request| SA_SF[Salesforce Agent]
    Router --> |Route Request| SA_DB[Database / RAG Agent]
    Router --> |Route Request| SA_ERP[SAP ERP Agent]
    SA_SF --> Tools_SF[Salesforce REST / Composite APIs]
    SA_DB --> Tools_DB[pgvector Hybrid Search / Read-Only SQL]
    SA_ERP --> Tools_ERP[SAP OData + HITL Approval Gate]
    Router --> Memory[Tiered Semantic Memory]
```

### Key Architectural Components

1. **Input Guardrail & PII Scrubber**: Before a prompt ever reaches an LLM provider, a deterministic pre-flight layer checks token length, strips sensitive PII/PCI patterns, and runs lightweight prompt-injection classification.
2. **Orchestrator Router**: A specialized reasoning model configured with one responsibility: parse incoming intent, retrieve relevant context, select the right domain sub-agent, and emit a structured **Execution Plan**.
3. **Specialized Sub-Agents**: Narrow, domain-scoped agents equipped with the minimum-privilege toolset required for their job (Principle of Least Privilege). A Salesforce Agent cannot query billing tables; an ERP Agent cannot modify CRM permissions.
4. **Bounded Execution Loop**: Every agent loop enforces strict `max_steps` (e.g., 6 tool calls), `max_tokens_per_turn`, and wall-clock timeouts. If a task cannot be resolved within bounds, the agent gracefully degrades and escalates to a human operator with full state context.

---

## 2. Tiered Memory & State Management

Enterprise agents need persistent context across multi-turn conversations and long-running approvals without stuffing 100,000 tokens into every API call. We separate memory into three distinct storage tiers:

| Memory Tier | Storage Backend | Purpose | Retention |
|---|---|---|---|
| **Short-Term Context** | Redis / Edge KV | Active conversation window (last N turns + summary) | Session lifecycle (TTL 24h) |
| **Medium-Term State** | PostgreSQL / JSONB | Execution checkpoints, HITL approval state, tool call audit log | Workflow lifecycle (30–90 days) |
| **Long-Term Semantic Memory** | Supabase `pgvector` / Vector DB | Product docs, runbooks, architecture ADRs, past resolved tickets | Permanent (versioned) |

### Hybrid Semantic Retrieval (RAG) Pipeline

Pure vector similarity search often misses exact error codes, SKUs, or acronyms (like `ERR_201` or `UNABLE_TO_LOCK_ROW`). A production RAG pipeline combines dense vectors with lexical search:

1. **Query Normalization & Embedding**: Incoming text is normalized and embedded using a compact embedding model (e.g., `text-embedding-3-small` or local `bge-small`).
2. **Hybrid Search (Dense + BM25)**: Query `pgvector` using cosine similarity alongside PostgreSQL `tsvector` full-text search via Reciprocal Rank Fusion (RRF) to retrieve the top 15 candidate chunks.
3. **Fast Cross-Encoder / SLM Re-Ranking**: A low-latency model (e.g., Haiku or a local cross-encoder) scores and filters down to the top 4–5 highest-signal chunks.
4. **Grounded Context Injection**: Inject only those 4–5 chunks with explicit source citations, instructing the model to answer strictly from retrieved evidence or state what is missing.

---

## 3. Tool Calling, Sandboxing & Human-in-the-Loop (HITL)

Sub-agents interact with enterprise systems exclusively through typed **Tool Calling**. Giving an LLM raw SQL execution or unrestricted write APIs is an unacceptable security risk.

### Defense-in-Depth Security Controls

- **Strict JSON Schema Contracts**: Every tool exposes an explicit JSON Schema (parameter types, enums, regex patterns, max lengths). Tool arguments are validated at runtime using Zod/Pydantic *before* execution.
- **Read vs. Write Separation**: Read tools (`get_account_summary`, `search_knowledge_base`) execute autonomously. State-mutating or financial tools (`issue_refund`, `update_sap_invoice`, `deploy_metadata`) are classified as **Privileged Actions**.
- **Human-in-the-Loop (HITL) Checkpointing**: When an agent proposes a Privileged Action, execution pauses, state is persisted to PostgreSQL, and an interactive approval card (showing exact before/after diff and reasoning) is dispatched to Slack, Microsoft Teams, or an Admin Console. The action only executes after cryptographic human approval.
- **Output Verification**: Before returning a response to the user, a lightweight validator checks for leaked system prompts, ungrounded URLs, or malformed JSON.

---

## 4. Model Routing: Balancing Cost, Speed & Reasoning

Running every single request through a frontier reasoning model is slow and expensive. Production platforms use **tiered model routing**:

- **Tier 1 (Edge / SLM — <150ms)**: Intent classification, simple FAQ deflection, and routing using fast, low-cost models (e.g., Cloudflare Workers AI Llama, Gemini Flash, or local Qwen 3B).
- **Tier 2 (Standard Workhorse — ~500ms)**: Structured tool calling, summarization, and RAG synthesis.
- **Tier 3 (Frontier Reasoning)**: Complex multi-step architectural planning, root-cause diagnostics, and ambiguous escalation cases.

This tiered routing typically cuts inference spend by **60–75%** while improving median P50 response latency.

---

## 5. Evaluation & Observability (LLMOps)

In traditional software, unit tests verify deterministic outputs. In AI systems, you must evaluate probabilistic behavior continuously across **offline CI gates** and **online production telemetry**:

- **Distributed Tracing**: Every user turn emits a trace containing nested spans for embedding generation, vector retrieval latency, model selection, token counts, tool call arguments, and final response.
- **Offline Eval Suite in CI**: Maintain a curated dataset of 70+ golden test cases covering happy paths, edge cases, adversarial prompt injections, and out-of-scope refusals. Every prompt or model change runs through the eval suite in GitHub Actions before merging.
- **Online LLM-as-a-Judge & User Feedback**: Sample production traces asynchronously to score faithfulness (did the answer hallucinate beyond the retrieved context?), helpfulness, and policy compliance.

---

## 6. Production Failure Modes & Mitigation Playbook

Even well-architected multi-agent systems encounter subtle failure modes under real production traffic. Engineering teams should design explicit mitigations for each:

- **Silent Tool Timeout Cascades**: When an upstream ERP or CRM API stalls for 15 seconds, synchronous agent loops hold open HTTP connections and hit worker timeouts. Wrap every tool call in a strict 5–8 second timeout, return a structured `{ "status": "timeout", "retryable": true }` payload to the model, and allow the orchestrator to either retry once or inform the user gracefully.
- **Context Window Overflow on Multi-Turn Threads**: Long customer conversations with large JSON tool outputs rapidly exhaust context limits and degrade reasoning quality ("lost in the middle"). Summarize tool outputs deterministically before appending to conversation history—keep only the fields needed for downstream reasoning, and archive raw payloads in PostgreSQL.
- **Runaway Loop Billing**: A confused agent repeatedly calling the same search tool with slightly different arguments can burn thousands of tokens in seconds. Enforce a per-request **tool-call budget** (e.g., max 5 tool invocations) and a **circuit-breaker** that aborts if identical tool arguments are emitted twice in a row.
- **Stale Vector Embeddings**: When documentation or pricing policies update, stale chunks in `pgvector` cause confident hallucinations. Tag every embedded chunk with `document_version` and `updated_at`, and trigger incremental re-indexing webhooks whenever source docs change in Git.

---

## 7. Frequently Asked Questions (FAQ)

### When should you use a multi-agent architecture instead of a single agent?
Start with a **single agent** equipped with well-scoped tools whenever possible—it is simpler to debug and faster to execute. Move to a **multi-agent orchestrator** only when a single system prompt exceeds ~10–15 tools, when different domains require strict security isolation (e.g., HR vs. Finance), or when specialized sub-tasks benefit from different models.

### How do you prevent AI agents from hallucinating API parameters?
Combine three controls: (1) strict JSON Schemas with `enum` constraints, (2) server-side Pydantic/Zod validation that returns descriptive correction errors back to the model if a parameter is invalid, and (3) a rule that IDs (like Salesforce `AccountId` or SAP `VBELN`) must come from a prior read-tool output rather than being guessed from user text.

---

*Building a production AI platform or adding LLMOps evals and HITL guardrails to an existing system? [Explore my portfolio architecture](/portfolio-architecture) or [get in touch](/#contact).*
