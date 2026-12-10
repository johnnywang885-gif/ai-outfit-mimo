import { assetUrl, preloadImages } from "../core/image.js";
import { on, emit } from "../core/bus.js";
import {
  get, setModelIndex, setSceneIndex, selectedItems, modelFiles, sceneFiles, clearItem,
} from "../core/store.js";
import { showToast } from "./toast.js";

let lastResultUrl = null;
let currentPreview = null;

const $ = (id) => document.getElementById(id);

export function showResult(url, { engine = "" } = {}) {
  lastResultUrl = url;
  const img = $("result-img");
  img.src = url;
  img.hidden = false;
  $("base-model").style.opacity = "0";
  $("wear-overlay").hidden = true;
  $("outfit-tray").hidden = true;

  const after = $("compare-after");
  const before = $("compare-before-img");
  if (after) after.src = url;
  if (before) before.src = $("base-model").src;
  $("compare-wrap").hidden = false;
  for (const id of ["btn-download", "btn-save-log", "btn-share"]) {
    const btn = $(id);
    if (btn) btn.disabled = false;
  }
  if (engine) showToast(`試穿完成（${engine}）`, "success");
  emit("result", url);
}

export function showPreview(url) {
  currentPreview = url;
  const img = $("result-img");
  img.src = url;
  img.hidden = false;
  $("base-model").style.opacity = "0.15";
}

export function clearResult() {
  lastResultUrl = null;
  $("result-img").hidden = true;
  $("base-model").style.opacity = "1";
  $("wear-overlay").hidden = false;
  $("outfit-tray").hidden = false;
  $("compare-wrap").hidden = true;
  for (const id of ["btn-download", "btn-save-log", "btn-share"]) {
    const btn = $(id);
    if (btn) btn.disabled = true;
  }
}

export function currentResult() { return lastResultUrl; }

function renderModel() {
  const base = $("base-model");
  const path = get("twin")?.img || modelFiles[get("modelIndex")];
  base.src = assetUrl(path);
  base.style.opacity = "1";
  $("wear-overlay").hidden = false;
  clearResult();
  renderOverlay();
  const idx = get("modelIndex");
  preloadImages([modelFiles[(idx + 1) % modelFiles.length], modelFiles[(idx - 1 + modelFiles.length) % modelFiles.length]], 2);
}

function renderScene() {
  const scene = get("scene");
  $("scene-bg").style.backgroundImage = `url('${assetUrl(scene.bg)}')`;
  $("scene-badge").textContent = `📍 ${scene.cityName}`;
  preloadImages(sceneFiles.map((s) => s.bg), 2);
}

const CAT_ICON = { top: "👕", outerwear: "🧥", bottom: "👖", shoes: "👟", accessory: "👒" };

function renderOverlay() {
  const tray = $("outfit-tray");
  $("wear-overlay").innerHTML = "";
  tray.innerHTML = "";

  for (const item of selectedItems()) {
    // Product thumbnail tray on the right — the actual "what I picked" view.
    const card = document.createElement("div");
    card.className = "outfit-item";
    const img = document.createElement("img");
    img.src = assetUrl(item.img);
    img.loading = "lazy";
    img.decoding = "async";
    img.alt = item.name;
    img.onerror = () => {
      const fallback = document.createElement("div");
      fallback.className = "outfit-fallback";
      fallback.textContent = CAT_ICON[item.cat] || "👗";
      img.replaceWith(fallback);
    };
    const name = document.createElement("span");
    name.className = "outfit-name";
    name.textContent = item.name;
    name.title = item.name;
    const clear = document.createElement("button");
    clear.className = "outfit-clear";
    clear.textContent = "✕";
    clear.title = `移除 ${item.name}`;
    clear.onclick = (e) => { e.stopPropagation(); clearItem(item.cat); };
    card.append(img, name, clear);
    tray.appendChild(card);
  }
}

async function loadWeather() {
  const badge = $("weather-badge");
  badge.textContent = "📍 點擊取得天氣";
  badge.style.cursor = "pointer";
  badge.onclick = () => navigator.geolocation.getCurrentPosition(async ({ coords }) => {
    try {
      const geo = await fetch(
        `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${coords.latitude}&longitude=${coords.longitude}&localityLanguage=zh`,
      ).then((r) => r.json());
      const weather = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${coords.latitude}&longitude=${coords.longitude}&current=temperature_2m,weather_code`,
      ).then((r) => r.json());
      const temp = weather?.current?.temperature_2m;
      const city = geo?.city || geo?.locality || "當地";
      badge.textContent = `📍 ${city} ${temp != null ? `${Math.round(temp)}°C` : ""}`;
      set("weather", `${city} ${temp != null ? `${Math.round(temp)}°C` : ""}`);
    } catch { badge.textContent = "📍 天氣取得失敗"; }
  }, () => { badge.textContent = "📍 未授權定位"; }, { timeout: 6000 });
}

export function initStage() {
  renderModel();
  renderScene();
  renderOverlay();
  loadWeather();

  $("btn-model-prev")?.addEventListener("click", () => setModelIndex(get("modelIndex") - 1));
  $("btn-model-next")?.addEventListener("click", () => setModelIndex(get("modelIndex") + 1));
  $("btn-model-random")?.addEventListener("click", () => setModelIndex(Math.floor(Math.random() * modelFiles.length)));
  $("btn-scene-random")?.addEventListener("click", () => setSceneIndex(Math.floor(Math.random() * sceneFiles.length)));
  $("btn-randomize")?.addEventListener("click", () => {
    for (const cat of ["top", "bottom", "outerwear", "shoes", "accessory"]) clearItem(cat);
    emit("randomize");
    showToast("已幫你換一套隨機搭配");
  });

  const range = $("compare-range");
  range?.addEventListener("input", () => {
    const value = Number(range.value);
    $("compare-before").style.clipPath = `inset(0 ${100 - value}% 0 0)`;
  });

  on("model", renderModel);
  on("scene", renderScene);
  on("selection", renderOverlay);
  on("twin", renderModel);
  on("wear", clearResult);
}
