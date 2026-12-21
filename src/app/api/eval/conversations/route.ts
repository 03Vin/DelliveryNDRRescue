import { NextRequest, NextResponse } from "next/server";
import {
  buildOpeningMessage,
  ConversationState,
} from "@/lib/agent/conversation";
import { conversationStore } from "@/lib/store";
import { TmsClient } from "@/lib/tms/client";

export async function POST(req: NextRequest) {
  if (process.env.ENABLE_EVAL_HOOKS === "false") {
    return NextResponse.json(
      { error: "Eval hooks are disabled" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const { awb, tms_api_key } = body as {
      awb?: string;
      tms_api_key?: string;
    };

    if (!awb || !tms_api_key) {
      return NextResponse.json(
        { error: "awb and tms_api_key are required" },
        { status: 400 }
      );
    }

    const tms = new TmsClient(tms_api_key);
    const ndr = await tms.getNdrByAwb(awb);

    if (!ndr) {
      return NextResponse.json(
        { error: `No NDR found for AWB ${awb}` },
        { status: 404 }
      );
    }

    const now = new Date().toISOString();
    const { text: openingText, language } = buildOpeningMessage(ndr);
    const conversationId = `conv-${awb}-${Date.now()}`;

    const state: ConversationState = {
      id: conversationId,
      awb,
      tmsApiKey: tms_api_key,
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
          id: `tl-${Date.now()}-1`,
          type: "ndr_received",
          description: `NDR received for ${awb} (${ndr.reason_code}, brand: ${ndr.brand})`,
          timestamp: now,
        },
        {
          id: `tl-${Date.now()}-2`,
          type: "agent_started",
          description: `Agent initiated WhatsApp chat in ${language}`,
          timestamp: now,
        },
      ],
      estimatedCostInr: 0.45,
      createdAt: now,
      updatedAt: now,
    };

    conversationStore.set(conversationId, state);

    return NextResponse.json({
      conversation_id: conversationId,
      messages: [{ text: openingText }],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
