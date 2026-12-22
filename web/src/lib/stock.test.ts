import { describe, expect, it } from "vitest";
import { balances } from "./stock";
describe("stock", () => {
  it("balance, average buy and sell price; negative flagged", () => {
    const b = balances([
      { id: "1", date: "d", item: "Paddy", kind: "in", kg: 1000, perQ: 2000 },
      { id: "2", date: "d", item: "paddy", kind: "in", kg: 1000, perQ: 2200 },
      { id: "3", date: "d", item: "Paddy", kind: "out", kg: 500, perQ: 2500 },
      { id: "4", date: "d", item: "Rice", kind: "out", kg: 100, perQ: null },
    ]);
    const p = b.find((x) => x.item === "Paddy")!;
    expect(p.kg).toBe(1500); expect(p.avgCostQ).toBe(2100); expect(p.salesQ).toBe(2500);
    expect(b.find((x) => x.item === "Rice")!.kg).toBe(-100);
  });
});
