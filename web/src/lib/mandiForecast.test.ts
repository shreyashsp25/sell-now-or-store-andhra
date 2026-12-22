import { describe, expect, it } from "vitest";
import { pickMandiForecast, type MandiForecasts } from "./mandiForecast";
const fc = { mid: 2100, lo: 1900, hi: 2300, mae: 0.05, mae_nochange: 0.06, cover80: 0.8, n_test: 60 };
const all: MandiForecasts = { generated: "", rule: "", horizons: [7, 30], forecasts: { Paddy: {
  "M:Guntur": { level: "mandi", market: "Guntur", variety: null, last_date: "2026-12-20", last_price: 2000, fc: { "7": fc } },
  "V:Guntur|BPT": { level: "variety", market: "Guntur", variety: "BPT", last_date: "2026-12-20", last_price: 2050, fc: { "7": fc } } } } };
describe("mandi / variety forecast pick", () => {
  it("matches the market name with or without APMC; variety only by its own spellings", () => {
    expect(pickMandiForecast(all, "Paddy", "Guntur APMC")?.level).toBe("mandi");
    expect(pickMandiForecast(all, "Paddy", "Guntur", ["BPT"])?.variety).toBe("BPT");
    expect(pickMandiForecast(all, "Paddy", "Guntur", ["BPT 5204"])).toBeNull();   // generic BPT is not BPT 5204
    expect(pickMandiForecast(all, "Paddy", "Tenali")).toBeNull();
    expect(pickMandiForecast(null, "Paddy", "Guntur")).toBeNull();
  });
});
