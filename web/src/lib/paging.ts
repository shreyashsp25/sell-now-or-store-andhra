// Reading more than 1,000 rows from Supabase: the API returns at most 1,000 rows per request, whatever .limit() asks.
// fetchAll() reads page by page with a stable order until a short page, and drops a row repeated across a page
// boundary (a row written while paging can shift the pages). Use it wherever a list may pass 1,000 rows.

type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/** `page(from, to)` must return the rows from..to (inclusive) of a query with a stable, unique order. */
export async function fetchAll<T>(page: (from: number, to: number) => Page<T>, opts: { max?: number; key?: (r: T) => string; size?: number } = {}): Promise<T[]> {
  const size = opts.size ?? 1000, max = opts.max ?? 50000;
  const out: T[] = [];
  const seen = opts.key ? new Set<string>() : null;
  for (let from = 0; from < max; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error || !data) { if (!out.length) throw error ?? new Error("no data"); break; }
    for (const r of data) {
      if (seen) { const k = opts.key!(r); if (seen.has(k)) continue; seen.add(k); }
      out.push(r);
    }
    if (data.length < size) break;
  }
  return out;
}
