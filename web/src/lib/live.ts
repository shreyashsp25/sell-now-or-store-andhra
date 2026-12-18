// Live Agmarknet prices, collected twice a day by Supabase (supabase/live_prices.sql); public table.
import { supabase, configured } from "./supabase";
import { normKey, type Index } from "./data";
import { districtSeries, median, type CropDoc } from "./forecast";

export interface LivePrice { market: string; district: string; oldDistrict: string | null; date: string; modal: number; min: number | null; max: number | null; variety: string; grade: string }

export async function livePrices(crop: string, idx: Index, doc: CropDoc | null, days = 45): Promise<LivePrice[]> {
  if (!configured) return [];
  const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const { data, error } = await supabase.from("mandi_prices_clean")
    .select("market,district,arrival_date,modal_price,min_price,max_price,variety,grade")
    .eq("crop", crop).gte("arrival_date", since).gte("modal_price", 100)
    .order("arrival_date", { ascending: false }).limit(5000);
  if (error || !data) return [];
  // leave out prices far from the crop's recent level (wrong unit or an unusual variety)
  let lo = 0, hi = Infinity;
  if (doc) {
    const all = doc.codes.flatMap((d) => districtSeries(doc, d).slice(-104).map(([, v]) => v));
    if (all.length) { const m = median(all); lo = 0.3 * m; hi = 3.5 * m; }
  }
  return data.filter((r) => r.modal_price >= lo && r.modal_price <= hi).map((r) => ({
    market: String(r.market).replace(/\s+APMC$/, ""), district: r.district ?? "",
    oldDistrict: idx.market_district[normKey(r.market)] ?? idx.new_to_old[normKey(r.district ?? "")] ?? null,
    date: r.arrival_date, modal: Number(r.modal_price), min: r.min_price == null ? null : Number(r.min_price),
    max: r.max_price == null ? null : Number(r.max_price), variety: r.variety ?? "", grade: r.grade ?? "",
  }));
}

/** Latest price in one (model) district: median of the markets that reported on the latest day. */
export function latestIn(prices: LivePrice[], oldDistrict: string) {
  const p = prices.filter((x) => x.oldDistrict === oldDistrict);
  if (!p.length) return null;
  const day = p.reduce((a, x) => (x.date > a ? x.date : a), p[0].date);
  const onDay = p.filter((x) => x.date === day);
  const counts = new Map<string, number>();
  onDay.forEach((x) => counts.set(x.market, (counts.get(x.market) ?? 0) + 1));
  const market = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  return { price: median(onDay.map((x) => x.modal)), date: day, market, markets: counts.size };
}
