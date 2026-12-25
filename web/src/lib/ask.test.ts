import { describe, expect, it } from "vitest";
import { convertQty, convertRate, parse, parseFollowUp, soundKey } from "./ask";
import type { Index } from "./data";
const idx = { crops: [{ name: "Paddy", te: "వరి" }, { name: "Groundnut", te: "వేరుశనగ" }, { name: "Groundnut Kernels", te: "వేరుశనగ పప్పు" }, { name: "Dry Chillies", te: "ఎండు మిర్చి" }],
  district_te: { Guntur: "గుంటూరు", Kurnool: "కర్నూలు", Chittor: "చిత్తూరు" }, new_to_old: { Palnadu: "Guntur" } } as unknown as Index;
describe("ask", () => {
  it("price of a crop in a district, both languages", () => {
    expect(parse("what is paddy price in Kurnool?", idx)).toEqual({ kind: "price", crop: "Paddy", district: "Kurnool" });
    expect(parse("గుంటూరులో వరి ధర ఎంత", idx)).toEqual({ kind: "price", crop: "Paddy", district: "Guntur" });
    expect(parse("mirchi rate palnadu", idx)).toMatchObject({ kind: "price", crop: "Dry Chillies", district: "Guntur" });
    expect(parse("groundnut kernels price", idx)).toMatchObject({ crop: "Groundnut Kernels" });
    expect(parse("verusenaga dhara kurnool", idx)).toMatchObject({ kind: "price", crop: "Groundnut", district: "Kurnool" });
  });
  it("price and quantity conversions", () => {
    expect(parse("2400 per quintal in kg", idx)).toMatchObject({ kind: "convert", value: 2400, from: "quintal", to: "kg", price: true });
    expect(parse("₹30 per kg in quintal", idx)).toMatchObject({ kind: "convert", value: 30, from: "kg", to: "quintal", price: true });
    expect(parse("5 tonnes in quintals", idx)).toMatchObject({ kind: "convert", value: 5, from: "tonne", to: "quintal", price: false });
    expect(convertRate(2400, "quintal", "kg", null)).toBe(24);
    expect(convertRate(2400, "quintal", "bag", 80)).toBe(1920);
    expect(convertRate(2400, "quintal", "bag", null)).toBeNull();          // never assume a bag weight
    expect(convertQty(5, "tonne", "quintal", null)).toBe(50);
  });
  it("bags, MSP, sell, unknown", () => {
    expect(parse("25 bags of 80 kg", idx)).toMatchObject({ kind: "bags", count: 25, bagKg: 80 });
    expect(parse("80 కిలోల 25 బస్తాలు", idx)).toMatchObject({ kind: "bags" });
    expect(parse("msp of paddy", idx)).toEqual({ kind: "msp", crop: "Paddy" });
    expect(parse("should I sell or store groundnut", idx)).toEqual({ kind: "sell", crop: "Groundnut" });
    expect(parse("what is the weather", idx)).toEqual({ kind: "weather", district: null });   // weather questions are answered since Prompt 6
    expect(parse("msp", idx)).toEqual({ kind: "unknown", why: "noCrop" });
  });
  it("Prompt 5 examples: role-aware intents, Telugu, Romanised Telugu", () => {
    expect(parse("What is today's paddy price?", idx)).toMatchObject({ kind: "price", crop: "Paddy" });
    expect(parse("నా వరి ఇప్పుడు అమ్మాలా?", idx)).toEqual({ kind: "sell", crop: "Paddy" });
    expect(parse("na vari ippudu ammala", idx)).toEqual({ kind: "sell", crop: "Paddy" });
    expect(parse("How much will I receive for 25 bags of 80 kg?", idx)).toMatchObject({ kind: "bags", count: 25, bagKg: 80, money: true });
    expect(parse("80 kilola 25 bastalu vari ki entha vastundi", idx)).toMatchObject({ kind: "bags", count: 25, bagKg: 80, crop: "Paddy", money: true });
    expect(parse("Which mandi gives me more after expenses?", idx)).toMatchObject({ kind: "best" });
    expect(parse("Should I purchase groundnut today?", idx)).toEqual({ kind: "buy", crop: "Groundnut" });
    expect(parse("ఈరోజు వేరుశనగ కొనాలా?", idx)).toEqual({ kind: "buy", crop: "Groundnut" });
    expect(parse("What is my mill's break-even purchase price?", idx)).toMatchObject({ kind: "breakeven" });
  });
  it("Prompt 6: weather, storage cost and follow-up questions", () => {
    expect(parse("Will it rain in Guntur this week?", idx)).toMatchObject({ kind: "weather", district: "Guntur" });
    expect(parse("గుంటూరులో వర్షం వస్తుందా", idx)).toMatchObject({ kind: "weather" });
    expect(parse("godown rent for paddy", idx)).toMatchObject({ kind: "storage", crop: "Paddy" });
    const last = { crop: "Paddy", district: null };
    expect(parseFollowUp("and in Guntur?", idx, last)).toEqual({ kind: "price", crop: "Paddy", district: "Guntur" });
    expect(parseFollowUp("should I sell now?", idx, last)).toEqual({ kind: "sell", crop: "Paddy" });
    expect(parseFollowUp("what about maize?", idx, last)).toMatchObject({ kind: "price", crop: "Maize" });
    expect(parseFollowUp("hello", idx, { crop: null, district: null })).toMatchObject({ kind: "unknown" });
  });
  it("dry chillies are not weather (ఎండు ≠ ఎండ)", () => {
    expect(parse("గుంటూరులో ఎండు మిర్చి ధర", idx).kind).not.toBe("weather");
    expect(parse("ఎండలు ఎలా ఉన్నాయి", idx).kind).toBe("weather");
  });
  it("misheard district names from speech are matched by sound", () => {
    const sx = { ...idx, crops: [...idx.crops, { name: "Mango", te: "మామిడి" }], district_te: { ...idx.district_te, Srikakulam: "శ్రీకాకుళం" } } as unknown as Index;
    expect(parse("Praise in srika column mango", sx)).toEqual({ kind: "price", crop: "Mango", district: "Srikakulam" });   // speech heard "Prices in Srikakulam" this way
    expect(soundKey("srika column")).toBe(soundKey("srikakulam") + "n");
    expect(parse("groundnut price today", sx)).toMatchObject({ district: null });      // no district invented
    expect(parse("groundnut rate in guntur", sx)).toMatchObject({ district: "Guntur" });
  });
  it("mandi names, unknown places, and what it cannot do", () => {
    const mx = { ...idx, crops: [...idx.crops, { name: "Cotton", te: "పత్తి" }], market_district: { adoni: "Kurnool", guntur: "Guntur", bnkandriga: "Chittor" } } as unknown as Index;
    expect(parse("Cotton price in Adoni", mx)).toMatchObject({ kind: "price", crop: "Cotton", market: "adoni", district: "Kurnool" });
    expect(parse("paddy price in Guntur", mx)).toEqual({ kind: "price", crop: "Paddy", district: "Guntur" });   // the district, not one mandi
    expect(parse("paddy price in Narnia", mx)).toMatchObject({ kind: "price", unknownPlace: "narnia" });
    expect(parse("1 acre paddy how much money", mx)).toMatchObject({ kind: "cannot", what: "yield" });
    expect(parse("is there cold storage near me", mx)).toMatchObject({ kind: "cannot", what: "facility" });
    expect(parse("cold storage cost for paddy", mx)).toMatchObject({ kind: "storage", crop: "Paddy" });
  });
});

