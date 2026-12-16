import { useEffect, useMemo, useState } from "react";
import { loadCrop, loadIndex, type Index } from "../lib/data";
import { activeDistricts, districtSeries, type CropDoc } from "../lib/forecast";
import { livePrices, type LivePrice } from "../lib/live";
import { useSelection } from "../lib/selection";
import { useT } from "../lib/i18n";
import { useAuth } from "../lib/auth";
import { inr, dayLabel } from "../lib/format";
import { Card, Field, Select, Spinner, Notice } from "../components/ui";
import { CropPicker } from "../components/Pickers";
import Chart from "../components/Chart";

export default function Prices() {
  const { t, lang } = useT();
  const { profile } = useAuth();
  const [sel, setSel] = useSelection();
  const [idx, setIdx] = useState<Index | null>(null);
  const [doc, setDoc] = useState<CropDoc | null>(null);
  const [live, setLive] = useState<LivePrice[] | null>(null);
  const [range, setRange] = useState(156);
  const [err, setErr] = useState(false);
  useEffect(() => { loadIndex().then(setIdx).catch(() => setErr(true)); }, []);
  const crop = idx ? idx.crops.find((c) => c.name === sel.crop) ?? idx.crops.find((c) => c.name === (profile?.main_crops ?? [])[0]) ?? idx.crops.find((c) => c.name === "Paddy")! : null;
  useEffect(() => {
    if (!crop || !idx) return;
    let current = true;
    setDoc(null); setLive(null);
    loadCrop(crop.slug).then((d) => { if (!current) return; setDoc(d); livePrices(crop.name, idx, d, 21).then((l) => { if (current) setLive(l); }); })
      .catch(() => { if (current) setErr(true); });
    return () => { current = false; };
  }, [crop?.slug, idx]);
  const shown = doc ? activeDistricts(doc) : [];
  const district = doc ? (sel.district && shown.includes(sel.district) ? sel.district : shown[0]) : null;
  const series = useMemo(() => (doc && district ? districtSeries(doc, district) : []), [doc, district]);
  if (err) return <Notice kind="err">{t("errLoadCrop")}</Notice>;
  if (!idx || !crop) return <Spinner label={t("loading")} />;
  const distName = (x: string) => (lang === "te" && idx.district_te[x] ? idx.district_te[x] : x);
  const latestDay = live && live.length ? live[0].date : null;
  const weekAgo = latestDay ? new Date(Date.parse(latestDay) - 7 * 86400000).toISOString().slice(0, 10) : "";
  const latest = (live ?? []).filter((x) => x.date >= weekAgo)
    .sort((a, b) => Number(b.oldDistrict === district) - Number(a.oldDistrict === district) || (a.date < b.date ? 1 : -1));
  const calRaw = doc && district ? doc.calendar.district[district] ?? doc.calendar.state : null;
  const cal = calRaw && calRaw.some((v) => v != null) ? calRaw : null;
  const ranges: [string, number][] = [[t("year1"), 52], [t("year3"), 156], [t("year10"), 520], [t("allYears"), 99999]];
  return (
    <div className="stack">
      <Card className="inputs">
        <CropPicker crops={idx.crops} value={crop.name} favourites={profile?.main_crops ?? []} onChange={(c) => setSel({ crop: c, district: undefined })} />
        <Field label={t("district")}>
          <Select value={district ?? ""} onChange={(e) => setSel({ district: e.target.value })} disabled={!doc}>
            {shown.map((x) => <option key={x} value={x}>{distName(x)}</option>)}
          </Select>
        </Field>
      </Card>
      <Card title={t("mandiPrices")} sub={t("updatedTwice")}>
        {live === null ? <Spinner /> : latest.length === 0 ? <p className="muted">{t("noPricesRecent")}</p> : (
          <ul className="list">{latest.slice(0, 40).map((x, i) => (
            <li key={i} className={`item price-row ${x.oldDistrict === district ? "mine" : ""}`}>
              <div><b>{x.market}</b><div className="muted tiny">{x.district} · {dayLabel(x.date, lang, false)}{x.variety && !/^(other|local|faq)$/i.test(x.variety.trim()) && ` · ${x.variety}`}</div></div>
              <div className="right"><b className="pr">{inr(x.modal)}</b><div className="muted tiny">{t("perQuintal")}</div></div>
            </li>))}</ul>
        )}
      </Card>
      {doc && district && (
        <Card title={t("priceHistory")} sub={`${lang === "te" ? crop.te : crop.name} · ${distName(district)}`}>
          <div className="seg wide">{ranges.map(([l, w]) => <button key={w} className={range === w ? "on" : ""} onClick={() => setRange(w)}>{l}</button>)}</div>
          <Chart lang={lang} labels={{ past: t("chartPast"), live: t("chartLive"), range: t("chartRange"), be: t("chartBreakEven"), empty: t("noChart") }}
                 history={series.slice(-range)} live={(live ?? []).filter((x) => x.oldDistrict === district).map((x) => [Date.parse(x.date), x.modal] as [number, number])} />
        </Card>
      )}
      {cal && (
        <Card title={t("calendar")} sub={t("calendarHelp")}>
          <div className="cal">{cal.map((v, i) => (
            <div key={i} className="cal-m"><div className="cal-bar"><i className={v != null && v < 100 ? "lo" : "hi"} style={{ height: `${v == null ? 0 : Math.max(6, Math.min(100, (v - 70) * 2))}%` }} /></div>
              <span>{new Date(Date.UTC(2020, i, 1)).toLocaleDateString(lang === "te" ? "te-IN" : "en-IN", { month: "short", timeZone: "UTC" })}</span></div>))}</div>
        </Card>
      )}
    </div>
  );
}
