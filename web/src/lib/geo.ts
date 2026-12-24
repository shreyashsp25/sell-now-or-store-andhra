// Andhra Pradesh master geography for the app: 28 current districts (LGD), the market directory, and how today's
// districts relate to the 13 older districts the price history and models use. Built by pipeline/master_data.py
// (public/data/master.json, also in Supabase). Price availability never removes a district or a market from here.
import { normKey } from "./data";

export interface GeoDistrict { lgd: string; name: string; te: string; short: string; hq: string; valid_from: string; mandals: number; old: Record<string, number>; lat?: number; lon?: number }
export interface GeoMarket { id: string; name: string; kind: "yard" | "sub_yard" | "rythu_bazar" | "procurement_centre" | "other"; district: string | null; old: string[]; committee: string | null; confidence: string | null; last: string; lat?: number; lon?: number; te?: string; te_src?: "wikidata" | "translit" }
export interface GeoCommittee { id: string; name: string; district: string | null; old: string; yard: string | null }
export interface Master {
  generated_at: string; source: string; districts: GeoDistrict[]; markets: GeoMarket[]; committees: GeoCommittee[];
  market_crops: Record<string, Record<string, [string, number]>>;   // market -> crop -> [last report day, reports]
  aliases: Record<string, string>;                                   // source market name (or name|district) -> market id
  district_aliases?: Record<string, string>;                         // spelling -> LGD code (checked against LGD)
}

