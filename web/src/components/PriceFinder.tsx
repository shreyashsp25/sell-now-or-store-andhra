// "No recent price for my variety here": the best verified quote the database can find, with what kind it is.
// The search (public.price_discovery) goes from the chosen mandi -> district -> nearby districts -> rest of Andhra ->
// neighbouring states -> the last price on any date (2001 onwards), and never mixes these: each line says where and when.
import { useEffect, useState } from "react";
import { supabase, configured } from "../lib/supabase";
import { useT, type Key } from "../lib/i18n";
import { inr, dayLabel, todayIso } from "../lib/format";
import { Button } from "./ui";

export type Level = "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "I";
export interface Quote {
  level: Level; kind?: "last" | "previous_season"; date: string; window: string; modal: number; min?: number | null; max?: number | null;
  markets?: string[]; districts?: string[]; n_markets?: number; state: string; source: string; scope: "variety" | "all_varieties"; area?: string;
}
export interface Discovery { best: Level; quotes: Quote[] }

/** "failed": the check did not go through (network or server). It is never shown as "no price anywhere", and it is not
 *  kept, so the next look tries again (a busy moment once showed "not found" for the rest of the visit). */
export const FAILED = "failed" as const;
const cache = new Map<string, Promise<Discovery | null | typeof FAILED>>();
export function discover(crop: string, variety: string | null, lgd: string | null, market: string | null): Promise<Discovery | null | typeof FAILED> {
  if (!configured) return Promise.resolve(null);
  const k = [crop, variety, lgd, market].join("|");
  const once = () => Promise.resolve(supabase.rpc("price_discovery", { p_crop: crop, p_variety_key: variety, p_lgd: lgd, p_market_id: market || null }))
    .then(({ data, error }) => (error ? FAILED : !data ? null : (data as Discovery))).catch(() => FAILED);
  if (!cache.has(k)) {
    const p = once().then((x) => (x === FAILED ? new Promise<Discovery | null | typeof FAILED>((r) => setTimeout(() => once().then(r), 1500)) : x));   // one retry
    cache.set(k, p);
    p.then((x) => { if (x === FAILED) cache.delete(k); });
  }
  return cache.get(k)!;
}

/** The best quote that is not the "all varieties" line (H); null when nothing was found (level I). */
export function bestQuote(d: Discovery | null): Quote | null {
  if (!d) return null;
  const order: Level[] = ["A", "B", "C", "D", "E", "F"];
  for (const l of order) { const q = d.quotes.find((x) => x.level === l && x.kind !== "previous_season"); if (q) return q; }
  return null;
}

/** A quote older than a year is history, not a price to act on: it is folded away and never shown as the answer. */
export const STALE_DAYS = 365;
export function isStale(q: Quote | null, today = todayIso()): boolean {
  if (!q) return false;
  return (Date.parse(today) - Date.parse(q.date)) / 86400000 > STALE_DAYS;
}

const HEAD: Record<Level, Key> = { A: "lvA", B: "lvB", C: "lvC", D: "lvD", E: "lvD", F: "lvF", G: "lvF", H: "lvH", I: "lvI" };

const WATCH = "varWatch";
type Watch = { crop: string; variety: string; place: string; since: string };
export const varWatches = (): Watch[] => { try { return JSON.parse(localStorage.getItem(WATCH) || "[]"); } catch { return []; } };
function addVarWatch(w: Omit<Watch, "since">) {
  const all = varWatches().filter((x) => !(x.crop === w.crop && x.variety === w.variety && x.place === w.place));
  try { localStorage.setItem(WATCH, JSON.stringify([...all, { ...w, since: todayIso() }])); } catch { /* storage full */ }
}
/** Variety watches that now have a price in their district (the caller shows them once; they are then removed). */
export function varWatchHits(crop: string, hasPrice: (variety: string, place: string, since: string) => boolean): Watch[] {
  const all = varWatches();
  const hits = all.filter((w) => w.crop === crop && hasPrice(w.variety, w.place, w.since));
  if (hits.length) try { localStorage.setItem(WATCH, JSON.stringify(all.filter((w) => !hits.includes(w)))); } catch { /* ignore */ }
  return hits;
}

