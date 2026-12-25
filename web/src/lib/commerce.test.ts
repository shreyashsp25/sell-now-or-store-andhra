import { describe, expect, it } from "vitest";
import { allocate, COMMON_COSTS, deliveredRank, expenseCost, netRank, processCalc, sale, sensitivity, settlement, settlementCsv, shareByWeight, totalExpenses, tradeMargin, transportCost } from "./commerce";
import { baseOf, entryValue } from "./quantity";

describe("expenses", () => {
  it("each basis", () => {
    const c = { kg: 2000, bags: 25, trips: 2, km: 30, days: 45, value: 50000 };
    expect(expenseCost({ id: "a", label: "x", amount: 20, basis: "quintal" }, c)).toBe(400);
    expect(expenseCost({ id: "a", label: "x", amount: 12, basis: "bag" }, c)).toBe(300);
    expect(expenseCost({ id: "a", label: "x", amount: 2, basis: "pct" }, c)).toBe(1000);
    expect(expenseCost({ id: "a", label: "x", amount: 10, basis: "km" }, c)).toBe(600);   // 30 km × 2 trips
    expect(expenseCost({ id: "a", label: "x", amount: 300, basis: "month" }, c)).toBe(450);
    expect(expenseCost({ id: "a", label: "x", amount: 5, basis: "piece" }, c)).toBeNull(); // no count given
  });
  it("unknown cost is never zero; duplicates are refused", () => {
    const t = totalExpenses([{ id: "1", label: "Hamali", amount: 10, basis: "bag" }, { id: "2", label: "Commission", amount: null, basis: "pct" },
      { id: "3", label: "hamali", amount: 10, basis: "bag" }], { bags: 25, value: 1000 });
    expect(t.total).toBe(250); expect(t.unknown).toEqual(["Commission"]); expect(t.duplicates).toEqual(["hamali"]);
  });
  it("transport: trips from capacity, tolls per trip", () => {
    expect(transportCost(9000, { capacityKg: 4000, perTrip: 1500, perKm: null, km: null, tolls: 100 })).toMatchObject({ trips: 3, cost: 4800 });
    expect(transportCost(9000, { capacityKg: null, perTrip: 1500, perKm: null, km: null, tolls: null }).cost).toBeNull();
  });
});

describe("farmer journeys", () => {
  it("25 bags of 80 kg paddy: 20 quintals, gross and net", () => {
    const q = { n: 25, u: "bag", kg: 80 };
    expect(baseOf(q)).toMatchObject({ kind: "weight", grams: 2_000_000 });
    const gross = entryValue(2300, q)!;
    expect(gross).toBe(46000);
    const s = sale(gross, [{ id: "1", label: "Hamali", amount: 12, basis: "bag" }, { id: "2", label: "Transport", amount: 1500, basis: "fixed" }], { kg: 2000, bags: 25 });
    expect(s.net).toBe(46000 - 300 - 1500);
    const u = sale(gross, [{ id: "1", label: "Commission", amount: null, basis: "pct" }], { kg: 2000 });
    expect(u.net).toBeNull(); expect(u.netPartial).toBe(46000);
  });
  it("coconut by count: price per piece, no kg invented", () => {
    const q = { n: 1000, u: "piece" };
    expect(baseOf(q).kind).toBe("count");
    const s = sale(1000 * 14, [{ id: "1", label: "Loading", amount: 300, basis: "quintal" }], { pieces: 1000, kg: null });
    expect(s.net).toBeNull(); expect(s.expenses.unknown).toEqual(["Loading"]);
  });
});

describe("rice mill with several outputs", () => {
  const base = { rawKg: 10000, rawPerQ: 2300, moisture: { actual: 17, standard: 14 }, lossPct: 2,
    outputs: [{ name: "Rice", pct: 62, perQ: 4000, main: true }, { name: "Broken", pct: 8, perQ: 2200 }, { name: "Bran", pct: 7, perQ: 1800 }, { name: "Husk", pct: 21, perQ: 300 }],
    expenses: [{ id: "e", label: "Power", amount: 60, basis: "quintal" as const }, { id: "f", label: "Interest", amount: 1, basis: "pct" as const }] };
  it("mass balance, moisture, profit and break-even", () => {
    const r = processCalc(base);
    expect(r.errors).toEqual([]);
    expect(r.dryKg).toBeCloseTo(10000 * 83 / 86, 6);
    expect(r.rawCost).toBe(230000);
    expect(r.otherCost.total).toBe(6000 + 2300);
    const rev = r.outputs.reduce((s, o) => s + (o.revenue ?? 0), 0);
    expect(r.revenue).toBeCloseTo(rev, 1);
    // at the break-even raw price the profit is ~0
    const be = processCalc({ ...base, rawPerQ: r.breakEvenRawPerQ });
    expect(Math.abs(be.profit!)).toBeLessThan(1);
  });
  it("refuses impossible recoveries and missing figures", () => {
    expect(processCalc({ ...base, outputs: [...base.outputs, { name: "Extra", pct: 5, perQ: 1 }] }).errors).toContain("massOver");
    expect(processCalc({ ...base, outputs: [{ name: "Rice", pct: null, perQ: 4000, main: true }] }).errors).toContain("missingPct");
    expect(processCalc({ ...base, outputs: [...base.outputs, { name: "rice", pct: 0, perQ: 1 }] }).errors).toContain("duplicateOutput");
    expect(processCalc({ ...base, lossPct: 0, outputs: base.outputs.slice(0, 2) }).warnings).toContain("massUnder");
  });
  it("sensitivity grid: dearer paddy lowers profit", () => {
    const g = sensitivity(base);
    expect(g[0][2].profit!).toBeGreaterThan(g[4][2].profit!);
  });
});

