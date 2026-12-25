import { useEffect, useMemo, useState } from "react";
import { loadCrop, loadIndex, mspOn, type Index } from "../lib/data";
import { activeDistricts, districtSeries, type CropDoc } from "../lib/forecast";
import { withGeo, livePrices, type LivePrice } from "../lib/live";
import { loadMaster, districtByName, currentForOld, modelArea, parentsOf, marketLabel, OLD_DISTRICT_EN, type Master } from "../lib/geo";
import { DistrictPicker } from "../components/PlacePicker";
import { useSelection } from "../lib/selection";
import { useT } from "../lib/i18n";
import { useAuth } from "../lib/auth";
import { inr, dayLabel, todayIso } from "../lib/format";
import { convertPrice, cropUnits, unit as mkUnit } from "../lib/units";
import { unitLabel } from "../components/UnitPicker";
import { Card, Field, Spinner, Notice } from "../components/ui";
import { CropPicker } from "../components/Pickers";
import Chart from "../components/Chart";
import { VarietyCard } from "../components/VarietyCard";
import { DistrictBoard, RecentChart } from "../components/RecentBoard";
import { catalogFor, loadVarietyCatalog, onlyVariety, varietyKey, varietyPrices, UNNAMED_KEY } from "../lib/varieties";

const ageDays = (iso: string) => Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 86400000));

