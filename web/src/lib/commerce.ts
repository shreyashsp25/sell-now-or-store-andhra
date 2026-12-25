// One commercial calculation engine for every role (farmer, mill, trader, buyer, FPO).
// Rules:
// - Quantities come from lib/quantity.ts (kg, quintal, tonne, bags with their own weight, mixed lots, counts).
// - Prices are always "rupees per quintal" (weight) or "rupees per unit" (count) with a source label.
// - An expense with no amount is UNKNOWN, never zero: totals then say which costs are missing.
// - Money keeps full precision inside; it is rounded to paise only in the final figures (r2).
// - Nothing here invents a recovery %, a charge or a distance: every number is a user input or a reported price.

export type PriceSource = "market" | "offer" | "forecast" | "manual";
export interface SourcedPrice { perQ: number; source: PriceSource; label?: string; date?: string }

export type Basis = "kg" | "quintal" | "bag" | "tonne" | "piece" | "trip" | "km" | "day" | "month" | "pct" | "fixed";
export const BASES: Basis[] = ["fixed", "quintal", "kg", "bag", "tonne", "piece", "trip", "km", "day", "month", "pct"];
/** n: how many trips / bags / days... the user typed, for a screen that cannot know it (the FPO screen has no trips). */
export interface Expense { id: string; label: string; amount: number | null; basis: Basis; n?: number | null }
/** Bases that need a count the screen may not know. */
export const COUNTED: Basis[] = ["bag", "piece", "trip", "km", "day", "month"];
/** What an expense can be multiplied by. Missing values make the dependent expense uncomputable (reported, not zeroed). */
export interface ExpenseCtx { kg?: number | null; bags?: number | null; pieces?: number | null; trips?: number | null; km?: number | null;
  days?: number | null; months?: number | null; value?: number | null }

export const r2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;
const pos = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0;

/** Cost of one expense, or null when it cannot be worked out honestly (unknown amount or missing quantity). */
export function expenseCost(e: Expense, c: ExpenseCtx): number | null {
  if (!pos(e.amount)) return null;
  const a = e.amount;
  const n = pos(e.n) ? e.n : null;   // the user's own count, used when the screen does not know it
  switch (e.basis) {
    case "fixed": return a;
    case "kg": return pos(c.kg) ? a * c.kg : null;
    case "quintal": return pos(c.kg) ? a * c.kg / 100 : null;
    case "tonne": return pos(c.kg) ? a * c.kg / 1000 : null;
    case "bag": return pos(c.bags) ? a * c.bags : n != null ? a * n : null;
    case "piece": return pos(c.pieces) ? a * c.pieces : n != null ? a * n : null;
    case "trip": return pos(c.trips) ? a * c.trips : n != null ? a * n : null;
    case "km": return pos(c.km) ? a * c.km * (pos(c.trips) && c.trips > 0 ? c.trips : 1) : n != null ? a * n : null;
    case "day": return pos(c.days) ? a * c.days : n != null ? a * n : null;
    case "month": return pos(c.months) ? a * c.months : pos(c.days) ? a * c.days / 30 : n != null ? a * n : null;
    case "pct": return a <= 100 && pos(c.value) ? a / 100 * c.value : null;
  }
}

export interface ExpenseTotal { total: number; known: number; unknown: string[]; lines: { id: string; label: string; cost: number | null }[]; duplicates: string[] }
/** Adds the expenses; reports unknown ones and the same cost entered twice (same label and basis). */
export function totalExpenses(list: Expense[], c: ExpenseCtx): ExpenseTotal {
  const seen = new Set<string>(), duplicates: string[] = [];
  const lines = list.map((e) => {
    const key = `${e.label.trim().toLowerCase()}|${e.basis}`;
    const dup = e.label.trim() !== "" && seen.has(key);
    if (dup) duplicates.push(e.label); else seen.add(key);
    return { id: e.id, label: e.label, cost: dup ? null : expenseCost(e, c) };
  });
  const knownLines = lines.filter((l) => l.cost != null);
  const unknown = lines.filter((l, i) => l.cost == null && !duplicates.includes(list[i].label)).map((l) => l.label || "?");
  const total = knownLines.reduce((s, l) => s + (l.cost as number), 0);
  return { total: r2(total), known: knownLines.length, unknown, lines, duplicates };
}

