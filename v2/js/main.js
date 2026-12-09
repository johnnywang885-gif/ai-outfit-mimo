import { initSupabase } from "./core/supabase.js";
import { emit, on } from "./core/bus.js";
import {
  get, set, setGuestCredits, selectedItems, loadLocalModels,
  visibleWardrobe, webItems, wearItem,
} from "./core/store.js";
import { tryOn } from "./engines/router.js";
import { geminiSynth } from "./engines/gemini.js";
import { beginHUD, report, finishHUD } from "./ui/hud.js";
import { showToast } from "./ui/toast.js";
import { initWardrobe } from "./ui/wardrobe.js";
import { initStage, showResult, currentResult } from "./ui/stage.js";
import { initTwin } from "./ui/twin.js";
import { initAccount } from "./ui/account.js";
import { initLog } from "./ui/log.js";
import { initStyle } from "./ui/style.js";

const $ = (id) => document.getElementById(id);

function switchTab(name) {
  document.querySelectorAll(".side-tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  document.querySelectorAll(".side-panel").forEach((p) => p.classList.toggle("active", p.dataset.panel === name));
  document.querySelectorAll(".mobile-nav button").forEach((b) => b.classList.toggle("active", b.dataset.nav === name));
}

function initNavigation() {
  $("side-tabs")?.addEventListener("click", (e) => {
    const btn = e.target.closest(".side-tab");
    if (btn) switchTab(btn.dataset.tab);
  });
  $("mobile-nav")?.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    if (btn.dataset.nav === "stage") {
      document.getElementById("sidebar")?.classList.remove("open");
      document.getElementById("stage")?.scrollIntoView({ behavior: "smooth" });
      return;
    }
    switchTab(btn.dataset.nav);
    document.getElementById("sidebar")?.classList.add("open");
  });
  $("btn-mobile-menu")?.addEventListener("click", () => {
    document.getElementById("sidebar")?.classList.toggle("open");
  });
}

function consumeCredit() {
  if (!get("user")) setGuestCredits(get("guestCredits") - 1);
}

async function runTryOn(forceEngine = null) {
  if (!selectedItems().length) return showToast("請先選至少一件衣物", "warning");
  if (!get("user") && get("guestCredits") <= 0) {
    return showToast("免費額度已用完，請登入或自備 API Key", "warning");
  }
  const ok = confirm(
    forceEngine === "gemini"
      ? "Gemini 合成完全免費，但需要等待數十秒到數分鐘，並允許彈出視窗與多檔下載。繼續嗎？"
      : "即將進行 AI 試穿。本機預覽免費；雲端引擎可能產生費用或使用你的免費額度。繼續嗎？",
  );
  if (!ok) return;

  const signal = beginHUD("正在準備試穿…");
  report("讀取已選衣物…", 1);
  try {
    const ctx = {
      report,
      signal,
      context: { scene: get("scene")?.cityName, weather: get("weather") },
      onPreview: (url) => showToast("已產生本機快速預覽，高品質結果稍後取代", "info", 2200),
    };
    const result = forceEngine === "gemini"
      ? await (async () => {
          const out = await geminiSynth(ctx);
          // normalizeResult equivalent
          return { ...out, url: out.dataUrl };
        })()
      : await tryOn(ctx);
    await showResult(result.url, { engine: result.engine });
    consumeCredit();
    finishHUD("試穿完成");
  } catch (err) {
    if (signal.aborted) { showToast("已取消試穿", "warning"); finishHUD("已取消"); }
    else { showToast(`試穿失敗：${err.message}`, "error"); finishHUD("失敗"); }
  }
}

function initRandomize() {
  on("randomize", () => {
    const cats = ["top", "bottom", "outerwear", "shoes", "accessory"];
    for (const cat of cats) {
      // Avoid wearing a top and an outer layer at the same time.
      if (cat === "outerwear" && Math.random() < 0.6) continue;
      const pool = [...visibleWardrobe().filter((i) => i.cat === cat), ...webItems(cat)];
      if (!pool.length) continue;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      wearItem(pick.id);
    }
  });
}

function initActions() {
  $("btn-tryon")?.addEventListener("click", () => runTryOn());
  $("btn-tryon-free")?.addEventListener("click", () => runTryOn("gemini"));
  $("btn-download")?.addEventListener("click", () => {
    const url = currentResult();
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = `vestis-outfit-${Date.now()}.jpg`;
    a.click();
  });
  $("btn-share")?.addEventListener("click", async () => {
    const text = "我用 VESTIS AI 配了一套穿搭，來試試看！";
    try {
      if (navigator.share) await navigator.share({ title: "VESTIS AI 穿搭", text, url: location.href });
      else { await navigator.clipboard.writeText(`${text} ${location.href}`); showToast("連結已複製", "success"); }
    } catch (err) {
      if (err?.name === "AbortError") return; // user cancelled the share sheet
      showToast("分享失敗，請檢查瀏覽器權限", "warning");
    }
  });
}

function initTour() {
  if (localStorage.getItem("vestis_guide_completed")) return;
  const card = document.createElement("div");
  card.className = "tour-card";
  card.style.left = "18px";
  card.style.bottom = "86px";
  card.innerHTML = `<h3>開始使用 VESTIS AI</h3>
    <p>① 在左邊衣櫃挑幾件衣物　② 可按「分身」換成你的照片　③ 按「⚡ 快速試穿」看結果。</p>
    <div class="modal-actions"><button class="btn btn-mini" id="tour-close">知道了</button></div>`;
  document.body.appendChild(card);
  $("tour-close").onclick = () => {
    card.remove();
    localStorage.setItem("vestis_guide_completed", "1");
  };
}

async function boot() {
  initSupabase();
  on("auth", (user) => set("user", user));
  await loadLocalModels();
  initNavigation();
  initWardrobe();
  initStage();
  initTwin();
  initAccount();
  initLog({ getResult: currentResult, showResult });
  initStyle();
  initRandomize();
  initActions();
  initTour();
  emit("boot");
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
