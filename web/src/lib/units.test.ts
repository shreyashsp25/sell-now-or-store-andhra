import { describe, expect, it } from "vitest";
import { convertPrice, earnings, netWeight, pctDiff, totalKg, unit, checkFactor, cropUnits } from "./units";

const q = unit("quintal")!, kg = unit("kg")!, t = unit("tonne")!, bag80 = unit("bag", 80)!;
describe("unit conversion: the 14 required cases", () => {
  it("1. Rs 3,000/quintal = Rs 30/kg", () => expect(convertPrice(3000, q, kg)).toBeCloseTo(30, 10));
  it("2. Rs 3,000/quintal = Rs 2,400 per 80 kg bag", () => expect(convertPrice(3000, q, bag80)).toBeCloseTo(2400, 10));
  it("3. Rs 2,400 per 80 kg bag = Rs 3,000/quintal", () => expect(convertPrice(2400, bag80, q)).toBeCloseTo(3000, 10));
  it("4. 25 bags x 80 kg = 2,000 kg = 20 quintals = 2 tonnes", () => {
    const k = totalKg([{ count: 25, netKg: 80 }]);
    expect(k).toBe(2000); expect(k / q.per).toBe(20); expect(k / t.per).toBe(2);
  });
  it("5. 25 bags x Rs 2,400 = Rs 60,000", () => {
    const e = earnings(convertPrice(2400, bag80, kg)!, totalKg([{ count: 25, netKg: 80 }]));
    expect(e.gross).toBeCloseTo(60000, 6); expect(e.net).toBeCloseTo(60000, 6);
  });
  it("6. Rs 600 per 20 kg crate = Rs 30/kg", () => expect(convertPrice(600, unit("crate", 20), kg)).toBeCloseTo(30, 10));
  it("7. 81 kg gross, 1 kg tare = 80 kg net", () => expect(netWeight(81, 1)).toBe(80));
  it("8. a crate of unknown weight does not convert", () => {
    expect(unit("crate")).toBeNull(); expect(unit("crate", null)).toBeNull();
    expect(convertPrice(600, unit("crate"), kg)).toBeNull();
  });
  it("9. per hundred coconuts never becomes per kg", () => {
    expect(convertPrice(1600, unit("hundred"), kg)).toBeNull();
    expect(convertPrice(1600, unit("hundred"), unit("piece"))).toBeCloseTo(16, 10);
    expect(cropUnits("Coconut").report).toBe("unverified");
  });
  it("10. Rs 2,400/80 kg bag vs Rs 3,000/quintal: 0% difference", () => expect(pctDiff(2400, bag80, 3000, q)).toBeCloseTo(0, 10));
  it("11. changing only the display unit changes nothing", () => {
    for (const u of [kg, q, t, bag80, unit("bag", 75)!, unit("box", 7.5)!]) {
      const shown = convertPrice(3000, q, u)!;
      expect(pctDiff(shown, u, 3000, q)).toBeCloseTo(0, 9);
    }
  });
  it("12. mixed bag weights add up exactly", () => {
    expect(totalKg([{ count: 20, netKg: 80 }, { count: 5, netKg: 75 }, { count: 3, netKg: 52.5 }], 12.5)).toBe(1600 + 375 + 157.5 + 12.5);
  });
  it("13. zero, negative or missing factors are refused", () => {
    expect(() => checkFactor(0)).toThrow(); expect(() => checkFactor(-5)).toThrow(); expect(() => checkFactor(NaN)).toThrow();
    expect(unit("bag", 0)).toBeNull(); expect(unit("bag", -80)).toBeNull();
    expect(() => totalKg([{ count: 3, netKg: 0 }])).toThrow(); expect(() => netWeight(80, 81)).toThrow(); expect(() => netWeight(80, -1)).toThrow();
  });
  it("14. there and back keeps the value", () => {
    for (const u of [kg, t, bag80, unit("bag", 75)!, unit("crate", 23.7)!]) {
      expect(convertPrice(convertPrice(2873.45, q, u)!, u, q)).toBeCloseTo(2873.45, 8);
    }
  });
});
describe("earnings", () => {
  it("itemises costs and counts each once", () => {
    const e = earnings(30, 2000, { transport: 1500, labour: 500, loading: 200, commissionPct: 2, mandiFeePct: 1 });
    expect(e.gross).toBe(60000); expect(e.commission).toBe(1200); expect(e.mandiFee).toBe(600); expect(e.fixed).toBe(2200);
    expect(e.net).toBe(60000 - 1200 - 600 - 2200);
  });
  it("a quality cut is taken off the weight only", () => {
    const e = earnings(30, 2000, { qualityCutKg: 20, commissionPct: 2 });
    expect(e.saleKg).toBe(1980); expect(e.gross).toBe(59400); expect(e.commission).toBeCloseTo(1188, 9);
  });
  it("refuses impossible inputs", () => {
    expect(() => earnings(30, 100, { qualityCutKg: 200 })).toThrow(); expect(() => earnings(30, 100, { transport: -1 })).toThrow();
    expect(() => earnings(30, 100, { commissionPct: 120 })).toThrow(); expect(() => earnings(0, 100)).toThrow();
  });
});

