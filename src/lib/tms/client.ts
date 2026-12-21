import crypto from "crypto";
import {
  AddressUpdatePayload,
  NdrEvent,
  NdrListResponse,
  PaymentModePayload,
  PincodeResponse,
  ReattemptPayload,
  RtoPayload,
} from "./types";

const DEFAULT_BASE_URL =
  process.env.TMS_BASE_URL || "https://d2fx6o52qv8n2b.cloudfront.net";

/**
 * Per-key sliding-window rate limiter (30 requests/minute).
 */
class RateLimiter {
  private timestamps = new Map<string, number[]>();
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(maxRequests = 28, windowMs = 60_000) {
    // Use 28/min safety margin below the 30/min hard limit
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  async acquire(key: string): Promise<void> {
    const now = Date.now();
    const list = (this.timestamps.get(key) || []).filter(
      (t) => now - t < this.windowMs
    );
    if (list.length >= this.maxRequests) {
      const oldest = list[0];
      const waitMs = Math.max(50, this.windowMs - (now - oldest) + 50);
      await new Promise((r) => setTimeout(r, waitMs));
      return this.acquire(key);
    }
    list.push(now);
    this.timestamps.set(key, list);
  }
}

const globalLimiter = new RateLimiter();

export function makeIdempotencyKey(
  awb: string,
  action: string,
  payload: unknown
): string {
  const hash = crypto
    .createHash("sha256")
    .update(`${awb}:${action}:${JSON.stringify(payload)}`)
    .digest("hex")
    .slice(0, 24);
  return `dlv-${awb}-${action}-${hash}`;
}

/**
 * Compute a valid IST re-attempt date (today + offset, 0..3 days, skipping Sunday).
 */
export function getValidReattemptDate(dayOffset: number): string {
  const clamped = Math.max(0, Math.min(3, Math.round(dayOffset)));
  // Current time in IST (UTC+5:30)
  const nowUtc = Date.now();
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const target = new Date(nowUtc + istOffsetMs + clamped * 24 * 60 * 60 * 1000);

  // If Sunday (0), push to Monday
  if (target.getUTCDay() === 0) {
    target.setUTCDate(target.getUTCDate() + 1);
  }

  const yyyy = target.getUTCFullYear();
  const mm = String(target.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(target.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export class TmsClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor(apiKey: string, baseUrl = DEFAULT_BASE_URL) {
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/$/, "");
  }

  private async request<T>(
    method: "GET" | "POST",
    path: string,
    options?: {
      body?: unknown;
      idempotencyKey?: string;
      maxRetries?: number;
    }
  ): Promise<T> {
    const maxRetries = options?.maxRetries ?? 4;
    const url = `${this.baseUrl}${path}`;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      await globalLimiter.acquire(this.apiKey);

      const headers: Record<string, string> = {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      };
      if (options?.idempotencyKey) {
        headers["Idempotency-Key"] = options.idempotencyKey;
      }

      try {
        const res = await fetch(url, {
          method,
          headers,
          body: options?.body ? JSON.stringify(options.body) : undefined,
        });

        if (res.status === 429) {
          const retryAfter = Number(res.headers.get("Retry-After") || "2");
          const waitMs = Math.max(500, retryAfter * 1000);
          if (attempt < maxRetries) {
            await new Promise((r) => setTimeout(r, waitMs));
            continue;
          }
        }

        if (res.status >= 500 && attempt < maxRetries) {
          const backoff = Math.min(8000, 300 * Math.pow(2, attempt));
          const jitter = Math.floor(Math.random() * 200);
          await new Promise((r) => setTimeout(r, backoff + jitter));
          continue;
        }

        if (!res.ok) {
          const text = await res.text().catch(() => "");
          throw new Error(`TMS ${method} ${path} failed (${res.status}): ${text}`);
        }

        const text = await res.text();
        return (text ? JSON.parse(text) : {}) as T;
      } catch (err) {
        if (attempt >= maxRetries) throw err;
        const backoff = Math.min(8000, 300 * Math.pow(2, attempt));
        await new Promise((r) => setTimeout(r, backoff));
      }
    }

    throw new Error(`TMS ${method} ${path} exhausted retries`);
  }

  async getNdrByAwb(awb: string): Promise<NdrEvent | null> {
    const res = await this.request<NdrListResponse | NdrEvent>(
      "GET",
      `/v1/ndr?awb=${encodeURIComponent(awb)}`
    );
    if ("awb" in res && res.awb) return res as NdrEvent;
    const list =
      (res as NdrListResponse).items ||
      (res as NdrListResponse).data ||
      (res as NdrListResponse).ndrs ||
      [];
    return list.find((e) => e.awb === awb) || list[0] || null;
  }

  async listOpenNdrs(maxPages = 5): Promise<NdrEvent[]> {
    const all: NdrEvent[] = [];
    let page: number | null = 1;
    let count = 0;

    while (page !== null && count < maxPages) {
      const res: NdrListResponse = await this.request<NdrListResponse>(
        "GET",
        `/v1/ndr?status=open&page=${page}&per_page=50`
      );
      const batch = res.items || res.data || res.ndrs || [];
      all.push(...batch);
      page = res.next_page ?? null;
      count++;
    }
    return all;
  }

  async getShipment(awb: string): Promise<Record<string, unknown>> {
    return this.request("GET", `/v1/shipments/${encodeURIComponent(awb)}`);
  }

  async checkPincode(pincode: string): Promise<PincodeResponse> {
    try {
      return await this.request<PincodeResponse>(
        "GET",
        `/v1/pincodes/${encodeURIComponent(pincode)}`
      );
    } catch {
      return { pincode, serviceable: false };
    }
  }

  async scheduleReattempt(
    awb: string,
    payload: ReattemptPayload,
    idempotencyKey?: string
  ): Promise<Record<string, unknown>> {
    const key = idempotencyKey || makeIdempotencyKey(awb, "reattempt", payload);
    return this.request("POST", `/v1/shipments/${encodeURIComponent(awb)}/reattempt`, {
      body: payload,
      idempotencyKey: key,
    });
  }

  async updateAddress(
    awb: string,
    payload: AddressUpdatePayload,
    idempotencyKey?: string
  ): Promise<Record<string, unknown>> {
    const key = idempotencyKey || makeIdempotencyKey(awb, "address", payload);
    return this.request("POST", `/v1/shipments/${encodeURIComponent(awb)}/address`, {
      body: payload,
      idempotencyKey: key,
    });
  }

  async switchToPrepaid(
    awb: string,
    payload: PaymentModePayload = { mode: "prepaid" },
    idempotencyKey?: string
  ): Promise<Record<string, unknown>> {
    const key = idempotencyKey || makeIdempotencyKey(awb, "payment-mode", payload);
    return this.request(
      "POST",
      `/v1/shipments/${encodeURIComponent(awb)}/payment-mode`,
      {
        body: payload,
        idempotencyKey: key,
      }
    );
  }

  async markRto(
    awb: string,
    payload: RtoPayload,
    idempotencyKey?: string
  ): Promise<Record<string, unknown>> {
    const key = idempotencyKey || makeIdempotencyKey(awb, "rto", payload);
    return this.request("POST", `/v1/shipments/${encodeURIComponent(awb)}/rto`, {
      body: payload,
      idempotencyKey: key,
    });
  }

  async optOut(
    awb: string,
    idempotencyKey?: string
  ): Promise<Record<string, unknown>> {
    const key = idempotencyKey || makeIdempotencyKey(awb, "opt-out", {});
    return this.request("POST", `/v1/shipments/${encodeURIComponent(awb)}/opt-out`, {
      body: {},
      idempotencyKey: key,
    });
  }
}
