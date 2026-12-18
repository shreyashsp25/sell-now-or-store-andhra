import { describe, expect, it } from "vitest";
import { STRINGS } from "./i18n";

const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
describe("translations", () => {
  const entries = Object.entries(STRINGS);
  it("every string has English and Telugu text", () => {
    const missing = entries.filter(([, v]) => !Array.isArray(v) || v.length !== 2 || !v[0]?.trim() || !v[1]?.trim()).map(([k]) => k);
    expect(missing).toEqual([]);
  });
  it("English and Telugu use the same {placeholders}", () => {
    const bad = entries.filter(([, v]) => ph(v[0]) !== ph(v[1])).map(([k, v]) => `${k}: ${ph(v[0])} | ${ph(v[1])}`);
    expect(bad).toEqual([]);
  });
  it("unit, rule and monitor strings are in Telugu script", () => {
    const te = /[\u0C00-\u0C7F]/;
    const keys = Object.keys(STRINGS).filter((k) => /^(unit|ua|ur|calcDed)/.test(k) && k !== "unitKgPh");
    expect(keys.length).toBeGreaterThan(40);
    expect(keys.filter((k) => !te.test(STRINGS[k][1]))).toEqual([]);
  });
});
