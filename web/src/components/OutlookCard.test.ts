import { describe, it, expect } from "vitest";
import { pickGeo } from "./OutlookCard";
import { breakEven, netGain, type Outlook } from "../lib/forecast";

const fc = (ok: boolean) => ({ "7": { lo: 0.95, mid: 1.01, hi: 1.06, ok }, "30": { lo: 0.9, mid: 1.03, hi: 1.12, ok } });
const o = (geos: [string, 0 | 1 | 2 | 3, boolean][]): Outlook => ({ version: "t", made: "", rule: "", scores: [],
  geos: geos.map(([geo, level, ok]) => ({ geo, level, date: "2026-12-16", price: 2500, fc: fc(ok) })) });

describe("outlook geography: closest tested one, never a silent swap", () => {
  it("own district first, then Andhra, then neighbouring states, then all-India", () => {
    expect(pickGeo(o([["West Godavari", 0, true], ["AP", 1, true]]), "West Godavari")?.geo).toBe("West Godavari");
    expect(pickGeo(o([["West Godavari", 0, false], ["AP", 1, true]]), "West Godavari")?.geo).toBe("AP");
    expect(pickGeo(o([["ST:Punjab", 2, true], ["ST:Karnataka", 2, true], ["IN", 3, true]]), "Krishna")?.geo).toBe("ST:Karnataka");
    expect(pickGeo(o([["ST:Punjab", 2, true], ["IN", 3, true]]), "Krishna")?.geo).toBe("IN");
    expect(pickGeo(o([["ST:Punjab", 2, true]]), "Krishna")?.geo).toBe("ST:Punjab");
  });
  it("nothing tested: no geography, so no number is shown", () => {
    expect(pickGeo(o([["AP", 1, false], ["IN", 3, false]]), "Krishna")).toBeNull();
    expect(pickGeo(undefined, "Krishna")).toBeNull();
  });
  it("modelled crops only take the horizons their own model lacks", () => {
    expect(pickGeo(o([["AP", 1, true]]), "Krishna", [1, 3])).toBeNull();     // only 7 and 30 days in this outlook
  });
  it("break-even: storing exactly at the break-even rise gains nothing", () => {
    const st = { loss: 0.004, rent: 10, rate: 0.12 };
    for (const h of [4, 8, 12]) expect(Math.abs(netGain(2400, breakEven(2400, h, st), h, st))).toBeLessThan(1e-9);
  });
});
