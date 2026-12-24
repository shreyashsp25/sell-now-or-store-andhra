// Price outlook from the shared (pooled) model + break-even and "what if" sums, for every crop (Prompt 1).
// Shows only horizons that passed the accuracy test for this crop at that geography level, says plainly where the
// outlook comes from (your district area / Andhra / another state / all-India), and never calls a broader outlook a
// local forecast. When nothing passed, only the break-even and what-if sums are shown (no number is invented).
import { useT, type Key } from "../lib/i18n";
import { breakEven, netGain, type Outlook, type OutlookGeo, type Storage } from "../lib/forecast";
import { inr, dayLabel } from "../lib/format";
import { Card } from "./ui";

const NEAR = ["AP", "ST:Telangana", "ST:Karnataka", "ST:Tamil Nadu", "ST:Odisha", "ST:Chattisgarh", "ST:Maharashtra", "IN"];
const H_KEY: Record<string, Key> = { "1": "olH1", "3": "olH3", "7": "olH7", "14": "olH14", "30": "olH30", "60": "olH60", "90": "olH90" };
const pct = (r: number) => `${r >= 1 ? "+" : "−"}${Math.abs((r - 1) * 100).toFixed(1)}%`;

/** The closest geography with at least one tested horizon: the farmer's district area, Andhra, a neighbouring state,
 *  all-India, then any other state. */
export function pickGeo(o: Outlook | undefined, district: string | null, only?: number[]): OutlookGeo | null {
  if (!o) return null;
  const has = (g: OutlookGeo) => Object.entries(g.fc).some(([h, v]) => v.ok && (!only || only.includes(Number(h))));
  const order = [...(district ? [district] : []), ...NEAR];
  for (const k of order) { const g = o.geos.find((x) => x.geo === k); if (g && has(g)) return g; }
  return o.geos.filter((g) => g.level === 2 && has(g)).sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;
}

