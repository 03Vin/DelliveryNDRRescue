<div align="center">

# 📦 Dellivery NDR Rescue

### **Multilingual AI-Powered WhatsApp NDR Rescue Agent & Live Ops Console**

*Built for Dellivery's Forward Deployed Engineer Round 2 Challenge*

[![Next.js](https://img.shields.io/badge/Next.js-App_Router-000000?style=for-the-badge&logo=next.js&logoColor=white)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.x-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![Languages](https://img.shields.io/badge/Languages-EN_|_HI_|_Hinglish_|_TA-FF6B6B?style=for-the-badge)](#%EF%B8%8F-multilingual-agent--outcomes)
[![Eval Harness](https://img.shields.io/badge/Eval-300_Conversations-10B981?style=for-the-badge)](#-evaluation--testing)

[Architecture](#-architecture) • [Features](#-core-capabilities) • [Multilingual AI](#%EF%B8%8F-multilingual-agent--outcomes) • [Quick Start](#-quick-start) • [Safety & Guardrails](#%EF%B8%8F-safety--guardrails)

</div>

---

## ✨ Overview

**Dellivery NDR Rescue** is an end-to-end, production-minded Non-Delivery Report (NDR) resolution system. It autonomously engages customers over a WhatsApp-style conversational interface in their preferred language, extracts structured delivery resolutions, writes idempotent updates back to the TMS, and gives operations teams a real-time **Ops Console** with human takeover capabilities.

---

## 🏗 Architecture

```mermaid
flowchart LR
    TMS["🚚 TMS API\n(/v1/ndr, /v1/pincodes)"] -->|"Paginated Poll\n(28 req/min + Jittered Backoff)"| Engine["🧠 NDR Rescue Engine"]
    Engine -->|"Tailored Opening\n(EN / HI / Hinglish / TA)"| Chat["💬 WhatsApp-Style\nSimulator & Eval Hooks"]
    Chat -->|"Structured Outcome\n(reattempt / address / prepaid / rto)"| Guard["🛡️ Safety & Policy Filter\n(PII Masking + STOP Opt-Out)"]
    Guard -->|"Deterministic\nIdempotency-Key"| TMS
    Engine <-->|"Live Stream &\nHuman Takeover"| Ops["📊 Ops Console\n(Metrics & Timeline)"]
```

---

## 🚀 Core Capabilities

| Milestone | Module | Highlights |
| :--- | :--- | :--- |
| **M1** | **Discovery Note** | Architecture decisions, edge cases, and operational trade-offs documented in [`docs/discovery.md`](docs/discovery.md) |
| **M2** | **TMS Integration** | Rate-limited (**28 req/min** safety margin), jittered exponential backoff on `5xx`/`429`, paginated `/v1/ndr` polling, and deterministic `Idempotency-Key` headers on all writes |
| **M3** | **Multilingual Agent** | Native support for **English, Hindi (Devanagari), Hinglish (Roman), and Tamil**; tailored opening messages per `reason_code`; 1-reminder cap; polite close on refusal/abuse |
| **M4** | **Write-Back & Timeline** | Idempotent TMS write-backs, per-shipment event timeline, and exact eval hooks (`POST /api/eval/conversations` & `POST /api/eval/conversations/{id}/messages`) |
| **M5** | **Live Ops Console** | Real-time shipment list with status/brand filters, WhatsApp-style chat simulator, **human takeover**, and live KPIs (`contacted`, `resolved`, `rescued %`, `avg resolve`, `cost/rescued`) |
| **M6** | **Safety & Compliance** | PII masking in logs & prompts, instant `"STOP"` opt-out handling, and policy filter blocking unauthorized refund/discount promises |
| **G1 & G2** | **Eval & Multi-Brand** | Automated evaluation harness (`npm run eval`) across **300 sample conversations** + per-brand configuration support |
| **Bonus** | **Pincode & Scripts** | Live pincode serviceability check (`GET /v1/pincodes/{pincode}`) + native Hindi & Tamil script replies |

---

## 🗣️ Multilingual Agent & Outcomes

The conversational agent adapts dynamically to the customer's language and the shipment's `reason_code`:

- **Supported Languages:**
  - 🇬🇧 **English**
  - 🇮🇳 **Hindi** *(Devanagari script)*
  - 🇮🇳 **Hinglish** *(Romanized Hindi)*
  - 🇮🇳 **Tamil** *(Tamil script)*
- **Structured Outcome Extraction:**
  - `reattempt` — Customer confirms availability for next delivery attempt
  - `address_update` — Customer provides corrected/updated delivery address
  - `prepaid` — Customer agrees to convert COD order to prepaid
  - `rto` — Customer refuses delivery or requests Return to Origin

---

## 🛡️ Safety & Guardrails

- **PII Masking:** Sensitive customer details are masked in application logs and LLM prompts.
- **Instant Opt-Out:** Sending `"STOP"` immediately halts automated outreach and marks the conversation as opted out.
- **Policy Enforcement:** Output filter prevents the agent from making unauthorized refund, compensation, or discount promises.
- **Idempotency:** Every TMS write-back carries a deterministic `Idempotency-Key` to prevent duplicate state mutations on retries.

---

## ⚡ Quick Start

### 1. Configure Environment
Copy `.env.example` to `.env.local` and set your keys:
```bash
cp .env.example .env.local
```
Set `TMS_API_KEY` (and optionally `OPENAI_API_KEY`).

### 2. Install & Run Development Server
```bash
npm install
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser to access the **Ops Console** and **WhatsApp Simulator**.

---

## 🧪 Evaluation & Testing

Run the unit test suite and the 300-conversation evaluation harness:

```bash
# Run unit tests
npm test

# Run 300-conversation eval harness
npm run eval
```

---

## 📁 Project Structure

```text
dellivery-ndr-rescue/
├── docs/               # Discovery note & documentation
├── pilot_pack/         # Pilot assets & sample data
├── scripts/            # Eval harness & utility scripts
├── src/                # Next.js App Router, API routes, agent & UI
├── ARCHITECTURE.md     # System architecture overview
└── package.json        # Dependencies & scripts
```

---

<div align="center">

*Crafted for speed, reliability, and high-conversion NDR recovery.*

</div>
