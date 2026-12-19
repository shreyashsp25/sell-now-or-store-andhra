import { describe, it, expect } from "vitest";
import { parseObsCsv } from "./AdminNetwork";

const H = "provider_id,source_url,observed_date,commodity,variety_raw,location,price_min,price_max,unit,unit_kg,price_category,transaction_status,evidence";
describe("private observation CSV import", () => {
  it("keeps the original unit and converts to per quintal only with a stated unit weight", () => {
    const { rows, errors } = parseObsCsv(`${H}\nnews_media,https://x.test/a,2026-12-18,Paddy,BPT,Bapatla,1400,1600,bag,75,private_trader_buying_quotation,news_report,"Rs 1,400-1,600 per 75 kg bag"`);
    expect(errors).toEqual([]);
    expect(rows[0].unit).toBe("bag"); expect(rows[0].price_per_quintal_min).toBeCloseTo(1866.67, 2); expect(rows[0].price_per_quintal_max).toBeCloseTo(2133.33, 2);
    expect(rows[0].verification).toBe("unverified"); expect(rows[0].permission).toBe("internal_only"); expect(rows[0].channel).toBe("admin_import");
    expect(rows[0].evidence).toBe("Rs 1,400-1,600 per 75 kg bag");
  });
  it("no unit weight: no per-quintal figure is invented", () => {
    const { rows } = parseObsCsv(`${H}\nindiamart,https://x.test/b,2026-12-18,Tomato,,Madanapalle,,,crate,,seller_asking_price,advertisement,"Rs 1200 per crate"`.replace(",,,crate", ",1200,,crate"));
    expect(rows[0].price_per_quintal_min).toBeUndefined();
  });
  it("rejects rows without a date, a price or the required columns", () => {
    expect(parseObsCsv(`${H}\nx,u,18/12/2026,Paddy,,,1,2,kg,1,msp,news_report,e`).errors[0]).toMatch(/YYYY-MM-DD/);
    expect(parseObsCsv(`${H}\nx,u,2026-12-18,Paddy,,,,,kg,1,msp,news_report,e`).errors[0]).toMatch(/no price/);
    expect(parseObsCsv("commodity,price\nPaddy,1").errors[0]).toMatch(/missing columns/);
  });
});
