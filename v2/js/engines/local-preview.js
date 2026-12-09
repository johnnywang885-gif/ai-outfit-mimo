import { composite, assetUrl } from "../core/image.js";
import { removeBackground } from "../core/background.js";
import { get, selectedItems, modelFiles } from "../core/store.js";

const BOXES = {
  top: { x: 0.22, y: 0.16, w: 0.56, h: 0.44 },
  outerwear: { x: 0.16, y: 0.13, w: 0.68, h: 0.55 },
  bottom: { x: 0.27, y: 0.5, w: 0.46, h: 0.42 },
  shoes: { x: 0.33, y: 0.83, w: 0.36, h: 0.14 },
  accessory: { x: 0.42, y: 0.06, w: 0.18, h: 0.14 },
};

/** Zero-cost, sub-second layout preview. The final quality render still goes
    through Cloudflare / fal / Gemini. Returns null when nothing can be cut out. */
export async function localPreview({ report = () => {} } = {}) {
  const items = selectedItems();
  if (!items.length) return null;
  const model = get("twin")?.img || null;
  const base = model || (modelFiles[get("modelIndex")] ? assetUrl(modelFiles[get("modelIndex")]) : null);
  if (!base) return null;

  report("在本機取出衣物輪廓…");
  const cutouts = await Promise.all(
    items.map(async (item) => ({ item, src: await removeBackground(item.img) })),
  );
  const usable = cutouts.filter((entry) => entry.src);
  if (!usable.length) return null;

  report("在本機合成預覽…");
  const out = await composite({
    model: base,
    maxDim: 1024,
    quality: 0.86,
    layers: usable.map(({ item, src }) => ({
      src,
      kind: item.cat,
      box: BOXES[item.cat] || BOXES.top,
    })),
  });
  return { ...out, engine: "local", preview: true };
}
