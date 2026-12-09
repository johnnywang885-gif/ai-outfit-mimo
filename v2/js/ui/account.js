import { loadConfig, saveConfig } from "../core/config.js";
import { on } from "../core/bus.js";
import { signIn, signUp, signOut, currentUser, supabaseClient } from "../core/supabase.js";
import { get, setGuestCredits } from "../core/store.js";
import { showToast } from "./toast.js";

const $ = (id) => document.getElementById(id);

function renderAuth(user) {
  const box = $("account-box");
  const info = $("account-info");
  if (user) {
    box.hidden = true;
    info.hidden = false;
    info.innerHTML = `<p>已登入：<strong>${user.email}</strong></p>
      <button class="btn btn-ghost btn-block" id="btn-signout">登出</button>`;
    $("btn-signout").onclick = async () => { await signOut(); showToast("已登出"); };
    $("btn-account").textContent = user.email?.split("@")[0] || "會員";
  } else {
    box.hidden = false;
    info.hidden = true;
    $("btn-account").textContent = "登入 / 註冊";
  }
}

export function initAccount() {
  const cfg = loadConfig();
  $("cfg-cf-url").value = cfg.cfUrl || "";
  $("cfg-fal-key").value = cfg.falKey || "";
  $("cfg-engine").value = cfg.engine || "auto";
  $("credit-pill").textContent = `免費額度 ${get("guestCredits")}`;
  const label = { auto: "自動", cloudflare: "Cloudflare", fal: "fal.ai", gemini: "Gemini" }[cfg.engine] || cfg.engine;
  $("engine-pill").textContent = `引擎：${label}`;

  $("btn-signin")?.addEventListener("click", async () => {
    try { await signIn($("auth-email").value, $("auth-password").value); showToast("登入成功", "success"); }
    catch (err) { showToast(/fetch|network|Failed/i.test(err.message) ? "無法連線到雲端服務，請檢查網路" : err.message, "error"); }
  });
  $("btn-signup")?.addEventListener("click", async () => {
    try { await signUp($("auth-email").value, $("auth-password").value); showToast("註冊成功，請收信驗證", "success"); }
    catch (err) { showToast(/fetch|network|Failed/i.test(err.message) ? "無法連線到雲端服務，請檢查網路" : err.message, "error"); }
  });
  $("btn-account")?.addEventListener("click", () => {
    document.querySelector('[data-tab="account"]')?.click();
    document.getElementById("sidebar")?.classList.add("open");
  });
  $("btn-save-config")?.addEventListener("click", () => {
    saveConfig({
      cfUrl: $("cfg-cf-url").value.trim(),
      falKey: $("cfg-fal-key").value.trim(),
      engine: $("cfg-engine").value,
    });
    const label = { auto: "自動", cloudflare: "Cloudflare", fal: "fal.ai", gemini: "Gemini" }[$("cfg-engine").value];
    $("engine-pill").textContent = `引擎：${label}`;
    showToast("設定已儲存（只存於本機）", "success");
  });
  $("btn-settings")?.addEventListener("click", () => {
    document.querySelector('[data-tab="account"]')?.click();
    document.getElementById("sidebar")?.classList.add("open");
    $("cfg-cf-url").scrollIntoView({ behavior: "smooth", block: "center" });
  });

  on("auth", renderAuth);
  on("credits", (n) => { $("credit-pill").textContent = `免費額度 ${n}`; });
  renderAuth(currentUser);
  if (!supabaseClient) $("account-box").innerHTML += `<small class="muted">雲端服務未連線，目前僅能使用本機功能。</small>`;
}
