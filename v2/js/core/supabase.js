import { SUPABASE_URL, SUPABASE_KEY } from "./config.js";
import { emit } from "./bus.js";

export let supabaseClient = null;
export let currentUser = null;

export function initSupabase() {
  if (typeof window.supabase === "undefined") {
    console.warn("[VESTIS] Supabase CDN unavailable; running local-only.");
    return null;
  }
  try {
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
    supabaseClient.auth.onAuthStateChange((_event, session) => {
      currentUser = session?.user || null;
      emit("auth", currentUser);
    });
    supabaseClient.auth.getSession().then(({ data }) => {
      currentUser = data?.session?.user || null;
      emit("auth", currentUser);
    });
  } catch (err) {
    console.error("[VESTIS] Supabase init failed", err);
  }
  return supabaseClient;
}

export async function signIn(email, password) {
  if (!supabaseClient) throw new Error("雲端服務未連線");
  const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message);
}

export async function signUp(email, password) {
  if (!supabaseClient) throw new Error("雲端服務未連線");
  const { error } = await supabaseClient.auth.signUp({ email, password });
  if (error) throw new Error(error.message);
}

export async function signOut() {
  if (!supabaseClient) return;
  await supabaseClient.auth.signOut();
}

/** Realtime replaces the legacy 2-second polling loop. */
export function subscribeSession(sessionId, onResult) {
  if (!supabaseClient || !sessionId) return () => {};
  const channel = supabaseClient
    .channel(`vestis:${sessionId}`)
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "gemini_payloads", filter: `session_id=eq.${sessionId}` },
      (payload) => {
        const row = payload.new;
        if (row?.status === "completed" && row?.result) onResult(row.result);
      },
    )
    .subscribe();
  return () => supabaseClient.removeChannel(channel);
}

export async function writePayload(sessionId, payload) {
  if (!supabaseClient) throw new Error("雲端服務未連線");
  const { error } = await supabaseClient
    .from("gemini_payloads")
    .upsert({ session_id: sessionId, payload, status: "pending", result: null }, { onConflict: "session_id" });
  if (error) throw new Error(error.message);
}

export async function uploadImage(dataUrl, path) {
  if (!supabaseClient) throw new Error("雲端服務未連線");
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const { error } = await supabaseClient.storage.from("wardrobe").upload(path, blob, { upsert: true });
  if (error) throw new Error(error.message);
  return supabaseClient.storage.from("wardrobe").getPublicUrl(path).data.publicUrl;
}

export async function saveLogRow(row) {
  if (!supabaseClient || !currentUser) return;
  const { error } = await supabaseClient.from("outfit_logs").insert({ ...row, user_id: currentUser.id });
  if (error) console.warn("[VESTIS] log sync failed", error.message);
}