let master: Promise<Master> | null = null;
/** The master file shipped with the website (kept for offline use by the service worker). */
export function loadMaster(): Promise<Master> {
  master ??= fetch("./data/master.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Master>; });
  master.catch(() => { master = null; });
  return master;
}

const k = (s: string) => normKey(s).replace(/^(dr|sri|ysr|the)+/, "");
/** Current district (LGD code) for any spelling: current names, Agmarknet spellings, the older profile list. */
export function districtByName(m: Master, name: string | null | undefined): GeoDistrict | null {
  if (!name) return null;
  const a = m.district_aliases?.[name] ?? Object.entries(m.district_aliases ?? {}).find(([x]) => k(x) === k(name))?.[1];
  if (a) return m.districts.find((d) => d.lgd === a) ?? null;
  const n = k(name);
  return m.districts.find((d) => k(d.name) === n || d.lgd === name) ?? m.districts.find((d) => n.length > 4 && (k(d.name).startsWith(n) || n.startsWith(k(d.name)))) ?? null;
}

/** The older (13-district) areas that make up a current district, largest share first (LGD mandal membership). */
export const parentsOf = (d: GeoDistrict) => Object.entries(d.old).sort((a, b) => b[1] - a[1]).map(([o]) => o);

/** The current district that best stands for an older district (same name first, then the largest share of its mandals). */
export function currentForOld(m: Master, old: string): GeoDistrict | null {
  const same = m.districts.find((d) => k(d.name).startsWith(k(old).slice(0, 5)) && d.old[old]);
  if (same) return same;
  return m.districts.filter((d) => d.old[old]).sort((a, b) => (b.old[old] ?? 0) - (a.old[old] ?? 0))[0] ?? null;
}

/** The model (13-district) area used for forecasts of a current district: its largest parent that the crop has data
 *  for. `exact` is false when the forecast belongs to a wider or neighbouring older area. */
export function modelArea(d: GeoDistrict | null, available: string[]): { district: string | null; exact: boolean } {
  if (!d) return { district: null, exact: false };
  const ps = parentsOf(d);
  const hit = ps.find((p) => available.includes(p));
  return { district: hit ?? null, exact: !!hit && ps.length === 1 };
}

/** Market id of a live record (Agmarknet name, with " APMC", or name|district for names used in two places). */
export function marketIdOf(m: Master, rawName: string, district: string): string | null {
  return m.aliases[rawName] ?? m.aliases[`${rawName}|${district}`] ?? null;
}

export type CropStatus = "now" | "before" | "none";
/** Markets of a district, for one crop: reporting it now, traded it before, then every other market (all kept). */
export function marketsFor(m: Master, lgd: string | null, crop: string | null, liveNow: Set<string>) {
  const list = m.markets.filter((x) => !lgd || x.district === lgd);
  const status = (x: GeoMarket): CropStatus => (crop && liveNow.has(x.id) ? "now" : crop && m.market_crops[x.id]?.[crop] ? "before" : "none");
  const rank: Record<CropStatus, number> = { now: 0, before: 1, none: 2 };
  return list.map((x) => ({ ...x, status: status(x), lastCrop: crop ? m.market_crops[x.id]?.[crop]?.[0] ?? null : null }))
    .sort((a, b) => rank[a.status] - rank[b.status] || (b.lastCrop ?? "").localeCompare(a.lastCrop ?? "") || a.name.localeCompare(b.name));
}

/** Markets where a crop has ever been reported, anywhere in Andhra (for "find nearby prices"). */
/** Crops most often reported by the mandis of a district (verified Agmarknet reports in the master data), reported in the
 *  last two years; most reports first. */
export function districtCrops(m: Master, lgd: string, n = 6): string[] {
  const cutoff = new Date(Date.now() - 730 * 864e5).toISOString().slice(0, 10), tot = new Map<string, number>();
  for (const x of m.markets) if (x.district === lgd)
    for (const [crop, [last, reports]] of Object.entries(m.market_crops[x.id] ?? {})) if (last >= cutoff) tot.set(crop, (tot.get(crop) ?? 0) + reports);
  return [...tot.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([c]) => c);
}
export const marketsTrading = (m: Master, crop: string) => m.markets.filter((x) => m.market_crops[x.id]?.[crop]);

/** A mandi's own map point (GeoNames / Wikidata, matched within 60 km of its district HQ); null when not known. */
export function marketXY(m: Master | null, id: string | null | undefined): [number, number] | null {
  const x = id && m ? m.markets.find((k) => k.id === id) : undefined;
  return x && x.lat != null && x.lon != null ? [x.lat, x.lon] : null;
}
/** A mandi's place for rough distances: its own point, else its (current) district's HQ town (approx = true). */
export function marketXYApprox(m: Master | null, id: string | null | undefined): { p: [number, number]; approx: boolean } | null {
  const own = marketXY(m, id);
  if (own) return { p: own, approx: false };
  const lgd = id && m ? m.markets.find((k) => k.id === id)?.district : null;
  const d = lgd && m ? m.districts.find((k) => k.lgd === lgd) : undefined;
  return d && d.lat != null && d.lon != null ? { p: [d.lat, d.lon], approx: true } : null;
}
/** Where the farmer starts: their chosen mandi when it has a map point, else their district's HQ town. */
export function originXY(m: Master | null, lgd: string | null | undefined, marketId?: string | null): [number, number] | null {
  const own = marketXY(m, marketId);
  if (own) return own;
  const d = lgd && m ? m.districts.find((k) => k.lgd === lgd) : undefined;
  return d && d.lat != null && d.lon != null ? [d.lat, d.lon] : null;
}

/** A mandi's name in the farmer's language: the Telugu name from master.json (Wikidata or, failing that, Telugu
 *  letters for the same name) when the app is in Telugu; the feed's own name otherwise. */
export function marketLabel(m: Master | null, raw: string, lang: "en" | "te", district?: string | null): string {
  if (lang !== "te" || !m) return raw;
  const id = m.aliases[raw] ?? (district ? m.aliases[`${raw}|${district}`] : undefined);
  const x = id ? m.markets.find((k) => k.id === id) : undefined;
  return x?.te || raw;
}
/** Older district names as people write them today (the feed keeps the old spellings). */
export const OLD_DISTRICT_EN: Record<string, string> = { Cuddapah: "Kadapa", Chittor: "Chittoor", Vijayanagaram: "Vizianagaram" };