export function OutlookCard({ outlook, district, distName, cropName, P, qtyQ, st, moneyWeeks, only, fmt }: {
  outlook?: Outlook; district: string | null; distName: (d: string) => string; cropName: string;
  P: number | null;                      // the farmer's price (per quintal) the moves are applied to
  qtyQ: number | null;                   // the farmer's quantity in quintals (null: weight not known)
  st: Storage | null;                    // storage costs (null: perishable or no storage)
  moneyWeeks: number;                    // when the money is needed (0 = this week)
  only?: number[];                       // horizons to show (modelled crops: the ones their own model lacks)
  fmt: (perQuintal: number) => string;   // price in the farmer's price unit
}) {
  const { t, lang } = useT();
  const g = pickGeo(outlook, district, only);
  const hs = g ? Object.entries(g.fc).filter(([h, v]) => v.ok && (!only || only.includes(Number(h)))).sort((a, b) => Number(a[0]) - Number(b[0])) : [];
  const where = !g ? "" : g.level === 0 ? t("olWhereDistrict", { place: distName(g.geo) }) : g.level === 1 ? t("olWhereAP")
    : g.level === 2 ? t("olWhereState", { state: g.geo.slice(3), crop: cropName }) : t("olWhereIN", { crop: cropName });
  // no local price (e.g. Wheat in Eluru): the outlook geography's own latest price is the reference, and the card says so
  const ref = P && P > 0 ? P : !only && g ? g.price : null;
  const refNote = !(P && P > 0) && ref && g ? t("olRefPrice", { price: fmt(ref), where: g.level === 3 ? t("olAllIndia") : g.level === 2 ? g.geo.slice(3) : g.level === 1 ? t("olAndhra") : distName(g.geo), date: dayLabel(g.date, lang, false) }) : "";
  const showBreak = !!(st && ref && !only);
  if (!g && !showBreak) return null;
  const wk = moneyWeeks > 0 ? moneyWeeks : 4;
  const scen = [-0.1, 0, 0.1];
  // one plain summary from the shortest tested period; every period, range and break-even stays under "View detailed forecast"
  const first = hs.find(([, v]) => v.kind !== "baseline");
  const sumKey = !first ? "olSumNone" : first[1].mid > 1.02 ? "olSumUp" : first[1].mid < 0.98 ? "olSumDown" : "olSumFlat";
  return (
    <Card className="outlook" title={t("olTitle")} sub={g ? t("olSub", { date: dayLabel(g.date, lang, false) }) : undefined}>
      {g && (
        <div className="ol-summary">
          <p className="ol-sum"><b className={sumKey === "olSumUp" ? "pos" : sumKey === "olSumDown" ? "neg" : ""}>{t(sumKey)}</b>{first ? <> · {t(H_KEY[first[0]])}</> : null}</p>
          {first && ref ? <p className="small">{Math.abs(ref * (first[1].mid - 1)) < 10 ? t("olSumSame", { a: fmt(ref * first[1].lo), b: fmt(ref * first[1].hi) })
            : t("olSumMoney", { d: inr(Math.round(ref * (first[1].mid - 1) / 10) * 10, true), a: fmt(ref * first[1].lo), b: fmt(ref * first[1].hi) })}</p> : null}
          <p className={`small ol-where lv-${g.level}`}>{where}</p>
        </div>)}
      <details className="more-sec ol-more"><summary>{t("olDetails")}</summary>
      {g ? (
        <>
          <p className={`small ol-where lv-${g.level}`} data-level={g.level} data-geo={g.geo} hidden>{where}</p>
          <ul className="list ol-list">{hs.map(([h, v]) => (
            <li key={h} className={`item ol-${v.kind ?? "ml"}`} data-h={h} data-kind={v.kind ?? "ml"}>
              <div><b>{t(H_KEY[h])}</b>
                <div className="muted tiny">{ref ? t("olRangeRs", { lo: fmt(ref * v.lo), hi: fmt(ref * v.hi) })   /* rupees when the price is known, not "+0.0% to +0.0%" */
                  : v.kind === "baseline" ? t("olBaseRange", { lo: pct(v.lo), hi: pct(v.hi) }) : t("olRange", { lo: pct(v.lo), hi: pct(v.hi) })}</div>
                {v.kind === "stat" && <div className="muted tiny">{t(v.method === "seasonal" ? "olMSeasonal" : v.method === "smoothing" ? "olMSmooth" : "olMAvg")}</div>}</div>
              <div className="right">{v.kind === "baseline" ? <b>{t("olBaseMid")}</b> : ref ? <b className={v.mid >= 1.01 ? "pos" : v.mid <= 0.99 ? "neg" : ""}>{fmt(ref * v.mid)}</b>
                : <b className={v.mid >= 1 ? "pos" : "neg"}>{pct(v.mid)}</b>}</div>
            </li>))}</ul>
          {hs.some(([, v]) => v.kind === "baseline") && <p className="muted tiny">{t("olBaseNote")}</p>}
          <p className="muted tiny">{t("olNote")}</p>
        </>
      ) : null /* nothing known: say nothing here (one line at most, never "No forecast" as a result) */}
      {refNote && <p className="muted tiny ol-ref">{refNote}</p>}
      {showBreak && st && ref && (
        <div className="ol-break">
          <div className="small"><b>{t("beTitle")}</b></div>
          <ul className="list">{[4, 8, 12].map((h) => {
            const need = Math.exp(breakEven(ref, h, st));
            const o = g?.fc[String(Math.round((h / 4) * 30))];
            return (
              <li key={h} className="item" data-weeks={h}>
                <div><b>{t("beStore", { m: h / 4 })}</b><div className="muted tiny">{t("beNeedRs", { price: fmt(ref * need) })}</div></div>
                <div className="right tiny">{o?.ok && o.kind !== "baseline" ? (o.mid >= need ? t("beAboveRs", { price: fmt(ref * o.mid) }) : t("beBelowRs", { price: fmt(ref * o.mid) })) : t("beNoOutlook")}</div>
              </li>);
          })}</ul>
          {qtyQ != null && (
            <>
              <div className="small"><b>{t("whatIfTitle", { w: wk / 4 })}</b></div>
              <table className="whatif"><tbody>{scen.map((x) => {
                const gain = netGain(ref, Math.log(1 + x), wk, st) * qtyQ;
                return <tr key={x}><td>{t(x < 0 ? "whatIfDown" : x > 0 ? "whatIfUp" : "whatIfSame", { p: Math.abs(x * 100), price: fmt(ref * (1 + x)) })}</td>
                  <td className={gain >= 0 ? "pos" : "neg"}>{inr(gain, true)}</td></tr>;
              })}</tbody></table>
              <p className="muted tiny">{t("whatIfNote")}</p>
            </>)}
        </div>)}
      </details>
    </Card>
  );
}
