// Part 3.5C.1 mandatory financial cases: a controlled price of Rs 3,000 per quintal (hypothetical fixture).
import { describe, it, expect } from "vitest";
import { baseOf, convertEntry, entryValue, qtyKg, qtyQuintals, valueRs, entryFor, entryLabel, type QtyEntry } from "./quantity";
import { convertPrice, unit, earnings } from "./units";
import { receipt } from "./forecast";

const P = 3000;                                  // Rs per quintal
const v = (q: QtyEntry) => entryValue(P, q);
const bags = (n: number, kg: number): QtyEntry => ({ n, u: "bag", kg });

describe("quantity: mandatory cases at Rs 3,000 per quintal", () => {
  it("1-5 weights and one bag", () => {
    expect(v({ n: 100, u: "kg" })).toBe(3000);                      // 1
    expect(v({ n: 1, u: "kg" })).toBe(30);                          // 2
    expect(v({ n: 500, u: "g" })).toBe(15);                         // 3
    expect(v({ n: 1, u: "tonne" })).toBe(30000);                    // 4
    expect(v(bags(1, 80))).toBe(2400);                              // 5
  });
  it("6-12 bags and quintals", () => {
    expect(qtyKg(bags(25, 80))).toBe(2000);                          // 6
    expect(v(bags(25, 80))).toBe(60000);                             // 7
    expect(qtyKg(bags(60, 80))).toBe(4800);                          // 8
    expect(v(bags(60, 80))).toBe(144000);                            // 9
    expect(qtyKg({ n: 60, u: "quintal" })).toBe(6000);               // 10
    expect(v({ n: 60, u: "quintal" })).toBe(180000);                 // 11
    expect(convertEntry({ n: 60, u: "quintal" }, "bag", 80)).toEqual({ n: 75, u: "bag", kg: 80 });   // 12
  });
  it("13-16 tonnes, kg, 50 kg bags, mixed bags", () => {
    expect(v({ n: 1.5, u: "tonne" })).toBe(45000);                   // 13
    expect(v({ n: 250, u: "kg" })).toBe(7500);                       // 14
    expect(v(bags(100, 50))).toBe(150000);                           // 15
    const mixed: QtyEntry = { n: 10, u: "bag", kg: 80, lots: [{ n: 5, kg: 50 }] };
    expect(qtyKg(mixed)).toBe(1050);                                 // 16
    expect(v(mixed)).toBe(31500);
  });
  it("17 switching only the price display unit does not change revenue", () => {
    const q: QtyEntry = bags(25, 80);
    const perBag = convertPrice(P, unit("quintal"), unit("bag", 80))!;            // Rs 2,400 per 80 kg bag
    const perKg = convertPrice(P, unit("quintal"), unit("kg"))!;
    const perT = convertPrice(P, unit("quintal"), unit("tonne"))!;
    const back = (x: number, u: ReturnType<typeof unit>) => convertPrice(x, u, unit("quintal"))!;
    for (const pq of [back(perBag, unit("bag", 80)), back(perKg, unit("kg")), back(perT, unit("tonne"))]) expect(entryValue(pq, q)).toBe(60000);
  });
  it("18 switching quantity units keeps the physical quantity", () => {
    let q: QtyEntry = { n: 60, u: "quintal" };
    for (const [u, kg] of [["kg"], ["tonne"], ["bag", 80], ["bag", 50], ["g"], ["quintal"]] as [string, number?][]) {
      q = convertEntry(q, u, kg)!;
      expect(qtyKg(q)).toBeCloseTo(6000, 9);
    }
    expect(q).toEqual({ n: 60, u: "quintal" });
    // never reinterpret 60 quintals as 60 bags
    expect(convertEntry({ n: 60, u: "quintal" }, "bag", 80)!.n).not.toBe(60);
  });
  it("19 unknown package weight gives no number", () => {
    expect(baseOf({ n: 25, u: "bag" })).toEqual({ kind: "unknown", why: "needKg" });
    expect(v({ n: 25, u: "bag" })).toBeNull();
    expect(convertEntry({ n: 60, u: "quintal" }, "bag")).toBeNull();
    expect(v({ n: 25, u: "crate", kg: 0 })).toBeNull();               // zero-weight package refused
    expect(v({ n: -5, u: "kg" })).toBeNull();                         // negative refused
    expect(v({ n: 25, u: "bag", kg: 80, tareKg: 80 })).toBeNull();   // tare must be below the weight
  });
  it("20 storage and selling sums agree for the same physical quantity in any unit", () => {
    const st = { loss: 0.004, rent: 10, rate: 0.12 };
    const band = { mid: 0.05, q10: -0.02, q50: 0.05, q90: 0.1 };
    const a = receipt(P, qtyQuintals({ n: 60, u: "quintal" })!, band, 12, st);
    const b = receipt(P, qtyQuintals(bags(75, 80))!, band, 12, st);
    const c = receipt(P, qtyQuintals({ n: 6, u: "tonne" })!, band, 12, st);
    for (const r of [b, c]) { expect(r.net).toBeCloseTo(a.net, 6); expect(r.costs).toBeCloseTo(a.costs, 6); expect(r.sellNow).toBeCloseTo(a.sellNow, 6); }
    const e1 = earnings(30, qtyKg(bags(75, 80))!, { transport: 500, commissionPct: 2 });
    const e2 = earnings(30, qtyKg({ n: 6000, u: "kg" })!, { transport: 500, commissionPct: 2 });
    expect(e1.net).toBe(e2.net);
  });
});