describe("trader / buyer / FPO", () => {
  it("two mandis after transport", () => {
    const m = tradeMargin(5000, { name: "A", perQ: 2000, source: "market", transport: null, other: 500 }, { name: "B", perQ: 2300, source: "market", transport: 4000, other: 0 }, { perDay: null, days: 0 });
    expect(m.net).toBe(115000 - 100000 - 4500); expect(m.perQ).toBe(210);
    const r = netRank(5000, [{ name: "A", perQ: 2300, source: "market", transport: 6000, other: 0 }, { name: "B", perQ: 2250, source: "market", transport: 1000, other: 0 }]);
    expect(r[0].name).toBe("B");
  });
  it("buyer delivered price ranks transport in", () => {
    const r = deliveredRank(2000, [{ name: "Near", perQ: 2400, source: "market", transport: 500, other: 0 }, { name: "Far", perQ: 2300, source: "offer", transport: 3000, other: 0 }, { name: "?", perQ: null, source: "manual", transport: 0, other: 0 }]);
    expect(r.map((x) => x.name)).toEqual(["Near", "Far", "?"]);
  });
  it("FPO shared expense allocation adds up to the paisa", () => {
    const a = allocate(1000, [1, 1, 1]);
    expect(a.reduce((s, x) => s + x, 0)).toBeCloseTo(1000, 10); expect(a).toEqual([333.34, 333.33, 333.33]);
    const st = settlement([{ name: "Ravi", kg: 1200 }, { name: "Lakshmi", kg: 800 }], 2300, 5000);
    expect(st[0].cost + st[1].cost).toBeCloseTo(5000, 10);
    expect(st[0].gross).toBe(27600); expect(st[1].net).toBe(18400 - 2000);
    expect(settlementCsv(st, 2300).split("\n")).toHaveLength(3);
  });
});

describe("FPO shared costs and counted costs (re-test 25 Dec 2026: 104, 105)", () => {
  it("a cost entered once is split over the lots by weight, not charged to each lot", () => {
    const all = totalExpenses([{ id: "t", label: "Transport", amount: 3000, basis: "fixed" }], { kg: 2400 });
    expect(shareByWeight(all.total, 400, 2400)).toBe(500);
    expect(shareByWeight(all.total, 2000, 2400)).toBe(2500);
    expect(shareByWeight(all.total, 400, 2400) + shareByWeight(all.total, 2000, 2400)).toBe(3000);
  });
  it("a per-trip cost uses the trips the user typed when the screen does not know them", () => {
    expect(expenseCost({ id: "t", label: "Transport", amount: 3000, basis: "trip" }, { kg: 2400 })).toBeNull();
    expect(expenseCost({ id: "t", label: "Transport", amount: 3000, basis: "trip", n: 2 }, { kg: 2400 })).toBe(6000);
    expect(expenseCost({ id: "t", label: "Transport", amount: 3000, basis: "trip", n: 2 }, { kg: 2400, trips: 3 })).toBe(9000);   // the screen's own count wins
  });
  it("Transport starts as a total", () => {
    expect(COMMON_COSTS.find((c) => c.en === "Transport")?.basis).toBe("fixed");
  });
});

describe("mill example: by-products without a price (re-test 25 Dec 2026: 41)", () => {
  it("gives a floor from the priced products and names the unpriced ones, never a made-up price", () => {
    const r = processCalc({ rawKg: 10000, rawPerQ: 2445, qualityDeductPct: 0, lossPct: 3, expenses: [], ctx: {},
      outputs: [{ name: "Rice", pct: 67, perQ: 3800, main: true }, { name: "Broken rice", pct: 0, perQ: null }, { name: "Bran", pct: 10, perQ: null }, { name: "Husk", pct: 20, perQ: null }] });
    expect(r.profit).toBeNull();                         // the full profit needs every price
    expect(r.profitAtLeast).toBe(6700 * 38 - 100 * 2445); // 67 q rice x ₹3,800 - 100 q paddy x ₹2,445
    expect(r.unpriced).toEqual(["Bran", "Husk"]);        // broken rice at 0% is not asked for
  });
});
