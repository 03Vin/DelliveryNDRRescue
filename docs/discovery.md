# Discovery Note: Dellivery NDR Rescue Pilot

**Prepared by:** Forward Deployed Engineer  
**Client:** Dellivery (Ritu Malhotra, Head of Last-Mile Operations)  
**Date:** December 21, 2026

---

## 1. Users & Stakeholders
1. **End Customers (COD Shoppers):** Receive failed delivery notifications across India. Communicate in **English, Hindi (Devanagari), Hinglish (Roman script), and Tamil**. Need a fast, low-friction WhatsApp-style chat to reschedule, fix addresses, or switch to prepaid.
2. **NDR Ops Desk (40-person team in Gurugram, led by Fatima):** Currently calls customers manually from spreadsheets. Needs a live console to monitor AI conversations, filter by status/brand/reason, and take over escalated or high-value cases.
3. **Last-Mile Ops & Finance (Ritu Malhotra):** Needs measurable RTO reduction, <₹10/rescued shipment AI cost, and zero double-bookings (which penalize couriers).
4. **D2C Brands (2,000+ brands, e.g., Wakefit, Plum, boAt, Bewakoof):** Care about RTO cost (₹150–200/shipment) and brand safety (no unauthorized discounts or refund promises).

## 2. Today's Process & Pain Points
- ~18% of COD shipments fail on the first attempt (`CUSTOMER_NOT_REACHABLE`, `ADDRESS_ISSUE`, `NOT_ORDERED`, `COD_NOT_READY`, `REFUSED`).
- Ops desk manually dials customers from a spreadsheet, reaching only **~35%**—often after the courier has already initiated Return-to-Origin (RTO).
- Manual TMS updates are slow and error-prone; retrying failed API calls without idempotency has previously caused duplicate courier dispatches.

## 3. Success Metrics (4-Week Pilot)
| Metric | Baseline | Target |
|---|---|---|
| **RTO Rate (pilot brands)** | 31% | **< 24%** |
| **Re-attempt Success Rate** | ~35% contact rate | **> 70%** |
| **Median Time to Resolve** | > 4 hours (manual) | **< 2 hours** (reach within 30 mins) |
| **AI Cost per Rescued Shipment** | N/A | **< ₹10** |

## 4. Scope & Non-Scope
### In Scope (Pilot)
- **TMS Integration:** Polled NDR feed (50/page) + webhook ingestion, 30 req/min rate limiting, exponential backoff on 5xx, and `Idempotency-Key` on all writes.
- **Multilingual AI Agent:** Handles English, Hindi, Hinglish, and Tamil; tailors opening message to `reason_code`; validates pincodes via `/v1/pincodes/{pincode}` before address updates; enforces slot rules (today to +3 days IST, no Sundays, morning/afternoon/evening).
- **Safety & Compliance:** PII masking (phone/address) before LLM calls and in logs; strict guardrail against promising refunds/discounts; immediate `"STOP"` opt-out; 1-reminder cap on no-reply; polite close on refusal/abuse.
- **Ops Console & WhatsApp Simulator:** Live shipment list with filters, per-shipment event timeline, human takeover, and real-time metrics.
- **Per-Brand Config & Eval Harness:** Brand-level tone/actions/languages and automated evaluation against the 300 sample conversations.

### Non-Scope (Pilot)
- Live WhatsApp Business API / Meta BSP approval (simulated via WhatsApp-style web chat + eval hooks).
- Automated refund processing or payment gateway integration (TMS handles prepaid link generation).
- Multi-warehouse inventory routing or courier-level dispatch optimization.

## 5. Key Risks & Mitigations
1. **Flaky / Rate-Limited TMS (30 req/min, random 500s, dropped responses):** Mitigated via token-bucket rate limiter, jittered exponential backoff, and deterministic `Idempotency-Key` headers on every write.
2. **PII Leakage to Third-Party LLMs:** Mitigated by a deterministic PII masker that strips phone numbers and street addresses before LLM prompts/logs and re-hydrates only for TMS write-backs.
3. **Unauthorized Brand Promises / Hallucinations:** Mitigated via strict system prompt constraints, post-generation policy filter, and structured JSON action extraction.
4. **Duplicate Reschedules:** Mitigated by state-machine locks per AWB + idempotency keys.
