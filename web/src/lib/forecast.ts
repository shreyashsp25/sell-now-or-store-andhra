// Farmer forecast and the sell-or-store decision. A line-by-line port of dashboard/app.py
// (farmer_forecast, net_gain); unit tests check it against reference numbers written by the Python pipeline.
import { predict, type ExportedModel } from "./trees";

export const HORIZONS = [4, 8, 12] as const;
export type Horizon = (typeof HORIZONS)[number];
const MONTHS = (h: number) => h / 4.345;          // weeks -> months of storage
const DAY = 86_400_000;

export interface BacktestRow {
  rule: string; scenario: string;
  "mean gain Rs/q": number; "mean gain % of price": number; "chance of doing worse than selling %": number;
  "worst 5% (Rs/q)": number; "stored in % of events": number; "share of perfect-foresight gain %": number;
}
/** Shared (pooled) model outlook, made daily by pipeline/pooled.py. Ratios to the geography's own last price. */
export interface OutlookGeo { geo: string; level: 0 | 1 | 2 | 3; date: string; price: number;
  fc: Record<string, { lo: number; mid: number; hi: number; ok: boolean; kind?: "ml" | "stat" | "baseline" | "shadow"; method?: string }>;
  thin?: boolean; stale?: boolean }
export interface OutlookScore { level: number; h: number; n: number; weeks: number; mae: number; mae_nochange: number; wape: number;
  wape_nochange: number; bias: number; direction: number | null; coverage80: number; eligible: boolean }
export interface Outlook { version: string; made: string; rule: string; geos: OutlookGeo[]; scores: OutlookScore[] }

export interface CropDoc {
  outlook?: Outlook;
  crop: string; te: string; group: string; perishable: boolean; storage_type: string | null;
  harvest_months: number[]; cut: string; codes: string[]; growth: number;
  adj: Record<string, number>;
  check: Record<string, { n: number; mae: number | null; mae_seasonal: number | null; coverage: number | null }>;
  series_start: string; series: Record<string, (number | null)[]>; season: Record<string, (number | null)[]>;
  calendar: { state: (number | null)[]; district: Record<string, (number | null)[]> };
  backtest: BacktestRow[]; models: Record<string, Record<string, ExportedModel>>;
  data_through: string; live_weeks: number;
  storage?: Record<string, StorageOption> | null;
  tier?: "full" | "caution" | "prices"; icon?: string;
  /** the app's own rule tested on years the model never saw (storable crops) */
  safe_backtest?: { events: number; seasons: number; from: number; to: number; stored_pct: number; lost_pct: number;
                    gain_rs_q: number; gain_pct: number; worst5_rs_q: number; storage: string } | null;
  store_ok?: boolean;         // false: storing lost money on average in those years, so the app advises selling
  active?: string[];          // districts with recent prices, shown in the district list (default: all codes)
  /** 1/2/4-week forecasts (pipeline/short_term.py): only horizons that beat "no change" on unseen weeks */
  short?: ShortDoc;
  /** crop with no recent mandi report: its last reported price per district (archive 2001-2026 + live feed) */
  no_recent?: boolean;
  last_seen?: Record<string, { date: string; price: number; market: string; variety: string }>;
}
export interface ShortCheck { ok: boolean; why?: string; n: number; mae?: number; mae_nochange?: number; direction?: number | null; cover80?: number; wape?: number; gain_vs_nochange?: number }
export interface ShortItem { lo: number; mid: number; hi: number; base?: number; why?: Record<string, number> }
export interface ShortDoc { check: Record<string, ShortCheck>; district: Record<string, { week: string; price: number; h: Record<string, ShortItem> }> }

/** Districts to offer for a crop: those with recent prices. */
/** A storage option of the crop, from research (pipeline/storage_science.py): loss % a month in an average Andhra
 *  season, rent Rs/q/month, interest % a year, how weather changes the loss, and where the numbers come from. */
export interface StorageOption { loss: number; rent: number; rate: number; weather: string; loss_src: string; rent_src: string; growth?: Record<string, number> }

export const activeDistricts = (doc: CropDoc) => (doc.active && doc.active.length ? doc.active : doc.codes);

export interface Band { mid: number; q10: number; q50: number; q90: number }   // log price changes
export interface Forecast { fc: Record<Horizon, Band>; normal: number; gap: number; ref: number }

const utc = (iso: string) => Date.parse(iso + "T00:00:00Z");
export const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);

