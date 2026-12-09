import { defaultWardrobe } from "../data/default-wardrobe.js";
import { webBatches } from "../data/web-items.js";
import { modelFiles } from "../data/models.js";
import { sceneFiles } from "../data/scenes.js";
import { emit } from "./bus.js";
import { loadConfig, saveConfig } from "./config.js";

const K = {
  custom: "vestis2_custom_wardrobe",
  deleted: "vestis_deleted_default_items",
  favorites: "vestis_favorites",
  log: "vestis_outfit_log",
  profile: "vestis_profile",
};

function readJson(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function writeJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

const allWebItems = Object.values(webBatches).flatMap((group) => group.batches.flat());
const itemIndex = new Map();
for (const item of [...defaultWardrobe, ...allWebItems]) itemIndex.set(item.id, item);

const deleted = new Set(readJson(K.deleted, []));
const state = {
  custom: readJson(K.custom, readJson("vestis_custom_wardrobe", [])),
  deleted,
  favorites: new Set(readJson(K.favorites, [])),
  selected: new Map(),
  modelIndex: Math.floor(Math.random() * modelFiles.length),
  sceneIndex: Math.floor(Math.random() * sceneFiles.length),
  twin: (() => { try { return JSON.parse(sessionStorage.getItem(K.profile)); } catch { return null; } })(),
  log: readJson(K.log, []),
  user: null,
  result: null,
  guestCredits: loadConfig().guestCredits,
  scene: sceneFiles[0],
};

state.scene = sceneFiles[state.sceneIndex];
for (const item of state.custom) itemIndex.set(item.id, item);

export const get = (key) => state[key];
export const set = (key, value, event = key) => {
  state[key] = value;
  emit(event, value);
  return value;
};

export function findItem(id) {
  return itemIndex.get(Number(id)) || null;
}

export function indexItem(item) {
  itemIndex.set(item.id, item);
}

export function visibleWardrobe() {
  return [...defaultWardrobe.filter((i) => !state.deleted.has(i.id)), ...state.custom];
}

export function webItems(category) {
  const group = webBatches[category];
  if (!group) return [];
  return group.batches[group.batchIndex % group.batches.length] || [];
}

export function rotateWebBatch(category) {
  const group = webBatches[category];
  if (!group) return;
  group.batchIndex = (group.batchIndex + 1) % group.batches.length;
  emit("web-batch", category);
}

export function addCustomItem(item) {
  state.custom.unshift(item);
  indexItem(item);
  writeJson(K.custom, state.custom);
  emit("wardrobe", state.custom);
  return item;
}

export function removeItem(id) {
  const numeric = Number(id);
  if (numeric > 1000000) {
    state.custom = state.custom.filter((i) => i.id !== numeric);
    writeJson(K.custom, state.custom);
  } else {
    state.deleted.add(numeric);
    writeJson(K.deleted, [...state.deleted]);
  }
  itemIndex.delete(numeric);
  if (state.selected.get(categoryOf(numeric)) === numeric) clearItem(categoryOf(numeric));
  emit("wardrobe", state.custom);
}

function categoryOf(id) {
  return findItem(id)?.cat || state.selected.keys().next().value;
}

export function wearItem(id) {
  const item = findItem(id);
  if (!item) return;
  state.selected.set(item.cat, item.id);
  emit("wear", item);
  emit("selection", state.selected);
}

export function clearItem(cat) {
  state.selected.delete(cat);
  emit("clear", cat);
  emit("selection", state.selected);
}

export function selectedItems() {
  return [...state.selected.values()].map(findItem).filter(Boolean);
}

export function toggleFavorite(id) {
  const numeric = Number(id);
  if (state.favorites.has(numeric)) state.favorites.delete(numeric);
  else state.favorites.add(numeric);
  writeJson(K.favorites, [...state.favorites]);
  emit("favorites", state.favorites);
  return state.favorites.has(numeric);
}

export function setTwin(profile) {
  state.twin = profile;
  if (profile) sessionStorage.setItem(K.profile, JSON.stringify(profile));
  else sessionStorage.removeItem(K.profile);
  emit("twin", profile);
}

export function addLog(entry) {
  state.log.unshift({ ...entry, at: Date.now() });
  state.log = state.log.slice(0, 12);
  writeJson(K.log, state.log);
  emit("log", state.log);
}

export function clearLog() {
  state.log = [];
  writeJson(K.log, []);
  emit("log", state.log);
}

export function setGuestCredits(value) {
  state.guestCredits = Math.max(0, value);
  saveConfig({ guestCredits: state.guestCredits });
  emit("credits", state.guestCredits);
}

export function setModelFiles(list) {
  if (!Array.isArray(list) || !list.length) return;
  modelFiles.length = 0;
  modelFiles.push(...list);
  state.modelIndex = Math.floor(Math.random() * modelFiles.length);
  emit("model", state.modelIndex);
}

export async function loadLocalModels() {
  if (!["localhost", "127.0.0.1"].includes(location.hostname)) return;
  try {
    const data = await fetch("http://localhost:8000/api/list_models").then((r) => r.json());
    if (data?.models?.length) setModelFiles(data.models);
  } catch { /* keep hardcoded fallback */ }
}

export function setModelIndex(index) {
  state.modelIndex = (index + modelFiles.length) % modelFiles.length;
  emit("model", state.modelIndex);
}

export function setSceneIndex(index) {
  state.sceneIndex = (index + sceneFiles.length) % sceneFiles.length;
  state.scene = sceneFiles[state.sceneIndex];
  emit("scene", state.scene);
}

export { defaultWardrobe, webBatches, modelFiles, sceneFiles };
