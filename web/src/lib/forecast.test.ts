import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { farmerForecast, isoWeek, decide, chanceAbove, netGain, breakEven, type CropDoc } from "./forecast";

const root = join(__dirname, "..", "..");
const fixtures: any[] = JSON.parse(readFileSync(join(__dirname, "__fixtures__", "forecasts.json"), "utf8"));
const docs = new Map<string, CropDoc>();
const doc = (slug: string) => {
  if (!docs.has(slug)) docs.set(slug, JSON.parse(readFileSync(join(root, "public", "data", "crops", `${slug}.json`), "utf8")));
  return docs.get(slug)!;
};

describe("farmer forecast matches the Python reference", () => {
  it(`all ${fixtures.length} reference cases`, () => {
    let worst = 0;
    for (const f of fixtures) {
      const r = farmerForecast(doc(f.crop), f.district, f.date, f.price);
      worst = Math.max(worst, Math.abs(r.normal / f.normal - 1), Math.abs(r.gap - f.gap));
      for (const h of ["4", "8", "12"] as const)
        for (const k of ["mid", "q10", "q50", "q90"] as const)
          worst = Math.max(worst, Math.abs((r.fc as any)[h][k] - f.fc[h][k]));
    }
    expect(worst).toBeLessThan(1e-9);
  });
});

describe("dates", () => {
  it("ISO week numbers", () => {
    const cases: [string, number][] = [["2026-01-01", 1], ["2025-12-29", 1], ["2027-01-01", 53], ["2026-12-16", 51],
      ["2021-01-03", 53], ["2024-12-30", 1], ["2020-06-15", 25]];
    for (const [d, w] of cases) expect(isoWeek(Date.parse(d + "T00:00:00Z"))).toBe(w);
  });
});

describe("decision maths", () => {
  const st = { loss: 0.015, rent: 10, rate: 0.07 };
  it("break-even change gives zero gain", () => {
    for (const h of [4, 8, 12]) expect(Math.abs(netGain(2000, breakEven(2000, h, st), h, st))).toBeLessThan(1e-9);
  });
  it("chance is the probability above the threshold", () => {
    const b = { mid: 0.05, q10: -0.05, q50: 0.05, q90: 0.15 };
    expect(chanceAbove(b, 0.05)).toBeCloseTo(0.5, 6);
    expect(chanceAbove(b, -0.05)).toBeCloseTo(1 - (0.1 - 0.005) / 0.99, 6);
    expect(chanceAbove(b, 1)).toBe(0);
    expect(chanceAbove(b, -1)).toBe(1);
  });
  const fc = (mid: number, w = 0.1) => ({ mid, q10: mid - w, q50: mid, q90: mid + w });
  const F = (b4: ReturnType<typeof fc>, b8: ReturnType<typeof fc>, b12: ReturnType<typeof fc>) => ({ fc: { 4: b4, 8: b8, 12: b12 }, normal: 2000, gap: 0, ref: 2000 });
  const cheap = { loss: 0, rent: 0, rate: 0 };
  it("stores when the gain is worth it and likely", () => {
    const d = decide(2000, F(fc(0.05, 0.02), fc(0.08, 0.03), fc(0.10, 0.04)), cheap);
    expect(d.why).toBe("store"); expect(d.best.label).toBe(12);
  });
  it("sells when the gain is too small (under 1% of value)", () => {
    const d = decide(2000, F(fc(0.004, 0.001), fc(0.005, 0.001), fc(0.006, 0.001)), cheap);
    expect(d.why).toBe("noGain"); expect(d.best.label).toBe("sell");
  });
  it("sells when storing pays in fewer than 6 of 10 cases", () => {
    const d = decide(2000, F(fc(0.02, 0.3), fc(0.03, 0.4), fc(0.04, 0.5)), cheap);
    expect(d.best.gainPerQ).toBe(0); expect(d.why).toBe("risky");
  });
  it("respects when the farmer needs the money", () => {
    const f = F(fc(0.001, 0.001), fc(0.08, 0.03), fc(0.10, 0.04));
    expect(decide(2000, f, cheap, 4).why).toBe("needMoney");
    expect(decide(2000, f, cheap, 0).why).toBe("needMoney");
    expect(decide(2000, f, cheap, 8).best.label).toBe(8);
  });
  it("chooses selling when every storage option loses", () => {
    const flat = { mid: 0, q10: -0.1, q50: 0, q90: 0.1 };
    const d = decide(2000, { fc: { 4: flat, 8: flat, 12: flat }, normal: 2000, gap: 0, ref: 2000 }, st);
    expect(d.best.label).toBe("sell");
  });
});

