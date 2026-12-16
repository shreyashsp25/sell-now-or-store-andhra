import { describe, expect, it } from "vitest";
import { cropMatches } from "./translit";
describe("transliterated crop search", () => {
  it("matches English, Telugu and Telugu typed in English letters", () => {
    expect(cropMatches("vari", "Paddy", "వరి")).toBe(true);
    expect(cropMatches("Paddy", "Paddy", "వరి")).toBe(true);
    expect(cropMatches("వరి", "Paddy", "వరి")).toBe(true);
    expect(cropMatches("verusenaga", "Groundnut", "వేరుశనగ")).toBe(true);
    expect(cropMatches("pasu", "Turmeric", "పసుపు")).toBe(true);
    expect(cropMatches("vari", "Cotton", "పత్తి")).toBe(false);
    expect(cropMatches("ulli", "Onion", "ఉల్లిపాయ")).toBe(true);
  });
});
