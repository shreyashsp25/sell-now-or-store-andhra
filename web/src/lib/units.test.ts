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