/** Transport: trips from vehicle capacity, then per-trip, per-km (each trip) and fixed tolls. Distance is what the user typed. */
export interface Transport { capacityKg: number | null; perTrip: number | null; perKm: number | null; km: number | null; tolls: number | null; kmEstimated?: boolean }
export function transportCost(kg: number, t: Transport): { trips: number | null; cost: number | null; missing: string[] } {
  const missing: string[] = [];
  const trips = pos(t.capacityKg) && t.capacityKg > 0 ? Math.max(1, Math.ceil(kg / t.capacityKg - 1e-9)) : null;
  if (trips == null) missing.push("capacity");
  let cost = 0, any = false;
  if (pos(t.perTrip) && t.perTrip > 0) { if (trips == null) return { trips, cost: null, missing }; cost += t.perTrip * trips; any = true; }
  if (pos(t.perKm) && t.perKm > 0) { if (!pos(t.km) || trips == null) { missing.push("km"); return { trips, cost: null, missing }; } cost += t.perKm * t.km * trips; any = true; }
  if (pos(t.tolls) && t.tolls > 0) { cost += t.tolls * (trips ?? 1); any = true; }
  return { trips, cost: any ? r2(cost) : null, missing: any ? missing : [...missing, "rate"] };
}

/** Value of a weight at a price per quintal. */
export const valueAt = (perQ: number, kg: number) => perQ * kg / 100;

// ───────────────────────── farmer: gross vs net ─────────────────────────
export interface SaleResult { gross: number; expenses: ExpenseTotal; net: number | null; netPartial: number }
/** Net is given only when every entered cost is known; otherwise gross minus the known costs is "partial". */
export function sale(gross: number, expenses: Expense[], c: ExpenseCtx): SaleResult {
  const ex = totalExpenses(expenses, { ...c, value: gross });
  const partial = r2(gross - ex.total);
  return { gross: r2(gross), expenses: ex, net: expenses.length && !ex.unknown.length && !ex.duplicates.length ? partial : null, netPartial: partial };
}

// ───────────────────────── processing (mill) ─────────────────────────
export interface Output { name: string; pct: number | null; perQ: number | null; main?: boolean }
export interface ProcessInput {
  rawKg: number; rawPerQ: number | null;
  moisture?: { actual: number | null; standard: number | null };      // % ; weight is adjusted only when both are given
  qualityDeductPct?: number | null;                                   // % of raw weight rejected (foreign matter, damage)
  outputs: Output[]; lossPct: number | null;                         // outputs and process loss, as % of the cleaned, dried input
  expenses: Expense[]; ctx?: ExpenseCtx;
}
export interface ProcessResult {
  errors: string[]; warnings: string[];
  dryKg: number; outputs: { name: string; kg: number; revenue: number | null; main: boolean }[];
  rawCost: number | null; otherCost: ExpenseTotal; revenue: number | null; totalCost: number | null;
  profit: number | null; margin: number | null; breakEvenRawPerQ: number | null; costPerMainQ: number | null;
  /** Some outputs have no price (bran, husk): the profit from the priced ones alone, a floor (prices cannot be below 0). */
  profitAtLeast: number | null; unpriced: string[];
}
const MB_TOL = 0.5;  // percentage points allowed for rounding in the user's recovery figures

