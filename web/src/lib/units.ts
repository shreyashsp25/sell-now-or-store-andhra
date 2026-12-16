// Trading units and price conversion.
// Rules (from the farmer's side of the mandi):
// - A price is converted only between units of the same kind: weight <-> weight, count <-> count.
// - Bags, crates, boxes, bunches have NO fixed weight: they convert only with a net weight the farmer typed or a
//   verified one (`verified` source). Pieces never become kilograms, litres never become kilograms.
// - The original quote (Agmarknet: Rs per quintal) is kept; every other figure is marked as calculated.
// - Money is rounded only for display (fmt); calculations keep full precision.

export type UnitKind = "weight" | "count";
export interface Unit {
  id: string;                     // "kg", "quintal", "tonne", "bag", "crate", "box", "piece", "dozen", "hundred", "thousand"
  kind: UnitKind;
  per: number;                    // kilograms (weight) or pieces (count) in ONE unit
  netKg?: number;                 // for bags / crates / boxes: the net weight it was built with
}

export const UNIT_NAMES: Record<string, [string, string]> = {
  g: ["gram", "గ్రాము"], kg: ["kg", "కిలో"], quintal: ["quintal", "క్వింటాల్"], tonne: ["tonne", "టన్ను"],
  bag: ["bag", "బస్తా"], crate: ["crate", "క్రేటు"], box: ["box", "పెట్టె"],
  piece: ["piece", "ఒక్కటి"], dozen: ["dozen", "డజను"], hundred: ["hundred", "వంద"], thousand: ["thousand", "వెయ్యి"],
};

const FIXED: Record<string, Unit> = {
  g: { id: "g", kind: "weight", per: 0.001 }, kg: { id: "kg", kind: "weight", per: 1 },
  quintal: { id: "quintal", kind: "weight", per: 100 }, tonne: { id: "tonne", kind: "weight", per: 1000 },
  piece: { id: "piece", kind: "count", per: 1 }, dozen: { id: "dozen", kind: "count", per: 12 },
  hundred: { id: "hundred", kind: "count", per: 100 }, thousand: { id: "thousand", kind: "count", per: 1000 },
};

/** A positive, finite number, or an error (a zero, negative or missing factor must never be used). */
export function checkFactor(x: number, what = "conversion factor"): number {
  if (typeof x !== "number" || !Number.isFinite(x) || x <= 0) throw new RangeError(`invalid ${what}: ${x}`);
  return x;
}

/** A unit by id; packages need their net weight in kg (null when it is not known: then nothing converts). */
export function unit(id: string, netKg?: number | null): Unit | null {
  if (FIXED[id]) return FIXED[id];
  if (id === "bag" || id === "crate" || id === "box") {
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

/** Rupees for display: whole rupees above Rs 100, paise below. */
export function rupees(v: number): number { return Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 100) / 100; }

// ---------------------------------------------------------------------------- what each crop is priced in
// Agmarknet reports Rs per quintal for these crops in Andhra mandis. Coconut-type crops are sometimes reported per
// nut or per 1000 nuts under the same label, so their unit is not certain: they are shown as reported and never
// converted. `bagHint`: a bag size with a published source, offered as a starting value the farmer can change.
export interface CropUnits { report: "quintal" | "unverified"; bagHint?: { kg: number; note: string }; offer: string[] }
const WEIGHT = ["kg", "quintal", "tonne", "bag"];
const FRESH = ["kg", "quintal", "crate", "box"];
const UNVERIFIED = new Set(["Coconut", "Tender Coconut", "Copra"]);
const FRESH_CROPS = new Set(["Tomato", "Mango", "Banana", "Papaya", "Brinjal", "Cabbage", "Cauliflower", "Green Chilli", "Ridge Gourd",
  "Cluster Beans", "Lemon", "Lime", "Sweet Lime", "Beans", "Jack Fruit", "Raw Banana", "Bhindi(Ladies Finger)", "Carrot", "Bitter Gourd", "Bottle Gourd"]);
export function cropUnits(crop: string): CropUnits {
  if (UNVERIFIED.has(crop)) return { report: "unverified", offer: [] };
  if (crop === "Paddy") return { report: "quintal", offer: WEIGHT, bagHint: { kg: 80, note: "paddyBag80" } };
  if (FRESH_CROPS.has(crop)) return { report: "quintal", offer: FRESH };
  return { report: "quintal", offer: WEIGHT };
}
