# Architecture

```mermaid
flowchart LR
    TMS["Dellivery TMS Sandbox\n(30 req/min, 5xx flaky)"] -->|Polled / Webhook| Client["TmsClient\n(Rate Limiter, Backoff, Idempotency-Key)"]
    Client --> Agent["Multilingual Agent\n(EN, HI, Hinglish, TA)"]
    Agent --> Safety["M6 Safety Guardrails\n(PII Masker, STOP, Policy Filter)"]
    Safety --> Store["Conversation Store & Timeline"]
    Store --> UI["Ops Console & WhatsApp Chat\n(Human Takeover, Metrics)"]
    Eval["Automated Eval Hooks\n(/api/eval/conversations)"] --> Agent
```

## Key Trade-offs
1. **Deterministic Multilingual Engine + Optional LLM:** Ensures <₹0.50/shipment cost, zero hallucinated promises, and sub-100ms response times even without external LLM latency.
2. **In-Memory Store with Hot-Reload Persistence:** Fast zero-ops deployment on Vercel; for multi-region production, swap `conversationStore` in `src/lib/store.ts` with Redis/Postgres.
3. **28 req/min Client Rate Limit:** Leaves a 2 req/min buffer below the TMS 30 req/min limit to avoid `429` storms during concurrent eval runs.
