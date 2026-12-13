# @sinogate/openclaw-sinogate

Official **SinoGate** multimodal provider plugin for [OpenClaw](https://openclaw.ai) — access China's frontier LLMs, image generation, and video generation models through one API key with Stripe USD billing (no Chinese entity or Alipay required).

> Looking for the domestic China site (CNY / Alipay / WeChat Pay)? Use [`@sinogate/openclaw-shenkongdu`](https://www.npmjs.com/package/@sinogate/openclaw-shenkongdu).

## What's Included

- **Frontier LLMs (`registerProvider`)**: DeepSeek-V4.1-Flash (1M context, 40% off official list prices + China off-peak half-price stacking), DeepSeek-V4.1-Flash Economy, DeepSeek-V4-Pro, Qwen4-Max, Qwen3.8-Max, Qwen3.6-Flash, GLM-5.4, Kimi-K3.1-Pro, MiniMax-M3 — plus automatic live `/v1/models` discovery.
- **Native Image Generation (`registerImageGenerationProvider`)**: Seedream 5.5 (`dola-seedream-5-5-261028`), Seedream 5.0 Pro, Qwen-Image 3.0 Pro, Wan 2.7 Image Pro, Z-Image Turbo.
- **Native Video Generation (`registerVideoGenerationProvider`)**: Seedance 2.0 Fast (`dreamina-seedance-2-0-fast-260128`), Seedance 2.0 Mini, Wan 3.0 Video Prime, Wan 3.0 Video (text-to-video & image-to-video).

## Quick Install

```bash
openclaw plugins install npm:@sinogate/openclaw-sinogate
```

Set your API key (create one at [sinogate.ai/app/keys](https://sinogate.ai/app/keys)):

```bash
export SINOGATE_API_KEY="sk-sg-..."
```

Or configure it via `openclaw onboard` / `openclaw.json`:

```json
{
  "models": {
    "providers": {
      "sinogate": {
        "apiKey": "sk-sg-..."
      }
    }
  },
  "agents": {
    "defaults": {
      "model": { "primary": "sinogate/deepseek-v4-1-flash-261017" },
      "imageGenerationModel": "sinogate/dola-seedream-5-5-261028",
      "videoGenerationModel": "sinogate/dreamina-seedance-2-0-fast-260128"
    }
  }
}
```

## Links

- Website: [https://sinogate.ai](https://sinogate.ai)
- OpenClaw Guide: [https://sinogate.ai/docs/use-cases/openclaw](https://sinogate.ai/docs/use-cases/openclaw)
- API Keys: [https://sinogate.ai/app/keys](https://sinogate.ai/app/keys)
- Credits & Top-Up: [https://sinogate.ai/app/credits](https://sinogate.ai/app/credits)

## License

MIT