export function processCalc(p: ProcessInput): ProcessResult {
  const errors: string[] = [], warnings: string[] = [];
  if (!(p.rawKg > 0)) errors.push("rawKg");
  const m = p.moisture;
  let dryKg = p.rawKg;
  if (m && m.actual != null && m.standard != null) {
    if (!(m.actual >= 0 && m.actual < 100 && m.standard >= 0 && m.standard < 100)) errors.push("moisture");
    else if (m.actual > m.standard) dryKg = p.rawKg * (100 - m.actual) / (100 - m.standard);
  }
  const qd = p.qualityDeductPct ?? 0;
  if (!(qd >= 0 && qd < 100)) errors.push("quality"); else dryKg *= 1 - qd / 100;
  const outs = p.outputs.filter((o) => o.name.trim());
  const names = outs.map((o) => o.name.trim().toLowerCase());
  if (new Set(names).size !== names.length) errors.push("duplicateOutput");
  if (outs.some((o) => o.pct == null)) errors.push("missingPct");
  if (outs.some((o) => o.pct != null && !(o.pct >= 0 && o.pct <= 100))) errors.push("pctRange");
  if (p.lossPct != null && !(p.lossPct >= 0 && p.lossPct <= 100)) errors.push("pctRange");
  if (!outs.some((o) => o.main)) warnings.push("noMain");
  const sumPct = outs.reduce((s, o) => s + (o.pct ?? 0), 0) + (p.lossPct ?? 0);
  if (sumPct > 100 + MB_TOL) errors.push("massOver");
  else if (!errors.includes("missingPct") && sumPct < 100 - MB_TOL) warnings.push("massUnder");
  const outputs = outs.map((o) => {
    const kg = dryKg * (o.pct ?? 0) / 100;
    return { name: o.name, kg, revenue: o.perQ != null && o.perQ >= 0 ? valueAt(o.perQ, kg) : null, main: !!o.main };
  });
  if (outputs.some((o) => o.revenue == null)) warnings.push("missingOutputPrice");
  const revenue = errors.length || outputs.some((o) => o.revenue == null) ? null : outputs.reduce((s, o) => s + (o.revenue as number), 0);
  const rawCost = p.rawPerQ != null && p.rawPerQ >= 0 ? valueAt(p.rawPerQ, p.rawKg) : null;
  // % expenses (commission, interest) are charged on the raw purchase value
  const ctx = { kg: p.rawKg, ...p.ctx, value: rawCost };
  const otherCost = totalExpenses(p.expenses, ctx);
  if (otherCost.duplicates.length) errors.push("duplicateExpense");
  const costsKnown = !otherCost.unknown.length && !otherCost.duplicates.length;
  const totalCost = rawCost != null && costsKnown ? rawCost + otherCost.total : null;
  const profit = revenue != null && totalCost != null ? revenue - totalCost : null;
  // break-even raw price: revenue = P·q·(1 + pct/100) + other non-% costs
  let breakEvenRawPerQ: number | null = null;
  if (revenue != null && costsKnown) {
    const pctSum = p.expenses.filter((e) => e.basis === "pct").reduce((s, e) => s + (e.amount ?? 0), 0);
    const nonPct = totalExpenses(p.expenses.filter((e) => e.basis !== "pct"), ctx).total;
    const be = (revenue - nonPct) / ((p.rawKg / 100) * (1 + pctSum / 100));
    breakEvenRawPerQ = r2(be);
  }
  const mainKg = outputs.filter((o) => o.main).reduce((s, o) => s + o.kg, 0);
  const byRevenue = outputs.filter((o) => !o.main).reduce((s, o) => s + (o.revenue ?? 0), 0);
  return {
    errors, warnings, dryKg, outputs: outputs.map((o) => ({ ...o, revenue: o.revenue == null ? null : r2(o.revenue) })),
    rawCost: rawCost == null ? null : r2(rawCost), otherCost, revenue: revenue == null ? null : r2(revenue),
    totalCost: totalCost == null ? null : r2(totalCost), profit: profit == null ? null : r2(profit),
    margin: profit != null && revenue ? profit / revenue : null, breakEvenRawPerQ,
    costPerMainQ: totalCost != null && mainKg > 0 ? r2((totalCost - byRevenue) / (mainKg / 100)) : null,
    profitAtLeast: !errors.length && revenue == null && totalCost != null && outputs.some((o) => o.revenue != null)
      ? r2(outputs.reduce((s, o) => s + (o.revenue ?? 0), 0) - totalCost) : null,
    unpriced: outputs.filter((o) => o.revenue == null && o.kg > 0).map((o) => o.name),
  };
}

