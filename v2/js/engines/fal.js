import { loadConfig } from "../core/config.js";
import { assetUrl, composite, toBase64 } from "../core/image.js";
import { fetchJson } from "../core/http.js";
import { get, modelFiles, selectedItems } from "../core/store.js";

const FALLBACK_KEY = "c2cd19f5-5d73-4d3f-aee0-a0433b2bf398:942f7e271440124f75c06048f65299d6";

function key() {
  return (loadConfig().falKey || localStorage.getItem("fal_api_key") || FALLBACK_KEY)
    .replace(/[^\x20-\x7E]/g, "").trim();
}

async function call(model, payload, signal, timeout = 180000) {
  return fetchJson(`https://fal.run/fal-ai/${model}`, {
    method: "POST",
    headers: { Authorization: `Key ${key()}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }, timeout, signal);
}

function pick(result) {
  return result?.output?.[0]?.url || result?.image?.url || result?.images?.[0]?.url ||
         (Array.isArray(result) ? result[0] : null);
}

async function one(cat, item, human, report, signal) {
  const garment = await toBase64(assetUrl(item.img), { maxDim: 768, quality: 0.8 });
  if (cat === "bottom") {
    report(`cat-vton 正在處理「${item.name}」…`);
    const result = await call("cat-vton", {
      human_image_url: human,
      garment_image_url: garment,
      cloth_type: "lower",
      description: `lower body garment: ${item.name}, high quality, fashion photography`,
    }, signal);
    return pick(result);
  }
  report(`IDM-VTON 正在處理「${item.name}」…`);
  const result = await call("idm-vton", {
    human_image_url: human,
    garment_image_url: garment,
    description: `upper body garment: ${item.name}, high quality, fashion photography`,
    category: "upper_body",
    garment_type: "upper_body",
  }, signal);
  return pick(result);
}

/** High-quality paid path. Two category-isolated calls run in parallel. */
export async function falTryOn({ report = () => {}, signal = null } = {}) {
  const items = selectedItems();
  const upper = items.find((i) => i.cat === "top" || i.cat === "outerwear");
  const lower = items.find((i) => i.cat === "bottom");
  if (!upper && !lower) throw new Error("請先選至少一件上衣或下身");

  const twin = get("twin");
  const modelPath = twin?.img || modelFiles[get("modelIndex")];
  const human = await toBase64(assetUrl(modelPath), { maxDim: 768, quality: 0.8 });

  report("fal.ai 正在並行渲染…");
  const tasks = [];
  if (upper) tasks.push(one(upper.cat, upper, human, report, signal));
  if (lower) tasks.push(one("bottom", lower, human, report, signal));
  const results = await Promise.all(tasks);
  if (results.some((r) => !r)) throw new Error("fal.ai 部分試穿失敗");

  if (results.length === 1) return { imageUrl: results[0], engine: "fal" };
  report("融合上身與下身（52% / 6% 羽化）…");
  const merged = await composite({
    model: results[0],
    layers: [{ src: results[1], kind: "bottom", box: { x: 0, y: 0, w: 1, h: 1 } }],
    maxDim: 1024,
    quality: 0.88,
    splitY: 0.52,
    feather: 0.06,
  });
  return { ...merged, engine: "fal" };
}

export async function falFaceSwap(headDataUrl, modelDataUrl, signal = null) {
  // Field names match the original implementation (base = target model image).
  const result = await call("face-swap", {
    base_image_url: modelDataUrl,
    swap_image_url: headDataUrl,
  }, signal, 120000);
  return pick(result);
}

export async function falRemoveBg(imageDataUrl, signal = null) {
  const result = await call("pixelcut/background-removal", { image_url: imageDataUrl }, signal, 120000);
  return pick(result);
}
