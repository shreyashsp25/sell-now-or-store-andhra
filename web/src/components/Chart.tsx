// Small responsive SVG chart: weekly price history, live points, and the 4/8/12-week forecast fan.
export interface FanPoint { t: number; low: number; mid: number; high: number }
interface Props {
  history: [number, number][]; live?: [number, number][]; fan?: FanPoint[]; breakEven?: [number, number][];
  /** optional extra line (e.g. the same weeks a year earlier) and a flat reference line (e.g. MSP) */
  compare?: [number, number][]; refLine?: number | null; extraLabels?: { compare?: string; ref?: string };
  height?: number; label?: string; lang?: "en" | "te";
  labels?: { past: string; live: string; range: string; be: string; empty?: string };
}
const W = 640, PAD = { l: 52, r: 12, t: 12, b: 26 };
const monthName = (m: number, lang: "en" | "te") =>
  new Date(Date.UTC(2020, m, 1)).toLocaleDateString(lang === "te" ? "te-IN" : "en-IN", { month: "short", timeZone: "UTC" });

export default function Chart({ history, live = [], fan = [], breakEven = [], compare = [], refLine = null, extraLabels = {}, height = 240, label, lang = "en",
  labels = { past: "Weekly price", live: "Live", range: "Likely range", be: "Break-even" } }: Props) {
  const H = height;
  const pts0 = [...history, ...live, ...fan.flatMap((f) => [[f.t, f.low], [f.t, f.high]] as [number, number][]), ...breakEven, ...compare];
  const pts = refLine != null && pts0.length ? [...pts0, [pts0[0][0], refLine] as [number, number]] : pts0;
  if (pts.length < 2) return <div className="chart-empty">{labels.empty ?? "–"}</div>;
  const t0 = Math.min(...pts.map((p) => p[0])), t1 = Math.max(...pts.map((p) => p[0]));
  let y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
  const padY = (y1 - y0) * 0.08 || y1 * 0.1; y0 = Math.max(0, y0 - padY); y1 += padY;
  const X = (t: number) => PAD.l + ((t - t0) / (t1 - t0 || 1)) * (W - PAD.l - PAD.r);
  const Y = (v: number) => PAD.t + (1 - (v - y0) / (y1 - y0 || 1)) * (H - PAD.t - PAD.b);
  const path = (xs: [number, number][]) => xs.map((p, i) => `${i ? "L" : "M"}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join("");
  const step = niceStep((y1 - y0) / 4);
  const ticks: number[] = [];
  for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) ticks.push(v);
  const months: number[] = [];
  const d = new Date(t0); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + 1);
  const span = (t1 - t0) / (30 * 86400000), every = span > 30 ? 6 : span > 14 ? 3 : span > 7 ? 2 : 1;
  for (; d.getTime() <= t1; d.setUTCMonth(d.getUTCMonth() + 1)) if (d.getUTCMonth() % every === 0) months.push(d.getTime());
  const fanArea = fan.length ? path(fan.map((f) => [f.t, f.high]) as [number, number][]) + fan.slice().reverse().map((f) => `L${X(f.t).toFixed(1)},${Y(f.low).toFixed(1)}`).join("") + "Z" : "";
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label ?? "Price chart"} preserveAspectRatio="none">
        {ticks.map((v) => (<g key={v}><line x1={PAD.l} x2={W - PAD.r} y1={Y(v)} y2={Y(v)} className="grid" />
          <text x={PAD.l - 6} y={Y(v) + 4} className="axis" textAnchor="end">{v >= 1000 ? `${(v / 1000).toFixed(v % 1000 ? 1 : 0)}k` : v}</text></g>))}
        {months.map((t) => (<text key={t} x={X(t)} y={H - 6} className="axis" textAnchor="middle">
          {monthName(new Date(t).getUTCMonth(), lang)}{new Date(t).getUTCMonth() === 0 ? ` ${String(new Date(t).getUTCFullYear()).slice(2)}` : ""}</text>))}
        {fanArea && <path d={fanArea} className="fan" />}
        {breakEven.length > 1 && <path d={path(breakEven)} className="be" />}
        {compare.length > 1 && <path d={path(compare)} className="cmp" />}
        {refLine != null && <line x1={PAD.l} x2={W - PAD.r} y1={Y(refLine)} y2={Y(refLine)} className="refl" />}
        <path d={path(history)} className="hist" />
        {live.length > 0 && live.map(([t, v]) => <circle key={t} cx={X(t)} cy={Y(v)} r={3} className="livept" />)}
        {fan.length > 1 && <path d={path(fan.map((f) => [f.t, f.mid]) as [number, number][])} className="mid" />}
        {fan.map((f) => <circle key={f.t} cx={X(f.t)} cy={Y(f.mid)} r={3.5} className="midpt" />)}
      </svg>
      <figcaption className="legend">
        <span><i className="k hist" />{labels.past}</span>
        {live.length > 0 && <span><i className="k livept" />{labels.live}</span>}
        {fan.length > 0 && <span><i className="k fan" />{labels.range}</span>}
        {breakEven.length > 0 && <span><i className="k be" />{labels.be}</span>}
        {compare.length > 1 && <span><i className="k cmp" />{extraLabels.compare}</span>}
        {refLine != null && <span><i className="k refl" />{extraLabels.ref}</span>}
      </figcaption>
    </figure>
  );
}
function niceStep(x: number) {
  const p = 10 ** Math.floor(Math.log10(x || 1)), m = x / p;
  return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
}
