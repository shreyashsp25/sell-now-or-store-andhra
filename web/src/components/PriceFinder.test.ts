import { describe, it, expect } from "vitest";
import { bestQuote, isStale, type Discovery, type Quote } from "./PriceFinder";

const q = (level: Quote["level"], date: string, kind?: Quote["kind"]): Quote =>
  ({ level, date, kind, window: "", modal: 1000, state: "Andhra Pradesh", source: "agmarknet", scope: "variety" });

describe("stale history is never the answer", () => {
  it("a quote older than 365 days is stale", () => {
    expect(isStale(q("F", "2019-03-01"), "2026-12-18")).toBe(true);
    expect(isStale(q("F", "2025-12-17"), "2026-12-18")).toBe(true);
    expect(isStale(q("F", "2025-12-19"), "2026-12-18")).toBe(false);
    expect(isStale(q("B", "2026-12-10"), "2026-12-18")).toBe(false);
    expect(isStale(null, "2026-12-18")).toBe(false);
  });
  it("bestQuote prefers a recent level over history and skips previous-season lines", () => {
    const d: Discovery = { best: "C", quotes: [q("F", "2018-01-01"), q("C", "2026-12-01"), q("F", "2026-01-01", "previous_season")] };
    expect(bestQuote(d)?.level).toBe("C");
    const h: Discovery = { best: "F", quotes: [q("F", "2018-01-01"), q("H", "2026-12-17")] };
    expect(bestQuote(h)?.level).toBe("F");
    expect(isStale(bestQuote(h), "2026-12-18")).toBe(true);
  });
});
