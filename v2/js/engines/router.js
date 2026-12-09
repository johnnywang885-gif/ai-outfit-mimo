import { loadConfig } from "../core/config.js";
import { proxiedUrl, keyout } from "../core/image.js";
import { cloudflareTryOn } from "./cloudflare.js";
import { falTryOn } from "./fal.js";
import { geminiSynth } from "./gemini.js";
import { localPreview } from "./local-preview.js";

async function normalizeResult(result) {
  if (!result) throw new Error("沒有收到試穿結果");
  if (result.dataUrl) {
    // FLUX renders a green screen when asked; chroma-key it back out so the
    // generated person sits on the app's scene instead of a colored box.
    let url = result.dataUrl;
    if (result.engine === "cloudflare") {
      try { url = (await keyout(result.dataUrl)).url; }
      catch (err) { console.warn("[VESTIS] chroma key skipped", err); }
    }
    return { ...result, url };
  }
  const source = result.url || result.imageUrl;
  if (!source) throw new Error("結果格式不正確");
  try {
    const res = await fetch(proxiedUrl(source), { mode: "cors" });
    if (!res.ok) throw new Error(`fetch ${res.status}`);
    const blob = await res.blob();
    return { ...result, url: URL.createObjectURL(blob) };
  } catch {
    return { ...result, url: proxiedUrl(source) };
  }
}

const runners = {
  cloudflare: cloudflareTryOn,
  fal: falTryOn,
  gemini: geminiSynth,
};

/** Free-first ladder with automatic fallback. Every engine receives the same
    context and an AbortSignal so the HUD cancel button actually stops work. */
export async function runEngine(name, ctx) {
  const result = await runners[name](ctx);
  return normalizeResult(result);
}

export async function autoEngine(ctx) {
  const cfg = loadConfig();
  const order = [];
  if (cfg.cfUrl?.trim() || location.hostname === "localhost" || location.protocol === "file:") order.push("cloudflare");
  if (cfg.falKey?.trim() || localStorage.getItem("fal_api_key")) order.push("fal");
  order.push("gemini");

  const errors = [];
  for (const name of order) {
    try {
      ctx.report(`嘗試引擎：${name}…`);
      return await runEngine(name, ctx);
    } catch (err) {
      if (ctx.signal?.aborted) throw err;
      errors.push(`${name}: ${err.message}`);
      ctx.report(`${name} 失敗，切換下一個引擎…`);
    }
  }
  throw new Error(`所有引擎都失敗\n${errors.join("\n")}`);
}

export async function tryOn(ctx) {
  const cfg = loadConfig();

  // Local preview is free but the first run downloads an on-device model.
  // Run it in the background so it never delays the fast cloud result.
  localPreview({ report: ctx.report })
    .then((preview) => {
      if (preview && !ctx.signal?.aborted) ctx.onPreview?.(preview.url);
    })
    .catch((err) => console.warn("[VESTIS] local preview skipped", err));

  if (cfg.engine === "auto") return autoEngine(ctx);
  return runEngine(cfg.engine, ctx);
}
