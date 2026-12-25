import { describe, expect, it } from "vitest";
import { alertHit, bestMandis, latestAndJump, mandiPrices, netProceeds, newestPerMarket, oddPrices, priceMove, roadKm, whyChanged } from "./market";
import type { LivePrice } from "./live";
const R = (market: string, d: string | null, date: string, modal: number, variety = "Local", grade = "FAQ"): LivePrice =>
  ({ market, district: d ?? "", oldDistrict: d, date, modal, min: null, max: null, variety, grade });
const rows = [R("A", "Guntur", "2026-11-10", 2000), R("A", "Guntur", "2026-12-06", 2200), R("A", "Guntur", "2026-12-14", 2300), R("A", "Guntur", "2026-12-15", 2400)];
describe("market", () => {
  it("moves: last report, a week, a month", () => {
    const m = priceMove(rows)!;
    expect(m.now).toBe(2400); expect(m.prev!.value).toBe(2300); expect(m.week!.value).toBe(2200); expect(m.week!.pct).toBeCloseTo(9.09, 1);
    expect(m.month!.value).toBe(2000); expect(m.month!.pct).toBeCloseTo(20, 6);
  });
  it("why: same move across Andhra vs only here", () => {
    const others = [R("B", "Kurnool", "2026-12-06", 2000), R("B", "Kurnool", "2026-12-15", 2200)];
    const w = whyChanged(rows, [...rows, ...others], {});
    expect(w[0].key).toBe("whyRose"); expect(w.some((x) => x.key === "whyStateToo")).toBe(true);
    const w2 = whyChanged(rows, [...rows, R("B", "Kurnool", "2026-12-06", 2000), R("B", "Kurnool", "2026-12-15", 1900)], {});
    expect(w2.some((x) => x.key === "whyOnlyHere")).toBe(true);
  });
  it("best mandi: trip cost shared over the load, local first when equal", () => {
    expect(roadKm("Guntur", "Guntur")).toBe(0);
    const km = roadKm("Guntur", "Krishna")!; expect(km).toBeGreaterThan(30); expect(km).toBeLessThan(60);
    const b = bestMandis([R("Local", "Guntur", "2026-12-15", 2400), R("Far", "Krishna", "2026-12-15", 2450)], "Guntur", 40, 20);
    const far = b.find((x) => x.market === "Far")!;
    expect(far.travelQ).toBeCloseTo(km * 40 / 20, 6); expect(far.netQ).toBeCloseTo(2450 - km * 2, 6);
    expect(b[0].market).toBe(far.netQ > 2400 ? "Far" : "Local");
    expect(bestMandis(rows, "Guntur", 40, 0)).toEqual([]);
  });
  it("alerts in any unit are kept per quintal: changing the unit cannot trigger them", () => {
    const a = { crop: "Paddy", variety: null, district: null, direction: "above" as const, target_rs_q: 2500 / 0.8, unit: "bag", unit_kg: 80 };
    expect(alertHit(a, 3000)).toBe(false); expect(alertHit(a, 3125)).toBe(true);
  });
});
describe("sudden change alerts", () => {
  it("compares the latest report day with 6-10 days before; the unit never matters", () => {
    const r = latestAndJump([{ day: "2026-12-05", p: 2000 }, { day: "2026-12-06", p: 2000 }, { day: "2026-12-15", p: 2300 }, { day: "2026-12-15", p: 2100 }])!;
    expect(r.now).toBe(2200); expect(r.pct).toBeCloseTo(10, 6);
    const a = { crop: "Paddy", variety: null, district: null, direction: "jump" as const, target_rs_q: 10, unit: "percent", unit_kg: null };
    expect(alertHit(a, r.now, r.pct)).toBe(true);
    expect(alertHit({ ...a, target_rs_q: 12 }, r.now, r.pct)).toBe(false);
    expect(alertHit(a, 2200, -11)).toBe(true);
    expect(latestAndJump([{ day: "2026-12-15", p: 2000 }])!.pct).toBeNull();
  });
});
describe("net proceeds (Prompt 4)", () => {
  it("subtracts each cost once; trips follow vehicle capacity; ranking is by net, not price", () => {
    const n = netProceeds(2000, 20, 50, 30, { vehicleQ: 8, returnTrip: true, commissionPct: 2, feePct: 1, handlingPerQ: 10, wastagePct: 1 });
    expect(n.trips).toBe(3);                                   // 20 q in an 8 q vehicle
    expect(n.saleable).toBeCloseTo(19.8, 6);
    expect(n.gross).toBeCloseTo(39600, 6);
    expect(n.shares).toBeCloseTo(1188, 6);                     // 3% of the sale
    expect(n.handling).toBeCloseTo(200, 6);
    expect(n.travel).toBeCloseTo(50 * 30 * 3 * 2, 6);
    expect(n.net).toBeCloseTo(39600 - 1188 - 200 - 9000, 6);
    // a higher price far away loses to the local market once the trips are paid
    const b = bestMandis([R("Local", "Guntur", "2026-12-15", 2400), R("Far", "Kurnool", "2026-12-15", 2500)], "Guntur", 40, 30, 7, { vehicleQ: 10, returnTrip: true });
    expect(b[0].market).toBe("Local"); expect(b[1].distKind).toBe("estimated_road"); expect(b[0].distKind).toBe("same_district");
    expect(b[1].gainTotal).toBeLessThan(0); expect(b[1].trips).toBe(3);
  });
});

describe("one price per mandi, odd prices (re-test 25 Dec 2026: 4, 88, 89)", () => {
  it("a mandi shows only its newest report day, as the median of that day", () => {
    const r = [R("Machilipatnam", "Krishna", "2026-12-22", 3376), R("Machilipatnam", "Krishna", "2026-12-24", 3213),
               R("Guntur", "Guntur", "2026-12-24", 22000), R("Guntur", "Guntur", "2026-12-24", 27000, "Teja"), R("Guntur", "Guntur", "2026-12-24", 21000, "Byadgi")];
    expect(newestPerMarket(r).filter((x) => x.market === "Machilipatnam").map((x) => x.modal)).toEqual([3213]);
    const m = Object.fromEntries(mandiPrices(r).map((x) => [x.market, x.modal]));
    expect(m.Machilipatnam).toBe(3213);
    expect(m.Guntur).toBe(22000);   // the day's median, not the ₹27,000 top lot
  });
  it("a price more than 35% from the middle of the others is odd; with fewer than 3 prices nothing is", () => {
    const ps = [2445, 2440, 2450, 2460, 3400];
    expect([...oddPrices(ps, (x) => x)]).toEqual([3400]);
    expect([...oddPrices([3800, 6600, 6700, 6900], (x) => x)]).toEqual([3800]);
    expect(oddPrices([2445, 3400], (x) => x).size).toBe(0);
  });
  it("best mandi never picks an odd price", () => {
    const r = ["A", "B", "C", "D"].map((m) => R(m, "Guntur", "2026-12-24", 2445)).concat([R("Kakinada (Urban)", "East Godavari", "2026-12-24", 3400)]);
    const list = bestMandis(r, "Guntur", 0, 10);
    expect(list[0].market).not.toBe("Kakinada (Urban)");
    expect(list.find((o) => o.market === "Kakinada (Urban)")?.odd).toBe(true);
  });
});
