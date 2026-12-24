// Saved calculations: a snapshot of a role's own inputs (the localStorage keys of that workspace) plus a short summary.
// Guests keep them on this phone; signed-in users keep them in their private account table (saved_calcs, RLS: own rows).
// Reopening writes the snapshot back, so the original prices, dates, units and assumptions come back exactly.
import { supabase } from "./supabase";

export interface SavedCalc { id: string; kind: string; title: string; created_at: string; data: { snapshot: Record<string, string>; summary?: Record<string, unknown> }; local?: boolean }
const LOCAL = "saved:local";

export function snapshot(role: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!;
    if (k.startsWith(`biz:${role}:`) || k === `exp:${role}` || k === `stock:${role}`) out[k] = localStorage.getItem(k) ?? "";
    if (role === "farmer" && (k === "selection" || k.startsWith("sellExp"))) out[k] = localStorage.getItem(k) ?? "";   // the farmer's own calculator
  }
  return out;
}
export function restore(s: SavedCalc) {
  for (const [k, v] of Object.entries(s.data.snapshot ?? {})) if (/^(biz:|exp:|stock:|selection$|sellExp)/.test(k)) localStorage.setItem(k, v);
  if (s.data.snapshot?.selection) dispatchEvent(new Event("selection"));   // Home reads the restored crop, place and quantity
}

export function loadLocal(): SavedCalc[] { try { return JSON.parse(localStorage.getItem(LOCAL) || "[]"); } catch { return []; } }
function saveLocal(l: SavedCalc[]) { localStorage.setItem(LOCAL, JSON.stringify(l.slice(0, 50))); }

export async function listSaved(signedIn: boolean): Promise<SavedCalc[]> {
  const local = loadLocal().map((x) => ({ ...x, local: true }));
  if (!signedIn) return local;
  const r = await supabase.from("saved_calcs").select("id,kind,title,created_at,data").order("created_at", { ascending: false }).limit(100);
  return [...((r.data as SavedCalc[]) ?? []), ...local];
}
export async function addSaved(signedIn: boolean, kind: string, title: string, data: SavedCalc["data"]): Promise<boolean> {
  if (signedIn) return !(await supabase.from("saved_calcs").insert({ kind, title: title.slice(0, 120), data })).error;
  saveLocal([{ id: `l${Date.now()}`, kind, title: title.slice(0, 120), created_at: new Date().toISOString(), data, local: true }, ...loadLocal()]);
  return true;
}
export async function renameSaved(s: SavedCalc, title: string) {
  if (s.local) return saveLocal(loadLocal().map((x) => (x.id === s.id ? { ...x, title: title.slice(0, 120) } : x)));
  await supabase.from("saved_calcs").update({ title: title.slice(0, 120) }).eq("id", s.id);
}
export async function deleteSaved(s: SavedCalc) {
  if (s.local) return saveLocal(loadLocal().filter((x) => x.id !== s.id));
  await supabase.from("saved_calcs").delete().eq("id", s.id);
}
export async function duplicateSaved(signedIn: boolean, s: SavedCalc, suffix: string) {
  return addSaved(signedIn && !s.local, s.kind, `${s.title} ${suffix}`, s.data);
}
/** Copy phone-only saves into the account after signing in (optional sync). */
export async function syncLocal(): Promise<number> {
  const l = loadLocal(); let n = 0;
  for (const s of l) if (await addSaved(true, s.kind, s.title, s.data)) n++;
  if (n === l.length) saveLocal([]);
  return n;
}
