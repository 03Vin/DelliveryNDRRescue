export interface BrandConfig {
  brand: string;
  tone: "friendly" | "formal" | "concise";
  allowedActions: Array<"reattempt" | "address_update" | "prepaid" | "rto">;
  languages: Array<"en" | "hi" | "hinglish" | "ta">;
}

const BRAND_CONFIGS: Record<string, BrandConfig> = {
  Wakefit: {
    brand: "Wakefit",
    tone: "friendly",
    allowedActions: ["reattempt", "address_update", "prepaid", "rto"],
    languages: ["en", "hi", "hinglish", "ta"],
  },
  Plum: {
    brand: "Plum",
    tone: "friendly",
    allowedActions: ["reattempt", "address_update", "prepaid", "rto"],
    languages: ["en", "hi", "hinglish", "ta"],
  },
  boAt: {
    brand: "boAt",
    tone: "concise",
    allowedActions: ["reattempt", "address_update", "prepaid", "rto"],
    languages: ["en", "hi", "hinglish", "ta"],
  },
  Bewakoof: {
    brand: "Bewakoof",
    tone: "friendly",
    allowedActions: ["reattempt", "address_update", "prepaid", "rto"],
    languages: ["en", "hi", "hinglish", "ta"],
  },
};

const DEFAULT_BRAND_CONFIG: BrandConfig = {
  brand: "Default",
  tone: "friendly",
  allowedActions: ["reattempt", "address_update", "prepaid", "rto"],
  languages: ["en", "hi", "hinglish", "ta"],
};

export function getBrandConfig(brand: string): BrandConfig {
  return BRAND_CONFIGS[brand] || { ...DEFAULT_BRAND_CONFIG, brand };
}

export function listBrandConfigs(): BrandConfig[] {
  return Object.values(BRAND_CONFIGS);
}
