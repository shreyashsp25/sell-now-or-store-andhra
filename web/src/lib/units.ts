// Trading units and price conversion.
// Rules (from the farmer's side of the mandi):
// - A price is converted only between units of the same kind: weight <-> weight, count <-> count.
// - Bags, crates, boxes, bunches have NO fixed weight: they convert only with a net weight the farmer typed or a
//   verified one (`verified` source). Pieces never become kilograms, litres never become kilograms.
// - The original quote (Agmarknet: Rs per quintal) is kept; every other figure is marked as calculated.
// - Money is rounded only for display (fmt); calculations keep full precision.

// weight: kg-based · count: pieces · volume: litres (never turned into kg) · own:<id>: bunch / bundle / lot, whose size
// is not a fixed number of pieces or kg: they compare only with the same unit.
export type UnitKind = "weight" | "count" | "volume" | `own:${string}`;
export interface Unit {
  id: string;                     // see UNIT_NAMES
  kind: UnitKind;
  per: number;                    // kilograms (weight) or pieces (count) in ONE unit
  netKg?: number;                 // for bags / crates / boxes: the net weight it was built with
}

export const UNIT_NAMES: Record<string, [string, string]> = {
  g: ["gram", "గ్రాము"], kg: ["kg", "కిలో"], quintal: ["quintal", "క్వింటాల్"], tonne: ["tonne", "టన్ను"],
  bag: ["bag", "బస్తా"], crate: ["crate", "క్రేటు"], box: ["box", "పెట్టె"],
  piece: ["piece", "ఒక్కటి"], dozen: ["dozen", "డజను"], hundred: ["hundred", "వంద"], thousand: ["thousand", "వెయ్యి"],
  sack: ["sack", "సంచి"], gunny: ["gunny bag", "గోనె సంచి"], carton: ["carton", "అట్టపెట్టె"], basket: ["basket", "బుట్ట"],
  bale: ["bale", "బేలు"], custom: ["package", "ప్యాకెట్"], bunch: ["bunch", "గెల"], bundle: ["bundle", "కట్ట"], lot: ["lot", "లాట్"],
  litre: ["litre", "లీటరు"], ml: ["ml", "మి.లీ."], kilolitre: ["kilolitre", "కిలోలీటరు"],
};

/** Packages: they have no fixed weight, so they convert only with a net weight (typed by the farmer or a sourced rule). */
export const PACKAGES = ["bag", "sack", "gunny", "crate", "box", "carton", "basket", "bale", "custom"] as const;
export const isPackage = (id: string) => (PACKAGES as readonly string[]).includes(id);
/** Package weights offered as quick choices (kg). Any other positive weight can be typed. */
export const PACK_SIZES = [20, 25, 30, 40, 45, 50, 60, 65, 70, 75, 80, 90, 100] as const;

const FIXED: Record<string, Unit> = {
  g: { id: "g", kind: "weight", per: 0.001 }, kg: { id: "kg", kind: "weight", per: 1 },
  quintal: { id: "quintal", kind: "weight", per: 100 }, tonne: { id: "tonne", kind: "weight", per: 1000 },
  piece: { id: "piece", kind: "count", per: 1 }, dozen: { id: "dozen", kind: "count", per: 12 },
  hundred: { id: "hundred", kind: "count", per: 100 }, thousand: { id: "thousand", kind: "count", per: 1000 },
  litre: { id: "litre", kind: "volume", per: 1 }, ml: { id: "ml", kind: "volume", per: 0.001 },
  bunch: { id: "bunch", kind: "own:bunch", per: 1 }, bundle: { id: "bundle", kind: "own:bundle", per: 1 }, lot: { id: "lot", kind: "own:lot", per: 1 },
};

/** A positive, finite number, or an error (a zero, negative or missing factor must never be used). */
export function checkFactor(x: number, what = "conversion factor"): number {
  if (typeof x !== "number" || !Number.isFinite(x) || x <= 0) throw new RangeError(`invalid ${what}: ${x}`);
  return x;
}

/** A unit by id; packages need their net weight in kg (null when it is not known: then nothing converts). */
export function unit(id: string, netKg?: number | null): Unit | null {
  if (FIXED[id]) return FIXED[id];
  if (isPackage(id)) {
    if (netKg == null || !(netKg > 0) || !Number.isFinite(netKg)) return null;     // unknown weight: no conversion
    return { id, kind: "weight", per: netKg, netKg };
  }
  return null;
}

/** Price per `to` unit from a price per `from` unit; null when the units cannot be compared. */
export function convertPrice(price: number, from: Unit | null, to: Unit | null): number | null {
  if (!from || !to || from.kind !== to.kind || !Number.isFinite(price)) return null;
  checkFactor(from.per, "unit size"); checkFactor(to.per, "unit size");
  return (price / from.per) * to.per;
}

