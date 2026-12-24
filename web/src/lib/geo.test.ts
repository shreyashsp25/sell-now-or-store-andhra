import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { districtByName, currentForOld, modelArea, parentsOf, marketsFor, marketIdOf, type Master } from "./geo";

const M: Master = JSON.parse(readFileSync(new URL("../../public/data/master.json", import.meta.url), "utf8"));
const idx = JSON.parse(readFileSync(new URL("../../public/data/index.json", import.meta.url), "utf8"));
const OLD13 = ["Anantapur", "Chittor", "Cuddapah", "East Godavari", "Guntur", "Krishna", "Kurnool", "Nellore", "Prakasam", "Srikakulam", "Vijayanagaram", "Visakhapatnam", "West Godavari"];

describe("master geography (LGD)", () => {
  it("has exactly the 28 current districts, with unique LGD codes, Telugu names and mandal counts", () => {
    expect(M.districts).toHaveLength(28);
    expect(new Set(M.districts.map((d) => d.lgd)).size).toBe(28);
    for (const d of M.districts) { expect(d.te.length).toBeGreaterThan(1); expect(d.mandals).toBeGreaterThan(0); }
    expect(M.districts.reduce((a, d) => a + d.mandals, 0)).toBe(688);
    expect(M.districts.find((d) => d.lgd === "790")?.name).toBe("Markapuram");
    expect(M.districts.find((d) => d.lgd === "791")?.name).toBe("Polavaram");
  });
  it("lineage comes from mandals: Polavaram from old East Godavari, Bapatla from Guntur and Prakasam, Annamayya mostly Chittoor", () => {
    const by = (n: string) => M.districts.find((d) => d.name === n)!;
    expect(parentsOf(by("Polavaram"))).toEqual(["East Godavari"]);
    expect(by("Bapatla").old).toEqual({ Guntur: 12, Prakasam: 8 });
    expect(parentsOf(by("Annamayya"))[0]).toBe("Chittor");
    expect(Object.keys(by("Tirupati").old).sort()).toEqual(["Chittor", "Cuddapah", "Nellore"]);
    for (const d of M.districts) for (const o of Object.keys(d.old)) expect(OLD13).toContain(o);
  });
  it("resolves every district spelling met in Agmarknet and the old profile list", () => {
    const cases: [string, string][] = [["Chittor", "503"], ["Tirupathi", "752"], ["Anakapally", "744"], ["SPSR Nellore", "515"], ["Sri Potti Sriramulu Nellore", "515"],
      ["Dr.B.R.A.Konaseema", "747"], ["Dr. B.R. Ambedkar Konaseema", "747"], ["Anantapuramu", "502"], ["Ananthapuramu", "502"], ["YSR Kadapa", "504"],
      ["Vijayanagaram", "521"], ["Vizianagaram", "521"], ["NTR", "749"], ["Markapuram", "790"], ["Polavaram", "791"], ["791", "791"]];
    for (const [n, c] of cases) expect(districtByName(M, n)?.lgd, n).toBe(c);
    expect(districtByName(M, "Other")).toBeNull();
    expect(districtByName(M, "")).toBeNull();
  });
  it("an older district maps to the current district of the same name", () => {
    expect(currentForOld(M, "Kurnool")?.name).toBe("Kurnool");
    expect(currentForOld(M, "Chittor")?.name).toBe("Chittoor");
    expect(currentForOld(M, "Cuddapah")?.lgd).toBe("504");
    expect(currentForOld(M, "Nellore")?.lgd).toBe("515");
  });
  it("model area: the largest parent the crop has data for; marked inexact when the district came from two areas", () => {
    const bap = M.districts.find((d) => d.name === "Bapatla")!;
    expect(modelArea(bap, ["Guntur", "Prakasam"])).toEqual({ district: "Guntur", exact: false });
    expect(modelArea(bap, ["Prakasam"])).toEqual({ district: "Prakasam", exact: false });
    expect(modelArea(bap, ["Kurnool"])).toEqual({ district: null, exact: false });
    const gun = M.districts.find((d) => d.name === "Guntur")!;
    expect(modelArea(gun, ["Guntur"])).toEqual({ district: "Guntur", exact: true });
    expect(modelArea(null, ["Guntur"])).toEqual({ district: null, exact: false });
  });
});

describe("every crop x every district", () => {
  it("all 28 districts stay selectable for all crops, and each district's mandi list does not depend on the crop", () => {
    const crops: string[] = idx.crops.map((c: { name: string }) => c.name);
    expect(crops.length).toBeGreaterThan(0);            // 146 in the CI build; the local copy may be older
    for (const d of M.districts) {
      const base = marketsFor(M, d.lgd, null, new Set()).map((x) => x.id).sort();
      for (const c of crops) {
        const ids = marketsFor(M, d.lgd, c, new Set()).map((x) => x.id).sort();
        expect(ids).toEqual(base);                       // same mandis, only the order changes
      }
    }
  });
  it("mandis reporting the crop come first, then those that traded it, then the rest", () => {
    const g = M.districts.find((d) => d.name === "Guntur")!;
    const live = new Set([marketsFor(M, g.lgd, null, new Set()).at(-1)!.id]);
    const rows = marketsFor(M, g.lgd, "Paddy", live);
    expect(rows[0].status).toBe("now");
    const order = rows.map((r) => ({ now: 0, before: 1, none: 2 })[r.status]);
    expect([...order].sort()).toEqual(order);
  });
  it("live names find their mandi, including a name used in two districts", () => {
    expect(marketIdOf(M, "Madanapalli APMC", "Annamayya")).toBeTruthy();
    const a = marketIdOf(M, "Rompicherla APMC", "Chittor"), b = marketIdOf(M, "Rompicherla APMC", "Palnadu");
    expect(a && b && a !== b).toBe(true);
    expect(marketIdOf(M, "No Such Market", "Guntur")).toBeNull();
  });
});

describe("mandi map points (owner's report 25 Dec 2026)", () => {
  const km = (a: { lat?: number; lon?: number }, b: { lat?: number; lon?: number }) => {
    const r = Math.PI / 180, dl = (b.lat! - a.lat!) * r, dn = (b.lon! - a.lon!) * r;
    const h = Math.sin(dl / 2) ** 2 + Math.cos(a.lat! * r) * Math.cos(b.lat! * r) * Math.sin(dn / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
  };
  type P = { lat?: number; lon?: number };
  it("Parvathipuram and Madanapalle mandis are at their towns, which are their districts' centres", () => {
    const m = (n: string) => M.markets.find((x) => x.name === n) as unknown as P;
    const d = (n: string) => M.districts.find((x) => x.name === n) as unknown as P;
    expect(km(m("Parvathipuram"), d("Parvathipuram Manyam"))).toBeLessThan(5);
    expect(km(m("Madanapalli"), d("Annamayya"))).toBeLessThan(5);
    expect(km(d("Markapuram"), m("Markapur"))).toBeLessThan(5);
  });
  it("every mandi with a map point lies within 130 km of its own district's centre", () => {
    for (const x of M.markets as unknown as (P & { name: string; district: string })[]) {
      const d = M.districts.find((k) => k.lgd === x.district) as unknown as P | undefined;
      if (x.lat == null || !d || d.lat == null) continue;
      expect(km(x, d), x.name).toBeLessThan(130);
    }
  });
});
