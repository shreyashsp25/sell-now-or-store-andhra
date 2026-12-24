// The farmer's quantity: one central place for "how much crop" (Part 3.5C.1).
//
// The price display unit (UnitPicker, sel.units) and the quantity unit (this file, sel.qtyBy) are independent:
// changing how the price is shown never changes the physical quantity, and changing the quantity unit converts the
// amount so the physical quantity stays the same.
//
// Canonical forms (never mixed): weight in whole GRAMS, count in PIECES, volume in MILLILITRES.
// Packages (bags, crates, ...) and count units only become weight with a net weight per unit that the farmer chose or
// a sourced rule gave; without it the quantity is "unknown" and no money figure is produced.
// Money is worked out once, exactly (integer paise x grams with BigInt), and rounded once to whole paise.
import { PACKAGES, PACK_SIZES, UNIT_NAMES, cropUnits, isPackage } from "./units";

export const WEIGHTS = ["g", "kg", "quintal", "tonne"] as const;
export const COUNTS = ["piece", "dozen", "hundred", "thousand"] as const;
export const VOLUMES = ["ml", "litre", "kilolitre"] as const;
const GRAMS: Record<string, number> = { g: 1, kg: 1000, quintal: 100000, tonne: 1000000 };
const PIECES: Record<string, number> = { piece: 1, dozen: 12, hundred: 100, thousand: 1000 };
const MILLILITRES: Record<string, number> = { ml: 1, litre: 1000, kilolitre: 1000000 };
export { PACK_SIZES };

/** A farmer's quantity as entered. `kg`: net weight of ONE package (or of one count unit, e.g. one dozen) when the
 *  unit is a package or a count unit. Advanced (optional): `tareKg` empty-package weight taken off each package when
 *  `kg` was weighed with the package (gross); `lots` more packages of other weights; `looseKg` loose crop on top. */
export interface QtyEntry { n: number; u: string; kg?: number; tareKg?: number; lots?: { n: number; kg: number }[]; looseKg?: number }
export const DEFAULT_QTY: QtyEntry = { n: 0, u: "bag" };   // bags, as farmers count; the amount and the bag weight are typed, never assumed

export type QtyKind = "weight" | "count" | "volume" | "package";
export const qtyKind = (u: string): QtyKind | null =>
  u in GRAMS ? "weight" : isPackage(u) ? "package" : u in PIECES ? "count" : u in MILLILITRES ? "volume" : null;

/** Canonical physical quantity, or why it cannot be known. */
export type Base =
  | { kind: "weight"; grams: number }
  | { kind: "count"; pieces: number }
  | { kind: "volume"; ml: number }
  | { kind: "unknown"; why: "needKg" | "invalid" };

const okNum = (x: unknown, allowZero = true): x is number => typeof x === "number" && Number.isFinite(x) && (allowZero ? x >= 0 : x > 0);
/** Whole grams from kilograms (quantities are typed with at most 3 decimals of a kg, so this is exact). */
const g = (kg: number) => Math.round(kg * 1000);

/** Net weight of one package in grams, or null (unknown or impossible, e.g. tare not below the weight). */
function packGrams(kg: number | undefined, tareKg?: number): number | null {
  if (!okNum(kg, false)) return null;
  const tare = tareKg ?? 0;
  if (!okNum(tare) || tare >= kg) return null;
  return g(kg) - g(tare);
}

export function baseOf(q: QtyEntry): Base {
  if (!q || !okNum(q.n)) return { kind: "unknown", why: "invalid" };
  const k = qtyKind(q.u);
  if (k === "weight" || k === "package") {
    let grams: number;
    if (k === "weight") grams = Math.round(q.n * GRAMS[q.u]);
    else {
      const per = packGrams(q.kg, q.tareKg);
      if (per == null) return { kind: "unknown", why: q.kg == null ? "needKg" : "invalid" };
      grams = Math.round(q.n * per);
    }
    for (const l of q.lots ?? []) {
      if (!okNum(l.n)) return { kind: "unknown", why: "invalid" };
      if (l.n === 0) continue;
      const per = packGrams(l.kg, q.tareKg);
      if (per == null) return { kind: "unknown", why: "invalid" };
      grams += Math.round(l.n * per);
    }
    if (q.looseKg != null) { if (!okNum(q.looseKg)) return { kind: "unknown", why: "invalid" }; grams += g(q.looseKg); }
    return { kind: "weight", grams };
  }
  if (k === "count") {
    // a count unit with a farmer-given weight per unit (e.g. 1 dozen = 2.5 kg) is a weight; otherwise it stays a count
    if (q.kg != null) { const per = packGrams(q.kg); return per == null ? { kind: "unknown", why: "invalid" } : { kind: "weight", grams: Math.round(q.n * per) }; }
    return { kind: "count", pieces: q.n * PIECES[q.u] };
  }
  if (k === "volume") return { kind: "volume", ml: q.n * MILLILITRES[q.u] };   // never turned into weight
  return { kind: "unknown", why: "invalid" };
}