/** Newest report of each mandi (and variety/grade), newest first: the same mandi is not listed once per day. */
function newestPerMandi<T extends { market: string; date: string; variety?: string; grade?: string }>(rows: T[]): T[] {
  const m = new Map<string, T>();
  for (const x of rows) { const k = `${x.market}|${x.variety ?? ""}|${x.grade ?? ""}`; const o = m.get(k); if (!o || x.date > o.date) m.set(k, x); }
  return [...m.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export default function Prices() {
  const [showAllMandis, setShowAllMandis] = useState(false);
  const { t, lang } = useT();
  const { profile } = useAuth();
  const [sel, setSel] = useSelection();
  const [idx, setIdx] = useState<Index | null>(null);
  const [doc, setDoc] = useState<CropDoc | null>(null);
  const [live, setLive] = useState<LivePrice[] | null>(null);
  const [range, setRange] = useState(156);
  const [chartOpen, setChartOpen] = useState(false);      // the chart opens on "See chart" or when a period is chosen
  const [cmpYear, setCmpYear] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [showMsp, setShowMsp] = useState(false);
  const [err, setErr] = useState(false);
  useEffect(() => { loadIndex().then(setIdx).catch(() => setErr(true)); }, []);
  const [master, setMaster] = useState<Master | null>(null);
  useEffect(() => { loadMaster().then(setMaster).catch(() => undefined); }, []);
  const crop = idx ? idx.crops.find((c) => c.name === sel.crop) ?? idx.crops.find((c) => c.name === (profile?.main_crops ?? [])[0]) ?? idx.crops.find((c) => c.name === "Paddy")! : null;
  useEffect(() => {
    if (!crop || !idx) return;
    let current = true;
    setDoc(null); setLive(null);
    loadCrop(crop.slug).then((d) => { if (!current) return; setDoc(d); livePrices(crop.name, idx, d, 45).then((l) => { if (current) setLive(l); }); })
      .catch(() => { if (current) setErr(true); });
    return () => { current = false; };
  }, [crop?.slug, idx]);
  const shown = doc ? activeDistricts(doc) : [];
  // only the user's own choice: a fresh guest sees all Andhra mandis until they pick a district (never one picked for them)
  const place = master ? master.districts.find((d) => d.lgd === sel.place) ?? districtByName(master, profile?.district)
    ?? (sel.district ? currentForOld(master, sel.district) : null) ?? null : null;
  const area = doc ? modelArea(place, shown) : { district: null, exact: false };
  const district = doc && place ? area.district ?? (sel.district && shown.includes(sel.district) ? sel.district : null) : null;
  const series = useMemo(() => (doc && district ? districtSeries(doc, district) : []), [doc, district]);
  const [catTick, setCatTick] = useState(0);
  useEffect(() => { loadVarietyCatalog().then(() => setCatTick((x) => x + 1)); }, []);
  const vps = useMemo(() => (crop && live ? varietyPrices(live, crop.name, district) : []), [live, crop?.name, district, catTick]); // eslint-disable-line react-hooks/exhaustive-deps
  const vKey = crop ? sel.varieties?.[crop.name] || null : null;
  const vSel = vKey ? vps.find((v) => v.key === vKey) ?? null : null;
  if (err) return <Notice kind="err">{t("errLoadCrop")}</Notice>;
  if (!idx || !crop) return <Spinner label={t("loading")} />;
  const distName = (x: string) => (lang === "te" && idx.district_te[x] ? idx.district_te[x] : OLD_DISTRICT_EN[x] ?? x);
  // the area of the model in the farmer's words: their own (current) district when it matches, else "old X district area"
  // (Prices showed "Krishna" to an NTR farmer and "Chittor" to an Annamayya farmer)
  const areaLabel = (x: string) => (place && area.exact && x === district ? (lang === "te" ? place.te || place.name : place.name) : t("oldAreaOf", { old: distName(x) }));
  const mName = (m: string) => marketLabel(master, m, lang);
  // the mandi's own (current) district, in the farmer's language; the feed's district name only when it is not known
  const mDist = (x: LivePrice) => { const id = master?.aliases[x.raw ?? x.market]; const d = id ? master!.districts.find((k) => k.lgd === master!.markets.find((m) => m.id === id)?.district) : undefined;
    return d ? (lang === "te" ? d.te : d.name) : x.district; };
  const latestDay = live && live.length ? live[0].date : null;
  const weekAgo = latestDay ? new Date(Date.parse(latestDay) - 7 * 86400000).toISOString().slice(0, 10) : "";
  const defs = catalogFor(crop.name);
  const vLabel = (raw: string) => {
    const k = varietyKey(crop.name, raw, defs);
    if (k === UNNAMED_KEY) return "";
    const v = vps.find((x) => x.key === k);
    return v ? (lang === "te" ? v.name_te : v.name_en) : raw;
  };
  const latest = (vSel && vSel.price != null ? onlyVariety(live ?? [], crop.name, vKey, defs) : live ?? []).filter((x) => x.date >= weekAgo)
    .sort((a, b) => Number(b.oldDistrict === district) - Number(a.oldDistrict === district) || (a.date < b.date ? 1 : -1));
  const calRaw = doc && district ? doc.calendar.district[district] ?? doc.calendar.state : null;
  const cal = calRaw && calRaw.some((v) => v != null) ? calRaw : null;
  const ranges: [string, number][] = [[t("m3"), 13], [t("m6"), 26], [t("year1"), 52], [t("year3"), 156], [t("year5"), 260], [t("allYears"), 99999]];
  // the farmer's chosen unit for this crop (if it can be converted honestly); the chart is drawn in it
  const uc = sel.units?.[crop.name] ?? { u: "quintal" };
  const tu = cropUnits(crop.name).offer.includes(uc.u as never) ? mkUnit(uc.u, uc.kg) : null;
  const fx = tu ? convertPrice(1, mkUnit("quintal"), tu)! : 1;
  const unitTxt = tu ? unitLabel(uc, lang) : t("quintalWord");
  const custom = range === -1;
  const fromT = custom && from ? Date.parse(from + "-01") : -Infinity;
  const toT = custom && to ? Date.parse(to + "-01") + 31 * 86400000 : Infinity;
  const hist = (custom ? series.filter(([x]) => x >= fromT && x < toT) : series.slice(-range)).map(([x, v]) => [x, v * fx] as [number, number]);
  const yearAgo = cmpYear && hist.length ? series.filter(([x]) => x >= hist[0][0] - 364 * 86400000 && x <= hist[hist.length - 1][0] - 364 * 86400000)
    .map(([x, v]) => [x + 364 * 86400000, v * fx] as [number, number]) : [];
  const msp = showMsp ? mspOn(idx, crop.name, todayIso()) : null;
  return (
    <div className="stack">
      <Card className="inputs">
        <CropPicker crops={idx.crops} value={crop.name} favourites={profile?.main_crops ?? []} onChange={(c) => setSel({ crop: c })} />
        {master && <DistrictPicker districts={master.districts} value={place} recent={sel.recentPlaces ?? []}
          onChange={(lgd) => { const d = master.districts.find((x) => x.lgd === lgd)!; setSel({ place: lgd, district: parentsOf(d)[0], recentPlaces: [lgd, ...(sel.recentPlaces ?? []).filter((x) => x !== lgd)].slice(0, 5) }); }} />}
      </Card>
      {live && district && (vps.filter((v) => v.price != null).length >= 2 || vps.length >= 3) && (
        <VarietyCard vps={vps} selected={vKey} cropName={lang === "te" ? crop.te : crop.name} district={district} distName={(x: string) => (x === district ? areaLabel(x) : distName(x))}
          allPrice={null} onSelect={(k) => setSel({ varieties: { ...(sel.varieties ?? {}), [crop.name]: k ?? "" } })} />
      )}
      <Card title={t("mandiPrices")} sub={vSel ? `${lang === "te" ? vSel.name_te : vSel.name_en} · ${t("updatedTwice")}` : t("updatedTwice")}>
        {live === null ? <Spinner /> : latest.length === 0 ? <p className="muted">{t("noPricesRecent")}</p> : (
          <ul className="list">{newestPerMandi(latest).slice(0, showAllMandis ? 200 : 8).map((x, i) => (
            <li key={i} className={`item price-row ${x.oldDistrict === district ? "mine" : ""}`}>
              <div><b>{mName(x.market)}</b><div className="muted tiny">{mDist(x)} · {dayLabel(x.date, lang, false)}{vLabel(x.variety) && ` · ${vLabel(x.variety)}`}{x.grade && x.grade !== "FAQ" && x.grade !== "Local" && lang !== "te" && ` · ${t("gradeWord")}: ${x.grade}`}{ageDays(x.date) > 3 && <span className="stale"> · {t("daysOld", { n: ageDays(x.date) })}</span>}</div></div>
              <div className="right"><b className="pr">{inr(x.modal)}</b><div className="muted tiny">{t("perQuintal")}</div></div>
            </li>))}</ul>
        )}
        {newestPerMandi(latest).length > 8 && <button type="button" className="btn btn-plain" onClick={() => setShowAllMandis(!showAllMandis)}>{showAllMandis ? t("bizShowFewer") : t("bizShowAll", { n: newestPerMandi(latest).length })}</button>}
      </Card>
      {live && district && live.length > 0 && (() => {
        const lv0 = vSel && vSel.price != null ? onlyVariety(live, crop.name, vKey, defs) : live;
        const lv = withGeo(lv0, master);   // current district of each mandi (for the district board)
        return <><RecentChart live={lv} district={district} place={areaLabel(district)} mName={mName} /><DistrictBoard live={lv} district={district} distName={(x: string) => (x === district ? areaLabel(x) : distName(x))}
          lgdName={(l) => { const d = master?.districts.find((k) => k.lgd === l); return d ? (lang === "te" ? d.te || d.name : d.name) : null; }} mineLgd={place?.lgd ?? null} /></>;
      })()}
      {doc && district && (
        <Card title={t("priceHistory")} sub={`${lang === "te" ? crop.te : crop.name} · ${areaLabel(district)}`}>
          <div className="seg ranges">{[...ranges, [t("customRange"), -1] as [string, number]].map(([l, w]) => <button key={w} className={range === w ? "on" : ""} onClick={() => { setRange(w); setChartOpen(true); }}>{l}</button>)}</div>
          {custom && (() => {
            const first = series.length ? new Date(series[0][0]).toISOString().slice(0, 7) : "";
            const last = series.length ? new Date(series[series.length - 1][0]).toISOString().slice(0, 7) : "";
            // months as a list in the user's language (the browser's month box showed "Nov 2026" in English on a Telugu screen)
            const months: string[] = [];
            if (first && last) for (let y = +first.slice(0, 4), m = +first.slice(5, 7); `${y}-${String(m).padStart(2, "0")}` <= last; m === 12 ? (y++, m = 1) : m++) months.push(`${y}-${String(m).padStart(2, "0")}`);
            const mLabel = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString(lang === "te" ? "te-IN" : "en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
            const pick = (v: string, set: (x: string) => void, label: string) => (
              <select className="inp" aria-label={label} value={v} onChange={(e) => set(e.target.value)}>
                <option value="">–</option>{[...months].reverse().map((ym) => <option key={ym} value={ym}>{mLabel(ym)}</option>)}</select>);
            return (
              <div className="grid2 range-in">
                <Field label={t("rangeFrom")}>{pick(from, setFrom, t("rangeFrom"))}</Field>
                <Field label={t("rangeTo")}>{pick(to, setTo, t("rangeTo"))}</Field>
              </div>);
          })()}
          <div className="chart-opts">
            <label><input type="checkbox" checked={cmpYear} onChange={(e) => setCmpYear(e.target.checked)} /> {t("cmpYear")}</label>
            {mspOn(idx, crop.name, todayIso()) && <label><input type="checkbox" checked={showMsp} onChange={(e) => setShowMsp(e.target.checked)} /> {t("cmpMsp")}</label>}
          </div>
          {hist.length > 1 && (() => { const a = hist[0][1], b = hist[hist.length - 1][1], d = b - a;   // one sentence before the chart
            return <p className={`mv-lead ${d > 0 ? "pos" : d < 0 ? "neg" : ""}`}><b>{Math.abs(d) < 1 ? t("histSame") : t(d > 0 ? "histUp" : "histDown", { d: inr(Math.abs(d)), from: dayLabel(new Date(hist[0][0]).toISOString(), lang) })}</b></p>; })()}
          <details className="more-sec chart-sec" open={chartOpen} onToggle={(e) => setChartOpen((e.target as HTMLDetailsElement).open)}><summary>{t("seeChart")}</summary>
          <Chart lang={lang} labels={{ past: t("chartPast"), live: t("chartLive"), range: t("chartRange"), be: t("chartBreakEven"), empty: t("noChart") }}
                 history={hist} compare={yearAgo} refLine={msp ? msp.msp * fx : null} extraLabels={{ compare: t("cmpYearKey"), ref: t("cmpMspKey") }}
                 live={(live ?? []).filter((x) => x.oldDistrict === district).map((x) => [Date.parse(x.date), x.modal * fx] as [number, number])} />
          <p className="muted tiny">{t("chartUnit", { unit: unitTxt })}</p>
          </details>
        </Card>
      )}
      {cal && (
        <Card title={t("calendar")} sub={t("calendarHelp")}>
          {(() => {   // the best months in words first (green bars = good months to sell), with rough rupees from the last year's average
            const mon = (i: number) => new Date(Date.UTC(2020, i, 1)).toLocaleDateString(lang === "te" ? "te-IN" : "en-IN", { month: "short", timeZone: "UTC" });
            const idxs = cal.map((v, i) => [v, i] as [number | null, number]).filter(([v]) => v != null) as [number, number][];
            const best = [...idxs].sort((a, b) => b[0] - a[0]).slice(0, 3), worst = [...idxs].sort((a, b) => a[0] - b[0])[0];
            const yr = series.slice(-52), base = yr.length ? yr.reduce((a, [, v]) => a + v, 0) / yr.length : null;
            return <p className="cal-best"><b>{t("calBest", { m: best.map(([, i]) => mon(i)).join(", ") })}</b>{base ? ` ${t("calAbout", { p: inr(Math.round(base * fx * best[0][0] / 100 / 10) * 10), m: mon(best[0][1]) })}` : ""}
              {worst ? <><br /><span className="small">{t("calWorst", { m: mon(worst[1]) })}{base ? ` ${t("calAbout", { p: inr(Math.round(base * fx * worst[0] / 100 / 10) * 10), m: mon(worst[1]) })}` : ""}</span></> : null}</p>;
          })()}
          <div className="cal">{cal.map((v, i) => (
            <div key={i} className="cal-m"><div className="cal-bar"><i className={v != null && v < 100 ? "lo" : "hi"} style={{ height: `${v == null ? 0 : Math.max(6, Math.min(100, (v - 70) * 2))}%` }} /></div>
              <span>{new Date(Date.UTC(2020, i, 1)).toLocaleDateString(lang === "te" ? "te-IN" : "en-IN", { month: "short", timeZone: "UTC" })}</span></div>))}</div>
        </Card>
      )}
    </div>
  );
}
