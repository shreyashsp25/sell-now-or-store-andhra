import { describe, expect, it } from "vitest";
import { storageFor } from "./storage";
import { netGain, breakEven, receipt } from "./forecast";
import type { Index } from "./data";
import type { CropDoc } from "./forecast";

const doc = { storage: { "Home storage in bags": { loss: 0.25, rent: 0, rate: 7, weather: "durable", loss_src: "CIPHET", rent_src: "none" },
  Warehouse: { loss: 0.05, rent: 10, rate: 7, weather: "warehouse", loss_src: "CIPHET", rent_src: "CWC" } } } as unknown as CropDoc;
const idx = { weather: { source: "", updated: "", forecast: true, districts: { Guntur: { week: { t: 30, rh: 85, rain_mm: 40, rain_days: 3, tmax: 33 }, usual_t: 27, usual_rh: 75,
  alerts: ["rain", "humid"], mult: { durable: { "4": 2, "8": 1.5, "12": 1.2 }, warehouse: { "4": 1.5, "8": 1.2, "12": 1.1 } } } } },
  local_rents: { Guntur: { Durable: { Warehouse: { rent: 18, n: 4 } } } } } as unknown as Index;

describe("storage costs", () => {
  it("uses research numbers and the district weather", () => {
    const i = storageFor(idx, doc, "Durable", "Guntur", "Home storage in bags", [9, 9, 9]);
    expect(i.st.loss).toBeCloseTo(0.0025);
    expect(i.st.lossByH![4]).toBeCloseTo(0.005);
    expect(i.st.lossByH![12]).toBeCloseTo(0.003);
    expect(i.rentFrom).toBe("none");
  });
  it("prefers farmers' rents, then the farmer's own rent", () => {
    expect(storageFor(idx, doc, "Durable", "Guntur", "Warehouse", [0, 0, 0]).st.rent).toBe(18);
    expect(storageFor(idx, doc, "Durable", "Kurnool", "Warehouse", [0, 0, 0]).rentFrom).toBe("official");
    const own = storageFor(idx, doc, "Durable", "Guntur", "Warehouse", [0, 0, 0], 25);
    expect(own.st.rent).toBe(25); expect(own.rentFrom).toBe("yours");
  });
  it("adds how pest damage grows with storage time", () => {
    const d2 = { storage: { "Home storage in bags": { loss: 0.2, rent: 0, rate: 7, weather: "pulse", loss_src: "CIPHET+NABCONS", rent_src: "none", growth: { "4": 1, "8": 1.35, "12": 1.7 } } } } as unknown as CropDoc;
    const noWx = storageFor({} as Index, d2, "Durable", "Guntur", "Home storage in bags", [0, 0, 0]);
    expect(noWx.st.lossByH![4]).toBeCloseTo(0.002); expect(noWx.st.lossByH![12]).toBeCloseTo(0.0034);
  });
  it("falls back to the old numbers without weather or crop storage data", () => {
    const i = storageFor({} as Index, null, null, "Guntur", "Warehouse", [0.5, 10, 7]);
    expect(i.st).toEqual({ loss: 0.005, rent: 10, rate: 0.07 }); expect(i.mult).toBeNull();
  });
  it("more loss in damp weather makes storing pay less", () => {
    const base = { loss: 0.01, rent: 10, rate: 0.07 };
    const wet = { ...base, lossByH: { 4: 0.03, 8: 0.03, 12: 0.03 } };
    expect(netGain(2000, 0.05, 8, wet)).toBeLessThan(netGain(2000, 0.05, 8, base));
    expect(breakEven(2000, 8, wet)).toBeGreaterThan(breakEven(2000, 8, base));
    const b = { mid: 0.05, q10: 0, q50: 0.05, q90: 0.1 };
    expect(receipt(2000, 10, b, 8, wet).left).toBeLessThan(receipt(2000, 10, b, 8, base).left);
  });
});
