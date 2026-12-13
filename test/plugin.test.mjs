import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import plugin, {
  fetchLiveChatModels,
  runImageGeneration,
  runVideoGeneration,
} from "../dist/index.js";

test("openclaw.plugin.json matches plugin id and contracts", () => {
  const manifestPath = path.resolve(import.meta.dirname, "../openclaw.plugin.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.id, plugin.id);
  assert.deepEqual(manifest.providers, ["sinogate"]);
  assert.deepEqual(manifest.contracts.imageGenerationProviders, ["sinogate"]);
  assert.deepEqual(manifest.contracts.videoGenerationProviders, ["sinogate"]);
});

test("register() registers LLM, image, and video providers", async () => {
  const registered = { llm: null, image: null, video: null };
  const api = {
    pluginConfig: { apiKey: "sg-test-key" },
    registerProvider(p) {
      registered.llm = p;
    },
    registerImageGenerationProvider(p) {
      registered.image = p;
    },
    registerVideoGenerationProvider(p) {
      registered.video = p;
    },
  };

  plugin.register(api);
  assert.equal(registered.llm.id, "sinogate");
  assert.equal(registered.image.id, "sinogate");
  assert.equal(registered.video.id, "sinogate");
  assert.equal(registered.image.isConfigured(), true);
  assert.equal(registered.video.isConfigured(), true);

  const staticRes = await registered.llm.staticCatalog.run();
  assert.equal(staticRes.provider.baseUrl, "https://api.sinogate.ai/v1");
  assert.ok(staticRes.provider.models.some((m) => m.id === "deepseek-v4-1-flash-261017"));
});

test("fetchLiveChatModels filters out image/video models and keeps new chat models", async () => {
  const mockFetch = async () =>
    new Response(
      JSON.stringify({
        data: [
          { id: "deepseek-v4-1-flash-261017" },
          { id: "dola-seedream-5-5-261028" },
          { id: "dreamina-seedance-2-0-fast-260128" },
          { id: "future-chat-model-9" },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );

  const models = await fetchLiveChatModels("https://api.sinogate.ai/v1", "sg-key", mockFetch);
  const ids = models.map((m) => m.id);
  assert.ok(ids.includes("deepseek-v4-1-flash-261017"));
  assert.ok(ids.includes("future-chat-model-9"));
  assert.ok(!ids.includes("dola-seedream-5-5-261028"));
  assert.ok(!ids.includes("dreamina-seedance-2-0-fast-260128"));
});

test("runImageGeneration handles b64_json responses", async () => {
  const sampleB64 = Buffer.from("fake-png-bytes").toString("base64");
  const mockFetch = async (url, init) => {
    assert.equal(url, "https://api.sinogate.ai/v1/images/generations");
    assert.equal(init.method, "POST");
    return new Response(JSON.stringify({ data: [{ b64_json: sampleB64 }] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const out = await runImageGeneration(
    { prompt: "a red panda coding", aspectRatio: "16:9" },
    { apiKey: "sg-key", baseUrl: "https://api.sinogate.ai/v1", fetchFn: mockFetch },
  );
  assert.equal(out.images.length, 1);
  assert.equal(out.images[0].buffer.toString(), "fake-png-bytes");
  assert.equal(out.images[0].mimeType, "image/png");
});

test("runVideoGeneration submits, polls, and downloads mp4", async () => {
  let step = 0;
  const mockFetch = async (url) => {
    step++;
    if (step === 1) {
      assert.equal(url, "https://api.sinogate.ai/v1/videos");
      return new Response(JSON.stringify({ id: "vid_123", status: "queued" }), { status: 200 });
    }
    if (step === 2) {
      assert.equal(url, "https://api.sinogate.ai/v1/videos/vid_123");
      return new Response(JSON.stringify({ id: "vid_123", status: "succeeded" }), { status: 200 });
    }
    assert.equal(url, "https://api.sinogate.ai/v1/videos/vid_123/content");
    return new Response(Buffer.from("fake-mp4-data"), {
      status: 200,
      headers: { "Content-Type": "video/mp4" },
    });
  };

  const out = await runVideoGeneration(
    { prompt: "ocean waves at sunset", durationSeconds: 5 },
    {
      apiKey: "sg-key",
      baseUrl: "https://api.sinogate.ai/v1",
      fetchFn: mockFetch,
      pollIntervalMs: 1,
    },
  );
  assert.equal(out.videos.length, 1);
  assert.equal(out.videos[0].buffer.toString(), "fake-mp4-data");
  assert.equal(out.videos[0].mimeType, "video/mp4");
});