describe("money for a quantity, will the price go up, varieties, weather place (re-test 25 Dec 2026: 99)", () => {
  it("'2 tonnes paddy how much' asks for the money, not a unit conversion", () => {
    const i = parse("2 tonnes paddy how much", idx);
    expect(i.kind).toBe("value");
    if (i.kind === "value") { expect(i.qty).toBe(2); expect(i.unit).toBe("tonne"); expect(i.crop).toBe("Paddy"); }
    expect(parse("2 tonnes in kg", idx).kind).toBe("convert");
  });
  it("'will price go up next week' is a forecast question, and a follow-up keeps the crop", () => {
    expect(parse("will price go up next week", idx).kind).toBe("outlook");
    const f = parseFollowUp("will price go up next week", idx, { crop: "Paddy", district: "Guntur" });
    expect(f.kind === "outlook" && f.crop).toBe("Paddy");
  });
  it("weather follows the user's own district, not the place of the last question", () => {
    const f = parseFollowUp("weather tomorrow", idx, { crop: "Tomato", district: "Chittor" });
    expect(f.kind === "weather" && f.district).toBe(null);
  });
});
describe("a variety named in the question (99: 'Teja' was ignored)", () => {
  it("finds the variety, and names the crop when only the variety is said", () => {
    expect(parse("teja mirchi price", idx)).toMatchObject({ kind: "price", crop: "Dry Chillies", variety: "teja" });
    expect(parse("teja price", idx)).toMatchObject({ kind: "price", crop: "Dry Chillies", variety: "teja" });
    expect(parse("paddy price", idx)).not.toHaveProperty("variety");
  });
});
