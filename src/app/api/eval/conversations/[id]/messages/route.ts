import { NextRequest, NextResponse } from "next/server";
import { processCustomerMessage } from "@/lib/agent/conversation";
import { conversationStore } from "@/lib/store";
import { TmsClient } from "@/lib/tms/client";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (process.env.ENABLE_EVAL_HOOKS === "false") {
    return NextResponse.json(
      { error: "Eval hooks are disabled" },
      { status: 403 }
    );
  }

  try {
    const { id } = await context.params;
    const state = conversationStore.get(id);

    if (!state) {
      return NextResponse.json(
        { error: `Conversation ${id} not found` },
        { status: 404 }
      );
    }

    const body = await req.json();
    const { text } = body as { text?: string };

    if (!text) {
      return NextResponse.json(
        { error: "text is required" },
        { status: 400 }
      );
    }

    if (state.status === "opted_out") {
      return NextResponse.json({ messages: [] });
    }

    const tms = new TmsClient(state.tmsApiKey);
    const { replies, state: updated } = await processCustomerMessage(
      state,
      text,
      tms
    );

    conversationStore.set(id, updated);

    return NextResponse.json({
      messages: replies.map((r) => ({ text: r })),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