/** Quantity in base units (kg or pieces). */
export const toBase = (qty: number, u: Unit) => qty * checkFactor(u.per, "unit size");

/** % difference of two quotes after bringing both to the same unit (null when not comparable). */
export function pctDiff(a: number, ua: Unit | null, b: number, ub: Unit | null): number | null {
  const bInA = convertPrice(b, ub, ua);
  return bInA == null ? null : ((a - bInA) / bInA) * 100;
}

/** Net weight of one package: gross minus tare (the empty bag); tare must be below gross. */
export function netWeight(grossKg: number, tareKg: number): number {
  checkFactor(grossKg, "gross weight");
  if (!Number.isFinite(tareKg) || tareKg < 0 || tareKg >= grossKg) throw new RangeError(`invalid tare weight: ${tareKg}`);
  return grossKg - tareKg;
}

export interface Lot { count: number; netKg: number }
/** Total net kg of mixed lots (e.g. 20 bags x 80 kg + 5 bags x 75 kg) plus loose kg. */
export function totalKg(lots: Lot[], looseKg = 0): number {
  let t = 0;
  for (const l of lots) {
    if (!Number.isFinite(l.count) || l.count < 0 || !Number.isInteger(l.count)) throw new RangeError(`invalid number of packages: ${l.count}`);
    if (l.count === 0) continue;
    t += l.count * checkFactor(l.netKg, "net weight per package");
  }
  if (!Number.isFinite(looseKg) || looseKg < 0) throw new RangeError(`invalid loose weight: ${looseKg}`);
  return t + looseKg;
}

export interface Costs {
  transport?: number; labour?: number; loading?: number; unloading?: number; packaging?: number; storage?: number; other?: number;
  commissionPct?: number; mandiFeePct?: number;
  qualityCutKg?: number;            // weight the buyer deducts (moisture, dirt): taken off the weight, never also as money
}
export interface Earnings {
  netKg: number; saleKg: number; perKg: number; gross: number;
  commission: number; mandiFee: number; fixed: number; items: [string, number][]; totalCosts: number; net: number;
}
/** Money from a sale: gross = price x saleable weight; net proceeds = gross minus every cost (each counted once). */
export function earnings(pricePerKg: number, netKg: number, c: Costs = {}): Earnings {
  checkFactor(pricePerKg, "price");
  const cut = c.qualityCutKg ?? 0;
  if (!Number.isFinite(cut) || cut < 0 || cut > netKg) throw new RangeError(`invalid quality deduction: ${cut}`);
  for (const [k, v] of Object.entries(c)) if (v != null && (!Number.isFinite(v) || v < 0)) throw new RangeError(`invalid ${k}: ${v}`);
  if ((c.commissionPct ?? 0) > 100 || (c.mandiFeePct ?? 0) > 100) throw new RangeError("percentage above 100");
  const saleKg = netKg - cut;
  const gross = pricePerKg * saleKg;
  const commission = (gross * (c.commissionPct ?? 0)) / 100;
  const mandiFee = (gross * (c.mandiFeePct ?? 0)) / 100;
  const items: [string, number][] = (["transport", "labour", "loading", "unloading", "packaging", "storage", "other"] as const)
    .map((k) => [k, c[k] ?? 0] as [string, number]).filter(([, v]) => v > 0);
  const fixed = items.reduce((a, [, v]) => a + v, 0);
  const totalCosts = commission + mandiFee + fixed;
  return { netKg, saleKg, perKg: pricePerKg, gross, commission, mandiFee, fixed, items, totalCosts, net: gross - totalCosts };
}

/** One package's net weight: gross minus the empty package (tare) minus any per-package deduction the buyer takes
 *  (e.g. "1 kg per bag for moisture"). Unknown gross weight -> error, never a guess. */
export function packageNet(grossKg: number, tareKg = 0, deductKg = 0): number {
  const n = netWeight(grossKg, tareKg);
  if (!Number.isFinite(deductKg) || deductKg < 0 || deductKg >= n) throw new RangeError(`invalid deduction: ${deductKg}`);
  return n - deductKg;
}

/** Original quote and its per-kg form side by side: the original is never overwritten. perKg is null for non-weight units. */
export interface NormalisedPrice { original: number; unit: string; netKg?: number; perKg: number | null }
export function normalise(price: number, from: Unit | null): NormalisedPrice | null {
  if (!from || !Number.isFinite(price)) return null;
  return { original: price, unit: from.id, netKg: from.netKg, perKg: from.kind === "weight" ? convertPrice(price, from, FIXED.kg) : null };
}

