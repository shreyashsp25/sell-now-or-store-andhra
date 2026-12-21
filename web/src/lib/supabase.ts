import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const configured = Boolean(url && key);

// Public "anon" key: safe in an app because every table is protected by row level security (supabase/*.sql).
// Implicit flow so a password-reset link works in any browser, not only the one that asked for it.
export const supabase = createClient(url || "http://localhost", key || "missing", {   // || : an empty setting counts as missing
  auth: { flowType: "implicit", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

/** One quick public read without the client's automatic retries (for small shared caches where a fast "no" is better). */
export async function quickRead<T>(path: string, timeoutMs = 4000): Promise<T | null> {
  if (!url || !key) return null;
  const r = await fetch(`${url}/rest/v1/${path}`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as T;
}

/** Which plain-language message (a key of the dictionary in i18n.tsx) fits a Supabase error. */
export function errKey(err: unknown) {
  const low = ((err as { message?: string })?.message ?? String(err)).toLowerCase();
  if (low.includes("invalid login credentials")) return "errLoginPin" as const;
  if (low.includes("already registered") || low.includes("already been registered") || low.includes("already exists")) return "errExistsMobile" as const;
  if (low.includes("password should") || low.includes("weak")) return "errPin" as const;
  if (low.includes("rate limit") || low.includes("too many") || low.includes("security purposes")) return "errTooMany" as const;
  if (low.includes("jwt") || low.includes("not signed in") || low.includes("session")) return "errSession" as const;
  if (low.includes("row-level security") || low.includes("permission denied") || low.includes("only an admin")) return "errNotAllowed" as const;
  if (low.includes("fetch") || low.includes("network") || low.includes("timed out") || low.includes("failed to")) return "errNetwork" as const;
  return "errGeneric" as const;
}
