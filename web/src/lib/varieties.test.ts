import { describe, expect, it } from "vitest";
import { catalogFor, onlyVariety, varietyKey, varietyPrices, UNNAMED_KEY } from "./varieties";
import type { LivePrice } from "./live";

const P = (market: string, old: string | null, date: string, modal: number, variety: string): LivePrice =>
  ({ market, district: old ?? "X", oldDistrict: old, date, modal, min: modal - 100, max: modal + 100, variety, grade: "FAQ" });

describe("varieties", () => {
  const defs = catalogFor("Paddy");
  it("merges the mandis' spellings of one variety", () => {
    expect(varietyKey("Paddy", "1001", defs)).toBe("mtu1001");
    expect(varietyKey("Paddy", "MTU-1001", defs)).toBe("mtu1001");
    expect(varietyKey("Paddy", "B P T", defs)).toBe("bpt");          // a trade label: not assumed to be BPT 5204
    expect(varietyKey("Paddy", "BPT 5204", defs)).toBe("bpt5204");
    expect(varietyKey("Paddy", "Samba Masuri", defs)).toBe("bpt5204");
    expect(varietyKey("Paddy", "Sona Masuri (OLD)", defs)).toBe("sona-masuri");
    expect(varietyKey("Paddy", "Paddy", defs)).toBe(UNNAMED_KEY);
    expect(varietyKey("Paddy", "Other", defs)).toBe(UNNAMED_KEY);
    expect(varietyKey("Paddy", "Annapoorna", defs)).toBe("raw:Annapoorna");
  });
  it("gives each variety its own price: district first, else all Andhra, never another variety's", () => {
    const live = [
      P("Tenali", "Guntur", "2026-12-16", 2500, "B P T"), P("Ponnur", "Guntur", "2026-12-16", 2600, "BPT"),
      P("Tenali", "Guntur", "2026-12-15", 9999, "B P T"),               // older day: not used
      P("Kakinada", "East Godavari", "2026-12-14", 2400, "1001"), P("Rajahmundry", "East Godavari", "2026-12-16", 2440, "MTU-1001"),
      P("Tenali", "Guntur", "2026-12-16", 2441, "Paddy"),
    ];
    const v = varietyPrices(live, "Paddy", "Guntur", defs);
    const bpt = v.find((x) => x.key === "bpt")!;
    expect(bpt.price).toBe(2550); expect(bpt.scope).toBe("district"); expect(bpt.markets).toBe(2); expect(bpt.date).toBe("2026-12-16");
    const m = v.find((x) => x.key === "mtu1001")!;
    expect(m.scope).toBe("state"); expect(m.price).toBe(2420); expect(m.date).toBe("2026-12-16");
    const swarna = v.find((x) => x.key === "mtu7029")!;
    expect(swarna.price).toBeNull(); expect(swarna.date).toBeNull();
    expect(v.findIndex((x) => x.key === UNNAMED_KEY)).toBeGreaterThan(v.findIndex((x) => x.key === "mtu1001"));
    expect(v.findIndex((x) => x.price == null)).toBeGreaterThan(v.findIndex((x) => x.key === UNNAMED_KEY));
    expect(onlyVariety(live, "Paddy", "bpt", defs)).toHaveLength(3);
    expect(onlyVariety(live, "Paddy", "bpt5204", defs)).toHaveLength(0);   // BPT 5204 never borrows the plain "BPT" rows
    expect(onlyVariety(live, "Paddy", null, defs)).toHaveLength(6);
  });
  it("has Telugu names for every catalogue variety", () => {
    for (const c of ["Paddy", "Dry Chillies", "Cotton", "Banana", "Mango", "Jaggery"]) for (const d of catalogFor(c)) expect(d.name_te.length).toBeGreaterThan(0);
  });
});

describe("price tiers keep the kinds of price apart", () => {
  const vp = (price: number | null, scope: "district" | "state" | null) => ({ key: "k", name_en: "K", name_te: "K", price, date: price ? "2026-12-15" : null, scope, markets: 1, min: null, max: null, latest: [], spellings: [] });
  const st = (last: number | null, ref: number | null) => ({ variety_key: "k", last_date: last ? "2024-03-01" : null, last_modal: last, last_market: "M", last_district: "Guntur", n_obs: 5,
    ref_state: ref ? "Telangana" : null, ref_market: ref ? "Warangal" : null, ref_date: ref ? "2026-12-10" : null, ref_modal: ref, recovery: null });
  it("exact > nearby > last > other state > none", async () => {
    const { priceTier } = await import("./varieties");
    expect(priceTier(vp(2400, "district"), st(2000, 2100))).toBe("exact");
    expect(priceTier(vp(2400, "state"), st(2000, 2100))).toBe("nearby");
    expect(priceTier(vp(null, null), st(2000, 2100))).toBe("last");
    expect(priceTier(vp(null, null), st(null, 2100))).toBe("other-state");
    expect(priceTier(vp(null, null), st(null, null))).toBe("none");
    expect(priceTier(undefined, undefined)).toBe("none");
  });
  it("favourites and recent varieties are kept per crop", async () => {
    const m = new Map<string, string>();
    Object.assign(globalThis, { localStorage: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) } });
    const { toggleFavVariety, favVarieties, rememberVariety, recentVarieties } = await import("./varieties");
    toggleFavVariety("Paddy", "bpt5204"); toggleFavVariety("Paddy", "mtu1010");
    expect(favVarieties("Paddy")).toEqual(["mtu1010", "bpt5204"]); expect(favVarieties("Rice")).toEqual([]);
    toggleFavVariety("Paddy", "mtu1010"); expect(favVarieties("Paddy")).toEqual(["bpt5204"]);
    for (const k of ["a", "b", "c", "a", "d", "e", "f"]) rememberVariety("Paddy", k);
    expect(recentVarieties("Paddy")).toEqual(["f", "e", "d", "a", "c"]);
  });
});
