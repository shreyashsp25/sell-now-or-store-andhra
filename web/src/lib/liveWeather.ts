// Weather right now for the farmer's district. First from the shared cache in the database (public.weather_now, refreshed
// every 30 minutes by one server request for all districts), so phones do not each ask the weather service; only if that
// is missing or older than 90 minutes, from Open-Meteo directly (free, no key, CC BY 4.0).
// Only for showing; the storage-loss numbers keep using the daily forecast in index.json so the advice stays steady.
import { quickRead } from "./supabase";
const COORDS: Record<string, [number, number]> = {
  Srikakulam: [18.299, 83.898], Vijayanagaram: [18.117, 83.411], Visakhapatnam: [17.68, 83.202],
  "East Godavari": [16.96, 82.238], "West Godavari": [16.713, 81.104], Krishna: [16.507, 80.647],
  Guntur: [16.3, 80.457], Prakasam: [15.504, 80.045], Nellore: [14.45, 79.987], Kurnool: [15.829, 78.036],
  Anantapur: [14.678, 77.608], Cuddapah: [14.48, 78.823], Chittor: [13.211, 79.096],
};
export interface LiveWeather { time: string; t: number; rh: number; rain: number; code: number; todayRain: number; todayMax: number; rainChance: number;
  /** where the reading is for: "N:<lgd>" (current district HQ) or "D:<old district>" (older 13-district HQ) */ geo?: string }
export type Sky = "clear" | "cloudy" | "fog" | "drizzle" | "rain" | "storm";

/** WMO weather code -> a simple word. */
export function sky(code: number): Sky {
  if (code >= 95) return "storm";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if (code >= 51 && code <= 57) return "drizzle";
  if (code === 45 || code === 48) return "fog";
  if (code >= 2) return "cloudy";
  return "clear";
}

// remembered on the phone too, so reopening the app does not ask the weather server again (it has a free daily limit)
const FRESH = 15 * 60 * 1000, KEEP = 3 * 60 * 60 * 1000;
const KEY = "liveWeather";
type Saved = Record<string, { at: number; w: LiveWeather }>;
const load = (): Saved => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } };
const cache = new Map<string, { at: number; w: LiveWeather }>(Object.entries(load()));
function remember(district: string, w: LiveWeather) {
  cache.set(district, { at: Date.now(), w });
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(cache))); } catch { /* storage full or blocked */ }
}
let busyUntil = 0;                                        // the server said "too many requests": wait before asking again

/** The last reading for the district if it is under 3 hours old (shown with its own time when a new one cannot be had). */
export function lastWeather(district: string, lgd?: string | null): LiveWeather | null {
  const hit = (lgd ? cache.get(`${district}|${lgd}`) : undefined) ?? cache.get(district);
  return hit && Date.now() - hit.at < KEEP ? hit.w : null;
}

const SHARED_MAX_AGE = 90 * 60 * 1000;

/** The shared server copy: the farmer's current district HQ ("N:<lgd>") when known, else the older district HQ. */
export async function sharedWeather(district: string, lgd?: string | null, now = Date.now()): Promise<LiveWeather | null> {
  for (const geo of [lgd ? `N:${lgd}` : null, `D:${district}`]) {
    if (!geo) continue;
    const w = await sharedOne(geo, now);
    if (w) return w;
  }
  return null;
}

let sharedDownUntil = 0;                                   // the server could not be reached: go straight to Open-Meteo for a while

