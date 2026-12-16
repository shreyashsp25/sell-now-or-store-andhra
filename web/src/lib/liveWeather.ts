// Weather right now for the farmer's district, asked from Open-Meteo (free, no key, CC BY 4.0) when the screen opens.
// Only for showing; the storage-loss numbers keep using the daily forecast in index.json so the advice stays steady.
const COORDS: Record<string, [number, number]> = {
  Srikakulam: [18.299, 83.898], Vijayanagaram: [18.117, 83.411], Visakhapatnam: [17.68, 83.202],
  "East Godavari": [16.96, 82.238], "West Godavari": [16.713, 81.104], Krishna: [16.507, 80.647],
  Guntur: [16.3, 80.457], Prakasam: [15.504, 80.045], Nellore: [14.45, 79.987], Kurnool: [15.829, 78.036],
  Anantapur: [14.678, 77.608], Cuddapah: [14.48, 78.823], Chittor: [13.211, 79.096],
};
export interface LiveWeather { time: string; t: number; rh: number; rain: number; code: number; todayRain: number; todayMax: number; rainChance: number }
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
export function lastWeather(district: string): LiveWeather | null {
  const hit = cache.get(district);
  return hit && Date.now() - hit.at < KEEP ? hit.w : null;
}

async function once(district: string, timeoutMs: number): Promise<LiveWeather | null> {
  const c = COORDS[district];
  if (!c) return null;
  const hit = cache.get(district);
  if (hit && Date.now() - hit.at < FRESH) return hit.w;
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
      todayRain: d?.precipitation_sum?.[0] ?? 0, todayMax: d?.temperature_2m_max?.[0] ?? cur.temperature_2m, rainChance: d?.precipitation_probability_max?.[0] ?? 0 };
    remember(district, w);
    return w;
  } catch { return null; } finally { clearTimeout(timer); }
}

/** Asks up to 3 times (slow mobile networks, a busy weather server) before giving up. */
export async function liveWeather(district: string): Promise<LiveWeather | null> {
  for (const [wait, timeout] of [[0, 10000], [3000, 12000], [8000, 15000]] as const) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    const w = await once(district, timeout);
    if (w) return w;
    if (Date.now() < busyUntil) return null;                // server busy: do not keep asking
    if (typeof navigator !== "undefined" && navigator.onLine === false) return null;
  }
  return null;
}
