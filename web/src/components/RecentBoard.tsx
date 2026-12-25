// Recent mandi prices: daily line (this district vs all Andhra) for 7 / 30 / 45 days, and each district's price this week.
import { useMemo, useState } from "react";
import { useT } from "../lib/i18n";
import { inr, dayLabel } from "../lib/format";
import { dailySeries } from "../lib/market";
import { median } from "../lib/forecast";
import type { LivePrice } from "../lib/live";
import { Card } from "./ui";

const W = 330, H = 170, PAD = { l: 44, r: 8, t: 10, b: 24 };

export function RecentChart({ live, district, place, mName = (m: string) => m }: { live: LivePrice[]; district: string; place: string;
  mName?: (market: string) => string }) {   // mandi names in the user's language (the chart buttons stayed English in Telugu)
  const { t, lang } = useT();
  const [days, setDays] = useState(30);
  const [picked, setPicked] = useState<string[]>([]);
  const last = live.reduce((a, r) => (r.date > a ? r.date : a), "");
  const from = last ? new Date(Date.parse(last) - (days - 1) * 86400000).toISOString().slice(0, 10) : "";
  const rows = live.filter((r) => r.date >= from);
  const here = useMemo(() => dailySeries(rows.filter((r) => r.oldDistrict === district)), [rows, district]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = useMemo(() => dailySeries(rows), [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const mandis = useMemo(() => {
    const n = new Map<string, number>();
    rows.forEach((r) => n.set(r.market, (n.get(r.market) ?? 0) + (r.oldDistrict === district ? 1000 : 1)));
    return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([m]) => m).slice(0, 12);
  }, [rows, district]);
  const lines = picked.filter((m) => mandis.includes(m)).map((m) => ({ m, s: dailySeries(rows.filter((r) => r.market === m)) }));
  if (!last || all.length < 2) return null;
  const vals = [...here, ...all, ...lines.flatMap((l) => l.s)].map((p) => p[1]);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < hi * 0.04) { lo -= hi * 0.02; hi += hi * 0.02; }
  const t0 = Date.parse(from), t1 = Date.parse(last);
  const x = (d: string) => PAD.l + ((Date.parse(d) - t0) / Math.max(1, t1 - t0)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const path = (s: [string, number][]) => s.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join("");
  const ticks = [lo, (lo + hi) / 2, hi];
  return (
    <Card title={t("rcTitle")} sub={t("rcSub")}>
      {(() => { const s = here.length > 1 ? here : all; const a = s[0][1], b = s[s.length - 1][1], d = b - a;   // the move in one sentence first
        return <p className={`mv-lead ${d > 0 ? "pos" : d < 0 ? "neg" : ""}`}><b>{Math.abs(d) < 1 ? t("mvLeadSame", { when: t("rcInDays", { n: days }) })
          : t(d > 0 ? "mvLeadUp" : "mvLeadDown", { d: inr(Math.abs(d)), when: t("rcInDays", { n: days }) })}</b></p>; })()}
      <details className="more-sec chart-sec"><summary>{t("seeChart")}</summary>
      <div className="seg wide">{[7, 30, 45].map((d) => <button key={d} className={days === d ? "on" : ""} onClick={() => setDays(d)}>{t("rcDays", { n: d })}</button>)}</div>
      <svg viewBox={`0 0 ${W} ${H}`} className="rc-svg" role="img" aria-label={t("rcTitle")}>
        {ticks.map((v, i) => <g key={i}><line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className="rc-grid" /><text x={PAD.l - 4} y={y(v) + 4} className="rc-ax" textAnchor="end">{Math.round(v)}</text></g>)}
        <text x={PAD.l} y={H - 6} className="rc-ax">{dayLabel(from, lang, false)}</text>
        <text x={W - PAD.r} y={H - 6} className="rc-ax" textAnchor="end">{dayLabel(last, lang, false)}</text>
        <path d={path(all)} className="rc-all" />
        {here.length > 1 && <path d={path(here)} className="rc-here" />}
        {here.length === 1 && <circle cx={x(here[0][0])} cy={y(here[0][1])} r={4} className="rc-dot" />}
        {lines.map((l, i) => l.s.length > 1 ? <path key={l.m} d={path(l.s)} className={`rc-m m${i}`} /> : l.s.map((p) => <circle key={l.m} cx={x(p[0])} cy={y(p[1])} r={4} className={`rc-mdot m${i}`} />))}
      </svg>
      <div className="rc-key"><span><i className="k-here" />{place}{here.length ? `: ${inr(here[here.length - 1][1])}` : ` (${t("rcNoHere")})`}</span><span><i className="k-all" />{t("rcAll")}: {inr(all[all.length - 1][1])}</span>
        {lines.map((l, i) => <span key={l.m}><i className={`k-m m${i}`} />{mName(l.m)}{l.s.length ? `: ${inr(l.s[l.s.length - 1][1])}` : ` (${t("rcNoHere")})`}</span>)}</div>
      <p className="muted tiny">{t("rcPick")}</p>
      <div className="rc-chips">{mandis.map((m) => {
        const on = picked.includes(m);
        return <button key={m} type="button" className={`chip small ${on ? "on" : ""}`} disabled={!on && picked.length >= 3}
          onClick={() => setPicked(on ? picked.filter((x) => x !== m) : [...picked, m])}>{mName(m)}</button>;
      })}</div>
      <p className="muted tiny">{t("rcNote")}</p>
      </details>
    </Card>
  );
}

export function DistrictBoard({ live, district, distName, lgdName, mineLgd = null }: { live: LivePrice[]; district: string; distName: (d: string) => string;
  lgdName?: (lgd: string) => string | null;   // current district names: the board grouped by the 13 old districts before
  mineLgd?: string | null }) {
  const { t } = useT();
  const last = live.reduce((a, r) => (r.date > a ? r.date : a), "");
  const from = last ? new Date(Date.parse(last) - 6 * 86400000).toISOString().slice(0, 10) : "";
  const by = new Map<string, number[]>();
  const keyOf = (r: LivePrice) => (lgdName && r.lgd && lgdName(r.lgd) ? `L:${r.lgd}` : r.oldDistrict ? `O:${r.oldDistrict}` : null);
  live.filter((r) => keyOf(r) && r.date >= from).forEach((r) => { const k = keyOf(r)!; (by.get(k) ?? by.set(k, []).get(k)!).push(r.modal); });
  const label = (k: string) => (k.startsWith("L:") ? lgdName!(k.slice(2))! : distName(k.slice(2)));
  const mine = (k: string) => (k.startsWith("L:") ? k.slice(2) === mineLgd : k.slice(2) === district);
  const list = [...by.entries()].map(([d, v]) => ({ d, p: median(v), n: v.length })).sort((a, b) => b.p - a.p);
  if (list.length < 2) return null;
  const state = median(live.filter((r) => r.date >= from).map((r) => r.modal));
  const max = list[0].p;
  return (
    <Card title={t("dbTitle")} sub={t("dbSub", { p: inr(state) })}>
      <ul className="db">{list.map((x) => {
        const diff = ((x.p - state) / state) * 100;
        return (
          <li key={x.d} className={mine(x.d) ? "mine" : ""}>
            <span className="db-n">{label(x.d)}</span>
            <span className="db-bar"><i className={diff >= 0 ? "hi" : "lo"} style={{ width: `${Math.max(8, (x.p / max) * 100)}%` }} /></span>
            <span className="db-v"><b>{inr(x.p)}</b><small className={diff >= 0 ? "pos" : "neg"}>{inr(Math.round(x.p - state), true)}</small></span>
          </li>);
      })}</ul>
      <p className="muted tiny">{t("dbNote")}</p>
    </Card>
  );
}
