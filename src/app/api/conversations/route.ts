import { NextRequest, NextResponse } from "next/server";
import {
  buildOpeningMessage,
  ConversationState,
} from "@/lib/agent/conversation";
import { conversationStore, getOpsMetrics } from "@/lib/store";
import { TmsClient } from "@/lib/tms/client";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");
  const brand = searchParams.get("brand");
  const reason = searchParams.get("reason");

  let items = Array.from(conversationStore.values()).sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );

  if (status && status !== "all") {
    items = items.filter((c) => c.status === status);
  }
  if (brand && brand !== "all") {
    items = items.filter((c) => c.ndr.brand === brand);
  }
  if (reason && reason !== "all") {
    items = items.filter((c) => c.ndr.reason_code === reason);
  }

  return NextResponse.json({
    conversations: items.map((c) => ({
      ...c,
      tmsApiKey: undefined, // never expose key to client
    })),
    metrics: getOpsMetrics(),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const apiKey = body.tms_api_key || process.env.TMS_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "tms_api_key is required" },
        { status: 400 }
      );
    }

    const tms = new TmsClient(apiKey);
    const ndrs = await tms.listOpenNdrs(1);
    const now = new Date().toISOString();
    let added = 0;

    for (const ndr of ndrs.slice(0, 15)) {
      const existing = Array.from(conversationStore.values()).find(
        (c) => c.awb === ndr.awb
      );
      if (existing) continue;

      const { text: openingText, language } = buildOpeningMessage(ndr);
      const id = `conv-${ndr.awb}-${Date.now()}-${added}`;
      const state: ConversationState = {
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
            id: `msg-${Date.now()}-${added}`,
            sender: "agent",
            text: openingText,
            timestamp: now,
          },
        ],
        timeline: [
          {
            id: `tl-${Date.now()}-${added}-1`,
            type: "ndr_received",
            description: `Polled NDR for ${ndr.awb} (${ndr.reason_code})`,
            timestamp: now,
          },
          {
            id: `tl-${Date.now()}-${added}-2`,
            type: "agent_started",
            description: `Agent started chat in ${language}`,
            timestamp: now,
          },
        ],
        estimatedCostInr: 0.45,
        createdAt: now,
        updatedAt: now,
      };
      conversationStore.set(id, state);
      added++;
    }

    return NextResponse.json({ synced: added });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to sync NDRs";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