/** Total net kilograms, or null when the weight is not known (no guessing). */
export function qtyKg(q: QtyEntry): number | null { const b = baseOf(q); return b.kind === "weight" ? b.grams / 1000 : null; }
/** Total quintals (what the per-quintal advice multiplies by), or null. */
export function qtyQuintals(q: QtyEntry): number | null { const b = baseOf(q); return b.kind === "weight" ? b.grams / 100000 : null; }

/** Grams in one `u` (a package or count unit needs its net weight `kg`); null when unknown. */
function gramsPerUnit(u: string, kg?: number, tareKg?: number): number | null {
  if (u in GRAMS) return GRAMS[u];
  if (isPackage(u)) return packGrams(kg, tareKg);
  if (u in PIECES && kg != null) return packGrams(kg);
  return null;
}

/** Same physical quantity in another unit. Returns null when it cannot be done honestly (unknown weight, count <-> weight
 *  without a weight per unit, volume <-> weight). Extra lots and loose kg are folded into the new amount. */
export function convertEntry(q: QtyEntry, to: string, toKg?: number): QtyEntry | null {
  const b = baseOf(q);
  if (b.kind === "weight") {
    const per = gramsPerUnit(to, toKg);
    if (per == null) return null;
    return { n: tidy(b.grams / per), u: to, ...(toKg != null && qtyKind(to) !== "weight" ? { kg: toKg } : {}) };
  }
  if (b.kind === "count" && to in PIECES && toKg == null) return { n: tidy(b.pieces / PIECES[to]), u: to };
  if (b.kind === "volume" && to in MILLILITRES) return { n: tidy(b.ml / MILLILITRES[to]), u: to };
  return null;
}
/** Up to 3 decimals; removes float dust (2000/80 = 25, 6000/80 = 75). */
export const tidy = (x: number) => Math.round(x * 1000) / 1000;

/** Rupees for `grams` of crop at `perQuintal` rupees, exact to the paisa: (paise per quintal x grams) / 100,000 g,
 *  rounded half up once. Integer maths (BigInt), so 0.1 + 0.2 style errors cannot appear. */
export function valueRs(perQuintal: number, grams: number): number {
  if (!okNum(perQuintal) || !okNum(grams)) throw new RangeError("invalid price or quantity");
  const paiseQ = BigInt(Math.round(perQuintal * 100));
  const num = paiseQ * BigInt(Math.round(grams));
  const den = 100000n;
  const paise = (num + den / 2n) / den;
  return Number(paise) / 100;
}
/** Value of a quantity entry at a per-quintal price; null when the weight is unknown or the unit is not weight. */
export function entryValue(perQuintal: number, q: QtyEntry): number | null {
  const b = baseOf(q);
  return b.kind === "weight" ? valueRs(perQuintal, b.grams) : null;
}

/** Quantity units that make sense for a crop: weights always; the crop's usual packages (others under "more");
 *  count units only for crops traded by count. Volume units are not offered for any crop in the app yet. */
const COUNT_CROPS = new Set(["Coconut", "Tender Coconut", "Mango", "Banana", "Lemon", "Lime", "Sweet Lime", "Jack Fruit", "Pineapple", "Egg"]);
export function qtyUnits(crop: string): { main: string[]; more: string[] } {
  // four everyday units first (bags, quintals, kg, tonnes); sacks and gunny bags are bags. The crop's own packages
  // (crates for tomato, ...) and counts (coconuts) follow; grams, cartons and packets sit under "Other units".
  const own = cropUnits(crop).offer.filter((u) => isPackage(u) && !["bag", "sack", "gunny"].includes(u));
  const counts = COUNT_CROPS.has(crop) ? [...COUNTS] : [];
  return { main: ["bag", "quintal", "kg", "tonne", ...own, ...counts], more: ["g", ...PACKAGES.filter((u) => !own.includes(u) && !["bag", "sack", "gunny"].includes(u))] };
}

/** "25 bags of 80 kg", "60 quintals", "1.5 tonnes". */
export function entryLabel(q: QtyEntry, lang: "en" | "te"): string {
  const n = q.n.toLocaleString("en-IN", { maximumFractionDigits: 3 });
  const name = (UNIT_NAMES[q.u] ?? UNIT_NAMES.custom)[lang === "te" ? 1 : 0];
  const plural = lang === "en" && q.n !== 1 && !["kg", "g", "ml"].includes(q.u) ? (q.u === "box" ? "es" : q.u === "dozen" ? "" : "s") : "";
  const base = `${n} ${name}${plural}`;
  if (q.kg == null || qtyKind(q.u) === "weight") return base;
  const kg = q.kg.toLocaleString("en-IN", { maximumFractionDigits: 3 });
  return lang === "te" ? `${kg} కిలోల ${name}లు ${n}` : `${base} of ${kg} kg`;
}

/** Remembered entry for a crop (per crop), falling back to the older single "qty in quintals" setting. */
export function entryFor(sel: { qtyBy?: Record<string, QtyEntry>; qty?: number }, crop: string): QtyEntry {
  const e = sel.qtyBy?.[crop];
  if (e && okNum(e.n) && qtyKind(e.u)) return e;
  return sel.qty && sel.qty > 0 ? { n: sel.qty, u: "quintal" } : DEFAULT_QTY;
}
