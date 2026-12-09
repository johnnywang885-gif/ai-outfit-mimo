/* Off-main-thread image work: resize/encode + composite.
   Returns transferable ArrayBuffers so the UI can use blob: URLs instead of
   shuttling giant base64 strings through postMessage and localStorage. */

const cache = new Map();

async function bitmap(src) {
  if (cache.has(src)) return cache.get(src);
  const res = await fetch(src, { mode: "cors" });
  if (!res.ok) throw new Error(`Fetch ${res.status}: ${src}`);
  const blob = await res.blob();
  const bmp = await createImageBitmap(blob);
  if (cache.size > 60) {
    const first = cache.keys().next().value;
    cache.get(first)?.close?.();
    cache.delete(first);
  }
  cache.set(src, bmp);
  return bmp;
}

function fit(w, h, maxDim) {
  if (!maxDim || (w <= maxDim && h <= maxDim)) return [w, h];
  const scale = maxDim / Math.max(w, h);
  return [Math.round(w * scale), Math.round(h * scale)];
}

async function encode(canvas, mime, quality) {
  const blob = await canvas.convertToBlob({ type: mime, quality });
  const buffer = await blob.arrayBuffer();
  return { buffer, mime: blob.type || mime };
}

self.onmessage = async (event) => {
  const { id, op, payload } = event.data || {};
  try {
    if (op === "compress") {
      const { src, maxDim = 768, mime = "image/jpeg", quality = 0.82 } = payload;
      const bmp = await bitmap(src);
      const [w, h] = fit(bmp.width, bmp.height, maxDim);
      const canvas = new OffscreenCanvas(w, h);
      canvas.getContext("2d").drawImage(bmp, 0, 0, w, h);
      const out = await encode(canvas, mime, quality);
      self.postMessage({ id, ok: true, ...out }, [out.buffer]);
      return;
    }

    if (op === "composite") {
      const {
        model, layers = [], maxDim = 1024, mime = "image/jpeg", quality = 0.88,
        splitY = 0.52, feather = 0.06,
      } = payload;
      const base = await bitmap(model);
      const [w, h] = fit(base.width, base.height, maxDim);
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext("2d");
      ctx.drawImage(base, 0, 0, w, h);

      for (const layer of layers) {
        const bmp = await bitmap(layer.src);
        // Normalized placement boxes; garments are expected to be cut-out PNGs.
        const box = layer.box || { x: 0.2, y: 0.18, w: 0.6, h: 0.5 };
        let x = box.x * w, y = box.y * h, lw = box.w * w, lh = box.h * h;
        if (layer.kind === "bottom") {
          y = Math.max(y, (splitY - feather) * h);
          lh = Math.min(lh, (1 - (splitY - feather)) * h - (y - (splitY - feather) * h));
        }
        if (layer.kind === "top") {
          lh = Math.min(lh, (splitY + feather) * h - y);
        }
        ctx.save();
        if (layer.kind === "top" || layer.kind === "bottom") {
          const startY = layer.kind === "top" ? (splitY - feather) * h : (splitY + feather) * h;
          const endY = layer.kind === "top" ? (splitY + feather) * h : (splitY - feather) * h;
          const gradient = ctx.createLinearGradient(0, startY, 0, endY);
          if (layer.kind === "top") {
            gradient.addColorStop(0, "rgba(0,0,0,1)");
            gradient.addColorStop(1, "rgba(0,0,0,0)");
          } else {
            gradient.addColorStop(0, "rgba(0,0,0,0)");
            gradient.addColorStop(1, "rgba(0,0,0,1)");
          }
          const mask = new OffscreenCanvas(w, h);
          const mctx = mask.getContext("2d");
          mctx.fillStyle = gradient;
          mctx.fillRect(0, 0, w, h);
          mctx.globalCompositeOperation = "destination-in";
          mctx.drawImage(bmp, x, y, lw, lh);
          ctx.drawImage(mask, 0, 0);
        } else {
          ctx.drawImage(bmp, x, y, lw, lh);
        }
        ctx.restore();
      }
      const out = await encode(canvas, mime, quality);
      self.postMessage({ id, ok: true, ...out }, [out.buffer]);
      return;
    }

    if (op === "keyout") {
      const { src, tolerance = 70 } = payload;
      const bmp = await bitmap(src);
      const canvas = new OffscreenCanvas(bmp.width, bmp.height);
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(bmp, 0, 0);
      const frame = ctx.getImageData(0, 0, bmp.width, bmp.height);
      const data = frame.data;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        // Chroma green dominates both other channels.
        if (g > 110 && g > r + 45 && g > b + 45 && Math.abs(r - b) < 90) {
          data[i + 3] = 0;
        } else if (g > r + 20 && g > b + 20 && g - Math.max(r, b) < tolerance) {
          data[i + 3] = Math.round(data[i + 3] * ((g - Math.max(r, b)) / tolerance));
        }
      }
      ctx.putImageData(frame, 0, 0);
      const out = await encode(canvas, "image/png", 1);
      self.postMessage({ id, ok: true, ...out }, [out.buffer]);
      return;
    }

    if (op === "clear") {
      for (const bmp of cache.values()) bmp.close?.();
      cache.clear();
      self.postMessage({ id, ok: true });
      return;
    }

    throw new Error(`Unknown op: ${op}`);
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.message || err) });
  }
};
