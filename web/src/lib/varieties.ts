// Crop varieties and each variety's own mandi price.
// The list of varieties (names in English and Telugu, and how mandis spell them) comes from the Supabase table
// crop_varieties (admins can add to it); a copy ships with the app (varietyCatalog.json, from pipeline/varieties.py)
// so it works offline. Prices come only from Agmarknet reports in Andhra mandis (lib/live.ts): a variety without a
// recent report is shown as "no recent mandi price", never with the crop's price or an estimate.
import bundled from "./varietyCatalog.json";
import { supabase, configured } from "./supabase";
import { fetchAll } from "./paging";
import { median } from "./forecast";
import type { LivePrice } from "./live";

/** What a catalogue entry is: a cultivar, or a market label (grain class, grade, processing form, brand, size/colour). */
export type VarietyKind = "cultivar" | "official" | "local" | "hybrid_class" | "commercial_class" | "grade" | "product_form" | "brand" | "size_colour" | "regional" | "season" | "generic" | "unnamed" | "unresolved";
export const LABEL_KINDS: VarietyKind[] = ["commercial_class", "grade", "product_form", "brand", "size_colour", "hybrid_class", "regional", "season", "generic"];
export interface VarietyDef { key: string; name_en: string; name_te: string; aliases: string[]; kind?: VarietyKind }
export interface VarietyPrice {
  key: string; name_en: string; name_te: string;
  price: number | null;            // Rs per quintal: median of the markets on the latest report day
  date: string | null;             // that day
  scope: "district" | "state" | null;  // from the farmer's district, or (none there) from all Andhra mandis
  markets: number;                 // markets in that median
  min: number | null; max: number | null;
  latest: LivePrice[];             // latest report of each market (any district), the farmer's district first
  spellings: string[];             // the names mandis used
  kind?: VarietyKind;
}
export const UNNAMED_KEY = "unnamed";

type Catalog = Record<string, VarietyDef[]>;
const BUNDLED: Catalog = (bundled as { crops: Catalog }).crops;
const UNNAMED = new Set((bundled as { unnamed: string[] }).unnamed);
const STORE = "varietyCatalog2";   // v2: entries carry their kind
let remote: Catalog | null = (() => {
  try { const s = JSON.parse(localStorage.getItem(STORE) || "null"); return s && Date.now() - s.at < 7 * 86400000 ? s.data : null; } catch { return null; }
})();

/** Fetch the newest variety list from Supabase (at most once a day); the bundled copy is used until then. */
export async function loadVarietyCatalog(): Promise<void> {
  if (!configured) return;
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || "null");
    if (s && Date.now() - s.at < 86400000) return;
  } catch { /* read again */ }
  type R = { crop: string; key: string; name_en: string; name_te: string; aliases: string[] | null; sort: number; kind: VarietyKind | null };
  let data: R[];
  try {
    data = await fetchAll<R>((from, to) => supabase.from("crop_varieties").select("crop,key,name_en,name_te,aliases,sort,kind")
      .eq("active", true).order("sort").order("crop").order("key").range(from, to));
  } catch { return; }
  if (!data.length) return;
  const cat: Catalog = {};
  for (const r of data) (cat[r.crop] ??= []).push({ key: r.key, name_en: r.name_en, name_te: r.name_te, aliases: r.aliases ?? [], kind: r.kind ?? undefined });
  remote = cat;
  try { localStorage.setItem(STORE, JSON.stringify({ at: Date.now(), data: cat })); } catch { /* storage full */ }
}

export const catalogFor = (crop: string): VarietyDef[] => (remote ?? BUNDLED)[crop] ?? [];
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** The variety a mandi report belongs to: a catalogue key, "unnamed", or "raw:<the mandi's own name>". */
export function varietyKey(crop: string, raw: string, defs: VarietyDef[]): string {
  const r = norm(raw);
  if (!r || UNNAMED.has(r) || r === norm(crop)) return UNNAMED_KEY;
  for (const d of defs) if (d.aliases.some((a) => norm(a) === r)) return d.key;
  if (r === norm(crop.split(" ")[0]) || r.startsWith(norm(crop) + " ")) return UNNAMED_KEY;
  return `raw:${raw.trim()}`;
}

/** Every variety of the crop with its own price: varieties with recent reports first (highest price first), then
 *  the catalogue's varieties without a recent report. */
