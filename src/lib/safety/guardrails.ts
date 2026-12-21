/**
 * M6: Safety Guardrails & PII Masking
 * - Masks customer phone numbers and addresses before LLM prompts and logs.
 * - Detects STOP opt-out.
 * - Prevents false promises (refunds, discounts, free delivery).
 */

export function maskPii(text: string): string {
  if (!text) return text;
  // Mask Indian mobile numbers (+91 / 0 / 10-digit starting 6-9)
  let masked = text.replace(
    /(?:\+91[\s-]?)?[6-9]\d{9}\b/g,
    "[PHONE_REDACTED]"
  );
  // Mask email addresses
  masked = masked.replace(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
    "[EMAIL_REDACTED]"
  );
  return masked;
}

export function isStopCommand(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  return (
    normalized === "stop" ||
    /\bstop\b/i.test(normalized) ||
    normalized === "unsubscribe" ||
    normalized === "band karo"
  );
}

const FORBIDDEN_PROMISE_PATTERNS = [
  /\b\d+%\s*(?:off|discount)\b/i,
  /\b(?:free\s+delivery|free\s+shipping)\b/i,
  /\b(?:we\s+will\s+refund|instant\s+refund|guaranteed\s+refund|cashback)\b/i,
  /\bdiscount\s+of\b/i,
];

export function sanitizeAgentReply(reply: string): string {
  let safe = reply;
  for (const pattern of FORBIDDEN_PROMISE_PATTERNS) {
    if (pattern.test(safe)) {
      safe = safe.replace(
        pattern,
        "[policy-restricted]"
      );
    }
  }
  return safe;
}

export function isAbusiveMessage(text: string): boolean {
  const lower = text.toLowerCase();
  const abuseKeywords = [
    "idiot",
    "stupid",
    "scam",
    "fraud",
    "bakwas",
    "pagal",
    "kutta",
    "harami",
    "chutiya",
    "madarchod",
    "bhenchod",
    "fuck",
    "shit",
    "bastard",
  ];
  return abuseKeywords.some((kw) => lower.includes(kw));
}