/** Profit when the purchase price and the main output price move by the given fractions (e.g. -0.1 … +0.1). */
export function sensitivity(p: ProcessInput, steps = [-0.1, -0.05, 0, 0.05, 0.1]): { buy: number; sell: number; profit: number | null }[][] {
  return steps.map((b) => steps.map((s) => {
    const r = processCalc({ ...p, rawPerQ: p.rawPerQ == null ? null : p.rawPerQ * (1 + b),
      outputs: p.outputs.map((o) => (o.main && o.perQ != null ? { ...o, perQ: o.perQ * (1 + s) } : o)) });
    return { buy: b, sell: s, profit: r.profit };
  }));
}

/** Processing templates: only the NAMES of products and the usual cost lines. Recovery %, prices and charges are blank:
 *  they differ by machine, variety and season, so the user enters their own figures. */
export const TEMPLATES: Record<string, { raw: string; outputs: { en: string; te: string; main?: boolean }[]; costs: { en: string; te: string; basis: Basis }[] }> = {
  rice: { raw: "Paddy", outputs: [{ en: "Rice", te: "బియ్యం", main: true }, { en: "Broken rice", te: "నూకలు" }, { en: "Bran", te: "తవుడు" }, { en: "Husk", te: "పొట్టు" }], costs: [] },
  groundnut: { raw: "Groundnut", outputs: [{ en: "Kernels", te: "గింజలు", main: true }, { en: "Shells", te: "పొట్టు" }], costs: [] },
  oil: { raw: "Groundnut", outputs: [{ en: "Oil", te: "నూనె", main: true }, { en: "Oil cake", te: "చెక్క" }], costs: [] },
  dal: { raw: "Red Gram", outputs: [{ en: "Dal", te: "పప్పు", main: true }, { en: "Brokens", te: "నూక" }, { en: "Husk / chuni", te: "పొట్టు" }], costs: [] },
  cashew: { raw: "Cashew", outputs: [{ en: "Kernels", te: "జీడిపప్పు", main: true }, { en: "Shell (CNSL)", te: "పెంకు" }], costs: [] },
  cotton: { raw: "Cotton", outputs: [{ en: "Lint", te: "దూది", main: true }, { en: "Cotton seed", te: "పత్తి గింజ" }], costs: [] },
  custom: { raw: "", outputs: [{ en: "Main product", te: "ప్రధాన ఉత్పత్తి", main: true }], costs: [] },
};
export const COMMON_COSTS: { en: string; te: string; basis: Basis }[] = [
  { en: "Transport", te: "రవాణా", basis: "fixed" },   // "total": per trip needs a number of trips (it was dropped on the FPO screen) { en: "Loading / unloading", te: "ఎక్కించడం / దింపడం", basis: "bag" },
  { en: "Labour", te: "కూలీ", basis: "quintal" }, { en: "Electricity / fuel", te: "కరెంటు / ఇంధనం", basis: "quintal" },
  { en: "Packaging", te: "ప్యాకింగ్", basis: "bag" }, { en: "Warehouse rent", te: "గోదాం అద్దె", basis: "month" },
  { en: "Interest / finance", te: "వడ్డీ", basis: "pct" }, { en: "Commission", te: "కమీషన్", basis: "pct" },
];

// ───────────────────────── trader / buyer ─────────────────────────
export interface Leg { name: string; perQ: number | null; source: PriceSource; date?: string; transport: number | null; other: number | null }
/** Trade: buy at one place, sell at another; all costs for the whole lot. Net margin is an estimate (prices move). */
export function tradeMargin(kg: number, buy: Leg, sell: Leg, holding: { perDay: number | null; days: number | null }) {
  const missing: string[] = [];
  if (buy.perQ == null) missing.push("buyPrice");
  if (sell.perQ == null) missing.push("sellPrice");
  if (buy.transport == null && sell.transport == null) missing.push("transport");
  const hold = holding.days ? (holding.perDay != null ? holding.perDay * holding.days : (missing.push("holding"), 0)) : 0;
  if (buy.perQ == null || sell.perQ == null) return { net: null, perQ: null, missing, cost: null, revenue: null };
  const cost = valueAt(buy.perQ, kg) + (buy.transport ?? 0) + (buy.other ?? 0) + (sell.transport ?? 0) + (sell.other ?? 0) + hold;
  const revenue = valueAt(sell.perQ, kg);
  const net = revenue - cost;
  return { net: r2(net), perQ: r2(net / (kg / 100)), missing, cost: r2(cost), revenue: r2(revenue) };
}

