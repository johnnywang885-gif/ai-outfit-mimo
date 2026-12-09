import { cacheGet, cacheSet, memGet, memSet } from "./cache.js";
import { RELAY, isLocal } from "./config.js";

// Query string busts the browser's worker cache when the worker is edited.
const worker = new Worker(new URL("../workers/image.worker.js?v=3", import.meta.url), { type: "module" });
const pending = new Map();
let seq = 0;

worker.onmessage = ({ data }) => {
  const job = pending.get(data.id);
  if (!job) return;
  pending.delete(data.id);
  data.ok ? job.resolve(data) : job.reject(new Error(data.error));
};
worker.onerror = (err) => {
  for (const job of pending.values()) job.reject(new Error(err.message || "worker error"));
  pending.clear();
};

function callWorker(op, payload) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, op, payload });
    setTimeout(() => {
      if (pending.delete(id)) reject(new Error(`${op} 逾時`));
    }, 45000);
  });
}

const blobUrls = new Map();
function urlFromBytes(buffer, mime) {
  const blob = new Blob([buffer], { type: mime || "image/jpeg" });
  const url = URL.createObjectURL(blob);
  blobUrls.set(url, (blobUrls.get(url) || 0) + 1);
  return { url, blob };
}

export function revokeAll() {
  for (const url of blobUrls.keys()) URL.revokeObjectURL(url);
  blobUrls.clear();
}

/** Encode each path segment so Chinese folder names survive on Vercel / static hosts. */
export function assetUrl(path) {
  if (!path) return "";
  if (/^(data:|blob:|https?:)/i.test(path)) return path;
  const base = location.protocol === "file:" ? RELAY : location.origin;
  const clean = path.replace(/^\/+/, "");
  return `${base}/${clean.split("/").map(encodeURIComponent).join("/")}`;
}

/** Local relay proxy for cross-origin images (prevents tainted canvas). */
export function proxiedUrl(url) {
  if (!url || !isLocal()) return url;
  if (/^(data:|blob:)/i.test(url)) return url;
  try {
    const parsed = new URL(url, location.href);
    if (parsed.origin === location.origin) return url;
    return `${RELAY}/api/proxy_image?url=${encodeURIComponent(url)}`;
  } catch { return url; }
}

export async function compress(src, options = {}) {
  const { maxDim = 768, quality = 0.82, mime = "image/jpeg", cacheKey = "", skipCache = false } = options;
  const source = proxiedUrl(assetUrl(src));
  const key = cacheKey || `compress:${source}:${maxDim}:${quality}:${mime}`;
  if (!skipCache) {
    const hit = await cacheGet(key);
    if (hit) {
      const url = URL.createObjectURL(hit);
      return { url, blob: hit, cached: true };
    }
  }
  const memoryHit = memGet(key);
  if (memoryHit && !skipCache) return { ...memoryHit, cached: true };

  const result = await callWorker("compress", { src: source, maxDim, quality, mime });
  const out = urlFromBytes(result.buffer, result.mime);
  memSet(key, out);
  if (!skipCache) cacheSet(key, out.blob).catch(() => {});
  return { ...out, cached: false };
}

/** Base64 is only produced at the API boundary, never for display or storage. */
export async function toBase64(src, options = {}) {
  const source = proxiedUrl(assetUrl(src));
  if (/^data:/i.test(source)) return source;
  const { blob } = /^blob:/i.test(source)
    ? await (await fetch(source)).blob().then((b) => ({ blob: b }))
    : await (async () => {
        const out = await compress(source, options);
        return { blob: out.blob };
      })();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("讀取圖片失敗"));
    reader.readAsDataURL(blob);
  });
}

export async function composite(payload) {
  const prepared = {
    ...payload,
    model: proxiedUrl(assetUrl(payload.model)),
    layers: (payload.layers || []).map((l) => ({ ...l, src: proxiedUrl(assetUrl(l.src)) })),
  };
  const result = await callWorker("composite", prepared);
  return urlFromBytes(result.buffer, result.mime);
}

/** Remove a green-screen background produced by the Cloudflare engine. */
export async function keyout(src, tolerance = 70) {
  const result = await callWorker("keyout", { src: proxiedUrl(src), tolerance });
  return urlFromBytes(result.buffer, result.mime);
}

export function preloadImages(urls, limit = 4) {
  const list = [...new Set(urls.filter(Boolean))].map(assetUrl);
  let cursor = 0;
  const workerFn = async () => {
    while (cursor < list.length) {
      const url = list[cursor++];
      await new Promise((resolve) => {
        const img = new Image();
        img.onload = img.onerror = resolve;
        img.decoding = "async";
        img.src = url;
      });
    }
  };
  return Promise.all(Array.from({ length: Math.min(limit, list.length) }, workerFn));
}
