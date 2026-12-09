import { assetUrl } from "./image.js";

let pipePromise = null;

async function getPipe() {
  if (pipePromise) return pipePromise;
  pipePromise = (async () => {
    const mod = await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6");
    mod.env.allowLocalModels = false;
    const options = { dtype: "fp32" };
    try {
      return await mod.pipeline("background-removal", "Xenova/modnet", { ...options, device: "webgpu" });
    } catch (err) {
      console.warn("[VESTIS] WebGPU unavailable for background removal, using WASM", err);
      return mod.pipeline("background-removal", "Xenova/modnet", { ...options, device: "wasm" });
    }
  })().catch((err) => {
    pipePromise = null;
    throw err;
  });
  return pipePromise;
}

/** Returns a blob URL of a transparent PNG, or null when on-device inference fails. */
export async function removeBackground(src) {
  try {
    const pipe = await getPipe();
    const output = await pipe(assetUrl(src));
    const image = Array.isArray(output) ? output[0] : output;
    let canvas;
    if (typeof image.toCanvas === "function") canvas = image.toCanvas();
    else if (image.data && image.width && image.height) {
      canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext("2d").putImageData(new ImageData(image.data, image.width, image.height), 0, 0);
    } else return null;
    let blob;
    if (typeof canvas.convertToBlob === "function") {
      blob = await canvas.convertToBlob({ type: "image/png" });
    } else {
      blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    }
    return blob ? URL.createObjectURL(blob) : null;
  } catch (err) {
    console.warn("[VESTIS] background removal skipped:", err?.message || err);
    return null;
  }
}
