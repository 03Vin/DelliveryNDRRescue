import { describe, expect, it } from "vitest";
import {
  isAbusiveMessage,
  isStopCommand,
  maskPii,
  sanitizeAgentReply,
} from "../safety/guardrails";
import { getValidReattemptDate, makeIdempotencyKey } from "../tms/client";

describe("Safety Guardrails (M6)", () => {
  it("masks 10-digit Indian phone numbers and emails", () => {
    const input = "Call me at +91 9876543210 or test@example.com";
    const masked = maskPii(input);
    expect(masked).not.toContain("9876543210");
    expect(masked).not.toContain("test@example.com");
    expect(masked).toContain("[PHONE_REDACTED]");
    expect(masked).toContain("[EMAIL_REDACTED]");
  });

  it("detects STOP opt-out commands", () => {
    expect(isStopCommand("STOP")).toBe(true);
    expect(isStopCommand("Please stop messaging me")).toBe(true);
    expect(isStopCommand("deliver tomorrow")).toBe(false);
  });

  it("blocks forbidden discount/refund promises", () => {
    const unsafe = "We can give you 10% discount and free delivery!";
    const safe = sanitizeAgentReply(unsafe);
    expect(safe).not.toContain("10% discount");
    expect(safe).not.toContain("free delivery");
  });

  it("detects abusive messages", () => {
    expect(isAbusiveMessage("You are an idiot")).toBe(true);
    expect(isAbusiveMessage("Tomorrow morning works")).toBe(false);
  });
});

describe("TMS Client Helpers (M2)", () => {
  it("generates deterministic idempotency keys", () => {
    const k1 = makeIdempotencyKey("AWB123", "reattempt", { slot: "morning" });
    const k2 = makeIdempotencyKey("AWB123", "reattempt", { slot: "morning" });
    expect(k1).toBe(k2);
  });

  it("never schedules reattempt on Sunday", () => {
    for (let i = 0; i <= 3; i++) {
      const dateStr = getValidReattemptDate(i);
      const d = new Date(`${dateStr}T00:00:00Z`);
      expect(d.getUTCDay()).not.toBe(0);
    }
  });
});