describe("quantity: counts, volume, gross/tare, exact money", () => {
  it("count units stay counts unless the farmer gives a weight per unit", () => {
    expect(baseOf({ n: 100, u: "dozen" })).toEqual({ kind: "count", pieces: 1200 });
    expect(v({ n: 500, u: "piece" })).toBeNull();                    // pieces never become kg by themselves
    expect(convertEntry({ n: 500, u: "piece" }, "hundred")).toEqual({ n: 5, u: "hundred" });
    expect(convertEntry({ n: 500, u: "piece" }, "kg")).toBeNull();
    expect(v({ n: 100, u: "dozen", kg: 2.5 })).toBe(7500);           // 250 kg at Rs 30 a kg
  });
  it("volume never becomes weight", () => {
    expect(baseOf({ n: 2, u: "litre" })).toEqual({ kind: "volume", ml: 2000 });
    expect(convertEntry({ n: 2, u: "litre" }, "kg")).toBeNull();
    expect(convertEntry({ n: 2500, u: "ml" }, "litre")).toEqual({ n: 2.5, u: "litre" });
  });
  it("gross weight minus tare, loose kilos", () => {
    expect(qtyKg({ n: 10, u: "bag", kg: 80.5, tareKg: 0.5 })).toBe(800);
    expect(qtyKg({ n: 10, u: "bag", kg: 80, looseKg: 12.5 })).toBe(812.5);
  });
  it("money is exact to the paisa", () => {
    expect(valueRs(2183.33, 100)).toBe(2.18);                        // 100 g at Rs 2,183.33 / q = Rs 2.1833
    expect(valueRs(0.3, 1_000_000_000)).toBe(3000);                  // no float dust at 1,000 tonnes
    expect(valueRs(99999.99, 333)).toBe(333);                        // 333 g x 999.9999 paise/g = 33,299.99967 paise -> Rs 333.00
  });
  it("remembered per crop, old single quintal setting still read", () => {
    expect(entryFor({ qty: 60 }, "Paddy")).toEqual({ n: 60, u: "quintal" });
    expect(entryFor({ qty: 60, qtyBy: { Paddy: bags(25, 80) } }, "Paddy")).toEqual(bags(25, 80));
    expect(entryFor({ qtyBy: { Paddy: bags(25, 80) } }, "Maize")).toEqual({ n: 0, u: "bag" });   // nothing typed yet: bags (as farmers count), no amount assumed
    expect(entryLabel(bags(25, 80), "en")).toBe("25 bags of 80 kg");
    expect(entryLabel({ n: 1.5, u: "tonne" }, "en")).toBe("1.5 tonnes");
  });
});
