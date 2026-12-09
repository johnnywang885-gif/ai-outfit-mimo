import { on } from "../core/bus.js";
import { get, selectedItems } from "../core/store.js";

const PALETTE = {
  warm: ["駝色", "奶茶色", "焦糖棕", "奶油白"],
  cool: ["炭灰", "海軍藍", "雾藍", "冷白"],
  scene: {
    Cafe: "咖啡廳適合柔和針織與大地色，避免過度正式。",
    Gallery: "美術館建議用簡約剪裁讓衣服成为主角。",
    Rooftop: "夜景酒吧可以加一點金屬光澤或絲質單品。",
    Beach: "海邊以亞麻、棉麻與淺色系最舒適。",
    Business: "商務場合保持三色以內，上好下深最穩。",
    Wedding: "宴會可選有光澤感的布料，避開全白。",
  },
};

function render() {
  const target = document.getElementById("style-list");
  if (!target) return;
  const items = selectedItems();
  const scene = get("scene");
  const weather = get("weather") || "";
  const tips = [];
  if (!items.length) tips.push("先點衣櫃裡的單品，我會依照場合與天氣給你建議。");
  else {
    tips.push(`目前搭配 ${items.length} 件：${items.map((i) => i.name).join("、")}。`);
    const cats = new Set(items.map((i) => i.cat));
    if (!cats.has("bottom")) tips.push("補一件下身，整體比例會更完整。");
    if (!cats.has("outerwear") && /冷|°C/.test(weather) && parseInt(weather.match(/\d+/)?.[0] || "30", 10) < 20) {
      tips.push("天氣偏涼，建議加一件外套。");
    }
    tips.push(PALETTE.scene[scene?.name] || "維持三色以內，整體會更和諧。");
    const tone = /[紅橘黃粉]/.test(items.map((i) => i.name).join("")) ? PALETTE.warm : PALETTE.cool;
    tips.push(`想加分的話，可以選 ${tone.slice(0, 3).join("、")} 的配件呼應。`);
  }
  target.innerHTML = "";
  for (const tip of tips) {
    const li = document.createElement("li");
    li.textContent = tip;
    target.appendChild(li);
  }
  const hint = document.getElementById("style-hint");
  if (hint) hint.textContent = weather ? weather.replace("📍 ", "") : "等待定位";
}

export function initStyle() {
  on("selection", render);
  on("scene", render);
  on("wear", render);
  on("clear", render);
  on("randomize", render);
  render();
}
