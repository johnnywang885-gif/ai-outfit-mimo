/* VESTIS AI — Cloudflare Workers AI proxy.
   Keeps credentials inside Cloudflare (AI binding); the browser only sees this URL.
   Deploy: cd v2/workers/cf-ai-proxy && npx wrangler deploy
   Then paste the deployed URL into the app's 引擎設定 → Cloudflare AI Proxy URL. */

const MODEL = "@cf/black-forest-labs/flux-2-klein-4b";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function dataUrlToBlob(value) {
  if (typeof value !== "string" || !value.startsWith("data:")) throw new Error("需要 data URL 圖片");
  const [header, payload] = value.split(",", 1 + 1);
  const mime = header.split(";")[0].slice(5) || "image/png";
  const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: mime });
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method !== "POST") return json({ error: "Use POST" }, 405);
    if (!env.AI) return json({ error: "Workers AI binding missing" }, 500);

    try {
      const body = await request.json();
      const model = dataUrlToBlob(body.model || "");
      const garments = (body.garments || []).slice(0, 3).map((g) => dataUrlToBlob(g?.data || g));
      const form = new FormData();
      form.append("prompt", body.prompt || "virtual try-on, keep the person unchanged");
      form.append("width", "1024");
      form.append("height", "1024");
      form.append("input_image_0", model, "model.png");
      garments.forEach((blob, i) => form.append(`input_image_${i + 1}`, blob, `garment_${i}.png`));

      // Multipart requires boundary from a serialized Response.
      const serialized = new Response(form);
      const result = await env.AI.run(MODEL, {
        multipart: {
          body: serialized.body,
          contentType: serialized.headers.get("content-type"),
        },
      });

      const raw = typeof result?.image === "string"
        ? result.image
        : typeof result?.result?.image === "string"
          ? result.result.image
          : null;
      if (!raw) return json({ error: "No image in AI response" }, 502);
      return json({ image: raw.startsWith("data:") ? raw : `data:image/png;base64,${raw}` });
    } catch (err) {
      return json({ error: String(err?.message || err) }, 500);
    }
  },
};
