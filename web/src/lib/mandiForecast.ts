/** Mandi-level and variety-level forecasts (pipeline/mandi_eval.py --publish). Only series whose own 2023+ test passed
 *  the rule are in the file, so nothing broader is ever shown as a mandi or variety forecast. */
export interface MandiFc { mid: number; lo: number; hi: number; mae: number; mae_nochange: number; cover80: number; n_test: number }
export interface MandiSeries { level: "mandi" | "variety"; market: string; variety: string | null; last_date: string; last_price: number; fc: Record<string, MandiFc> }
export interface MandiForecasts { generated: string; rule: string; horizons: number[]; forecasts: Record<string, Record<string, MandiSeries>> }

export const normMarket = (m: string) => m.toLowerCase().replace(/\s+apmc$/i, "").replace(/[^a-z]/g, "");
const normVar = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The series for this market: the variety's own series when the farmer picked a variety that has one (matched by the
 *  spellings the mandis use), otherwise the market's all-varieties series. A variety pick never falls back to a
 *  different variety. */
export function pickMandiForecast(all: MandiForecasts | null, crop: string, market: string | undefined, spellings?: string[] | null): MandiSeries | null {
  if (!all || !market) return null;
  const rows = Object.values(all.forecasts[crop] ?? {}).filter((s) => normMarket(s.market) === normMarket(market));
  if (spellings && spellings.length) {
    const want = new Set(spellings.map(normVar));
    return rows.find((s) => s.level === "variety" && s.variety != null && want.has(normVar(s.variety))) ?? null;
  }
  return rows.find((s) => s.level === "mandi") ?? null;
}
