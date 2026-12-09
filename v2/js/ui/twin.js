import { assetUrl, compress, toBase64 } from "../core/image.js";
import { removeBackground } from "../core/background.js";
import { falFaceSwap, falRemoveBg } from "../engines/fal.js";
import { setTwin, get, modelFiles } from "../core/store.js";
import { showToast } from "./toast.js";

const $ = (id) => document.getElementById(id);

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

async function dataUrlOf(source) {
  if (/^data:/.test(source)) return source;
  const res = await fetch(source);
  return blobToDataUrl(await res.blob());
}

export function initTwin() {
  const preview = $("twin-preview");
  if (get("twin")?.img) {
    preview.src = get("twin").img;
    preview.hidden = false;
  }

  $("btn-create-twin")?.addEventListener("click", async () => {
    const file = $("twin-file")?.files?.[0];
    if (!file) return showToast("請先選擇一張照片", "warning");
    const mode = document.querySelector('input[name="twin-mode"]:checked')?.value || "head";
    const btn = $("btn-create-twin");
    btn.disabled = true;
    btn.textContent = "建立中…";
    try {
      const src = await blobToDataUrl(file);
      let img = src;

      // Prefer free on-device cutout; fall back to the paid API only if needed.
      let cutout = await removeBackground(src);
      if (!cutout) {
        const url = await falRemoveBg(src);
        cutout = url ? await dataUrlOf(assetUrl(url)) : src;
      } else cutout = await dataUrlOf(cutout);

      if (mode === "head") {
        const model = await toBase64(assetUrl(modelFiles[get("modelIndex")]), { maxDim: 768, quality: 0.8 });
        const swapped = await falFaceSwap(src, model);
        if (swapped) img = await dataUrlOf(assetUrl(swapped));
      } else img = cutout;

      const profile = { img, type: mode, h: Number($("twin-height")?.value) || 165, w: Number($("twin-weight")?.value) || 55 };
      setTwin(profile);
      preview.src = img;
      preview.hidden = false;
      showToast("數位分身已建立", "success");
    } catch (err) {
      showToast(`建立失敗：${err.message}`, "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "建立分身";
    }
  });

  $("btn-clear-twin")?.addEventListener("click", () => {
    setTwin(null);
    preview.hidden = true;
    showToast("已清除分身");
  });
}