async function sharedOne(geo: string, now: number): Promise<LiveWeather | null> {
  if (Date.now() < sharedDownUntil) return null;
  try {
    const rows = await quickRead<{ at: string; temp: number; rh: number | null; rain: number | null; code: number | null; today_rain: number | null;
      today_max: number | null; rain_chance: number | null; fetched_at: string }[]>(`weather_now?select=at,temp,rh,rain,code,today_rain,today_max,rain_chance,fetched_at&geo=eq.${encodeURIComponent(geo)}`);
    const data = rows?.[0];
    if (!data || typeof data.temp !== "number") return null;
    if (now - Date.parse(data.fetched_at) > SHARED_MAX_AGE) return null;
    const at = new Date(data.at);
    const ist = new Date(at.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 16);   // shown in India time, like Open-Meteo's own
    return { time: ist, t: data.temp, rh: data.rh ?? 0, rain: data.rain ?? 0, code: data.code ?? 0, todayRain: data.today_rain ?? 0,
      todayMax: data.today_max ?? data.temp, rainChance: data.rain_chance ?? 0, geo };
  } catch { sharedDownUntil = Date.now() + 10 * 60 * 1000; return null; }
}

async function once(district: string, timeoutMs: number, lgd?: string | null): Promise<LiveWeather | null> {
  const c = COORDS[district];
  if (!c) return null;
  const ck = lgd ? `${district}|${lgd}` : district;
  const hit = cache.get(ck);
  if (hit && Date.now() - hit.at < FRESH) return hit.w;
  const shared = await sharedWeather(district, lgd);
  if (shared) { remember(ck, shared); return shared; }
  if (Date.now() < busyUntil) return null;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${c[0]}&longitude=${c[1]}`
    + "&current=temperature_2m,relative_humidity_2m,precipitation,weather_code"
    + "&daily=precipitation_sum,temperature_2m_max,precipitation_probability_max&forecast_days=1&timezone=Asia%2FKolkata";
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (r.status === 429) { busyUntil = Date.now() + 10 * 60 * 1000; return null; }
    if (!r.ok) return null;
    const j = await r.json();
    const cur = j.current, d = j.daily;
    if (!cur || typeof cur.temperature_2m !== "number") return null;
    const w: LiveWeather = { time: String(cur.time), t: cur.temperature_2m, rh: cur.relative_humidity_2m, rain: cur.precipitation ?? 0, code: cur.weather_code ?? 0,
      todayRain: d?.precipitation_sum?.[0] ?? 0, todayMax: d?.temperature_2m_max?.[0] ?? cur.temperature_2m, rainChance: d?.precipitation_probability_max?.[0] ?? 0,
      geo: `D:${district}` };
    remember(ck, w);
    return w;
  } catch { return null; } finally { clearTimeout(timer); }
}

/** Asks up to 3 times (slow mobile networks, a busy weather server) before giving up. */
export async function liveWeather(district: string, lgd?: string | null): Promise<LiveWeather | null> {
  for (const [wait, timeout] of [[0, 10000], [3000, 12000], [8000, 15000]] as const) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    const w = await once(district, timeout, lgd);
    if (w) return w;
    if (Date.now() < busyUntil) return null;                // server busy: do not keep asking
    if (typeof navigator !== "undefined" && navigator.onLine === false) return null;
  }
  return null;
}

/** Next 7 days for the farmer's current district HQ from the shared cache (null if not available). */
export async function sharedWeek(lgd: string): Promise<{ t: number; rh: number; rain_mm: number } | null> {
  try {
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    const end = new Date(Date.parse(today) + 6 * 86400000).toISOString().slice(0, 10);
    if (Date.now() < sharedDownUntil) return null;
    const data = await quickRead<unknown[]>(`weather_daily?select=day,tmax,tmin,rh,rain&geo=eq.${encodeURIComponent(`N:${lgd}`)}&day=gte.${today}&day=lte.${end}`);
    if (!data || data.length < 5) return null;
    const rows = data as { tmax: number | null; tmin: number | null; rh: number | null; rain: number | null }[];
    const ok = rows.filter((r) => r.tmax != null && r.tmin != null);
    if (ok.length < 5) return null;
    const t = ok.reduce((a, r) => a + (r.tmax! + r.tmin!) / 2, 0) / ok.length;
    const rh = rows.filter((r) => r.rh != null).reduce((a, r, _, arr) => a + r.rh! / arr.length, 0);
    const rain_mm = rows.reduce((a, r) => a + (r.rain ?? 0), 0);
    return { t, rh, rain_mm };
  } catch { return null; }
}
