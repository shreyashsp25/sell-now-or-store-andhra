import { describe, it, expect } from "vitest";
import { robust, score, summarise, type Evidence } from "./priceSource";

const T = "2026-12-19";
const ev = (o: Partial<Evidence>): Evidence => ({ category: "official_quote", perQuintal: 2400, date: T, source: "s", sourceId: "s", verified: true, ...o });

describe("price source selection", () => {
  it("never mixes categories", () => {
    const s = summarise([ev({}), ev({ category: "buyer_offer", perQuintal: 2600, sourceId: "a" }), ev({ category: "buyer_offer", perQuintal: 2620, sourceId: "b" }),
      ev({ category: "buyer_offer", perQuintal: 2580, sourceId: "c" }), ev({ category: "msp", perQuintal: 2369, sourceId: "gov" })], T);
    const cats = s.map((x) => x.category);
    expect(new Set(cats).size).toBe(cats.length);
    expect(s.find((x) => x.category === "buyer_offer")!.mid).toBe(2600);
    expect(s.find((x) => x.category === "official_quote")!.mid).toBe(2400);
  });
  it("private evidence needs 3 independent sources; one person posting many rows counts once", () => {
    const spam = [1, 2, 3, 4, 5].map((i) => ev({ category: "completed_sale", perQuintal: 9000, sourceId: "same-user", date: `2026-12-1${i}` }));
    expect(summarise(spam, T).find((x) => x.category === "completed_sale")).toBeUndefined();
    const ok = ["u1", "u2", "u3"].map((u, i) => ev({ category: "completed_sale", perQuintal: 2500 + i * 20, sourceId: u }));
    expect(summarise([...spam, ...ok], T).find((x) => x.category === "completed_sale")!.sources).toBe(4);
  });
  it("outliers (coordinated false prices) are dropped from the range", () => {
    const r = robust([2400, 2420, 2450, 2410, 2430, 9000]);
    expect(r.kept).not.toContain(9000);
    expect(r.median).toBe(2420);
  });
  it("government quotes have no automatic priority over fresh verified sales", () => {
    const sale = score(ev({ category: "completed_sale", sameDistrict: true }), T);
    const gov = score(ev({ category: "official_quote", sameDistrict: true, date: "2026-12-15" }), T);
    expect(sale.score).toBeGreaterThan(gov.score);
  });
  it("unverified evidence ranks low; expired offers are dropped; old history ranks lowest", () => {
    expect(score(ev({ category: "completed_sale", verified: false }), T).score).toBeLessThan(score(ev({}), T).score);
    expect(score(ev({ category: "buyer_offer", validUntil: "2026-12-18" }), T).score).toBe(0);
    expect(score(ev({ category: "historical", date: "2011-05-17" }), T).score).toBeLessThan(0.1);
  });
  it("the right variety ranks above another variety's price", () => {
    const want = { variety: "bpt5204" };
    expect(score(ev({ variety: "bpt5204" }), T, want).score).toBeGreaterThan(score(ev({ variety: "bpt" }), T, want).score);
  });
});
