import { NextRequest, NextResponse } from "next/server";

const PHRASE_MAP: Record<string, string> = {
  "Kal shaam ko bhej do": "Send it tomorrow evening",
  "हाँ, सही है": "Yes, that is correct",
  "नकद नहीं था। क्या मैं ऑनलाइन भुगतान कर सकता हूँ?":
    "Did not have cash. Can I pay online?",
  "Aapne is shipment ke messages se opt-out kar liya hai. Hum aapko dobara message nahi karenge.":
    "You have opted out of messages for this shipment. We will not message you again.",
  "आपने इस शिपमेंट के लिए संदेशों से ऑप्ट-आउट कर लिया है। हम आपको दोबारा संदेश नहीं भेजेंगे।":
    "You have opted out of messages for this shipment. We will not message you again.",
  "இந்த ஆர்டருக்கான செய்திகளிலிருந்து நீங்கள் விலகிவிட்டீர்கள். இனி செய்தி அனுப்ப மாட்டோம்.":
    "You have opted out of messages for this shipment. We will not message you again.",
};

function patternTranslateToEnglish(text: string): string | null {
  // Opening: Hindi / Hinglish / Tamil re-attempt
  let m = text.match(/नमस्ते\s+(.+?),\s+(.+?)\s+के आपके ऑर्डर\s+\(([^)]+)\)\s+की डिलीवरी आज नहीं हो सकी/);
  if (m) {
    return `Hi ${m[1]}, we missed you for your ${m[2]} order (${m[3]}). Which day (today to 3 days ahead, excluding Sunday) and slot (morning, afternoon, or evening) works best for a re-attempt?`;
  }
  m = text.match(/Confirm ho gaya! Aapka (.+?) order \(([^)]+)\) (\d{4}-\d{2}-\d{2}) \(([^)]+)\) ko re-attempt ke liye schedule kar diya hai/);
  if (m) {
    return `Confirmed! Your ${m[1]} order (${m[2]}) is scheduled for re-attempt on ${m[3]} (${m[4]}). Thank you!`;
  }
  m = text.match(/पुष्टि हो गई! आपका (.+?) ऑर्डर \(([^)]+)\) (\d{4}-\d{2}-\d{2}) \(([^)]+)\) को डिलीवरी के लिए शेड्यूल कर दिया गया है/);
  if (m) {
    return `Confirmed! Your ${m[1]} order (${m[2]}) is scheduled for re-attempt on ${m[3]} (${m[4]}). Thank you!`;
  }
  m = text.match(/Ho gaya! Maine aapke order \(([^)]+)\) ko prepaid mein switch kar diya hai/);
  if (m) {
    return `Done! I've switched your order (${m[1]}) to prepaid. You will receive the payment link shortly from Dellivery.`;
  }
  return null;
}

function patternTranslateFromEnglish(text: string, targetLang: string): string | null {
  if (targetLang === "en") return null;
  const m = text.match(/Hi\s+(.+?),\s+we missed you for your\s+(.+?)\s+order\s+\(([^)]+)\)/i);
  if (m) {
    if (targetLang === "hi") {
      return `नमस्ते ${m[1]}, ${m[2]} के आपके ऑर्डर (${m[3]}) की डिलीवरी आज नहीं हो सकी। कृपया बताएं कि आप किस दिन और किस समय डिलीवरी चाहते हैं?`;
    }
    if (targetLang === "hinglish") {
      return `Hi ${m[1]}, aapka ${m[2]} order (${m[3]}) aaj deliver nahi ho paya. Aap kis din aur kis slot (morning, afternoon, evening) mein re-attempt chahte hain?`;
    }
    if (targetLang === "ta") {
      return `வணக்கம் ${m[1]}, உங்கள் ${m[2]} ஆர்டர் (${m[3]}) இன்று டெலிவரி செய்ய முடியவில்லை. எந்த நாளில், எந்த நேரத்தில் மறு டெலிவரி வேண்டும்?`;
    }
  }
  if (/Confirmed! Your/i.test(text)) {
    if (targetLang === "hi") return "पुष्टि हो गई! आपका ऑर्डर दोबारा डिलीवरी के लिए शेड्यूल कर दिया गया है। धन्यवाद!";
    if (targetLang === "hinglish") return "Confirm ho gaya! Aapka order re-attempt ke liye schedule kar diya gaya hai. Shukriya!";
    if (targetLang === "ta") return "உறுதி செய்யப்பட்டது! உங்கள் ஆர்டர் மறு டெலிவரிக்கு திட்டமிடப்பட்டுள்ளது. நன்றி!";
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const { text, targetLang = "en" } = (await req.json()) as {
      text?: string;
      targetLang?: string;
    };
    if (!text) {
      return NextResponse.json({ error: "text is required" }, { status: 400 });
    }

    if (process.env.OPENAI_API_KEY) {
      const baseUrl =
        process.env.OPENAI_BASE_URL || "https://api.openai.com/v1";
      const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [
            {
              role: "system",
              content: `Translate the following delivery support message into ${targetLang}. Return only the translation.`,
            },
            { role: "user", content: text },
          ],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const translated = data.choices?.[0]?.message?.content?.trim();
        if (translated) {
          return NextResponse.json({ translated });
        }
      }
    }

    const mapped =
      (targetLang === "en"
        ? PHRASE_MAP[text.trim()] || patternTranslateToEnglish(text.trim())
        : patternTranslateFromEnglish(text.trim(), targetLang));
    if (mapped) {
      return NextResponse.json({ translated: mapped });
    }

    return NextResponse.json({
      translated: `[Translated to ${targetLang.toUpperCase()}]: ${text}`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Translation failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
