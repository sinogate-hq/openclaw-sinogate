import {
  CREDITS_URL,
  DEFAULT_IMAGE_MODEL,
  DEFAULT_VIDEO_MODEL,
  ENV_API_KEY,
  KEYS_URL,
  normalizeBaseUrl,
} from "./models.js";

export interface GeneratedMediaAsset {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  revisedPrompt?: string;
}

export interface ImageGenRequest {
  prompt: string;
  model?: string;
  count?: number;
  n?: number;
  size?: string;
  aspectRatio?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  cfg?: Record<string, unknown>;
}

export interface VideoGenRequest {
  prompt: string;
  model?: string;
  durationSeconds?: number;
  duration?: number;
  resolution?: string;
  aspectRatio?: string;
  ratio?: string;
  inputImages?: Array<{
    buffer?: Buffer;
    mimeType?: string;
    url?: string;
  }>;
  timeoutMs?: number;
  signal?: AbortSignal;
  cfg?: Record<string, unknown>;
}

function extractErrorMessage(status: number, bodyText: string): string {
  try {
    const parsed = JSON.parse(bodyText) as {
      error?: { message?: string; code?: string; credits_url?: string };
      message?: string;
    };
    const msg = parsed?.error?.message || parsed?.message;
    if (msg) return msg;
  } catch {
    // ignore JSON parse failure
  }
  if (status === 401) {
    return `Authentication failed (401). Set ${ENV_API_KEY} with a valid key from ${KEYS_URL}.`;
  }
  if (status === 429) {
    return `Insufficient credits or rate limited (429). Check or top up at ${CREDITS_URL}.`;
  }
  return `SinoGate API error (HTTP ${status}): ${bodyText.slice(0, 300)}`;
}

function aspectRatioToSize(aspectRatio?: string): string | undefined {
  switch (aspectRatio) {
    case "1:1":
      return "1024x1024";
    case "16:9":
      return "1792x1024";
    case "9:16":
      return "1024x1792";
    case "4:3":
      return "1365x1024";
    case "3:4":
      return "1024x1365";
    case "3:2":
      return "1536x1024";
    case "2:3":
      return "1024x1536";
    default:
      return undefined;
  }
}

function extensionForMime(mimeType: string): string {
  if (mimeType.includes("jpeg") || mimeType.includes("jpg")) return "jpg";
  if (mimeType.includes("webp")) return "webp";
  return "png";
}

