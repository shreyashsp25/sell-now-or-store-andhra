// Short, verified market signals for one crop (public.market_signals). Each signal states an observed fact from a named
// source, with at most a hedged consequence ("may"). The app never turns a signal into a price change: forecasts come only
// from tested models (lib/forecast.ts).
export interface Signal { key: string; params: Record<string, string | number | null>; source: string; as_of: string; url?: string | null }

export const SIGNAL_KEYS = ["sig_heavy_rain", "sig_heat", "sig_intl_up", "sig_intl_down", "sig_prod_down", "sig_prod_up", "sig_policy",
  "sig_official", "sig_fx_weak", "sig_fx_strong"] as const;

/** Fill {name} placeholders; numbers get at most one decimal; unknown placeholders are left out of the sentence. */
export function fill(template: string, params: Record<string, string | number | null>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = params[k];
    if (v === null || v === undefined) return "";
    if (typeof v === "number") return Math.abs(v) >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10);
    return v;
  }).replace(/\s{2,}/g, " ").trim();
}

/** Keeps known keys only, newest first within the server's priority order, at most `max`. */
export function pick(list: Signal[], max = 3): Signal[] {
  return list.filter((s) => (SIGNAL_KEYS as readonly string[]).includes(s.key)).slice(0, max);
}
