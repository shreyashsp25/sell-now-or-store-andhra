import { configured, supabase } from "./supabase";
/** Public VAPID key (public by design; the private key stays in the database's private config). */
export const VAPID_PUBLIC = "BL4NYz3Q1g_LXUTwyuL0ee98wwQm1ymeGd34qJUIAeErVp_oRGKIbOJ286j-qHe_-qKqFPmtAgZzFteOcEZ0cic";

export type PushState = "unsupported" | "blocked" | "off" | "on";
const b64 = (s: string) => { const p = "=".repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(r, (c) => c.charCodeAt(0)); };

export function pushSupported() { return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window; }

export async function pushState(): Promise<PushState> {
  if (!pushSupported() || !configured) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? "on" : "off";
}

/** Subscribes this phone/browser and stores the subscription for the signed-in farmer (their own row only, RLS). */
export async function enablePush(userId: string, lang: "en" | "te"): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  if ((await Notification.requestPermission()) !== "granted") return "blocked";
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID_PUBLIC) });
  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  const { error } = await supabase.from("push_subscriptions").upsert({ user_id: userId, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, lang }, { onConflict: "endpoint" });
  if (error) throw error;
  return "on";
}

export async function disablePush(): Promise<PushState> {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) { await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint); await sub.unsubscribe(); }
  return "off";
}

export async function testPush(): Promise<{ ok: number; bad: number } | null> {
  const { data, error } = await supabase.functions.invoke("push-alerts", { body: { action: "test" } });
  return error ? null : (data as { ok: number; bad: number });
}

/** Which background messages this phone gets ('target' price reached, 'sudden' change) and their language. */
export async function pushPrefs(): Promise<{ categories: string[]; lang: string } | null> {
  const reg = await navigator.serviceWorker?.getRegistration(); const sub = await reg?.pushManager.getSubscription();
  if (!sub) return null;
  const { data } = await supabase.from("push_subscriptions").select("categories,lang").eq("endpoint", sub.endpoint).maybeSingle();
  return (data as { categories: string[]; lang: string } | null) ?? null;
}
export async function setPushPrefs(p: { categories?: string[]; lang?: string }) {
  const reg = await navigator.serviceWorker?.getRegistration(); const sub = await reg?.pushManager.getSubscription();
  if (!sub) return false;
  return !(await supabase.from("push_subscriptions").update(p).eq("endpoint", sub.endpoint)).error;
}
