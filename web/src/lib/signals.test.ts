import { describe, it, expect } from "vitest";
import { fill, pick, type Signal } from "./signals";

describe("market signals", () => {
  it("fills placeholders and rounds numbers", () => {
    expect(fill("Rain {mm} mm in {district}", { mm: 72.46, district: "Guntur" })).toBe("Rain 72 mm in Guntur");
    expect(fill("{pct}% higher", { pct: 4.26 })).toBe("4.3% higher");
  });
  it("missing values never print as 0", () => {
    expect(fill("Up {pct}% in {month}", { pct: null, month: "Nov" })).toBe("Up % in Nov");
    expect(fill("{x} today", {})).toBe("today");
  });
  it("drops unknown keys and keeps at most three", () => {
    const s = (key: string): Signal => ({ key, params: {}, source: "x", as_of: "2026-12-19" });
    expect(pick([s("sig_heat"), s("made_up"), s("sig_fx_weak"), s("sig_policy"), s("sig_official")]).map((x) => x.key))
      .toEqual(["sig_heat", "sig_fx_weak", "sig_policy"]);
  });
});
