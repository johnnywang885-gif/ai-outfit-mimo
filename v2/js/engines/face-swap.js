import { loadConfig } from "../core/config.js";
import { assetUrl, keyout, proxiedUrl, toBase64 } from "../core/image.js";
import { removeBackground } from "../core/background.js";
import { falFaceSwap } from "./fal.js";
import { cloudflareFaceSwap } from "./cloudflare.js";
import { modelFiles } from "../core/store.js";

/** Apply a selfie to the selected model, matching the original app's
    「執行人臉置換」step. Uses the user's fal key when present, otherwise
    the free Cloudflare multi-reference path. Result is always cut out so it
    drops cleanly onto the app's scene. */
export async function swapFace({ selfie, model, report = () => {}, signal = null } = {}) {
  const cfg = loadConfig();
  const modelPath = model || modelFiles[0];
  let result;

  if (cfg.falKey?.trim()) {
    report("fal.ai 高精度人臉融合…");
    const [selfieData, modelData] = await Promise.all([
      toBase64(selfie, { maxDim: 768, quality: 0.8 }),
      toBase64(assetUrl(modelPath), { maxDim: 768, quality: 0.8 }),
    ]);
    const url = await falFaceSwap(selfieData, modelData, signal);
    if (!url) throw new Error("換臉失敗：沒有收到圖片");
    result = { imageUrl: url, engine: "fal-face" };
  } else {
    result = await cloudflareFaceSwap({ selfie, model: modelPath, report, signal });
  }

  if (result.dataUrl) {
    if (result.engine === "cloudflare-face") {
      return { url: (await keyout(result.dataUrl)).url, engine: result.engine };
    }
    return { url: result.dataUrl, engine: result.engine };
  }

  const source = proxiedUrl(result.imageUrl);
  const res = await fetch(source, { mode: "cors" });
  if (!res.ok) throw new Error(`下載換臉結果失敗：${res.status}`);
  const url = URL.createObjectURL(await res.blob());
  const cutout = await removeBackground(url);
  return { url: cutout || url, engine: result.engine };
}
