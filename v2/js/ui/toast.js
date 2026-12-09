const root = () => document.getElementById("toast-root");

export function showToast(message, severity = "info", ttl = 3600) {
  const el = document.createElement("div");
  el.className = `toast ${severity}`;
  el.textContent = message;
  root()?.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateX(12px)";
    setTimeout(() => el.remove(), 200);
  }, ttl);
}
