import { NextRequest, NextResponse } from "next/server";
import { conversationStore } from "@/lib/store";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const state = conversationStore.get(id);
  if (!state) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const body = await req.json();
  const now = new Date().toISOString();

  if (body.action === "takeover") {
    state.humanTakeover = true;
    state.status = "escalated";
    state.timeline.push({
      id: `tl-${Date.now()}-takeover`,
      type: "human_takeover",
      description: "Ops agent took over the conversation",
      timestamp: now,
    });
    state.updatedAt = now;
    conversationStore.set(id, state);
    return NextResponse.json({ ok: true, state });
  }

  if (body.action === "ops_message" && body.text) {
    state.humanTakeover = true;
    state.messages.push({
      id: `msg-${Date.now()}-ops`,
      sender: "ops",
      text: body.text,
      timestamp: now,
    });
    state.updatedAt = now;
    conversationStore.set(id, state);
    return NextResponse.json({ ok: true, state });
  }

  if (body.action === "reminder") {
    if (state.reminderSent) {
      state.status = "escalated";
      state.timeline.push({
        id: `tl-${Date.now()}-esc`,
        type: "human_takeover",
        description: "No reply after 1 reminder; handed off to Ops desk.",
        timestamp: now,
      });
      state.updatedAt = now;
      conversationStore.set(id, state);
      return NextResponse.json({ ok: true, escalated: true, state });
    }

    state.reminderSent = true;
    const reminderText =
      "Quick reminder: please reply with your preferred delivery slot or updated address so we can re-attempt your order.";
    state.messages.push({
      id: `msg-${Date.now()}-rem`,
      sender: "agent",
      text: reminderText,
      timestamp: now,
    });
    state.timeline.push({
      id: `tl-${Date.now()}-rem`,
      type: "reminder_sent",
      description: "Sent 1st (and final) reminder to customer.",
      timestamp: now,
    });
    state.updatedAt = now;
    conversationStore.set(id, state);
    return NextResponse.json({ ok: true, state });
  }

  if (body.action === "set_language" && body.language) {
    state.language = body.language;
    state.updatedAt = now;
    conversationStore.set(id, state);
    return NextResponse.json({ ok: true, state });
  }

  if (body.action === "simulate_customer" && body.text) {
    const { processCustomerMessage } = await import("@/lib/agent/conversation");
    const { TmsClient } = await import("@/lib/tms/client");
    const tms = new TmsClient(state.tmsApiKey);
    const { state: updated } = await processCustomerMessage(state, body.text, tms);
    conversationStore.set(id, updated);
    return NextResponse.json({ ok: true, state: updated });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
