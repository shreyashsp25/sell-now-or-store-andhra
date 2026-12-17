// What happened to the price: movement over a day / week / month, the observations behind it ("why"), the best
// mandi after transport, and price alerts. Everything is computed from real mandi reports; nothing is predicted here.
import { median } from "./forecast";
import type { LivePrice } from "./live";

/** Daily median price (Rs/quintal) of the given reports, oldest first. */
export function dailySeries(rows: LivePrice[]): [string, number][] {
  const by = new Map<string, number[]>();
  rows.forEach((r) => (by.get(r.date) ?? by.set(r.date, []).get(r.date)!).push(r.modal));
  return [...by.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([d, v]) => [d, median(v)]);
}
const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86400000;
/** The value on the last report day at least `back` days before `day` (no older than back + 10 days). */
function before(series: [string, number][], day: string, back: number): [string, number] | null {
  const ok = series.filter((p) => { const g = daysBetween(p[0], day); return g >= back && g <= back + 10; });
  return ok.length ? ok[ok.length - 1] : null;
}
export interface Move { now: number; date: string; prev: { value: number; date: string; abs: number; pct: number } | null; week: Move["prev"]; month: Move["prev"]; days: number }
export function priceMove(rows: LivePrice[]): Move | null {
  const s = dailySeries(rows);
  if (!s.length) return null;
  const [date, now] = s[s.length - 1];
  const mk = (p: [string, number] | null) => (p ? { value: p[1], date: p[0], abs: now - p[1], pct: ((now - p[1]) / p[1]) * 100 } : null);
  return { now, date, prev: mk(s.length > 1 ? s[s.length - 2] : null), week: mk(before(s, date, 7)), month: mk(before(s, date, 28)), days: s.length };
}

export interface Why { dir: "up" | "down" | "info"; key: string; v?: Record<string, string | number> }
/** Observed facts that go with this week's price change. They are observations, not proven causes. */
export function whyChanged(here: LivePrice[], all: LivePrice[], opts: { seasonalPct?: number | null; mspRsQ?: number | null; rainAlert?: boolean }): Why[] {
  const out: Why[] = [];
  const m = priceMove(here);
  if (!m || !m.week) return [{ dir: "info", key: "whyNoData" }];
  const pct = m.week.pct;
  out.push({ dir: pct > 1 ? "up" : pct < -1 ? "down" : "info", key: Math.abs(pct) <= 1 ? "whySteady" : pct > 0 ? "whyRose" : "whyFell", v: { pct: Math.abs(pct).toFixed(1) } });
  // 1. the same move elsewhere in Andhra (whole-state supply/demand) or only here (local)
  const others = all.filter((r) => !here.includes(r));
  const o = priceMove(others);
  if (o?.week && Math.abs(pct) > 1) {
    const same = Math.sign(o.week.pct) === Math.sign(pct) && Math.abs(o.week.pct) > 1;
    out.push({ dir: o.week.pct > 0 ? "up" : "down", key: same ? "whyStateToo" : "whyOnlyHere", v: { pct: Math.abs(o.week.pct).toFixed(1) } });
  }
  // 2. fewer or more mandis reporting (a sign of arrivals; the feed has no arrival quantities)
  const wk = (rows: LivePrice[], from: number, to: number) => new Set(rows.filter((r) => { const g = daysBetween(r.date, m.date); return g >= from && g < to; }).map((r) => r.market + r.date)).size;
  const nNow = wk(all, 0, 7), nBefore = wk(all, 7, 14);
  if (nBefore >= 4 && Math.abs(nNow - nBefore) / nBefore >= 0.3) out.push({ dir: nNow > nBefore ? "down" : "up", key: nNow > nBefore ? "whyMoreReports" : "whyFewerReports", v: { now: nNow, before: nBefore } });
  // 3. a change in which varieties/grades were reported makes the average jump without any real price change
  const mix = (from: number, to: number) => new Set(here.filter((r) => { const g = daysBetween(r.date, m.date); return g >= from && g < to; }).map((r) => r.variety + "|" + r.grade));
  const a = mix(0, 7), b = mix(7, 14);
  if (a.size && b.size && [...a].filter((x) => !b.has(x)).length / a.size > 0.5) out.push({ dir: "info", key: "whyMixChanged" });
  // 4. the usual season, MSP floor, weather
  if (opts.seasonalPct != null && Math.abs(opts.seasonalPct) >= 1) out.push({ dir: opts.seasonalPct > 0 ? "up" : "down", key: opts.seasonalPct > 0 ? "whySeasonUp" : "whySeasonDown", v: { pct: Math.abs(opts.seasonalPct).toFixed(1) } });
  if (opts.mspRsQ && m.now < opts.mspRsQ) out.push({ dir: "info", key: "whyBelowMsp", v: { msp: Math.round(opts.mspRsQ) } });
  if (opts.rainAlert) out.push({ dir: "info", key: "whyRain" });
  return out;
}