export async function runImageGeneration(
  req: ImageGenRequest,
  opts: {
    apiKey: string;
    baseUrl: string;
    fetchFn?: typeof fetch;
  },
): Promise<{ images: GeneratedMediaAsset[]; model: string }> {
  const fetchFn = opts.fetchFn ?? fetch;
  const model = req.model?.trim() || DEFAULT_IMAGE_MODEL;
  const baseUrl = normalizeBaseUrl(opts.baseUrl);
  const count = Math.max(1, Math.min(4, req.count ?? req.n ?? 1));
  const size = req.size || aspectRatioToSize(req.aspectRatio);

  const payload: Record<string, unknown> = {
    model,
    prompt: req.prompt,
    n: count,
  };
  if (size) payload.size = size;

  const res = await fetchFn(`${baseUrl}/images/generations`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${opts.apiKey}`,
    },
    body: JSON.stringify(payload),
    signal: req.signal ?? AbortSignal.timeout(req.timeoutMs ?? 180_000),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(extractErrorMessage(res.status, text));
  }

  const parsed = JSON.parse(text) as {
    data?: Array<{ b64_json?: string; url?: string; revised_prompt?: string }>;
  };
  const items = Array.isArray(parsed?.data) ? parsed.data : [];
  if (items.length === 0) {
    throw new Error("SinoGate image generation returned no images.");
  }

  const images: GeneratedMediaAsset[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.b64_json) {
      const mimeType = "image/png";
      images.push({
        buffer: Buffer.from(item.b64_json, "base64"),
        mimeType,
        fileName: `sinogate-image-${i + 1}.png`,
        ...(item.revised_prompt ? { revisedPrompt: item.revised_prompt } : {}),
      });
      continue;
    }
    if (item.url) {
      const imgRes = await fetchFn(item.url, {
        method: "GET",
        signal: req.signal ?? AbortSignal.timeout(60_000),
      });
      if (!imgRes.ok) {
        throw new Error(`Failed to download generated image (HTTP ${imgRes.status}).`);
      }
      const mimeType =
        (imgRes.headers.get("content-type") || "image/png").split(";")[0].trim() || "image/png";
      const arr = await imgRes.arrayBuffer();
      images.push({
        buffer: Buffer.from(arr),
        mimeType,
        fileName: `sinogate-image-${i + 1}.${extensionForMime(mimeType)}`,
        ...(item.revised_prompt ? { revisedPrompt: item.revised_prompt } : {}),
      });
    }
  }

  if (images.length === 0) {
    throw new Error("SinoGate image generation returned empty image payloads.");
  }

  return { images, model };
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("Video generation aborted."));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("Video generation aborted."));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function runVideoGeneration(
  req: VideoGenRequest,
  opts: {
    apiKey: string;
    baseUrl: string;
    fetchFn?: typeof fetch;
    pollIntervalMs?: number;
  },
): Promise<{ videos: GeneratedMediaAsset[]; model: string }> {
  const fetchFn = opts.fetchFn ?? fetch;
  const model = req.model?.trim() || DEFAULT_VIDEO_MODEL;
  const baseUrl = normalizeBaseUrl(opts.baseUrl);
  const timeoutMs = req.timeoutMs ?? 600_000;
  const pollIntervalMs = opts.pollIntervalMs ?? 5_000;
  const deadline = Date.now() + timeoutMs;

  const payload: Record<string, unknown> = {
    model,
    prompt: req.prompt,
  };
  const duration = req.durationSeconds ?? req.duration;
  if (typeof duration === "number" && Number.isFinite(duration) && duration > 0) {
    payload.duration = Math.round(duration);
  }
  if (req.resolution) {
    payload.resolution = req.resolution;
  }
  const ratio = req.aspectRatio ?? req.ratio;
  if (ratio) {
    payload.ratio = ratio;
  }
  const firstImage = req.inputImages?.[0];
  if (firstImage?.url) {
    payload.image = firstImage.url;
  } else if (firstImage?.buffer) {
    const mime = firstImage.mimeType || "image/png";
    payload.image = `data:${mime};base64,${firstImage.buffer.toString("base64")}`;
  }

  const submitRes = await fetchFn(`${baseUrl}/videos`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${opts.apiKey}`,
    },
    body: JSON.stringify(payload),
    signal: req.signal ?? AbortSignal.timeout(60_000),
  });

  const submitText = await submitRes.text();
  if (!submitRes.ok) {
    throw new Error(extractErrorMessage(submitRes.status, submitText));
  }

  const submitted = JSON.parse(submitText) as {
    id?: string;
    status?: string;
    error?: { message?: string } | string;
  };
  const jobId = submitted?.id?.trim();
  if (!jobId) {
    throw new Error("SinoGate video generation did not return a job ID.");
  }

  let status = submitted.status || "queued";
  while (status === "queued" || status === "running" || status === "in_progress") {
    if (Date.now() >= deadline) {
      throw new Error(`SinoGate video generation timed out after ${Math.round(timeoutMs / 1000)}s (job ${jobId}).`);
    }
    await sleep(pollIntervalMs, req.signal);
    const pollRes = await fetchFn(`${baseUrl}/videos/${encodeURIComponent(jobId)}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${opts.apiKey}`,
      },
      signal: req.signal ?? AbortSignal.timeout(30_000),
    });
    const pollText = await pollRes.text();
    if (!pollRes.ok) {
      throw new Error(extractErrorMessage(pollRes.status, pollText));
    }
    const polled = JSON.parse(pollText) as {
      status?: string;
      error?: { message?: string } | string;
    };
    status = polled.status || "running";
    if (status === "failed" || status === "expired") {
      const errMsg =
        typeof polled.error === "string"
          ? polled.error
          : polled.error?.message || `Video job ${jobId} ${status}.`;
      throw new Error(errMsg);
    }
  }

  if (status !== "succeeded" && status !== "completed") {
    throw new Error(`Unexpected SinoGate video job status "${status}" for job ${jobId}.`);
  }

  const contentRes = await fetchFn(`${baseUrl}/videos/${encodeURIComponent(jobId)}/content`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${opts.apiKey}`,
    },
    signal: req.signal ?? AbortSignal.timeout(120_000),
  });
  if (!contentRes.ok) {
    const errText = await contentRes.text();
    throw new Error(extractErrorMessage(contentRes.status, errText));
  }

  const mimeType =
    (contentRes.headers.get("content-type") || "video/mp4").split(";")[0].trim() || "video/mp4";
  const buffer = Buffer.from(await contentRes.arrayBuffer());
  return {
    videos: [
      {
        buffer,
        mimeType,
        fileName: `${jobId}.mp4`,
      },
    ],
    model,
  };
}
