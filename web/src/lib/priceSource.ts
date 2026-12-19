// Which market information is most useful for this farmer, and how it may be combined (Prompt 2, 3.5E).
// Categories are never mixed: a buyer's offer, a completed sale, an official mandi quote, MSP, a historical price and a
// model estimate are different things and each gets its own line. Within ONE category, comparable evidence may be
// combined into a robust range (median, outliers removed), and only when it comes from enough independent sources.
// Government prices get no automatic priority: recent verified transactions may rank first when the evidence allows.

export type Category = "completed_sale" | "buyer_offer" | "official_quote" | "msp" | "historical" | "model_estimate";

export interface Evidence {
  category: Category;
  perQuintal: number;          // already converted from the source's own unit (never guessed)
  date: string;                // observation date (YYYY-MM-DD)
  source: string;              // e.g. "Agmarknet: Tenali", "farmer reports", "buyer offer"
  sourceId: string;            // who / which feed: used to count independent sources
  verified: boolean;           // admin-verified (private) or an official feed
  variety?: string | null;     // variety key, when known
  grade?: string | null;
  sameDistrict?: boolean;      // in the farmer's district
  sameMarket?: boolean;        // the farmer's chosen mandi
  validUntil?: string | null;  // offers only
  terms?: string | null;       // delivery / payment terms (offers)
}

export interface Ranked extends Evidence { score: number; ageDays: number }
export interface CategorySummary { category: Category; low: number; mid: number; high: number; n: number; sources: number; newest: string; items: Ranked[] }

const HALF_LIFE: Record<Category, number> = { completed_sale: 7, buyer_offer: 3, official_quote: 3, msp: 365, historical: 3650, model_estimate: 7 };
const BASE: Record<Category, number> = { completed_sale: 1.0, buyer_offer: 0.9, official_quote: 0.85, msp: 0.5, historical: 0.2, model_estimate: 0.4 };

const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/** Usefulness of one piece of evidence for this farmer today (0..1): kind, verification, freshness, place, identity. */
export function score(e: Evidence, today: string, want?: { variety?: string | null; grade?: string | null }): Ranked {
  const age = Math.max(0, days(e.date, today));
  let s = BASE[e.category] * Math.pow(0.5, age / HALF_LIFE[e.category]);
  if (!e.verified) s *= 0.3;                                         // unverified private evidence never ranks high
  if (e.sameMarket) s *= 1.15; else if (e.sameDistrict) s *= 1.05; else s *= 0.85;
  if (want?.variety) s *= e.variety === want.variety ? 1.1 : e.variety ? 0.6 : 0.9;
  if (want?.grade && e.grade && e.grade !== want.grade) s *= 0.8;
  if (e.category === "buyer_offer" && e.validUntil && e.validUntil < today) s = 0;   // expired offers are gone
  return { ...e, score: Math.min(1, s), ageDays: age };
}

/** Median and MAD-based outlier removal: values more than 3.5 robust deviations from the median are dropped. */
export function robust(values: number[]): { kept: number[]; median: number } {
  const v = [...values].sort((a, b) => a - b);
  const med = (x: number[]) => (x.length % 2 ? x[(x.length - 1) / 2] : (x[x.length / 2 - 1] + x[x.length / 2]) / 2);
  if (!v.length) return { kept: [], median: NaN };
  const m = med(v);
  const mad = med(v.map((x) => Math.abs(x - m)).sort((a, b) => a - b)) * 1.4826;
  const kept = mad > 0 ? v.filter((x) => Math.abs(x - m) / mad <= 3.5) : v;
  return { kept, median: med(kept) };
}

/** One summary per category (never across categories). A range is given only from >= minSources independent sources,
 *  so one person posting many rows cannot set the price (coordinated or repeated submissions count once per source). */
export function summarise(items: Evidence[], today: string, want?: { variety?: string | null; grade?: string | null }, minSources = 3): CategorySummary[] {
  const ranked = items.map((e) => score(e, today, want)).filter((r) => r.score > 0.02);
  const out: CategorySummary[] = [];
  for (const cat of Object.keys(BASE) as Category[]) {
    const rs = ranked.filter((r) => r.category === cat);
    if (!rs.length) continue;
    // one value per independent source: its newest observation
    const bySrc = new Map<string, Ranked>();
    for (const r of rs) { const cur = bySrc.get(r.sourceId); if (!cur || r.date > cur.date) bySrc.set(r.sourceId, r); }
    const per = [...bySrc.values()];
    const official = cat === "official_quote" || cat === "msp" || cat === "historical" || cat === "model_estimate";
    if (!official && per.length < minSources) continue;      // private categories need corroboration
    const { kept, median } = robust(per.map((r) => r.perQuintal));
    if (!kept.length) continue;
    out.push({ category: cat, low: kept[0], mid: median, high: kept[kept.length - 1], n: rs.length, sources: per.length,
               newest: per.map((r) => r.date).sort().slice(-1)[0], items: rs.sort((a, b) => b.score - a.score) });
  }
  return out.sort((a, b) => b.items[0].score - a.items[0].score);
}
