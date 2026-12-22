// Shared inventory for mills and traders: stock in / out per item, kept on this phone (per role).
// Quantities are kg (entered through lib/quantity.ts); prices are the user's own figures per quintal.
export interface StockEntry { id: string; date: string; item: string; kind: "in" | "out"; kg: number; perQ: number | null; note?: string; group?: "raw" | "finished" }
const key = (role: string) => `stock:${role}`;
export function loadStock(role: string): StockEntry[] { try { return JSON.parse(localStorage.getItem(key(role)) || "[]"); } catch { return []; } }
export function saveStock(role: string, l: StockEntry[]) { try { localStorage.setItem(key(role), JSON.stringify(l)); } catch { /* private mode */ } }

export interface StockLine { item: string; group?: string; kg: number; inKg: number; outKg: number; avgCostQ: number | null; salesQ: number | null }
/** Balance per item; average cost from priced stock-in, average sale price from priced stock-out. Never below zero silently:
 *  a negative balance is returned as is so the screen can flag it. */
export function balances(l: StockEntry[]): StockLine[] {
  const m = new Map<string, StockLine & { costSum: number; costKg: number; saleSum: number; saleKg: number }>();
  for (const e of l) {
    const k = e.item.trim().toLowerCase();
    const x = m.get(k) ?? { item: e.item.trim(), group: e.group, kg: 0, inKg: 0, outKg: 0, avgCostQ: null, salesQ: null, costSum: 0, costKg: 0, saleSum: 0, saleKg: 0 };
    if (e.kind === "in") { x.inKg += e.kg; if (e.perQ != null) { x.costSum += e.perQ * e.kg; x.costKg += e.kg; } }
    else { x.outKg += e.kg; if (e.perQ != null) { x.saleSum += e.perQ * e.kg; x.saleKg += e.kg; } }
    x.kg = x.inKg - x.outKg;
    m.set(k, x);
  }
  return [...m.values()].map(({ costSum, costKg, saleSum, saleKg, ...x }) => ({ ...x, avgCostQ: costKg ? costSum / costKg : null, salesQ: saleKg ? saleSum / saleKg : null }));
}
