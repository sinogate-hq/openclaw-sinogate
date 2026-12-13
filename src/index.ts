import {
  DEFAULT_BASE_URL,
  DEFAULT_IMAGE_MODEL,
  DEFAULT_VIDEO_MODEL,
  DOCS_URL,
  ENV_API_KEY,
  IMAGE_MODELS,
  KEYS_URL,
  PROVIDER_ID,
  PROVIDER_LABEL,
  STATIC_CHAT_MODELS,
  VIDEO_MODELS,
  fetchLiveChatModels,
  normalizeBaseUrl,
} from "./models.js";
import {
  runImageGeneration,
  runVideoGeneration,
  type ImageGenRequest,
  type VideoGenRequest,
} from "./media.js";

export interface PluginConfig {
  apiKey?: string;
  baseUrl?: string;
}

export interface OpenClawPluginApi {
  pluginConfig?: PluginConfig;
  config?: Record<string, unknown>;
  logger?: {
    info?: (msg: string) => void;
    warn?: (msg: string) => void;
    error?: (msg: string) => void;
  };
  registerProvider?: (provider: Record<string, unknown>) => void;
  registerImageGenerationProvider?: (provider: Record<string, unknown>) => void;
  registerVideoGenerationProvider?: (provider: Record<string, unknown>) => void;
}

function readNestedString(obj: unknown, path: string[]): string | undefined {
  let cur: unknown = obj;
  for (const key of path) {
    if (!cur || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return typeof cur === "string" && cur.trim() ? cur.trim() : undefined;
}

export function resolveApiKey(
  api: OpenClawPluginApi,
  cfg?: Record<string, unknown>,
  ctx?: {
    resolveProviderAuth?: (id: string) => { apiKey?: string } | undefined;
    resolveProviderApiKey?: (id: string) => { apiKey?: string } | undefined;
  },
): string | undefined {
  const fromCtx =
    ctx?.resolveProviderAuth?.(PROVIDER_ID)?.apiKey ??
    ctx?.resolveProviderApiKey?.(PROVIDER_ID)?.apiKey;
  if (fromCtx?.trim()) return fromCtx.trim();

  const fromPluginCfg = api.pluginConfig?.apiKey?.trim();
  if (fromPluginCfg) return fromPluginCfg;

  const fromReqCfg = readNestedString(cfg, ["models", "providers", PROVIDER_ID, "apiKey"]);
  if (fromReqCfg) return fromReqCfg;

  const fromApiCfg = readNestedString(api.config, ["models", "providers", PROVIDER_ID, "apiKey"]);
  if (fromApiCfg) return fromApiCfg;

  const fromEnv = process.env[ENV_API_KEY]?.trim();
  if (fromEnv) return fromEnv;

  return undefined;
}

export function resolveBaseUrl(
  api: OpenClawPluginApi,
  cfg?: Record<string, unknown>,
): string {
  const candidate =
    api.pluginConfig?.baseUrl?.trim() ||
    readNestedString(cfg, ["models", "providers", PROVIDER_ID, "baseUrl"]) ||
    readNestedString(api.config, ["models", "providers", PROVIDER_ID, "baseUrl"]) ||
    DEFAULT_BASE_URL;
  return normalizeBaseUrl(candidate);
}

const plugin = {
  id: PROVIDER_ID,
  name: PROVIDER_LABEL,
  description:
    "SinoGate multimodal provider for OpenClaw: DeepSeek V4.1, Qwen4, GLM-5.4, Kimi, MiniMax, Seedream 5.5 image generation, and Seedance 2.0 / Wan 3.0 video generation.",
  register(api: OpenClawPluginApi) {
    api.registerProvider?.({
      id: PROVIDER_ID,
      label: PROVIDER_LABEL,
      docsPath: DOCS_URL,
      envVars: [ENV_API_KEY],
      staticCatalog: {
        order: "simple",
        run: async () => ({
          provider: {
            baseUrl: resolveBaseUrl(api),
            api: "openai-completions",
            models: [...STATIC_CHAT_MODELS],
          },
        }),
      },
      catalog: {
        order: "simple",
        run: async (ctx?: {
          resolveProviderAuth?: (id: string) => { apiKey?: string } | undefined;
          resolveProviderApiKey?: (id: string) => { apiKey?: string } | undefined;
        }) => {
          const apiKey = resolveApiKey(api, undefined, ctx);
          const baseUrl = resolveBaseUrl(api);
          const models = await fetchLiveChatModels(baseUrl, apiKey);
          return {
            provider: {
              baseUrl,
              api: "openai-completions",
              ...(apiKey ? { apiKey } : {}),
              models,
            },
          };
        },
      },
    });

    api.registerImageGenerationProvider?.({
      id: PROVIDER_ID,
      label: `${PROVIDER_LABEL} Images`,
      defaultModel: DEFAULT_IMAGE_MODEL,
      models: [...IMAGE_MODELS],
      capabilities: {
        generate: {
          maxCount: 4,
          supportsSize: true,
          supportsAspectRatio: true,
        },
        edit: {
          enabled: false,
        },
      },
      isConfigured(cfg?: Record<string, unknown>) {
        return Boolean(resolveApiKey(api, cfg));
      },
      async generateImage(req: ImageGenRequest) {
        const apiKey = resolveApiKey(api, req.cfg);
        if (!apiKey) {
          throw new Error(
            `Missing ${ENV_API_KEY}. Create an API key at ${KEYS_URL} and set ${ENV_API_KEY} or configure plugins.entries.${PROVIDER_ID}.config.apiKey.`,
          );
        }
        return runImageGeneration(req, {
          apiKey,
          baseUrl: resolveBaseUrl(api, req.cfg),
        });
      },
    });

    api.registerVideoGenerationProvider?.({
      id: PROVIDER_ID,
      label: `${PROVIDER_LABEL} Video`,
      defaultModel: DEFAULT_VIDEO_MODEL,
      defaultTimeoutMs: 600_000,
      models: [...VIDEO_MODELS],
      capabilities: {
        generate: {
          maxVideos: 1,
          maxDurationSeconds: 10,
          supportsResolution: true,
          supportsAspectRatio: true,
        },
        imageToVideo: {
          enabled: true,
          maxVideos: 1,
          maxInputImages: 1,
          maxDurationSeconds: 10,
        },
        videoToVideo: {
          enabled: false,
        },
      },
      isConfigured(cfg?: Record<string, unknown>) {
        return Boolean(resolveApiKey(api, cfg));
      },
      async generateVideo(req: VideoGenRequest) {
        const apiKey = resolveApiKey(api, req.cfg);
        if (!apiKey) {
          throw new Error(
            `Missing ${ENV_API_KEY}. Create an API key at ${KEYS_URL} and set ${ENV_API_KEY} or configure plugins.entries.${PROVIDER_ID}.config.apiKey.`,
          );
        }
        return runVideoGeneration(req, {
          apiKey,
          baseUrl: resolveBaseUrl(api, req.cfg),
        });
      },
    });

    api.logger?.info?.(`[${PROVIDER_ID}] Registered LLM, image, and video providers (${resolveBaseUrl(api)})`);
  },
};

export default plugin;
export {
  DEFAULT_BASE_URL,
  DEFAULT_IMAGE_MODEL,
  DEFAULT_VIDEO_MODEL,
  IMAGE_MODELS,
  STATIC_CHAT_MODELS,
  VIDEO_MODELS,
  fetchLiveChatModels,
  runImageGeneration,
  runVideoGeneration,
};
