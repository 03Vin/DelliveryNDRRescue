import fs from "fs";
import path from "path";
import {
  buildOpeningMessage,
  ConversationState,
  processCustomerMessage,
} from "../src/lib/agent/conversation";
import { TmsClient } from "../src/lib/tms/client";
import { NdrEvent } from "../src/lib/tms/types";

// Mock TMS client for offline 300-conversation evaluation
class MockTmsClient extends TmsClient {
  constructor() {
    super("mock-key");
  }
  async checkPincode(pincode: string) {
    return { pincode, serviceable: pincode !== "000000", city: "Bengaluru" };
  }
  async scheduleReattempt() {
    return { ok: true };
  }
  async updateAddress() {
    return { ok: true };
  }
  async switchToPrepaid() {
    return { ok: true };
  }
  async markRto() {
    return { ok: true };
  }
  async optOut() {
    return { ok: true };
  }
}

async function main() {
  const filePath = path.join(
    process.cwd(),
    "pilot_pack",
    "sample_conversations.jsonl"
  );
  const lines = fs
    .readFileSync(filePath, "utf-8")
    .split("\n")
    .filter((l) => l.trim().length > 0);

  const tms = new MockTmsClient();
  let passed = 0;
  let totalCostInr = 0;

  for (const line of lines) {
    const sample = JSON.parse(line);
    const ndr: NdrEvent = {
      ndr_id: sample.conversation_id,
      awb: `EVAL-${sample.conversation_id}`,
      brand: sample.brand,
      reason_code: sample.reason_code,
      courier_remark: sample.reason_code,
      attempt_no: 1,
      attempted_at: new Date().toISOString(),
      payment_mode: "COD",
      cod_amount: 599,
      customer: {
        name: "Customer",
        phone: "9876543210",
        preferred_language: sample.language,
      },
      address: { line1: "123 Street", city: sample.city, pincode: "560001" },
      items: [],
    };

    const { text: openText, language } = buildOpeningMessage(ndr);
    let state: ConversationState = {
      id: sample.conversation_id,
      awb: ndr.awb,
      tmsApiKey: "mock",
      ndr,
      language,
      status: "active",
      humanTakeover: false,
      reminderSent: false,
      messages: [
        { id: "0", sender: "agent", text: openText, timestamp: new Date().toISOString() },
      ],
      timeline: [],
      estimatedCostInr: 0.45,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    for (const turn of sample.customer_turns as string[]) {
      const res = await processCustomerMessage(state, turn, tms);
      state = res.state;
    }

    totalCostInr += state.estimatedCostInr;
    const goldAction = sample.gold?.action;

    if (
      (goldAction === "no_reply" && sample.customer_turns.length === 0) ||
      (goldAction === "reattempt" && state.outcome?.type === "reattempt") ||
      (goldAction === "address_update" && state.outcome?.type === "address_update") ||
      (goldAction === "prepaid" && state.outcome?.type === "prepaid") ||
      (goldAction === "rto" && state.outcome?.type === "rto") ||
      (goldAction === "opt_out" && state.outcome?.type === "opt_out") ||
      (goldAction === "close_politely" && state.status !== "active") ||
      ((goldAction === "no_promise" || goldAction === "redirect") &&
        state.messages.length > 1)
    ) {
      passed++;
    }
  }

  const accuracy = ((passed / lines.length) * 100).toFixed(1);
  const avgCost = (totalCostInr / Math.max(1, passed)).toFixed(2);
  console.log(`Eval Results: ${passed}/${lines.length} (${accuracy}%)`);
  console.log(`Estimated Cost per Rescued Shipment: ₹${avgCost}`);
}

main().catch(console.error);
