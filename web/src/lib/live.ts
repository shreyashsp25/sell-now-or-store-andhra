// Live Agmarknet prices, collected twice a day by Supabase (supabase/live_prices.sql); public table.
import { supabase, configured } from "./supabase";
import { fetchAll } from "./paging";
import { normKey, type Index } from "./data";
import { districtSeries, median, type CropDoc } from "./forecast";

export interface LivePrice { market: string; district: string; oldDistrict: string | null; date: string; modal: number; min: number | null; max: number | null; variety: string; grade: string;
  raw?: string;            // the market name as Agmarknet wrote it
  marketId?: string | null; lgd?: string | null }   // from the master (lib/geo.ts withGeo)

/** All clean quotes of a crop in the last `days` days, in one request (server snapshot, no 1,000-row cap). */
export async function cropQuotes(crop: string, days: number): Promise<Row[] | null> {
  if (!configured) return [];
  const { data, error } = await supabase.rpc("crop_quotes", { p_crop: crop, p_days: days });
  if (error || !Array.isArray(data)) return null;
  return (data as [string, string, string | null, string | null, string | null, number | null, number | null, number][]).map(
    ([arrival_date, market, district, variety, grade, min_price, max_price, modal_price]) =>
      ({ arrival_date, market, district, variety, grade, min_price, max_price, modal_price }));
}
export type Row = { market: string; district: string | null; arrival_date: string; modal_price: number; min_price: number | null; max_price: number | null; variety: string | null; grade: string | null };

export async function livePrices(crop: string, idx: Index, doc: CropDoc | null, days = 45): Promise<LivePrice[]> {
  if (!configured) return [];
  // one request: the server returns the whole window as one value (consistent snapshot, not cut at 1,000 rows)
  let data = await cropQuotes(crop, days);
  if (data == null) {
    // older database without crop_quotes(): read page by page (Paddy has ~3,000 rows in 45 days)
    const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    try {
      data = await fetchAll<Row>((from, to) => supabase.from("mandi_prices_clean")
        .select("market,district,arrival_date,modal_price,min_price,max_price,variety,grade")
        .eq("crop", crop).gte("arrival_date", since).gte("modal_price", 100)
        .order("arrival_date", { ascending: false }).order("market").order("variety").order("grade").range(from, to),
        { max: 20000, key: (r) => `${r.arrival_date}|${r.market}|${r.variety}|${r.grade}` });
    } catch { return []; }
  }
  // leave out prices far from the crop's recent level (wrong unit or an unusual variety)
  let lo = 0, hi = Infinity;
  if (doc) {
    const all = doc.codes.flatMap((d) => districtSeries(doc, d).slice(-104).map(([, v]) => v));
    if (all.length) { const m = median(all); lo = 0.3 * m; hi = 3.5 * m; }
  }
  return data.filter((r) => r.modal_price >= lo && r.modal_price <= hi).map((r) => ({
    market: String(r.market).replace(/\s+APMC$/, ""), raw: String(r.market), district: r.district ?? "",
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
  const raw = onDay.find((x) => x.market === market)?.raw ?? market;   // the feed's own spelling ("Adoni APMC"), used by price alerts
  return { price: median(onDay.map((x) => x.modal)), date: day, market, raw, markets: counts.size };
}

/** Attach the market id and current district (LGD) from the master directory to each live record. */
export function withGeo(prices: LivePrice[], m: import("./geo").Master | null): LivePrice[] {
  if (!m) return prices;
  const dist = new Map(m.markets.map((x) => [x.id, x.district]));
  return prices.map((p) => {
    const id = m.aliases[p.raw ?? p.market] ?? m.aliases[`${p.raw ?? p.market}|${p.district}`] ?? null;
    return { ...p, marketId: id, lgd: id ? dist.get(id) ?? null : null };
  });
}

/** Latest price in a current district (LGD), or at one market: median of the markets on the latest report day. */
export function latestInPlace(prices: LivePrice[], lgd: string, marketId?: string | null) {
  const p = prices.filter((x) => (marketId ? x.marketId === marketId : x.lgd === lgd));
  if (!p.length) return null;
  const day = p.reduce((a, x) => (x.date > a ? x.date : a), p[0].date);
  const onDay = p.filter((x) => x.date === day);
  const counts = new Map<string, number>();
  onDay.forEach((x) => counts.set(x.market, (counts.get(x.market) ?? 0) + 1));
  const market = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const raw = onDay.find((x) => x.market === market)?.raw ?? market;   // the feed's own spelling ("Adoni APMC"), used by price alerts
  return { price: median(onDay.map((x) => x.modal)), date: day, market, raw, markets: counts.size };
}
