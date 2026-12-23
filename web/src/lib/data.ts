// Model data made each day by pipeline/build_models.py. Inside the Android app the files are bundled (works
// offline); when online, the app checks the published copy and uses it if it is newer (daily retraining).
import type { CropDoc } from "./forecast";
import { CROP_ICON } from "./crops";

/** full: tested forecast and advice; caution: advice, but fewer recent prices; prices: live mandi prices only. */
export type Tier = "full" | "caution" | "prices";
export interface CropMeta { name: string; slug: string; te: string; group: string; perishable: boolean; tier: Tier; icon: string;
  storage_type: string | null; districts: string[]; data_through: string; live_weeks: number;
  outlook_h?: number[] }                // horizons (days) with a tested shared-model outlook somewhere
export interface Index { generated_at: string; horizons: number[]; storage_sets: Record<string, Record<string, [number, number, number]>>;
  district_te: Record<string, string>; msp?: Record<string, { from: string; to: string; season: string; msp: number; note: string }[]>; new_to_old: Record<string, string>; market_district: Record<string, string>; markets_by_district: Record<string, string[]>; crops: CropMeta[];
  weather?: Weather; local_rents?: Record<string, Record<string, Record<string, { rent: number; n: number }>>> }
export interface DistrictWeather { week: { t: number; rh: number; rain_mm: number; rain_days: number; tmax: number } | null;   // null when the weekly forecast could not be fetched at build time usual_t: number; usual_rh: number;
  alerts: string[]; mult: Record<string, Record<string, number>> }
export interface Weather { source: string; updated: string; forecast: boolean; districts: Record<string, DistrictWeather> }

const LOCAL = "./data/";
const REMOTE = (import.meta.env.VITE_DATA_URL as string | undefined) ?? "";
let base: Promise<string> | null = null;
let index: Promise<Index> | null = null;
const crops = new Map<string, Promise<CropDoc>>();

async function getJson<T>(url: string, timeoutMs = 10000): Promise<T> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: "no-cache" });
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    return (await r.json()) as T;
  } finally { clearTimeout(t); }
}

function pickBase(): Promise<string> {
  base ??= (async () => {
    if (!REMOTE || location.href.startsWith(REMOTE.replace(/data\/?$/, ""))) return LOCAL;
    // the newer of the two copies; when only one can be read (offline: whichever the phone kept), that one
    const [loc, rem] = await Promise.allSettled([getJson<Index>(LOCAL + "index.json"), getJson<Index>(REMOTE + "index.json", 6000)]);
    if (rem.status === "fulfilled" && (loc.status === "rejected" || rem.value.generated_at > loc.value.generated_at)) return REMOTE;
    return LOCAL;
  })();
  return base;
}

export function loadIndex(): Promise<Index> {
  index ??= pickBase().then((b) => getJson<Index>(b + "index.json")).catch(() => getJson<Index>(LOCAL + "index.json"))
    .then((ix) => { ix.crops.forEach((c) => { CROP_ICON[c.name] ??= c.icon; }); return ix; });
  index.catch(() => { index = null; });
  return index;
}

// First visit: the data is downloaded before the offline helper (service worker) takes over, so it would not be kept
// for offline use. When the helper takes control, fetch the files already used once more so it stores them.
if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    pickBase().then((b) => Promise.all([LOCAL + "index.json", b + "index.json", ...[...crops.keys()].map((c) => `${b}crops/${c}.json`)]
      .map((u) => fetch(u, { cache: "no-cache" }).catch(() => undefined)))).catch(() => undefined);
  });
}

export function loadCrop(slug: string): Promise<CropDoc> {
  if (!crops.has(slug)) {
    const p = pickBase().then((b) => getJson<CropDoc>(`${b}crops/${slug}.json`, 30000))
      .catch(() => getJson<CropDoc>(`${LOCAL}crops/${slug}.json`, 30000));
    p.catch(() => crops.delete(slug));
    crops.set(slug, p);
  }
  return crops.get(slug)!;
}

export const normKey = (s: string) => s.trim().toLowerCase().replace(/\s+apmc$/, "").replace(/[^a-z0-9]/g, "");

/** MSP of a crop on a date (the season that covers it), or null. */
export function mspOn(idx: Index, crop: string, dateIso: string) {
  return (idx.msp?.[crop] ?? []).find((m) => m.from <= dateIso && dateIso <= m.to) ?? null;
}

let mandiFc: Promise<import("./mandiForecast").MandiForecasts | null> | null = null;
/** Validated mandi / variety forecasts (missing file -> null: nothing is shown). */
export function loadMandiForecasts() {
  mandiFc ??= pickBase().then((b) => getJson<import("./mandiForecast").MandiForecasts>(b + "mandi_forecasts.json")).catch(() => null);
  return mandiFc;
}
