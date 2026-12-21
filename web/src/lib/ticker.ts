// Prices for the LED board: each crop's latest weekly price in its busiest mandi, and the change over 4 weeks.
import { supabase, configured } from "./supabase";
import { loadIndex } from "./data";

export interface TickerItem { crop: string; te: string; market: string; price: number; change: number | null; day: string }
let cache: Promise<TickerItem[]> | null = null;

export function tickerPrices(): Promise<TickerItem[]> {
  cache ??= (async () => {
    if (!configured) return [];
    const since = new Date(Date.now() - 49 * 86400000).toISOString().slice(0, 10);
    const rows: { crop: string; market: string; week: string; price: number; n_reports: number; last_day: string }[] = [];
    for (let from = 0; from < 6000; from += 1000) {
      const { data, error } = await supabase.from("mandi_weekly_recent").select("crop,market,week,price,n_reports,last_day")
        .gte("week", since).order("week", { ascending: true }).range(from, from + 999);
      if (error || !data) break;
      rows.push(...data);
      if (data.length < 1000) break;
    }
    const idx = await loadIndex();
    const out: TickerItem[] = [];
    for (const c of idx.crops) {
      const r = rows.filter((x) => x.crop === c.name);
      if (!r.length) continue;
      const n = new Map<string, number>();
      r.forEach((x) => n.set(x.market, (n.get(x.market) ?? 0) + x.n_reports));
      const market = [...n.entries()].sort((a, b) => b[1] - a[1])[0][0];
      const m = r.filter((x) => x.market === market).sort((a, b) => (a.week < b.week ? -1 : 1));
      const last = m[m.length - 1];
      const before = m.filter((x) => Date.parse(x.week) <= Date.parse(last.week) - 28 * 86400000).pop();
      out.push({ crop: c.name, te: c.te, market, price: Number(last.price), day: last.last_day,
                 change: before ? (100 * (Number(last.price) / Number(before.price) - 1)) : null });
    }
    return out;
  })();
  cache.catch(() => { cache = null; });
  return cache;
}