export function varietyPrices(live: LivePrice[], crop: string, district: string | null, defs = catalogFor(crop)): VarietyPrice[] {
  const groups = new Map<string, LivePrice[]>();
  const spell = new Map<string, Set<string>>();
  for (const x of live) {
    const k = varietyKey(crop, x.variety, defs);
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(x);
    (spell.get(k) ?? spell.set(k, new Set()).get(k)!).add(x.variety || "–");
  }
  const named = (k: string): Pick<VarietyPrice, "key" | "name_en" | "name_te" | "kind"> => {
    const d = defs.find((x) => x.key === k);
    if (d) return { key: k, name_en: d.name_en, name_te: d.name_te, kind: d.kind };
    if (k === UNNAMED_KEY) return { key: k, name_en: "Variety not named by the mandi", name_te: "మండీ రకం పేరు చెప్పనివి" };
    const raw = k.slice(4);
    return { key: k, name_en: raw, name_te: raw };
  };
  const out: VarietyPrice[] = [];
  for (const [k, rows] of groups) {
    const byMarket = new Map<string, LivePrice>();
    rows.forEach((x) => { const o = byMarket.get(x.market); if (!o || x.date > o.date) byMarket.set(x.market, x); });
    const latest = [...byMarket.values()].sort((a, b) =>
      Number(b.oldDistrict === district) - Number(a.oldDistrict === district) || (b.date > a.date ? 1 : b.date < a.date ? -1 : 0) || b.modal - a.modal);
    const here = district ? rows.filter((x) => x.oldDistrict === district) : [];
    const pool = here.length ? here : rows;
    const day = pool.reduce((a, x) => (x.date > a ? x.date : a), pool[0].date);
    // district: the markets that reported on its latest day; Andhra: each market's report from that last week
    const weekAgo = new Date(Date.parse(day) - 6 * 86400000).toISOString().slice(0, 10);
    const use = here.length ? pool.filter((x) => x.date === day) : latest.filter((x) => x.date >= weekAgo);
    const mins = use.map((x) => x.min).filter((v): v is number => v != null && v > 0);
    const maxs = use.map((x) => x.max).filter((v): v is number => v != null && v > 0);
    out.push({
      ...named(k), price: Math.round(median(use.map((x) => x.modal))), date: day, scope: here.length ? "district" : "state",
      markets: new Set(use.map((x) => x.market)).size, min: mins.length ? Math.min(...mins) : null, max: maxs.length ? Math.max(...maxs) : null,
      latest, spellings: [...(spell.get(k) ?? [])],
    });
  }
  out.sort((a, b) => Number(a.key === UNNAMED_KEY) - Number(b.key === UNNAMED_KEY) || (b.price ?? 0) - (a.price ?? 0));
  for (const d of defs) if (!groups.has(d.key))
    out.push({ key: d.key, name_en: d.name_en, name_te: d.name_te, kind: d.kind, price: null, date: null, scope: null, markets: 0, min: null, max: null, latest: [], spellings: [] });
  return out;
}

/** Only the reports of one variety (all reports when no variety is chosen). */
export function onlyVariety(live: LivePrice[], crop: string, key: string | null | undefined, defs = catalogFor(crop)): LivePrice[] {
  return key ? live.filter((x) => varietyKey(crop, x.variety, defs) === key) : live;
}

/** What is known about each variety of a crop beyond the last 45 days (from the coverage tables):
 *  the last Andhra price on any date, and a recent price from a neighbouring state. Never a made-up number. */
export interface VarietyStatus {
  variety_key: string; last_date: string | null; last_modal: number | null; last_market: string | null; last_district: string | null;
  n_obs: number | null; ref_state: string | null; ref_market: string | null; ref_date: string | null; ref_modal: number | null; recovery: string | null;
}
const statusCache = new Map<string, Promise<Record<string, VarietyStatus>>>();
export function varietyStatus(crop: string): Promise<Record<string, VarietyStatus>> {
  if (!configured) return Promise.resolve({});
  if (!statusCache.has(crop))
    statusCache.set(crop, Promise.resolve(supabase.rpc("variety_status", { p_crop: crop }))
      .then(({ data }) => Object.fromEntries(((data as VarietyStatus[]) ?? []).map((r) => [r.variety_key, r])))
      .catch(() => ({})));
  return statusCache.get(crop)!;
}

/** Which kind of price the app has for a variety, best first. */
export type PriceTier = "exact" | "nearby" | "last" | "other-state" | "none";
export function priceTier(v: VarietyPrice | undefined, st: VarietyStatus | undefined): PriceTier {
  if (v?.price != null) return v.scope === "district" ? "exact" : "nearby";
  if (st?.last_date && st.last_modal) return "last";
  if (st?.ref_date && st.ref_modal) return "other-state";
  return "none";
}

const LS = (k: string) => { try { return JSON.parse(localStorage.getItem(k) || "[]") as string[]; } catch { return []; } };
const SAVE = (k: string, v: string[]) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full */ } };
export const favVarieties = (crop: string) => LS(`varFav:${crop}`);
export const recentVarieties = (crop: string) => LS(`varRecent:${crop}`);
export function toggleFavVariety(crop: string, key: string): string[] {
  const f = favVarieties(crop); const n = f.includes(key) ? f.filter((x) => x !== key) : [key, ...f]; SAVE(`varFav:${crop}`, n); return n;
}
export function rememberVariety(crop: string, key: string) {
  SAVE(`varRecent:${crop}`, [key, ...recentVarieties(crop).filter((x) => x !== key)].slice(0, 5));
}
