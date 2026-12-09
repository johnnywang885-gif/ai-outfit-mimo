const WEIGHTS = [8, 30, 70, 92, 100];

let controller = null;
let interval = null;
let started = 0;

const el = (id) => document.getElementById(id);

export function beginHUD(title = "正在準備…", onCancel = null) {
  controller = new AbortController();
  started = performance.now();
  el("hud").hidden = false;
  el("hud-title").textContent = title;
  el("hud-progress").style.width = "0%";
  el("hud-log").innerHTML = "";
  clearInterval(interval);
  interval = setInterval(() => {
    el("hud-timer").textContent = `${((performance.now() - started) / 1000).toFixed(1)}s`;
  }, 100);
  const btn = el("btn-cancel-job");
  btn.onclick = () => controller?.abort();
  btn.dataset.bound = onCancel ? "1" : "";
  controller.signal.addEventListener("abort", () => {
    onCancel?.();
    finishHUD();
  }, { once: true });
  return controller.signal;
}

export function report(message, step = 1) {
  const li = document.createElement("li");
  li.textContent = message;
  el("hud-log")?.appendChild(li);
  el("hud-log").scrollTop = el("hud-log").scrollHeight;
  const pct = WEIGHTS[Math.min(step, WEIGHTS.length - 1)];
  el("hud-progress").style.width = `${pct}%`;
}

export function finishHUD(message = "完成") {
  clearInterval(interval);
  interval = null;
  el("hud-title").textContent = message;
  el("hud-progress").style.width = "100%";
  setTimeout(() => { if (!controller?.signal.aborted) el("hud").hidden = true; }, 900);
}

export function activeSignal() { return controller?.signal || null; }
