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
  const idx = get("modelIndex");
  preloadImages([modelFiles[(idx + 1) % modelFiles.length], modelFiles[(idx - 1 + modelFiles.length) % modelFiles.length]], 2);
}

function renderScene() {
  const scene = get("scene");
  $("scene-bg").style.backgroundImage = `url('${assetUrl(scene.bg)}')`;
  $("scene-badge").textContent = `📍 ${scene.cityName}`;
  preloadImages(sceneFiles.map((s) => s.bg), 2);
}

function renderOverlay() {
  const overlay = $("wear-overlay");
  overlay.innerHTML = "";
  const positions = {
    top: [65, 22], outerwear: [60, 14], bottom: [65, 62], shoes: [68, 86], accessory: [70, 8],
  };
  for (const item of selectedItems()) {
    const chip = document.createElement("div");
    chip.className = "wear-chip";
    const [left, top] = positions[item.cat] || [65, 30];
    chip.style.left = `${left}%`;
    chip.style.top = `${top}%`;
    chip.textContent = item.name.slice(0, 14);
    chip.title = "點一下移除";
    chip.onclick = () => clearItem(item.cat);
    overlay.appendChild(chip);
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