export function PriceFinder({ crop, variety, varietyName, lgd, placeName, market, distName, fmt }: {
  crop: string; variety: string; varietyName: string; lgd: string | null; placeName: string; market: string | null; distName: (d: string) => string;
  fmt?: (perQuintal: number) => [string, string];    // price and unit text in the farmer's chosen price unit
}) {
  const { t, lang } = useT();
  const [d, setD] = useState<Discovery | null | undefined | typeof FAILED>(undefined);
  const [more, setMore] = useState(false);
  const [watching, setWatching] = useState(false);
  useEffect(() => {
    let on = true; setD(undefined); setMore(false);
    setWatching(varWatches().some((w) => w.crop === crop && w.variety === variety && w.place === (lgd ?? "")));
    discover(crop, variety, lgd, market).then((x) => on && setD(x));
    return () => { on = false; };
  }, [crop, variety, lgd, market]);
  if (d === undefined) return <p className="muted small">{t("lvSearching")}</p>;
  if (d === FAILED) return <p className="small finder-fail">{t("lvFailed")}</p>;
  const show = fmt ?? ((x: number) => [inr(x), t("perQuintal")] as [string, string]);
  const best = bestQuote(d);
  const stale = isStale(best);
  const where = (q: Quote) => [q.markets?.slice(0, 2).join(", "), q.districts?.[0] && q.state === "Andhra Pradesh" ? distName(q.districts[0]) : q.districts?.[0], q.state !== "Andhra Pradesh" ? q.state : ""]
    .filter(Boolean).join(" · ");
  const others = (d?.quotes ?? []).filter((q) => q !== best && q.level !== "H" && !isStale(q));
  const general = d?.quotes.find((q) => q.level === "H");
  return (
    <div className="finder" data-level={best?.level ?? "I"}>
      <p className="small"><b>{varietyName}</b> · {t(best?.level === "A" ? "lvHereNow" : "lvNotHere", { place: placeName })}</p>
      {best && !stale ? (
        <div className={`finder-best lv-${best.level}`}>
          <div className="muted tiny">{t(best.kind === "previous_season" ? "lvSeason" : HEAD[best.level])}</div>
          <div className="finder-price">{show(best.modal)[0]} <small>{show(best.modal)[1]}</small></div>
          <div className="small">{where(best)}</div>
          <div className="muted tiny">{dayLabel(best.date, lang)}{best.level === "F" ? ` · ${t("lvOldNote")}` : ""}</div>
        </div>
      ) : <p className="small finder-none">{t("lvI")}</p>}
      {best && stale && (
        <details className="finder-old small">
          <summary>{t("lvOldShow")}</summary>
          <span className="muted tiny">{t(HEAD[best.level])}</span><br />
          {show(best.modal)[0]} {show(best.modal)[1]} · {where(best)} · {dayLabel(best.date, lang)}
        </details>)}
      {general && <p className="muted tiny">{t("lvHLine", { price: `${show(general.modal)[0]} ${show(general.modal)[1]}`, date: dayLabel(general.date, lang, false) })}</p>}
      <div className="row-btns wrap">
        {others.length > 0 && <Button variant="ghost" onClick={() => setMore(!more)}>📍 {t("lvCompare")}</Button>}
        <Button variant="ghost" disabled={watching || !lgd} onClick={() => { if (lgd) { addVarWatch({ crop, variety, place: lgd }); setWatching(true); } }}>🔔 {t("notifyMe")}</Button>
      </div>
      {watching && <p className="muted tiny">{t("lvWatchSet", { variety: varietyName, place: placeName })}</p>}
      {more && (
        <ul className="list near-list">{others.map((q, i) => (
          <li key={i} className="small"><span className="muted tiny">{t(q.kind === "previous_season" ? "lvSeason" : HEAD[q.level])}</span><br />
            <b>{show(q.modal)[0]}</b> {show(q.modal)[1]} · {where(q)} · {dayLabel(q.date, lang, false)}</li>))}</ul>)}
    </div>
  );
}
