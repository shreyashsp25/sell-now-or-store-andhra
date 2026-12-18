import { describe, expect, it } from "vitest";
import { fetchAll } from "./paging";

// A fake table behind a 1,000-row API limit, like Supabase: page(from, to) returns at most 1,000 rows of a stable order.
function table(n: number, opts: { insertAfterFirstPage?: number } = {}) {
  let rows = Array.from({ length: n }, (_, i) => ({ id: `r${String(i).padStart(6, "0")}`, t: 1000000 - i }));
  let calls = 0;
  const page = async (from: number, to: number) => {
    calls++;
    if (calls === 2 && opts.insertAfterFirstPage) {
      // new rows arrive at the top (newest first) while the reader is on page 2: page boundaries shift down
      const extra = Array.from({ length: opts.insertAfterFirstPage }, (_, i) => ({ id: `new${i}`, t: 2000000 + i }));
      rows = [...extra, ...rows];
    }
    return { data: rows.slice(from, Math.min(to + 1, from + 1000)), error: null };
  };
  return { page, calls: () => calls, all: () => rows };
}

describe("fetchAll: reading past the 1,000-row API limit", () => {
  for (const n of [0, 1, 999, 1000, 1001, 2500, 10001]) {
    it(`returns all ${n} rows, none twice`, async () => {
      const tb = table(n);
      const got = await fetchAll(tb.page, { key: (r) => r.id });
      expect(got.length).toBe(n);
      expect(new Set(got.map((r) => r.id)).size).toBe(n);
    });
  }
  it("exactly 1,000 rows needs a second (empty) request to know it is complete", async () => {
    const tb = table(1000);
    await fetchAll(tb.page);
    expect(tb.calls()).toBe(2);
  });
  it("rows inserted while paging: no row of the original snapshot is repeated (dedupe by key)", async () => {
    const tb = table(2500, { insertAfterFirstPage: 5 });
    const got = await fetchAll(tb.page, { key: (r) => r.id });
    expect(new Set(got.map((r) => r.id)).size).toBe(got.length);
    // every original row is still there (the shift only pushes rows later, into the next page)
    const ids = new Set(got.map((r) => r.id));
    for (let i = 0; i < 2500; i++) expect(ids.has(`r${String(i).padStart(6, "0")}`)).toBe(true);
  });
  it("respects max and stops", async () => {
    const tb = table(5000);
    const got = await fetchAll(tb.page, { max: 2000 });
    expect(got.length).toBe(2000);
  });
  it("an error on the first page is thrown, a later error keeps what was read", async () => {
    await expect(fetchAll(async () => ({ data: null, error: new Error("down") }))).rejects.toThrow("down");
    let k = 0;
    const got = await fetchAll(async (f) => (k++ === 0 ? { data: Array.from({ length: 1000 }, (_, i) => ({ i: f + i })), error: null } : { data: null, error: new Error("x") }));
    expect(got.length).toBe(1000);
  });
});
