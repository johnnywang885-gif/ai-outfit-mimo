import { SUPABASE_URL, SUPABASE_KEY } from "../core/config.js";
import { assetUrl, toBase64 } from "../core/image.js";
import { subscribeSession, writePayload, supabaseClient } from "../core/supabase.js";
import { get, selectedItems, modelFiles, sceneFiles } from "../core/store.js";
import { RELAY, isLocal } from "../core/config.js";
import { fetchJson } from "../core/http.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function download(dataUrl, filename, delay) {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  setTimeout(() => { a.click(); a.remove(); }, delay);
}

async function pollLocal(sessionId, onResult, signal) {
  const deadline = Date.now() + 5 * 60 * 1000;
  while (Date.now() < deadline && !signal?.aborted) {
    await sleep(2000);
    try {
      const data = await fetchJson(`${RELAY}/api/get_result?session_id=${encodeURIComponent(sessionId)}`, {}, 5000, signal);
      if (data?.result || data?.image) return onResult(data.result || data.image);
    } catch { /* keep waiting */ }
  }
  throw new Error("Gemini 合成逾時（5 分鐘），請手動貼上結果");
}

/** Free path: reuse the existing Tampermonkey userscript against gemini.google.com.
    Supabase Realtime replaces the old 2s polling when available. */
export async function geminiSynth({ report = () => {}, signal = null, context = {} } = {}) {
  const items = selectedItems();
  if (items.length < 2) throw new Error("Gemini 免費合成至少需要兩件衣物");

  const twin = get("twin");
  const modelPath = twin?.img || modelFiles[get("modelIndex")];
  report("準備素材（本機壓縮）…");
  const sources = [
    { name: "model.png", data: await toBase64(assetUrl(modelPath), { maxDim: 768, quality: 0.8 }) },
    ...await Promise.all(items.map(async (item, i) => ({
      name: `item_${i}_${item.cat}.png`,
      data: await toBase64(assetUrl(item.img), { maxDim: 768, quality: 0.8 }),
    }))),
  ];

  const prompt = `請把後面圖片中的衣物穿到第一張人像上，保留臉部、身形、姿勢與背景，不要輸出任何文字，直接生成圖片。場合：${context.scene || get("scene")?.cityName || "日常"}。`;
  try { await navigator.clipboard.writeText(prompt); } catch { /* may be blocked */ }
  report("正在下載素材供 Gemini 上傳…");
  sources.forEach((file, i) => download(file.data, file.name, i * 400));

  const sessionId = crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const payload = { prompt, images: sources.map((s) => s.name), scene: context.scene || get("scene")?.cityName };

  report("建立合成通道…");
  let useCloud = false;
  const localWrite = () => {
    if (!RELAY) throw new Error("此環境無法建立 Gemini 通道（需本機 relay 或 Supabase）");
    return fetchJson(`${RELAY}/api/store_payload`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: sessionId, payload }),
    }, 10000, signal);
  };
  if (supabaseClient) {
    try { await writePayload(sessionId, payload); useCloud = true; }
    catch { report("雲端通道無法連線，改用本機 relay…"); await localWrite(); }
  } else await localWrite();

  const resultPromise = new Promise((resolve, reject) => {
    const onDone = (result) => resolve(result);
    let unsubscribe = () => {};
    if (useCloud) unsubscribe = subscribeSession(sessionId, onDone);
    else pollLocal(sessionId, onDone, signal).catch(reject);

    signal?.addEventListener("abort", () => { unsubscribe(); reject(new Error("已取消")); }, { once: true });

    setTimeout(() => {
      const params = new URLSearchParams({ vestis: "1" });
      if (useCloud) {
        params.set("sb_url", SUPABASE_URL);
        params.set("sb_key", SUPABASE_KEY);
        params.set("session_id", sessionId);
      } else params.set("session_id", sessionId);
      report("已啟動背景 Gemini 助手，請稍候…");
      window.open(
        `https://gemini.google.com/app/4fe828e12662320a?utm_source=app_launcher&utm_medium=owned&utm_campaign=base_all&${params}`,
        "GeminiSynthWindow",
        "width=200,height=200,left=9999,top=9999,menubar=no,status=no,toolbar=no",
      );
    }, sources.length * 400);
  });

  const result = await resultPromise;
  return { dataUrl: result, engine: "gemini" };
}