// ------------------------------------------------------------------ best mandi after transport
export const DISTRICT_XY: Record<string, [number, number]> = {
  Srikakulam: [18.299, 83.898], Vijayanagaram: [18.117, 83.411], Visakhapatnam: [17.68, 83.202], "East Godavari": [16.96, 82.238],
  "West Godavari": [16.713, 81.104], Krishna: [16.507, 80.647], Guntur: [16.3, 80.457], Prakasam: [15.504, 80.045], Nellore: [14.45, 79.987],
  Kurnool: [15.829, 78.036], Anantapur: [14.678, 77.608], Cuddapah: [14.48, 78.823], Chittor: [13.211, 79.096],
};
export const ROAD_FACTOR = 1.3;     // road km ≈ 1.3 x straight-line km (a common rule of thumb; shown to the farmer)
export function roadKm(a: string, b: string): number | null {
  const p = DISTRICT_XY[a], q = DISTRICT_XY[b];
  if (!p || !q) return null;
  const r = Math.PI / 180, dLat = (q[0] - p[0]) * r, dLon = (q[1] - p[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(p[0] * r) * Math.cos(q[0] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h)) * ROAD_FACTOR;
}
export interface MandiOption { market: string; oldDistrict: string; date: string; priceQ: number; km: number; travelQ: number; netQ: number; gainTotal: number }
/** Mandis ranked by price minus the trip cost: vehicle hire per km (one way, as the farmer types it) shared over the
 *  load in quintals. Same district = 0 km (distance inside a district is not known). */
export function bestMandis(rows: LivePrice[], home: string, rsPerKm: number, qty: number, freshDays = 7): MandiOption[] {
  if (!(qty > 0) || !(rsPerKm >= 0)) return [];
  const rsPerQPerKm = rsPerKm / qty;
  if (!rows.length) return [];
  const last = rows.reduce((a, r) => (r.date > a ? r.date : a), rows[0].date);
  const latest = new Map<string, LivePrice>();
  rows.filter((r) => r.oldDistrict && daysBetween(r.date, last) <= freshDays)
    .forEach((r) => { const o = latest.get(r.market); if (!o || r.date > o.date) latest.set(r.market, r); });
  const opts = [...latest.values()].map((r) => {
    const km = r.oldDistrict === home ? 0 : roadKm(home, r.oldDistrict!) ?? Infinity;
    const travelQ = km * rsPerQPerKm;
    return { market: r.market, oldDistrict: r.oldDistrict!, date: r.date, priceQ: r.modal, km, travelQ, netQ: r.modal - travelQ, gainTotal: 0 };
  }).filter((o) => Number.isFinite(o.km)).sort((a, b) => b.netQ - a.netQ);
  const local = opts.filter((o) => o.km === 0).sort((a, b) => b.netQ - a.netQ)[0];
  for (const o of opts) o.gainTotal = local ? (o.netQ - local.netQ) * qty : 0;
  return opts;
}

// ------------------------------------------------------------------ price alerts (checked when the app opens)
export interface Alert { id?: number; crop: string; variety: string | null; district: string | null; direction: "above" | "below" | "jump"; target_rs_q: number; unit: string; unit_kg: number | null; last_hit_at?: string | null }
/** Latest report day's median price, and the % change from the report days 6-10 days before it. */
export function latestAndJump(rows: { day: string; p: number }[]): { now: number; pct: number | null } | null {
  if (!rows.length) return null;
  const day = rows.reduce((x, r) => (r.day > x ? r.day : x), rows[0].day);
  const now = median(rows.filter((r) => r.day === day).map((r) => r.p));
  const before = rows.filter((r) => { const g = daysBetween(r.day, day); return g >= 6 && g <= 10; }).map((r) => r.p);
  return { now, pct: before.length ? ((now - median(before)) / median(before)) * 100 : null };
}
/** above/below: target is Rs per quintal; jump: target is the % move (either way) in about a week. */
export const alertHit = (a: Alert, priceQ: number | null | undefined, pct: number | null = null) =>
  a.direction === "jump" ? pct != null && Math.abs(pct) >= a.target_rs_q
    : priceQ != null && (a.direction === "above" ? priceQ >= a.target_rs_q : priceQ <= a.target_rs_q);
