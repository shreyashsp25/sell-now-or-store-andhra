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
    expect(varietyKey("Paddy", "B P T", defs)).toBe("bpt5204");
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
    const bpt = v.find((x) => x.key === "bpt5204")!;
    expect(bpt.price).toBe(2550); expect(bpt.scope).toBe("district"); expect(bpt.markets).toBe(2); expect(bpt.date).toBe("2026-12-16");
    const m = v.find((x) => x.key === "mtu1001")!;
    expect(m.scope).toBe("state"); expect(m.price).toBe(2420); expect(m.date).toBe("2026-12-16");
    const swarna = v.find((x) => x.key === "mtu7029")!;
    expect(swarna.price).toBeNull(); expect(swarna.date).toBeNull();
    expect(v.findIndex((x) => x.key === UNNAMED_KEY)).toBeGreaterThan(v.findIndex((x) => x.key === "mtu1001"));
    expect(v.findIndex((x) => x.price == null)).toBeGreaterThan(v.findIndex((x) => x.key === UNNAMED_KEY));
    expect(onlyVariety(live, "Paddy", "bpt5204", defs)).toHaveLength(3);
    expect(onlyVariety(live, "Paddy", null, defs)).toHaveLength(6);
  });
  it("has Telugu names for every catalogue variety", () => {
    for (const c of ["Paddy", "Dry Chillies", "Cotton", "Banana", "Mango", "Jaggery"]) for (const d of catalogFor(c)) expect(d.name_te.length).toBeGreaterThan(0);
  });
});