/** ISO week number (1-53) of a UTC day, like pandas' isocalendar().week. */
export function isoWeek(t: number): number {
  const d = new Date(t);
  const day = (d.getUTCDay() + 6) % 7;                 // Monday = 0
  const thursday = t - day * DAY + 3 * DAY;
  const firstThursday = Date.UTC(new Date(thursday).getUTCFullYear(), 0, 4);
  const fday = (new Date(firstThursday).getUTCDay() + 6) % 7;
  return 1 + Math.round((thursday - (firstThursday - fday * DAY + 3 * DAY)) / (7 * DAY));
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length, m = n >> 1;
  return n % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Weekly series of one district as [time, price] pairs (missing weeks skipped). */
export function districtSeries(doc: CropDoc, district: string): [number, number][] {
  const start = utc(doc.series_start);
  const out: [number, number][] = [];
  (doc.series[district] ?? []).forEach((v, i) => { if (v != null) out.push([start + i * 7 * DAY, v]); });
  return out;
}

/** Forecast of the log price change in 4, 8 and 12 weeks, for a farmer's price on a date. */
export function farmerForecast(doc: CropDoc, district: string, dateIso: string, price: number): Forecast {
  const when = utc(dateIso);
  const s = districtSeries(doc, district);
  if (!s.length) throw new Error(`No prices for ${district}`);
  const past = s.filter(([t]) => t <= when);
  let ref: number, gap: number;
  if (past.length) {                                   // normal level: median of the last 52 reported weeks
    ref = median(past.slice(-52).map(([, v]) => v));
    gap = Math.max((when - past[past.length - 1][0]) / DAY, 0) / 365.25;
  } else {                                             // before the first price: first year, carried back
    ref = median(s.slice(0, 52).map(([, v]) => v));
    gap = (when - s[0][0]) / DAY / 365.25;
  }
  ref *= Math.exp(doc.growth * gap);
  const woy = Math.min(isoWeek(when), 52);
  const seas = doc.season[district]?.[woy - 1];
  const normal = ref * Math.exp(seas == null ? 0 : seas);
  const x = [Math.log(price / ref), Math.sin((2 * Math.PI * woy) / 52), Math.cos((2 * Math.PI * woy) / 52),
             doc.codes.indexOf(district)];
  const fc = {} as Record<Horizon, Band>;
  for (const h of HORIZONS) {
    const m = doc.models[String(h)];
    const [q10, q50, q90] = [predict(m["0.1"], x), predict(m["0.5"], x), predict(m["0.9"], x)].sort((a, b) => a - b);
    const a = doc.adj[String(h)] ?? 0;
    fc[h] = { mid: q50, q10: q10 - a, q50, q90: q90 + a };
  }
  return { fc, normal, gap: Math.max(gap, 0), ref };
}

// ------------------------------------------------------------------ decision (same economics as Notebook 6)
/** loss: fraction lost per month, rent: Rs per quintal per month, rate: interest per year. lossByH: the monthly loss
 *  for each horizon after this season's weather in the district (lib/storage.ts); without it, loss is used. */
export interface Storage { loss: number; rent: number; rate: number; lossByH?: Partial<Record<number, number>> }
export const lossAt = (st: Storage, h: number) => st.lossByH?.[h] ?? st.loss;

/** Net gain per quintal of storing h weeks instead of selling now, for a log price change. */
/** now: what selling today pays, when it is not the mandi price the forecast starts from (a buyer's offer above the
 *  mandi: storing is still valued from the mandi price, selling now at the offer). Default: the same price. */
export function netGain(price: number, logChange: number, h: number, st: Storage, now = price): number {
  const m = MONTHS(h);
  const keep = (1 - lossAt(st, h)) ** m;
  return price * Math.exp(logChange) * keep - st.rent * m - (now * st.rate * h) / 52 - now;
}

/** Price change (log) at which storing h weeks just pays for itself. */
export function breakEven(price: number, h: number, st: Storage, now = price): number {
  const m = MONTHS(h);
  const keep = (1 - lossAt(st, h)) ** m;
  return Math.log((now + st.rent * m + (now * st.rate * h) / 52) / (price * keep));
}

/** Chance that the change beats a threshold, from the 10/50/90% forecast (piecewise-linear quantiles
 *  between the 0.5% and 99.5% levels: the same distribution the dashboard samples from). */
export function chanceAbove(b: Band, threshold: number): number {
  let [q10, q50, q90] = [b.q10, b.q50, b.q90].sort((x, y) => x - y);
  const shift = b.mid - q50;
  q10 += shift; q90 += shift; q50 = b.mid;
  const Q = (u: number) => (u < 0.5 ? q50 - ((0.5 - u) / 0.4) * (q50 - q10) : q50 + ((u - 0.5) / 0.4) * (q90 - q50));
  const lo = 0.005, hi = 0.995;
  if (threshold <= Q(lo)) return 1;
  if (threshold >= Q(hi)) return 0;
  let a = lo, z = hi;                                  // Q is increasing: bisection for Q(u) = threshold
  for (let i = 0; i < 60; i++) { const m = (a + z) / 2; if (Q(m) < threshold) a = m; else z = m; }
  return 1 - (a - lo) / (hi - lo);
}

export interface Option { label: "sell" | Horizon; gainPerQ: number; chance: number | null; mid: number; low: number; high: number }
/** Why the advice is what it is: store, or sell because storing gains nothing / is too risky / the money is needed sooner. */
export type Why = "store" | "noGain" | "risky" | "needMoney" | "pastLoss";
export interface Decision { options: Option[]; best: Option; bestStore: Option; why: Why }

/** Safer rule (tested on unseen years, pipeline/build_models.py backtest_safe): store only when the expected gain is
 *  at least 1% of the crop's value AND it pays in at least 6 of 10 cases. Same average gain as "store whenever the
 *  expected gain is positive", but farmers lose money about a third as often. */
export const MIN_GAIN_SHARE = 0.01;
export const MIN_CHANCE = 0.6;

export function decide(price: number, f: Forecast, st: Storage, maxWeeks = 12, now = price): Decision {
  const options: Option[] = [{ label: "sell", gainPerQ: 0, chance: null, mid: 0, low: 0, high: 0 }];
  for (const h of HORIZONS) {
    const b = f.fc[h];
    options.push({ label: h, gainPerQ: netGain(price, b.mid, h, st, now), chance: chanceAbove(b, breakEven(price, h, st, now)),
                   mid: Math.expm1(b.mid), low: Math.expm1(b.q10), high: Math.expm1(b.q90) });
  }
  const stores = options.slice(1);
  const bestStore = stores.reduce((a, o) => (o.gainPerQ > a.gainPerQ ? o : a));
  const allowed = stores.filter((o) => (o.label as number) <= maxWeeks);
  const pick = allowed.length ? allowed.reduce((a, o) => (o.gainPerQ > a.gainPerQ ? o : a)) : null;
  let why: Why;
  if (!pick) why = bestStore.gainPerQ >= MIN_GAIN_SHARE * now && (bestStore.chance ?? 0) >= MIN_CHANCE ? "needMoney" : "noGain";
  else if (pick.gainPerQ < MIN_GAIN_SHARE * now) why = bestStore !== pick && bestStore.gainPerQ >= MIN_GAIN_SHARE * now && (bestStore.chance ?? 0) >= MIN_CHANCE ? "needMoney" : "noGain";
  else if ((pick.chance ?? 0) < MIN_CHANCE) why = "risky";
  else why = "store";
  const best = why === "store" ? pick! : options[0];
  return { options, best, bestStore, why };
}

/** Receipt numbers for storing h weeks. */
export function receipt(price: number, qty: number, b: Band, h: number, st: Storage, now = price) {
  const m = MONTHS(h);
  const rate = price * Math.exp(b.mid);
  const left = qty * (1 - lossAt(st, h)) ** m;
  const costs = st.rent * m * qty + ((now * st.rate * h) / 52) * qty;
  const net = rate * left - costs;
  return { rate, left, costs, net, sellNow: now * qty, diff: net - now * qty };
}

/** Required future selling price (Rs per quintal) for storing to pay off, in money terms:
 *  (net proceeds if sold now + every cost of storing and selling later) / quantity still saleable later.
 *  sellCostNowQ / sellCostLaterQ: selling expenses per quintal brought to market (transport, handling, fees), counted
 *  once on each path. Same result as breakEven() when both selling costs are 0. */
export function breakEvenPrice(price: number, qtyQ: number, h: number, st: Storage, sellCostNowQ = 0, sellCostLaterQ = 0): number {
  const m = MONTHS(h);
  const left = qtyQ * (1 - lossAt(st, h)) ** m;
  const nowNet = (price - sellCostNowQ) * qtyQ;
  const future = st.rent * m * qtyQ + ((price * st.rate * h) / 52) * qtyQ + sellCostLaterQ * qtyQ;
  return left > 0 ? (nowNet + future) / left : Infinity;
}