import { rupees, PACKAGES, PACK_SIZES, isPackage, normalise, packageNet, pickRule, steps, unitShiftGuess, type UnitRule } from "./units";
describe("measurement system: the owner's examples", () => {
  const kg = unit("kg")!, q = unit("quintal")!;
  it("Rs 3,000/q = Rs 30/kg = Rs 1,500/50 kg = Rs 2,250/75 kg = Rs 2,400/80 kg = Rs 30,000/tonne", () => {
    expect(convertPrice(3000, q, kg)).toBeCloseTo(30, 10);
    expect(convertPrice(3000, q, unit("bag", 50))).toBeCloseTo(1500, 10);
    expect(convertPrice(3000, q, unit("bag", 75))).toBeCloseTo(2250, 10);
    expect(convertPrice(3000, q, unit("bag", 80))).toBeCloseTo(2400, 10);
    expect(convertPrice(3000, q, unit("tonne"))).toBeCloseTo(30000, 10);
  });
  it("every package type needs a weight and converts with one", () => {
    for (const p of PACKAGES) {
      expect(unit(p)).toBeNull();
      expect(convertPrice(3000, q, unit(p, 50))).toBeCloseTo(1500, 10);
    }
  });
  it("every preset size round-trips exactly", () => {
    for (const k of PACK_SIZES) {
      const b = unit("gunny", k)!;
      expect(convertPrice(convertPrice(3000, q, b)!, b, q)).toBeCloseTo(3000, 9);
    }
    expect(PACK_SIZES).toEqual([20, 25, 30, 40, 45, 50, 60, 65, 70, 75, 80, 90, 100]);
  });
  it("bunch, bundle and lot never become kg or pieces; litres never become kg", () => {
    for (const u of ["bunch", "bundle", "lot"]) {
      expect(convertPrice(100, unit(u), kg)).toBeNull();
      expect(convertPrice(100, unit(u), unit("piece"))).toBeNull();
      expect(convertPrice(100, unit(u), unit(u))).toBe(100);
    }
    expect(convertPrice(100, unit("bunch"), unit("bundle"))).toBeNull();
    expect(convertPrice(80, unit("litre"), kg)).toBeNull();
    expect(convertPrice(80, unit("litre"), unit("ml"))).toBeCloseTo(0.08, 12);
    expect(convertPrice(12, unit("dozen"), kg)).toBeNull();
  });
  it("gross, tare and per-bag cut give the net weight; bad inputs are errors, not guesses", () => {
    expect(packageNet(82, 1, 1)).toBe(80);
    expect(packageNet(81, 1)).toBe(80);
    expect(() => packageNet(81, 1, 80)).toThrow();
    expect(() => packageNet(81, 81)).toThrow();
    expect(() => packageNet(81, 1, -1)).toThrow();
    expect(totalKg([{ count: 10, netKg: packageNet(82, 1, 1) }, { count: 4, netKg: 75 }], 12.5)).toBe(1112.5);
  });
  it("original and normalised price are kept side by side", () => {
    expect(normalise(2400, unit("bag", 80))).toEqual({ original: 2400, unit: "bag", netKg: 80, perKg: 30 });
    expect(normalise(1600, unit("hundred"))).toEqual({ original: 1600, unit: "hundred", netKg: undefined, perKg: null });
    expect(normalise(2400, unit("bag"))).toBeNull();
  });
  it("the working lines add up", () => {
    expect(steps(3000, q, unit("bag", 80))).toEqual([
      { k: "reported", price: 3000, unit: "quintal", kg: undefined }, { k: "perKg", price: 30, unit: "kg", kg: 100 },
      { k: "times", price: 2400, unit: "bag", kg: 80 }]);
    expect(steps(3000, q, unit("crate"))).toEqual([]);
  });
  it("a unit change is not a price move: pct change is the same in every display unit", () => {
    const before = 2800, after = 3000;
    const base = ((after - before) / before) * 100;
    for (const u of [kg, q, unit("tonne")!, unit("bag", 80)!, unit("sack", 45)!, unit("crate", 25)!]) {
      const b = convertPrice(before, q, u)!, a = convertPrice(after, q, u)!;
      expect(((a - b) / b) * 100).toBeCloseTo(base, 9);
    }
  });
  it("isPackage", () => { expect(isPackage("carton")).toBe(true); expect(isPackage("kg")).toBe(false); });
});