/** Delivered cost of buying `kg` from each source; ranked cheapest first. Sources with an unknown price are listed last. */
export function deliveredRank(kg: number, sources: Leg[]) {
  return sources.map((s) => {
    const total = s.perQ == null ? null : valueAt(s.perQ, kg) + (s.transport ?? 0) + (s.other ?? 0);
    return { ...s, total: total == null ? null : r2(total), perQDelivered: total == null ? null : r2(total / (kg / 100)), transportUnknown: s.transport == null };
  }).sort((a, b) => (a.total ?? Infinity) - (b.total ?? Infinity));
}

/** Sell-side ranking (trader / FPO): net after costs, highest first. */
export function netRank(kg: number, markets: Leg[]) {
  return markets.map((m) => {
    const gross = m.perQ == null ? null : valueAt(m.perQ, kg);
    const net = gross == null ? null : gross - (m.transport ?? 0) - (m.other ?? 0);
    return { ...m, gross: gross == null ? null : r2(gross), net: net == null ? null : r2(net), transportUnknown: m.transport == null };
  }).sort((a, b) => (b.net ?? -Infinity) - (a.net ?? -Infinity));
}

// ───────────────────────── FPO allocation ─────────────────────────
/** Splits an amount in proportion to weights, in paise, so the parts add up exactly to the total (largest remainder). */
export function allocate(total: number, weights: number[]): number[] {
  const paise = Math.round(total * 100), sum = weights.reduce((s, w) => s + Math.max(0, w), 0);
  if (!sum) return weights.map(() => 0);
  const raw = weights.map((w) => (Math.max(0, w) / sum) * paise);
  const base = raw.map(Math.floor);
  let left = paise - base.reduce((s, x) => s + x, 0);
  raw.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { base[i]++; left--; } });
  return base.map((p) => p / 100);
}
export interface Member { name: string; kg: number }
/** A lot's part of a cost shared by all lots of a crop, by weight (₹3,000 over 400 kg + 2,000 kg = ₹500 + ₹2,500). */
export function shareByWeight(total: number, lotKg: number, allKg: number): number {
  return allKg > 0 && lotKg > 0 ? r2(total * lotKg / allKg) : 0;
}
export function settlement(members: Member[], perQ: number, sharedCost: number) {
  const kgs = members.map((m) => m.kg);
  const share = allocate(sharedCost, kgs);
  const gross = allocate(valueAt(perQ, kgs.reduce((s, x) => s + x, 0)), kgs);
  return members.map((m, i) => ({ name: m.name, kg: m.kg, gross: gross[i], cost: share[i], net: r2(gross[i] - share[i]) }));
}
export function settlementCsv(rows: ReturnType<typeof settlement>, perQ: number): string {
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  return ["Member,Quantity (kg),Gross (Rs),Shared costs (Rs),Net (Rs),Price per quintal (Rs)",
    ...rows.map((r) => [esc(r.name), r.kg, r.gross.toFixed(2), r.cost.toFixed(2), r.net.toFixed(2), perQ].join(","))].join("\n");
}

/** A built-in product or cost name ("Rice", "Labour") said in the user's current language, whichever language it was
 *  saved in; names the user typed themselves stay as typed. */
export function localName(name: string, lang: "en" | "te"): string {
  const all = [...COMMON_COSTS, ...Object.values(TEMPLATES).flatMap((x) => [...x.outputs, ...x.costs])];
  const hit = all.find((c) => c.en === name || c.te === name);
  return hit ? (lang === "te" ? hit.te : hit.en) : name;
}
