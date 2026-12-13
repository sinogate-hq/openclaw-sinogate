export interface OpenClawModelEntry {
  id: string;
  name: string;
  reasoning?: boolean;
  input?: Array<"text" | "image">;
  contextWindow?: number;
  maxTokens?: number;
  cost?: {
    input: number;
    output: number;
    cacheRead?: number;
    cacheWrite?: number;
  };
}

export const DEFAULT_BASE_URL = "https://api.sinogate.ai/v1";
export const PROVIDER_ID = "sinogate";
export const PROVIDER_LABEL = "SinoGate";
export const ENV_API_KEY = "SINOGATE_API_KEY";
export const CREDITS_URL = "https://sinogate.ai/app/credits";
export const KEYS_URL = "https://sinogate.ai/app/keys";
export const DOCS_URL = "https://sinogate.ai/docs/use-cases/openclaw";

export const STATIC_CHAT_MODELS: OpenClawModelEntry[] = [
  {
    id: "deepseek-v4-1-flash-261017",
    name: "DeepSeek-V4.1-Flash",
    reasoning: true,
    input: ["text", "image"],
    contextWindow: 1_000_000,
    maxTokens: 384_000,
    cost: { input: 0.18, output: 0.72, cacheRead: 0.0036, cacheWrite: 0 },
  },
  {
    id: "deepseek-v4-1-flash-economy-261017",
    name: "DeepSeek-V4.1-Flash Economy",
    reasoning: true,
    input: ["text", "image"],
    contextWindow: 1_000_000,
    maxTokens: 384_000,
    cost: { input: 0.144, output: 0.576, cacheRead: 0.00288, cacheWrite: 0 },
  },
  {
    id: "deepseek-v4-pro-ga-260813",
    name: "DeepSeek-V4-Pro",
    reasoning: true,
    input: ["text"],
    contextWindow: 1_000_000,
    maxTokens: 384_000,
    cost: { input: 0.92, output: 2.77, cacheRead: 0.031, cacheWrite: 0 },
  },
  {
    id: "qwen4-max",
    name: "Qwen4-Max",
    reasoning: true,
    input: ["text", "image"],
    contextWindow: 262_144,
    maxTokens: 65_536,
  },
  {
    id: "qwen3.8-max",
    name: "Qwen3.8-Max",
    reasoning: true,
    input: ["text", "image"],
    contextWindow: 262_144,
    maxTokens: 65_536,
  },
  {
    id: "qwen3.6-flash",
    name: "Qwen3.6-Flash",
    reasoning: true,
    input: ["text", "image"],
    contextWindow: 1_000_000,
    maxTokens: 65_536,
  },
  {
    id: "glm-5.4",
    name: "GLM-5.4",
    reasoning: true,
    input: ["text", "image"],
    contextWindow: 200_000,
    maxTokens: 65_536,
  },
  {
    id: "kimi-k3.1-pro",
    name: "Kimi-K3.1-Pro",
    reasoning: true,
    input: ["text", "image"],
    contextWindow: 262_144,
    maxTokens: 65_536,
  },
  {
    id: "MiniMax-M3",
    name: "MiniMax-M3",
    reasoning: true,
    input: ["text"],
    contextWindow: 204_800,
    maxTokens: 65_536,
  },
];

export const DEFAULT_IMAGE_MODEL = "dola-seedream-5-5-261028";
export const IMAGE_MODELS = [
  "dola-seedream-5-5-261028",
  "dola-seedream-5-0-pro-260628",
  "dola-seedream-5-0-flash-260915",
  "qwen-image-3.0-pro",
  "qwen-image-3.0",
  "wan2.7-image-pro",
  "wan2.7-image",
  "z-image-turbo",
] as const;

export const DEFAULT_VIDEO_MODEL = "dreamina-seedance-2-0-fast-260128";
export const VIDEO_MODELS = [
  "dreamina-seedance-2-0-fast-260128",
  "dreamina-seedance-2-0-mini-260615",
  "wan3.0-video-prime",
  "wan3.0-video",
  "wan2.6-t2v",
] as const;

const NON_CHAT_PATTERN =
  /seedream|seedance|qwen-image|wan\d+\.\d+-(?:image|video|t2v|i2v)|z-image|kling|cogvideo|jimeng|flux|sora/i;

export function isNonChatModelId(id: string): boolean {
  return NON_CHAT_PATTERN.test(id);
}

export function normalizeBaseUrl(raw?: string): string {
  const trimmed = raw?.trim();
  if (!trimmed) return DEFAULT_BASE_URL;
  return trimmed.replace(/\/+$/, "");
}

export async function fetchLiveChatModels(
  baseUrl: string,
  apiKey?: string,
  fetchFn: typeof fetch = fetch,
): Promise<OpenClawModelEntry[]> {
  const knownById = new Map(STATIC_CHAT_MODELS.map((m) => [m.id, m]));
  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const res = await fetchFn(`${normalizeBaseUrl(baseUrl)}/models`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return [...STATIC_CHAT_MODELS];
    const json = (await res.json()) as { data?: Array<{ id?: string; name?: string }> };
    const rows = Array.isArray(json?.data) ? json.data : [];
    if (rows.length === 0) return [...STATIC_CHAT_MODELS];

    const merged: OpenClawModelEntry[] = [];
    const seen = new Set<string>();

    // Keep flagship static models first in curated order when present live
    const liveIds = new Set(rows.map((r) => r.id).filter((id): id is string => Boolean(id)));
    for (const staticModel of STATIC_CHAT_MODELS) {
      if (liveIds.has(staticModel.id)) {
        merged.push(staticModel);
        seen.add(staticModel.id);
      }
    }
    for (const row of rows) {
      const id = row.id?.trim();
      if (!id || seen.has(id) || isNonChatModelId(id)) continue;
      seen.add(id);
      merged.push(
        knownById.get(id) ?? {
          id,
          name: row.name?.trim() || id,
          input: ["text"],
          contextWindow: 128_000,
          maxTokens: 16_384,
        },
      );
    }
    return merged.length > 0 ? merged : [...STATIC_CHAT_MODELS];
  } catch {
    return [...STATIC_CHAT_MODELS];
  }
}
