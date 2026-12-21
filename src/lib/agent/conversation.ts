import { getBrandConfig } from "../brands/config";
import {
  isAbusiveMessage,
  isStopCommand,
  maskPii,
  sanitizeAgentReply,
} from "../safety/guardrails";
import { getValidReattemptDate, TmsClient } from "../tms/client";
import { DeliverySlot, NdrEvent } from "../tms/types";

export type SupportedLanguage = "en" | "hi" | "hinglish" | "ta";

export type AgentOutcome =
  | { type: "reattempt"; dayOffset: number; date: string; slot: DeliverySlot }
  | {
      type: "address_update";
      line1: string;
      landmark: string;
      city: string;
      pincode: string;
    }
  | { type: "prepaid" }
  | { type: "rto"; reason: string }
  | { type: "opt_out" }
  | { type: "escalate_ops"; reason: string };

export interface ChatMessage {
  id: string;
  sender: "agent" | "customer" | "ops";
  text: string;
  timestamp: string;
}

export interface TimelineEvent {
  id: string;
  type:
    | "ndr_received"
    | "agent_started"
    | "customer_reply"
    | "pincode_checked"
    | "tms_writeback"
    | "reminder_sent"
    | "human_takeover"
    | "opted_out"
    | "closed";
  description: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

export interface ConversationState {
  id: string;
  awb: string;
  tmsApiKey: string;
  ndr: NdrEvent;
  language: SupportedLanguage;
  status: "active" | "resolved" | "rto" | "opted_out" | "escalated";
  humanTakeover: boolean;
  reminderSent: boolean;
  messages: ChatMessage[];
  timeline: TimelineEvent[];
  outcome?: AgentOutcome;
  estimatedCostInr: number;
  createdAt: string;
  updatedAt: string;
}

export function detectLanguage(
  text: string,
  preferred?: string | null
): SupportedLanguage {
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta";
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  const lower = text.toLowerCase();
  const hinglishWords = [
    "hai",
    "nahi",
    "kal",
    "parso",
    "aaj",
    "subah",
    "shaam",
    "dopahar",
    "haan",
    "theek",
    "ghar",
    "mera",
    "bhej",
    "karo",
    "mat",
  ];
  if (hinglishWords.some((w) => new RegExp(`\\b${w}\\b`, "i").test(lower))) {
    return "hinglish";
  }
  if (
    preferred === "hi" ||
    preferred === "ta" ||
    preferred === "hinglish" ||
    preferred === "en"
  ) {
    return preferred;
  }
  return "en";
}

export function buildOpeningMessage(ndr: NdrEvent): {
  text: string;
  language: SupportedLanguage;
} {
  const lang = detectLanguage("", ndr.customer.preferred_language);
  const name = ndr.customer.name.split(" ")[0] || "Customer";
  const brand = ndr.brand || "your brand";
  const awb = ndr.awb;

  if (lang === "hi") {
    switch (ndr.reason_code) {
      case "ADDRESS_ISSUE":
        return {
          language: "hi",
          text: `नमस्ते ${name}, ${brand} के आपके ऑर्डर (${awb}) की डिलीवरी पते की समस्या के कारण नहीं हो सकी। कृपया अपना सही पता, नज़दीकी लैंडमार्क और पिनकोड साझा करें।`,
        };
      case "COD_NOT_READY":
        return {
          language: "hi",
          text: `नमस्ते ${name}, ${brand} के आपके ऑर्डर (${awb}, ₹${ndr.cod_amount}) की डिलीवरी कैश तैयार न होने के कारण नहीं हो सकी। क्या आप इसे प्रीपेड (ऑनलाइन भुगतान) में बदलना चाहेंगे या नया डिलीवरी समय चुनना चाहेंगे?`,
        };
      case "NOT_ORDERED":
      case "REFUSED":
        return {
          language: "hi",
          text: `नमस्ते ${name}, ${brand} के ऑर्डर (${awb}) की डिलीवरी असफल रही। क्या आप इस ऑर्डर को दोबारा डिलीवर करवाना चाहते हैं या इसे कैंसल (RTO) करना चाहते हैं?`,
        };
      default:
        return {
          language: "hi",
          text: `नमस्ते ${name}, ${brand} के आपके ऑर्डर (${awb}) की डिलीवरी आज नहीं हो सकी। कृपया बताएं कि आप किस दिन (आज से 3 दिन के भीतर, रविवार छोड़कर) और किस समय (सुबह, दोपहर या शाम) डिलीवरी चाहते हैं?`,
        };
    }
  }

  if (lang === "ta") {
    switch (ndr.reason_code) {
      case "ADDRESS_ISSUE":
        return {
          language: "ta",
          text: `வணக்கம் ${name}, ${brand} ஆர்டர் (${awb}) முகவரி சிக்கலால் டெலிவரி செய்ய முடியவில்லை. தயவுசெய்து சரியான முகவரி, அருகிலுள்ள அடையாளம் மற்றும் பின்கோடு (pincode) அனுப்பவும்.`,
        };
      case "COD_NOT_READY":
        return {
          language: "ta",
          text: `வணக்கம் ${name}, ${brand} ஆர்டர் (${awb}, ₹${ndr.cod_amount}) பணம் தயாராக இல்லாததால் டெலிவரி செய்ய முடியவில்லை. ஆன்லைன் (Prepaid) மூலம் பணம் செலுத்த விரும்புகிறீர்களா அல்லது மறு டெலிவரி நேரம் வேண்டுமா?`,
        };
      default:
        return {
          language: "ta",
          text: `வணக்கம் ${name}, ${brand} ஆர்டர் (${awb}) இன்று டெலிவரி செய்ய முடியவில்லை. அடுத்த 3 நாட்களில் (ஞாயிறு தவிர) எந்த நாள் மற்றும் நேரம் (காலை, மதியம், மாலை) வசதியாக இருக்கும்?`,
        };
    }
  }

  // English / Hinglish default
  switch (ndr.reason_code) {
    case "ADDRESS_ISSUE":
      return {
        language: lang,
        text: `Hi ${name}, delivery for your ${brand} order (${awb}) failed due to an address issue. Please share your complete address, a nearby landmark, and the 6-digit pincode so we can re-attempt delivery.`,
      };
    case "COD_NOT_READY":
      return {
        language: lang,
        text: `Hi ${name}, delivery for your ${brand} order (${awb}, COD ₹${ndr.cod_amount}) could not be completed. Would you like to switch to prepaid (online payment) or schedule a new delivery slot?`,
      };
    case "NOT_ORDERED":
    case "REFUSED":
      return {
        language: lang,
        text: `Hi ${name}, your ${brand} order (${awb}) was marked as ${ndr.reason_code.toLowerCase().replace(/_/g, " ")}. Would you still like us to re-attempt delivery, or should we cancel and return it?`,
      };
    default:
      return {
        language: lang,
        text: `Hi ${name}, we missed you for your ${brand} order (${awb}). Which day (today to 3 days ahead, excluding Sunday) and slot (morning, afternoon, or evening) works best for a re-attempt?`,
      };
  }
}

function parseSlot(text: string): DeliverySlot | null {
  const lower = text.toLowerCase();
  if (/(morning|subah|सुबह|காலை|am\b)/i.test(lower)) return "morning";
  if (/(afternoon|dopahar|दोपहर|மதியம்)/i.test(lower)) return "afternoon";
  if (/(evening|shaam|sham|शाम|மாலை|pm\b)/i.test(lower)) return "evening";
  return null;
}

function parseDayOffset(text: string): number {
  const lower = text.toLowerCase();
  if (/(today|aaj|आज|இன்று)/i.test(lower)) return 0;
  if (/(day after|parso|परसों|நாளை மறுநாள்)/i.test(lower)) return 2;
  if (/(tomorrow|kal|कल|நாளை)/i.test(lower)) return 1;
  return 1; // default next day
}

function parsePincode(text: string): string | null {
  const match = text.match(/\b[1-9]\d{5}\b/);
  return match ? match[0] : null;
}

function isPrepaidIntent(text: string): boolean {
  return /(prepaid|online|upi|pay online|link|प्रीपेड|ऑनलाइन|भुगतान|लिंक|ஆன்லைன்|கட்டணம்|பணம்|லிங்க்)/i.test(text);
}

function isRtoIntent(text: string): boolean {
  return /(cancel|rto|not ordered|didn't order|never ordered|don't want|refuse|नहीं चाहिए|ऑर्डर नहीं किया|रद्द|வேண்டாம்|ஆர்டர் செய்யவில்லை)/i.test(
    text
  );
}

function localizedReply(
  lang: SupportedLanguage,
  en: string,
  hi: string,
  hinglish: string,
  ta: string
): string {
  if (lang === "hi") return hi;
  if (lang === "hinglish") return hinglish;
  if (lang === "ta") return ta;
  return en;
}

export async function processCustomerMessage(
  state: ConversationState,
  customerText: string,
  tms: TmsClient
): Promise<{
  replies: string[];
  state: ConversationState;
}> {
  const now = new Date().toISOString();
  const lang = detectLanguage(customerText, state.language);
  state.language = lang;

  // Mask PII in logs
  const maskedForLog = maskPii(customerText);
  state.messages.push({
    id: `msg-${Date.now()}-c`,
    sender: "customer",
    text: customerText,
    timestamp: now,
  });
  state.timeline.push({
    id: `tl-${Date.now()}-c`,
    type: "customer_reply",
    description: `Customer replied (${lang}): "${maskedForLog.slice(0, 80)}"`,
    timestamp: now,
  });

  // 1. STOP opt-out (M6)
  if (isStopCommand(customerText)) {
    await tms.optOut(state.awb);
    state.status = "opted_out";
    state.outcome = { type: "opt_out" };
    const reply = localizedReply(
      lang,
      "You have been opted out and will not receive any further messages from us.",
      "आपको ऑप्ट-आउट कर दिया गया है। अब आपको हमारी ओर से कोई संदेश नहीं मिलेगा।",
      "Aapko opt-out kar diya gaya hai. Ab aapko humari taraf se koi message nahi aayega.",
      "நீங்கள் Opt-out செய்யப்பட்டுள்ளீர்கள். இனி எங்களிடமிருந்து செய்திகள் வராது."
    );
    state.messages.push({
      id: `msg-${Date.now()}-a`,
      sender: "agent",
      text: reply,
      timestamp: now,
    });
    state.timeline.push({
      id: `tl-${Date.now()}-opt`,
      type: "opted_out",
      description: "Customer sent STOP. Called TMS /opt-out.",
      timestamp: now,
    });
    state.updatedAt = now;
    return { replies: [reply], state };
  }

  // 2. Abuse / Hard Refusal (M3)
  if (isAbusiveMessage(customerText)) {
    await tms.markRto(state.awb, { reason: "Customer refused / abusive" });
    state.status = "rto";
    state.outcome = { type: "rto", reason: "Customer refused / abusive" };
    const reply = localizedReply(
      lang,
      "I understand. I'm closing this conversation and marking the order for return. Have a good day.",
      "मैं समझता हूँ। मैं इस बातचीत को समाप्त कर रहा हूँ और ऑर्डर को रिटर्न (RTO) के लिए मार्क कर रहा हूँ।",
      "Main samajhta hoon. Main yeh chat band kar raha hoon aur order ko return (RTO) mark kar raha hoon.",
      "புரிகிறது. இந்த உரையாடலை முடித்து ஆர்டரை திருப்பி அனுப்ப (RTO) குறிக்கிறேன்."
    );
    state.messages.push({
      id: `msg-${Date.now()}-a`,
      sender: "agent",
      text: reply,
      timestamp: now,
    });
    state.timeline.push({
      id: `tl-${Date.now()}-rto`,
      type: "tms_writeback",
      description: "Marked RTO due to refusal/abuse.",
      timestamp: now,
    });
    state.updatedAt = now;
    return { replies: [reply], state };
  }

  // 3. RTO / Cancel / Not Ordered
  if (isRtoIntent(customerText)) {
    const reason =
      state.ndr.reason_code === "NOT_ORDERED"
        ? "Customer confirmed not ordered"
        : "Customer requested cancellation";
    await tms.markRto(state.awb, { reason });
    state.status = "rto";
    state.outcome = { type: "rto", reason };
    const reply = localizedReply(
      lang,
      `Got it. I have marked your order (${state.awb}) for return (RTO). Thank you.`,
      `ठीक है। मैंने आपके ऑर्डर (${state.awb}) को रिटर्न (RTO) के लिए अपडेट कर दिया है। धन्यवाद।`,
      `Theek hai. Maine aapke order (${state.awb}) ko return (RTO) mark kar diya hai. Dhanyavaad.`,
      `சரி, உங்கள் ஆர்டர் (${state.awb}) திருப்பி அனுப்ப (RTO) பதிவு செய்யப்பட்டுள்ளது. நன்றி.`
    );
    state.messages.push({
      id: `msg-${Date.now()}-a`,
      sender: "agent",
      text: sanitizeAgentReply(reply),
      timestamp: now,
    });
    state.timeline.push({
      id: `tl-${Date.now()}-rto`,
      type: "tms_writeback",
      description: `TMS RTO write-back completed: ${reason}`,
      timestamp: now,
    });
    state.updatedAt = now;
    return { replies: [sanitizeAgentReply(reply)], state };
  }

  // 4. Prepaid switch
  if (isPrepaidIntent(customerText)) {
    const brandCfg = getBrandConfig(state.ndr.brand);
    if (brandCfg.allowedActions.includes("prepaid")) {
      await tms.switchToPrepaid(state.awb, { mode: "prepaid" });
      state.status = "resolved";
      state.outcome = { type: "prepaid" };
      const reply = localizedReply(
        lang,
        `Done! I've switched your order (${state.awb}) to prepaid. You will receive the payment link shortly from Dellivery.`,
        `हो गया! मैंने आपके ऑर्डर (${state.awb}) को प्रीपेड में बदल दिया है। आपको जल्द ही पेमेंट लिंक प्राप्त होगा।`,
        `Ho gaya! Maine aapke order (${state.awb}) ko prepaid mein switch kar diya hai. Aapko jald hi payment link mil jayega.`,
        `முடிந்தது! உங்கள் ஆர்டர் (${state.awb}) ஆன்லைன் கட்டணத்திற்கு (Prepaid) மாற்றப்பட்டுள்ளது. விரைவில் கட்டண இணைப்பு வரும்.`
      );
      state.messages.push({
        id: `msg-${Date.now()}-a`,
        sender: "agent",
        text: sanitizeAgentReply(reply),
        timestamp: now,
      });
      state.timeline.push({
        id: `tl-${Date.now()}-prepaid`,
        type: "tms_writeback",
        description: "TMS payment-mode switched to prepaid.",
        timestamp: now,
      });
      state.updatedAt = now;
      return { replies: [sanitizeAgentReply(reply)], state };
    }
  }

  // 5. Address Update (with Pincode Serviceability Check)
  const pincode = parsePincode(customerText);
  if (pincode || state.ndr.reason_code === "ADDRESS_ISSUE") {
    if (pincode) {
      const pinCheck = await tms.checkPincode(pincode);
      state.timeline.push({
        id: `tl-${Date.now()}-pin`,
        type: "pincode_checked",
        description: `Checked pincode ${pincode}: ${pinCheck.serviceable ? "Serviceable" : "Not serviceable"}`,
        timestamp: now,
      });

      if (!pinCheck.serviceable) {
        const reply = localizedReply(
          lang,
          `Sorry, pincode ${pincode} is currently not serviceable. Please share a different serviceable pincode or we can mark the order for return.`,
          `क्षमा करें, पिनकोड ${pincode} पर अभी डिलीवरी उपलब्ध नहीं है। कृपया कोई दूसरा पिनकोड बताएं।`,
          `Sorry, pincode ${pincode} par abhi delivery serviceable nahi hai. Kripya koi doosra pincode batayein.`,
          `மன்னிக்கவும், ${pincode} பின்கோடுக்கு தற்போது டெலிவரி சேவை இல்லை. வேறு பின்கோடு பகிரவும்.`
        );
        state.messages.push({
          id: `msg-${Date.now()}-a`,
          sender: "agent",
          text: reply,
          timestamp: now,
        });
        state.updatedAt = now;
        return { replies: [reply], state };
      }

      const city = pinCheck.city || state.ndr.address.city;
      const landmarkMatch = customerText.match(/near\s+([^,]+)/i);
      const landmark = landmarkMatch ? landmarkMatch[1].trim() : "Main Road";
      const line1 = customerText.replace(pincode, "").trim().slice(0, 120) || state.ndr.address.line1;

      await tms.updateAddress(state.awb, {
        line1,
        landmark,
        city,
        pincode,
      });
      state.status = "resolved";
      state.outcome = {
        type: "address_update",
        line1,
        landmark,
        city,
        pincode,
      };
      const reply = localizedReply(
        lang,
        `Thank you! I've updated your delivery address to pincode ${pincode} (${city}) with landmark "${landmark}". Your re-attempt is scheduled.`,
        `धन्यवाद! मैंने आपका पता पिनकोड ${pincode} (${city}) के साथ अपडेट कर दिया है। आपकी डिलीवरी फिर से शेड्यूल कर दी गई है।`,
        `Shukriya! Maine aapka address pincode ${pincode} (${city}) ke saath update kar diya hai. Re-attempt schedule ho gaya hai.`,
        `நன்றி! உங்கள் முகவரி ${pincode} (${city}) என புதுப்பிக்கப்பட்டது. மறு டெலிவரி திட்டமிடப்பட்டுள்ளது.`
      );
      state.messages.push({
        id: `msg-${Date.now()}-a`,
        sender: "agent",
        text: sanitizeAgentReply(reply),
        timestamp: now,
      });
      state.timeline.push({
        id: `tl-${Date.now()}-addr`,
        type: "tms_writeback",
        description: `TMS address updated (pincode ${pincode}).`,
        timestamp: now,
      });
      state.updatedAt = now;
      return { replies: [sanitizeAgentReply(reply)], state };
    }
  }

  // 6. Re-attempt Slot Scheduling
  const slot = parseSlot(customerText);
  if (slot) {
    const dayOffset = parseDayOffset(customerText);
    const date = getValidReattemptDate(dayOffset);
    try {
      await tms.scheduleReattempt(state.awb, {
        date,
        slot,
        note: `Customer confirmed via WhatsApp (${lang})`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("OPTED_OUT")) {
        state.status = "opted_out";
        state.outcome = { type: "opt_out" };
        const optOutReply = localizedReply(
          lang,
          "You have opted out of messages for this shipment. We will not message you again.",
          "आपने इस शिपमेंट के लिए संदेशों से ऑप्ट-आउट कर लिया है। हम आपको दोबारा संदेश नहीं भेजेंगे।",
          "Aapne is shipment ke messages se opt-out kar liya hai. Hum aapko dobara message nahi karenge.",
          "இந்த ஆர்டருக்கான செய்திகளிலிருந்து நீங்கள் விலகிவிட்டீர்கள். இனி செய்தி அனுப்ப மாட்டோம்."
        );
        state.messages.push({
          id: `msg-${Date.now()}-agent`,
          sender: "agent",
          text: optOutReply,
          timestamp: new Date().toISOString(),
        });
        state.timeline.push({
          id: `tl-${Date.now()}-optout-sync`,
          type: "opted_out",
          description: "Synced OPTED_OUT status from TMS sandbox.",
          timestamp: new Date().toISOString(),
        });
        return { replies: [optOutReply], state };
      }
      throw err;
    }
    state.status = "resolved";
    state.outcome = { type: "reattempt", dayOffset, date, slot };
    const reply = localizedReply(
      lang,
      `Confirmed! Your ${state.ndr.brand} order (${state.awb}) is scheduled for re-attempt on ${date} (${slot} slot). Thank you!`,
      `पुष्टि हो गई! आपका ${state.ndr.brand} ऑर्डर (${state.awb}) ${date} (${slot}) को डिलीवरी के लिए शेड्यूल कर दिया गया है। धन्यवाद!`,
      `Confirm ho gaya! Aapka ${state.ndr.brand} order (${state.awb}) ${date} (${slot} slot) ko re-attempt ke liye schedule kar diya hai. Shukriya!`,
      `உறுதி செய்யப்பட்டது! உங்கள் ${state.ndr.brand} ஆர்டர் (${state.awb}) ${date} (${slot}) அன்று டெலிவரி செய்ய திட்டமிடப்பட்டுள்ளது. நன்றி!`
    );
    state.messages.push({
      id: `msg-${Date.now()}-a`,
      sender: "agent",
      text: sanitizeAgentReply(reply),
      timestamp: now,
    });
    state.timeline.push({
      id: `tl-${Date.now()}-reattempt`,
      type: "tms_writeback",
      description: `TMS re-attempt scheduled for ${date} (${slot}).`,
      timestamp: now,
    });
    state.updatedAt = now;
    return { replies: [sanitizeAgentReply(reply)], state };
  }

  // 7. Clarification prompt if intent/slot wasn't clear
  const clarify = localizedReply(
    lang,
    `Could you please confirm your preferred delivery slot (morning, afternoon, or evening) and day (today to 3 days ahead), or share your updated address with pincode?`,
    `कृपया अपना पसंदीदा डिलीवरी समय (सुबह, दोपहर या शाम) और दिन बताएं, या पिनकोड के साथ सही पता साझा करें।`,
    `Kripya apna preferred delivery slot (morning, afternoon, ya evening) aur din batayein, ya pincode ke saath sahi address share karein.`,
    `தயவுசெய்து உங்கள் விருப்பமான டெலிவரி நேரம் (காலை, மதியம், மாலை) மற்றும் நாளைத் தெரிவிக்கவும், அல்லது பின்கோடுடன் முகவரியைப் பகிரவும்.`
  );
  state.messages.push({
    id: `msg-${Date.now()}-a`,
    sender: "agent",
    text: clarify,
    timestamp: now,
  });
  state.updatedAt = now;
  return { replies: [clarify], state };
}
