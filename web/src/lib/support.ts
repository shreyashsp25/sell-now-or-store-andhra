// Who farmers contact for a new PIN: set by an admin (Admin -> Help for farmers), stored in public.app_settings.
import { supabase, configured } from "./supabase";

export interface Support { name: string; phone: string; whatsapp: string }
export const digits10 = (s: string) => s.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "").slice(-10);

export async function loadSupport(): Promise<Support | null> {
  if (!configured) return null;
  const { data, error } = await supabase.from("app_settings").select("key,value").in("key", ["support_name", "support_phone", "support_whatsapp"]);
  if (error || !data) return null;
  const m = Object.fromEntries(data.map((r) => [r.key, r.value])) as Record<string, string>;
  const phone = digits10(m.support_phone ?? "");
  if (phone.length !== 10) return null;
  return { name: m.support_name || "Mandi Desk", phone, whatsapp: digits10(m.support_whatsapp || phone) };
}

export async function saveSupport(s: Support) {
  const rows = [{ key: "support_name", value: s.name.trim() }, { key: "support_phone", value: digits10(s.phone) },
                { key: "support_whatsapp", value: digits10(s.whatsapp || s.phone) }].map((r) => ({ ...r, updated_at: new Date().toISOString() }));
  return supabase.from("app_settings").upsert(rows);
}
