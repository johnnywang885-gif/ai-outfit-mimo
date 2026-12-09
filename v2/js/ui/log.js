import { on, emit } from "../core/bus.js";
import { get, addLog, clearLog, selectedItems } from "../core/store.js";
import { assetUrl } from "../core/image.js";
import { showToast } from "./toast.js";

const $ = (id) => document.getElementById(id);

function render() {
  const target = $("log-grid");
  if (!target) return;
  target.innerHTML = "";
  const logs = get("log") || [];
  if (!logs.length) {
    target.innerHTML = `<div class="empty-state" style="grid-column:1/-1">還沒有穿搭紀錄，完成一次試穿後按「收藏紀錄」。</div>`;
    return;
  }
  for (const entry of logs) {
    const card = document.createElement("div");
    card.className = "log-card";
    const img = document.createElement("img");
    img.src = assetUrl(entry.img || entry.url || "");
    img.loading = "lazy";
    img.alt = "穿搭紀錄";
    const meta = document.createElement("div");
    meta.textContent = `${entry.engine || "AI"} · ${new Date(entry.at).toLocaleDateString("zh-TW")}`;
    card.append(img, meta);
    card.onclick = () => { if (entry.img || entry.url) emit("open-result", entry.img || entry.url); };
    target.appendChild(card);
  }
}

export function initLog({ getResult, showResult }) {
  $("btn-save-log")?.addEventListener("click", () => {
    const img = getResult();
    if (!img) return;
    addLog({
      img,
      engine: (document.getElementById("engine-pill")?.textContent || "").replace("引擎：", ""),
      items: selectedItems().map((i) => i.name),
      scene: get("scene")?.cityName,
    });
    showToast("已加入穿搭紀錄", "success");
  });
  $("btn-clear-log")?.addEventListener("click", () => {
    if (confirm("確定清空所有穿搭紀錄？")) { clearLog(); showToast("紀錄已清空"); }
  });
  on("log", render);
  on("open-result", (url) => showResult(url));
  render();
}