/** The working shown under "How is this worked out?": each line is a step anyone can check on paper. */
export type Step = { k: "reported" | "perKg" | "times"; price: number; unit: string; kg?: number };
export function steps(price: number, from: Unit | null, to: Unit | null): Step[] {
  if (!from || !to || convertPrice(price, from, to) == null) return [];
  const out: Step[] = [{ k: "reported", price, unit: from.id, kg: from.netKg }];
  if (from.kind !== "weight") return [...out, { k: "times", price: convertPrice(price, from, to)!, unit: to.id, kg: to.netKg }];
  const perKg = price / from.per;
  if (from.id !== "kg") out.push({ k: "perKg", price: perKg, unit: "kg", kg: from.per });
  if (to.id !== "kg") out.push({ k: "times", price: perKg * to.per, unit: to.id, kg: to.per });
  return out;
}

/** A quote 10x / 100x / 1000x away from its series' recent median is almost always a unit change, not a market move.
 *  Same rule as public.unit_shift_guess in supabase/units_schema.sql (|log10(ratio) - k| <= 0.15). */
export function unitShiftGuess(ratio: number): "x1000" | "x100" | "x10" | "/10" | "/100" | "/1000" | "outlier" | null {
  if (!Number.isFinite(ratio) || ratio <= 0) return null;
  const l = Math.log10(ratio);
  const hits: [number, "x1000" | "x100" | "x10" | "/10" | "/100" | "/1000"][] = [[3, "x1000"], [2, "x100"], [1, "x10"], [-1, "/10"], [-2, "/100"], [-3, "/1000"]];
  for (const [k, g] of hits) if (Math.abs(l - k) <= 0.15 + 1e-9) return g;   // 1e-9: float rounding at the edge (SQL numeric is exact)
  return ratio >= 5 || ratio <= 0.2 ? "outlier" : null;
}

/** Trading-unit rule (table public.unit_rules). The most specific rule valid on the day wins:
 *  market > district > state, then a variety rule over a crop rule, then the newest. Same order as public.unit_rule_for. */
export interface UnitRule { commodity: string; unit: string; net_kg: number | null; pieces?: number | null; district?: string | null;
  market?: string | null; variety_key?: string | null; valid_from: string; valid_to?: string | null; verified: boolean; source: string }
export function pickRule(rules: UnitRule[], q: { commodity: string; unit: string; district?: string; market?: string; variety?: string; day: string }): UnitRule | null {
  const mk = (q.market ?? "").replace(/\s+APMC$/, "");
  const ok = rules.filter((r) => r.verified && r.commodity === q.commodity && r.unit === q.unit && r.source?.length >= 3
    && r.valid_from <= q.day && (!r.valid_to || r.valid_to >= q.day)
    && (!r.market || r.market === mk) && (!r.district || r.district === q.district) && (!r.variety_key || r.variety_key === q.variety));
  const score = (r: UnitRule) => (r.market ? 4 : 0) + (r.district ? 2 : 0) + (r.variety_key ? 1 : 0);
  ok.sort((a, b) => score(b) - score(a) || (b.valid_from > a.valid_from ? 1 : b.valid_from < a.valid_from ? -1 : 0));
  return ok[0] ?? null;
}

/** Rupees for display: whole rupees above Rs 100, paise below. */
export function rupees(v: number): number { return Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 100) / 100; }

// ---------------------------------------------------------------------------- what each crop is priced in
// Agmarknet reports Rs per quintal for these crops in Andhra mandis. Coconut-type crops are sometimes reported per
// nut or per 1000 nuts under the same label, so their unit is not certain: they are shown as reported and never
// converted. `bagHint`: a bag size with a published source, offered as a starting value the farmer can change.
export interface CropUnits { report: "quintal" | "unverified"; bagHint?: { kg: number; note: string }; offer: string[] }
const WEIGHT = ["kg", "quintal", "tonne", "bag", "sack"];
const FRESH = ["kg", "quintal", "crate", "box", "basket"];
const UNVERIFIED = new Set(["Coconut", "Tender Coconut", "Copra"]);
const FRESH_CROPS = new Set(["Tomato", "Mango", "Banana", "Papaya", "Brinjal", "Cabbage", "Cauliflower", "Green Chilli", "Ridge Gourd",
  "Cluster Beans", "Lemon", "Lime", "Sweet Lime", "Beans", "Jack Fruit", "Raw Banana", "Bhindi(Ladies Finger)", "Carrot", "Bitter Gourd", "Bottle Gourd"]);
export function cropUnits(crop: string): CropUnits {
  if (UNVERIFIED.has(crop)) return { report: "unverified", offer: [] };
  if (crop === "Paddy") return { report: "quintal", offer: WEIGHT, bagHint: { kg: 80, note: "paddyBag80" } };
  if (FRESH_CROPS.has(crop)) return { report: "quintal", offer: FRESH };
  return { report: "quintal", offer: WEIGHT };
}