describe("reporting-unit change detection (same rule as public.unit_shift_guess)", () => {
  it("flags 10x / 100x / 1000x jumps and drops", () => {
    expect(unitShiftGuess(0.1)).toBe("/10");          // Vemuru maize Rs 240 vs Rs 2,400 median (live data, Aug 2026)
    expect(unitShiftGuess(0.0107)).toBe("/100");      // Rs per kg typed into a Rs per quintal field
    expect(unitShiftGuess(100)).toBe("x100");
    expect(unitShiftGuess(1000)).toBe("x1000");
    expect(unitShiftGuess(11)).toBe("x10");
  });
  it("does not flag real moves; extreme non-power-of-ten moves are 'outlier' (kept, reviewed)", () => {
    expect(unitShiftGuess(1.4)).toBeNull();
    expect(unitShiftGuess(0.5)).toBeNull();
    expect(unitShiftGuess(5)).toBe("outlier");
    expect(unitShiftGuess(0.18)).toBe("outlier");
    expect(unitShiftGuess(0)).toBeNull();
    expect(unitShiftGuess(NaN)).toBeNull();
  });
});

describe("trading-unit rules: most specific valid rule wins", () => {
  const R = (o: Partial<UnitRule>): UnitRule => ({ commodity: "Tomato", unit: "crate", net_kg: 25, valid_from: "2024-01-01", verified: true, source: "src", ...o });
  const rules = [R({ net_kg: 20 }), R({ market: "Madanapalli", net_kg: 25 }), R({ district: "Chittor", net_kg: 22 }),
    R({ market: "Punganur", net_kg: 15, valid_to: "2025-12-31" }), R({ market: "Palamaner", net_kg: 30, verified: false }),
    R({ net_kg: 21, valid_from: "2027-01-01" })];
  const day = "2026-12-18";
  it("market beats district beats state; APMC suffix ignored", () => {
    expect(pickRule(rules, { commodity: "Tomato", unit: "crate", market: "Madanapalli APMC", district: "Chittor", day })?.net_kg).toBe(25);
    expect(pickRule(rules, { commodity: "Tomato", unit: "crate", market: "Kalikiri", district: "Chittor", day })?.net_kg).toBe(22);
    expect(pickRule(rules, { commodity: "Tomato", unit: "crate", market: "Kalikiri", district: "Kurnool", day })?.net_kg).toBe(20);
  });
  it("expired, future and unverified rules are not used", () => {
    expect(pickRule(rules, { commodity: "Tomato", unit: "crate", market: "Punganur", day })?.net_kg).toBe(20);
    expect(pickRule(rules, { commodity: "Tomato", unit: "crate", market: "Punganur", day: "2025-06-01" })?.net_kg).toBe(15);
    expect(pickRule(rules, { commodity: "Tomato", unit: "crate", market: "Palamaner", day })?.net_kg).toBe(20);
  });
  it("no rule -> null (the app then asks the farmer)", () => {
    expect(pickRule(rules, { commodity: "Tomato", unit: "box", day })).toBeNull();
    expect(pickRule(rules, { commodity: "Paddy", unit: "crate", day })).toBeNull();
  });
});

