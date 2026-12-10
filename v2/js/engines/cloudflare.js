import { loadConfig } from "../core/config.js";
import { RELAY } from "../core/config.js";
import { assetUrl, compress, toBase64 } from "../core/image.js";
import { fetchJson } from "../core/http.js";
import { get, selectedItems, modelFiles } from "../core/store.js";

function endpoint() {
  const cfg = loadConfig();
  return cfg.cfUrl?.trim() || `${RELAY}/api/cf-ai`;
}

export function buildPrompt(items, context = {}) {
  const names = items.map((i) => i.name).filter(Boolean).join("、");
  const weather = context.weather ? `，天氣 ${context.weather}` : "";
  const scene = context.scene ? `，場景 ${context.scene}` : "";
  return `Take the garments in image 1${items.length > 1 ? " and the later images" : ""} and put them on the person in image 0. Keep the face, body shape, pose, lighting and background unchanged. Garments: ${names}${weather}${scene}. Photorealistic fashion photography, natural fabric folds, no text, no watermark. Place the result on a plain solid pure green chroma-key background (#00FF00), evenly lit, no shadows.`;
}

/** Free face swap path: FLUX.2 klein multi-reference edit. No fal key needed. */
export async function cloudflareFaceSwap({ selfie, model, report = () => {}, signal = null } = {}) {
  const cfg = loadConfig();
  if (!cfg.cfUrl?.trim() && !RELAY) throw new Error("尚未設定 Cloudflare AI Proxy 網址");
  report("正在把自拍臉套到模特兒（Cloudflare）…");
  const smallData = async (src) => {
    if (typeof src === "string" && src.startsWith("data:")) {
      const out = await compress(src, { maxDim: 480, quality: 0.78 });
      return toBase64(out.url);
    }
    return toBase64(assetUrl(src), { maxDim: 480, quality: 0.78 });
  };
  const [modelData, faceData] = await Promise.all([smallData(model), smallData(selfie)]);
  const result = await fetchJson(
    endpoint(),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: modelData,
        garments: [{ cat: "face", data: faceData }],
        prompt: "Replace the face of the person in image 0 with the face from image 1. Keep the original body, pose, clothing, skin tone and background unchanged. Photorealistic, seamless face blend. Place the result on a plain solid pure green chroma-key background (#00FF00), evenly lit, no shadows.",
      }),
    },
    90000,
    signal,
  );
  const image = result?.image || result?.result?.image || result?.output?.image || result?.data?.image || result?.result;
  if (typeof image !== "string" || !image) throw new Error("Cloudflare 回應沒有圖片");
  return { dataUrl: image, engine: "cloudflare-face" };
}

/** Cloudflare Workers AI FLUX.2 klein 4b — image edit with multi-reference.
    Free tier: 10,000 Neurons/day. Worker keeps the API token server-side. */
export async function cloudflareTryOn({ report = () => {}, signal = null, context = {} } = {}) {
  const cfg = loadConfig();
  if (!cfg.cfUrl?.trim() && !RELAY) throw new Error("尚未設定 Cloudflare AI Proxy 網址");

  const items = selectedItems();
  if (!items.length) throw new Error("請先選至少一件衣物");

  const twin = get("twin");
  const modelPath = twin?.img || modelFiles[get("modelIndex")];
  report("準備模型與衣物素材…");
  // FLUX.2 klein requires every reference image to be smaller than 512x512.
  const [model, ...garments] = await Promise.all([
    toBase64(assetUrl(modelPath), { maxDim: 480, quality: 0.78 }),
    ...items.map((item) => toBase64(assetUrl(item.img), { maxDim: 480, quality: 0.78 })),
  ]);

  report("Cloudflare 正在生成（通常 2–8 秒）…");
  const result = await fetchJson(
    endpoint(),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        garments: garments.map((data, index) => ({ cat: items[index].cat, data })),
        prompt: buildPrompt(items, context),
      }),
    },
    90000,
    signal,
  );

  const image = result?.image || result?.result?.image || result?.output?.image || result?.data?.image || result?.result;
  if (typeof image !== "string" || !image) throw new Error("Cloudflare 回應沒有圖片");
  if (/^data:/.test(image)) return { dataUrl: image, engine: "cloudflare" };
  if (/^https?:/.test(image)) return { imageUrl: image, engine: "cloudflare" };
  throw new Error("無法解讀 Cloudflare 回應");
}
