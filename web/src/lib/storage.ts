// Storage costs for one crop, district and storage option: research-based loss and rent (pipeline/storage_science.py),
// the loss changed by this season's weather in the district (pipeline/weather.py, Open-Meteo), and the rent that
// farmers of the district told us (admin-approved, median of 3 or more) or the farmer's own rent.
import type { Index, DistrictWeather } from "./data";
import type { CropDoc, Storage } from "./forecast";
import { HORIZONS } from "./forecast";

export type RentFrom = "yours" | "farmers" | "official" | "estimate" | "none";
export interface StorageInfo { st: Storage; rentFrom: RentFrom; farmers: number; lossSrc: string; mult: number | null; growth12: number; weather: DistrictWeather | null }

const OFFICIAL = new Set(["CWC", "CHILLI"]);         // published rates (CWC tariff, Guntur chilli cold stores)

/** Own rents the farmer typed, per storage kind and option (kept on the phone). */
const OWN = "ownRents";
export function ownRents(): Record<string, number> { try { return JSON.parse(localStorage.getItem(OWN) || "{}"); } catch { return {}; } }
export function setOwnRent(key: string, rent: number | null) {
  const all = ownRents();
  if (rent === null) delete all[key]; else all[key] = rent;
  try { localStorage.setItem(OWN, JSON.stringify(all)); } catch { /* storage full or blocked: keep for this visit only */ }
  dispatchEvent(new Event("ownrents"));
}
export const ownKey = (kind: string | null, option: string) => `${kind ?? "Durable"}|${option}`;

export function storageFor(idx: Index, doc: CropDoc | null, kind: string | null, district: string | null, option: string,
                           base: [number, number, number], own?: number): StorageInfo {
  const k = kind ?? "Durable";
  const o = doc?.storage?.[option];
  const lossPct = o?.loss ?? base[0], ratePct = o?.rate ?? base[2];
  let rent = o?.rent ?? base[1];
  let rentFrom: RentFrom = o ? (o.rent === 0 && o.rent_src === "none" ? "none" : OFFICIAL.has(o.rent_src) ? "official" : "estimate") : "estimate";
  let farmers = 0;
  const local = district ? idx.local_rents?.[district]?.[k]?.[option] : undefined;
  if (local && local.n >= 3) { rent = local.rent; rentFrom = "farmers"; farmers = local.n; }
  if (own !== undefined && own >= 0) { rent = own; rentFrom = "yours"; }
  const weather = district ? idx.weather?.districts?.[district] ?? null : null;
  const m = weather && o ? weather.mult[o.weather] : undefined;
  // loss for each horizon: research rate x this season's weather in the district x how pest damage grows with time
  const g = o?.growth;
  const lossByH: Partial<Record<number, number>> = {};
  if (m || g) for (const h of HORIZONS) lossByH[h] = Math.min(0.5, (lossPct / 100) * (m?.[String(h)] ?? 1) * (g?.[String(h)] ?? 1));
  const st: Storage = { loss: lossPct / 100, rent, rate: ratePct / 100, ...(m || g ? { lossByH } : {}) };
  return { st, rentFrom, farmers, lossSrc: o?.loss_src ?? "estimate", mult: m ? m["12"] ?? null : null, growth12: g?.["12"] ?? 1, weather };
}
