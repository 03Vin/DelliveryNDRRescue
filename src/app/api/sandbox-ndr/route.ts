import { NextRequest, NextResponse } from "next/server";
import { buildOpeningMessage } from "@/lib/agent/conversation";
import { conversationStore } from "@/lib/store";
import { NdrEvent } from "@/lib/tms/types";

const BASE_URL =
  process.env.TMS_BASE_URL || "https://d2fx6o52qv8n2b.cloudfront.net";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      tms_api_key?: string;
      reason_code?: string;
      language?: string;
      customer_name?: string;
    };
    const apiKey = body.tms_api_key || process.env.TMS_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "tms_api_key is required" },
        { status: 400 }
      );
    }

    const res = await fetch(`${BASE_URL}/v1/sandbox/ndr`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        reason_code: body.reason_code || "CUSTOMER_NOT_REACHABLE",
        language: body.language || "hinglish",
        customer_name: body.customer_name || "Aarav Mehta",
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return NextResponse.json(
        { error: `TMS sandbox NDR failed (${res.status}): ${text}` },
        { status: res.status }
      );
    }

    const ndr = (await res.json()) as NdrEvent;
    const now = new Date().toISOString();
    const { text: openingText, language } = buildOpeningMessage(ndr);
    const id = `conv-${ndr.awb}-${Date.now()}`;

    conversationStore.set(id, {
      id,
      awb: ndr.awb,
      tmsApiKey: apiKey,
      ndr,
      language,
      status: "active",
      humanTakeover: false,
      reminderSent: false,
      messages: [
        {
          id: `msg-${Date.now()}-open`,
          sender: "agent",
          text: openingText,
          timestamp: now,
        },
      ],
      timeline: [
        {
          id: `tl-${Date.now()}-ndr`,
          type: "ndr_received",
          description: `Created test NDR for ${ndr.awb} (${ndr.reason_code})`,
          timestamp: now,
        },
        {
          id: `tl-${Date.now()}-open`,
          type: "agent_started",
          description: `Agent started chat in ${language}`,
          timestamp: now,
        },
      ],
      estimatedCostInr: 0.45,
      createdAt: now,
      updatedAt: now,
    });

    return NextResponse.json({ ok: true, id, awb: ndr.awb });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create NDR";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