describe("edge cases (verification pass)", () => {
  const q = unit("quintal")!, kg = unit("kg")!;
  it("empty / missing / invalid prices never give a number", () => {
    for (const p of [NaN, Infinity, -Infinity]) expect(convertPrice(p, q, kg)).toBeNull();
    expect(convertPrice(3000, null, kg)).toBeNull();
    expect(convertPrice(3000, q, null)).toBeNull();
    expect(normalise(NaN, q)).toBeNull();
    expect(unit("")).toBeNull(); expect(unit("furlong")).toBeNull(); expect(unit("KG")).toBeNull();
  });
  it("package weights: zero, negative, NaN, Infinity, string-like values refused", () => {
    for (const w of [0, -5, NaN, Infinity, null, undefined]) expect(unit("bag", w as number)).toBeNull();
    expect(unit("bag", "50" as unknown as number)).toBeNull();   // text is refused: callers convert API values with Number() first
    expect(unit("bag", Number("50"))!.per).toBe(50);
    expect(unit("bag", Number("abc"))).toBeNull();
  });
  it("boundaries: tiny and very large numbers keep precision", () => {
    expect(convertPrice(0.01, q, kg)).toBeCloseTo(0.0001, 12);
    expect(convertPrice(1e7, q, unit("tonne"))).toBe(1e8);
    const k = totalKg([{ count: 1_000_000, netKg: 80 }], 0.5);
    expect(k).toBe(80_000_000.5);
    const e = earnings(30, k, { commissionPct: 2 });
    expect(e.gross).toBeCloseTo(2_400_000_015, 2); expect(e.net).toBeCloseTo(2_400_000_015 * 0.98, 1);
  });
  it("decimal precision: odd prices and weights round-trip; display rounding only at the end", () => {
    const b = unit("bag", 45.5)!;
    for (const p of [3333.33, 1999.99, 101, 7919]) expect(convertPrice(convertPrice(p, q, b)!, b, q)).toBeCloseTo(p, 9);
    expect(rupees(convertPrice(3333.33, q, unit("bag", 75))!)).toBe(2500);
    expect(rupees(33.333333)).toBe(33.33);
    expect(rupees(99.995)).toBe(100);
  });
  it("lots: fractional, negative or non-integer bag counts refused; zero bags ignored", () => {
    expect(() => totalKg([{ count: 2.5, netKg: 80 }])).toThrow();
    expect(() => totalKg([{ count: -1, netKg: 80 }])).toThrow();
    expect(() => totalKg([{ count: 3, netKg: 0 }])).toThrow();
    expect(() => totalKg([], -1)).toThrow();
    expect(totalKg([{ count: 0, netKg: 0 }])).toBe(0);
    expect(totalKg([])).toBe(0);
  });
  it("earnings: invalid costs refused, each counted once", () => {
    expect(() => earnings(0, 100)).toThrow();
    expect(() => earnings(30, 100, { transport: -1 })).toThrow();
    expect(() => earnings(30, 100, { commissionPct: 101 })).toThrow();
    expect(() => earnings(30, 100, { qualityCutKg: 101 })).toThrow();
    const e = earnings(30, 100, { qualityCutKg: 10, transport: 100 });
    expect(e.saleKg).toBe(90); expect(e.net).toBe(2700 - 100);
  });
  it("unit-change rule at its edges (same as SQL)", () => {
    expect(unitShiftGuess(10 ** 1.15)).toBe("x10");
    expect(unitShiftGuess(10 ** 1.16)).toBe("outlier");
    expect(unitShiftGuess(10 ** -0.85)).toBe("/10");
    expect(unitShiftGuess(4.99)).toBeNull();
    expect(unitShiftGuess(-3)).toBeNull();
    expect(unitShiftGuess(Infinity)).toBeNull();
  });
});

describe("rules: duplicates and unexpected formats", () => {
  const R = (o: Partial<UnitRule>): UnitRule => ({ commodity: "Tomato", unit: "crate", net_kg: 25, valid_from: "2024-01-01", verified: true, source: "src", ...o });
  const day = "2026-12-18";
  it("duplicate rules at the same level: the newest start date wins; exact duplicates give the same answer", () => {
    const rules = [R({ market: "Madanapalli", net_kg: 24, valid_from: "2025-01-01" }), R({ market: "Madanapalli", net_kg: 25, valid_from: "2026-01-01" }),
      R({ market: "Madanapalli", net_kg: 25, valid_from: "2026-01-01" })];
    expect(pickRule(rules, { commodity: "Tomato", unit: "crate", market: "Madanapalli", day })?.net_kg).toBe(25);
    expect(pickRule([...rules].reverse(), { commodity: "Tomato", unit: "crate", market: "Madanapalli", day })?.net_kg).toBe(25);
  });
  it("rule starting today applies; ending yesterday does not", () => {
    expect(pickRule([R({ valid_from: day })], { commodity: "Tomato", unit: "crate", day })).not.toBeNull();
    expect(pickRule([R({ valid_to: "2026-12-17" })], { commodity: "Tomato", unit: "crate", day })).toBeNull();
    expect(pickRule([R({ valid_to: day })], { commodity: "Tomato", unit: "crate", day })).not.toBeNull();
  });
  it("a rule without a source is never used", () => {
    expect(pickRule([R({ source: "" })], { commodity: "Tomato", unit: "crate", day })).toBeNull();
    expect(pickRule([R({ source: undefined as unknown as string })], { commodity: "Tomato", unit: "crate", day })).toBeNull();
  });
  it("crop names are exact; empty rule list is fine", () => {
    expect(pickRule([R({})], { commodity: "tomato", unit: "crate", day })).toBeNull();
    expect(pickRule([], { commodity: "Tomato", unit: "crate", day })).toBeNull();
  });
});
