import { assetUrl, compress } from "../core/image.js";
import { on, emit } from "../core/bus.js";
import {
  get, findItem, visibleWardrobe, webItems, webBatches, rotateWebBatch, wearItem, clearItem,
  addCustomItem, removeItem, toggleFavorite,
} from "../core/store.js";
import { showToast } from "./toast.js";

let activeCat = "top";
let query = "";

const grid = () => document.getElementById("item-grid");
const favGrid = () => document.getElementById("favorites-grid");

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function card(item) {
  const el = document.createElement("div");
  el.className = "item-card";
  if (get("selected").get(item.cat) === item.id) el.classList.add("worn");
  el.dataset.itemId = item.id;
  el.draggable = true;
  el.title = `${item.name}${item.price ? ` · ${item.price}` : ""}`;

  const img = document.createElement("img");
  img.src = assetUrl(item.img);
  img.loading = "lazy";
  img.decoding = "async";
  img.alt = item.name;
  img.onerror = () => {
    const fallback = document.createElement("div");
    fallback.className = "card-fallback";
    fallback.textContent = item.name.slice(0, 12);
    img.replaceWith(fallback);
  };
  el.appendChild(img);

  const top = document.createElement("div");
  top.className = "card-top";
  const fav = document.createElement("button");
  fav.className = `icon-chip${get("favorites").has(item.id) ? " fav" : ""}`;
  fav.textContent = get("favorites").has(item.id) ? "★" : "☆";
  fav.title = "珍藏";
  fav.onclick = (e) => { e.stopPropagation(); toggleFavorite(item.id); };
  top.appendChild(fav);
  el.appendChild(top);

  const name = document.createElement("div");
  name.className = "card-name";
  name.textContent = item.name;
  el.appendChild(name);

  el.onclick = () => {
    if (get("selected").get(item.cat) === item.id) clearItem(item.cat);
    else wearItem(item.id);
  };
  el.ondragstart = (e) => { e.dataTransfer.setData("text/plain", String(item.id)); el.classList.add("dragging"); };
  el.ondragend = () => el.classList.remove("dragging");
  return el;
}

function renderGrid() {
  const target = grid();
  if (!target) return;
  target.innerHTML = "";
  const own = visibleWardrobe().filter((i) => i.cat === activeCat && (!query || i.name.includes(query)));
  const web = webItems(activeCat).filter((i) => !query || i.name.includes(query));
  const items = [...own, ...web];
  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.style.gridColumn = "1 / -1";
    empty.textContent = "這個分類還沒有單品，試著換一批推薦或上傳照片。";
    target.appendChild(empty);
  }
  for (const item of items) target.appendChild(card(item));
  const count = document.getElementById("wardrobe-count");
  if (count) {
    const webTotal = Object.values(webBatches).reduce((n, g) => n + g.batches.flat().length, 0);
    count.textContent = `${visibleWardrobe().length + webTotal} 件`;
  }
}

function renderFavorites() {
  const target = favGrid();
  if (!target) return;
  target.innerHTML = "";
  const items = [...get("favorites")].map(findItem).filter(Boolean);
  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.style.gridColumn = "1 / -1";
    empty.textContent = "還沒有珍藏的單品。點卡片右上角的 ☆ 加入。";
    target.appendChild(empty);
    return;
  }
  for (const item of items) target.appendChild(card(item));
}

async function handleFiles(files) {
  for (const file of files) {
    if (!file.type.startsWith("image/")) continue;
    try {
      const source = await blobToDataUrl(file);
      const out = await compress(source, { maxDim: 768, quality: 0.78 });
      const data = await blobToDataUrl(out.blob);
      const id = Date.now() + Math.floor(Math.random() * 1000);
      addCustomItem({
        id, cat: activeCat, img: data, name: file.name.replace(/\.[^.]+$/, "").slice(0, 30),
        price: "自有", isExternal: false,
      });
      showToast(`已加入衣櫃：${file.name}`, "success");
    } catch (err) {
      showToast(`上傳失敗：${err.message}`, "error");
    }
  }
}

export function initWardrobe() {
  document.getElementById("category-tabs")?.addEventListener("click", (e) => {
    const btn = e.target.closest(".cat-tab");
    if (!btn) return;
    activeCat = btn.dataset.cat;
    document.querySelectorAll(".cat-tab").forEach((b) => b.classList.toggle("active", b === btn));
    renderGrid();
  });
  document.getElementById("item-search")?.addEventListener("input", (e) => {
    query = e.target.value.trim();
    renderGrid();
  });
  document.getElementById("btn-rotate-web")?.addEventListener("click", () => {
    rotateWebBatch(activeCat);
    showToast("已換一批推薦");
  });
  document.getElementById("btn-upload")?.addEventListener("click", () => document.getElementById("file-input")?.click());
  document.getElementById("file-input")?.addEventListener("change", (e) => handleFiles([...e.target.files]));

  const zone = document.getElementById("upload-zone");
  zone?.addEventListener("dragover", (e) => { e.preventDefault(); zone.style.borderColor = "var(--accent)"; });
  zone?.addEventListener("dragleave", () => { zone.style.borderColor = ""; });
  zone?.addEventListener("drop", (e) => {
    e.preventDefault(); zone.style.borderColor = "";
    handleFiles([...e.dataTransfer.files]);
  });

  const trash = document.getElementById("trash-zone");
  trash?.addEventListener("dragover", (e) => { e.preventDefault(); trash.classList.add("dragover"); });
  trash?.addEventListener("dragleave", () => trash.classList.remove("dragover"));
  trash?.addEventListener("drop", (e) => {
    e.preventDefault(); trash.classList.remove("dragover");
    const id = e.dataTransfer.getData("text/plain");
    if (id) { removeItem(id); showToast("已移除單品"); }
  });

  on("wear", renderGrid);
  on("clear", renderGrid);
  on("wardrobe", renderGrid);
  on("web-batch", renderGrid);
  on("favorites", () => { renderFavorites(); renderGrid(); });
  renderGrid();
  renderFavorites();
}
