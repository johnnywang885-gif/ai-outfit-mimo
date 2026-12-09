export const SUPABASE_URL = "https://ncxzvbsrsiabcfjufpob.supabase.co";
export const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5jeHp2YnNyc2lhYmNmanVmcG9iIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE1OTAwNDcsImV4cCI6MjA5NzE2NjA0N30.kRLoKBxfQVvFCWNYpNrYDGwBvuSU4n_kO7zLDMR1zLs";

const PREFIX = "vestis2_";

const defaults = {
  engine: "auto",
  cfUrl: "",
  falKey: "",
  guestCredits: 3,
};

export function loadConfig() {
  const out = { ...defaults };
  for (const key of Object.keys(defaults)) {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw !== null) {
      try { out[key] = JSON.parse(raw); } catch { out[key] = raw; }
    }
  }
  return out;
}

export function saveConfig(patch) {
  const cfg = { ...loadConfig(), ...patch };
  for (const [key, value] of Object.entries(cfg)) {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  }
  return cfg;
}

export const isLocal = () =>
  ["localhost", "127.0.0.1"].includes(location.hostname) || location.protocol === "file:";

export const RELAY = isLocal()
  ? (location.protocol === "file:" ? "http://localhost:8000" : location.origin)
  : "";

export const isDebuggable = () => Boolean(localStorage.getItem(PREFIX + "debug"));