describe("every crop in the app has the data its screen needs", () => {
  const index = JSON.parse(readFileSync(join(root, "public", "data", "index.json"), "utf8"));
  it(`${index.crops.length} crops`, () => {
    const names = new Set<string>();
    for (const c of index.crops) {
      expect(names.has(c.name)).toBe(false); names.add(c.name);
      expect(["full", "caution", "prices"]).toContain(c.tier);
      expect(c.te.length).toBeGreaterThan(0); expect(c.icon.length).toBeGreaterThan(0);
      const d = doc(c.slug);
      expect(d.crop).toBe(c.name); expect(d.tier).toBe(c.tier);
      const active = d.active ?? d.codes;
      expect(active.length).toBeGreaterThan(0);
      for (const a of active) expect(d.codes).toContain(a);
      if (c.tier === "prices") { expect(Object.keys(d.models).length).toBe(0); continue; }
      for (const h of ["4", "8", "12"]) expect(Object.keys(d.models[h]).sort()).toEqual(["0.1", "0.5", "0.9"]);
      // a forecast works today for every district shown
      for (const a of active) {
        const s = d.series[a].filter((v: number | null) => v != null) as number[];
        const r = farmerForecast(d, a, "2026-12-14", s[s.length - 1]);
        expect(Number.isFinite(r.fc[12].mid)).toBe(true);
        expect(r.gap).toBeLessThan(2);     // the last price is recent, not years old
      }
    }
  });
});
import { breakEvenPrice } from "./forecast";
describe("break-even price (Prompt 4 formula)", () => {
  it("equals the log break-even without selling costs and counts selling costs once", () => {
    const st = { loss: 0.01, rent: 20, rate: 0.12 };
    const p = 2500, h = 8;
    const viaLog = p * Math.exp(breakEven(p, h, st));
    expect(breakEvenPrice(p, 25 * 0.8, h, st)).toBeCloseTo(viaLog, 6);         // 25 bags of 80 kg = 20 q
    // same selling cost now and later: the break-even moves by exactly that cost spread over the quantity left
    const withCost = breakEvenPrice(p, 20, h, st, 50, 50);
    const left = 20 * (1 - 0.01) ** (8 * 7 / 30.4375);
    expect(withCost).toBeCloseTo(viaLog + (-50 * 20 + 50 * 20) / left, 6);
    expect(breakEvenPrice(p, 20, h, { loss: 1, rent: 0, rate: 0 })).toBe(Infinity);
  });
});

describe("a buyer's offer above the mandi (re-test 25 Dec 2026: 84)", () => {
  const st = { loss: 0.015, rent: 10, rate: 0.07 };
  it("storing is valued from the mandi price, selling now at the offer", () => {
    // chilli: mandi ₹22,000, offer ₹27,000, flat forecast: storing would have to beat ₹27,000 from a ₹22,000 market
    const fromMandi = netGain(22000, 0, 4, st, 27000), fromOffer = netGain(27000, 0, 4, st);
    expect(fromMandi).toBeLessThan(fromOffer);
    expect(fromMandi).toBeLessThan(-5000);   // about ₹5,000 worse than taking the offer, before costs
  });
  it("without an offer nothing changes (same numbers as the pipeline's backtest)", () => {
    expect(netGain(2441, 0.02, 8, st, 2441)).toBe(netGain(2441, 0.02, 8, st));
    expect(breakEven(2441, 8, st, 2441)).toBe(breakEven(2441, 8, st));
  });
});
