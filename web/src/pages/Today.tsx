import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { loadCrop, loadIndex, mspOn, normKey, type Index } from "../lib/data";
import { activeDistricts, breakEven, decide, districtSeries, farmerForecast, HORIZONS, receipt, type CropDoc, type Horizon, type Forecast, type Storage } from "../lib/forecast";
import { latestIn, latestInPlace, livePrices, withGeo, type LivePrice } from "../lib/live";
import { loadMaster, districtByName, districtCrops, currentForOld, modelArea, marketsFor, parentsOf, type Master } from "../lib/geo";
import { DistrictPicker, MarketPicker } from "../components/PlacePicker";
import { useSelection } from "../lib/selection";
import { useT, type Key } from "../lib/i18n";
import { logEvent, useAuth } from "../lib/auth";
import { supabase, errKey, configured } from "../lib/supabase";
import { inr, dayLabel, todayIso } from "../lib/format";
import { PriceFinder, varWatchHits } from "../components/PriceFinder";
import { Button, Card, Field, Input, Notice, Spinner } from "../components/ui";
import { CropPicker, Listen, StoragePicker } from "../components/Pickers";
import Chart from "../components/Chart";
import { LedTicker, Sack, Signboard, Tarazu } from "../components/Art";
import { SellExpenses } from "../components/SellExpenses";
import { cropIcon } from "../lib/crops";
import { ownKey, ownRents, setOwnRent, storageFor, type StorageInfo } from "../lib/storage";
import type { DistrictWeather } from "../lib/data";
import { lastWeather, liveWeather, sharedWeek, sky, type LiveWeather } from "../lib/liveWeather";
import { loadVarietyCatalog, onlyVariety, varietyPrices, varietyKey, catalogFor } from "../lib/varieties";
import { VarietyPicker, tierLine, useVarietyStatus } from "../components/VarietyPicker";
import { priceTier } from "../lib/varieties";
import { UnitPicker, UnitWorking, unitLabel, type UnitChoice } from "../components/UnitPicker";
import { convertPrice, cropUnits, rupees, unit as mkUnit } from "../lib/units";
import { AlertCard, AlertHits, BestMandiCard, MoveCard } from "../components/Market";
import { QtyPicker } from "../components/QtyPicker";
import { entryFor, entryLabel, qtyQuintals, type QtyEntry } from "../lib/quantity";
import { ShortCard } from "../components/ShortCard";
import { OutlookCard } from "../components/OutlookCard";
import { MandiForecastCard } from "../components/MandiForecastCard";
import { EvidenceCard } from "../components/EvidenceCard";
import { SignalsCard } from "../components/SignalsCard";

const DAY = 86400000;
const NO_COSTS = "No costs (price effect only)";

/** Storage choices for the crop: its own research numbers when the crop file has them (older data: the shared table). */
export function storageOptions(idx: Index, kind: string | null, doc?: CropDoc | null): Record<string, [number, number, number]> {
  const own = doc?.storage ? Object.fromEntries(Object.entries(doc.storage).map(([o, v]) => [o, [v.loss, v.rent, v.rate] as [number, number, number]])) : null;
  return { ...(own ?? idx.storage_sets[kind ?? "Durable"] ?? idx.storage_sets.Durable), [NO_COSTS]: [0, 0, 0] };
}

export default function Today() {
  const { t, lang } = useT();
  const { profile, session } = useAuth();
  const [sel, setSel] = useSelection();
  const [idx, setIdx] = useState<Index | null>(null);
  const [doc, setDoc] = useState<CropDoc | null>(null);
  const [err, setErr] = useState<Key | null>(null);
  const [live, setLive] = useState<LivePrice[]>([]);
  const [date, setDate] = useState(todayIso());
  const [price, setPrice] = useState("");
  const [edited, setEdited] = useState(false);
  const [editing, setEditing] = useState(false);
  const [details, setDetails] = useState(false);

  useEffect(() => { loadIndex().then(setIdx).catch(() => setErr("errLoadCrop")); }, []);
  const [master, setMaster] = useState<Master | null>(null);
  useEffect(() => { loadMaster().then(setMaster).catch(() => undefined); }, []);
  const [catTick, setCatTick] = useState(0);
  useEffect(() => { loadVarietyCatalog().then(() => setCatTick((x) => x + 1)); }, []);
  const favs = profile?.main_crops ?? [];
  const crop = useMemo(() => {
    if (!idx) return null;
    const fav = favs.find((c) => idx.crops.some((x) => x.name === c));
    return idx.crops.find((c) => c.name === sel.crop) ?? idx.crops.find((c) => c.name === fav) ?? idx.crops.find((c) => c.name === "Paddy")!;
  }, [idx, sel.crop, favs.join()]);

  useEffect(() => {
    if (!crop || !idx) return;
    let current = true;                                  // ignore late answers for a crop no longer shown
    setDoc(null); setLive([]); setErr(null); setPrice(""); setEdited(false);
    loadCrop(crop.slug).then((d) => {
      if (!current) return;
      setDoc(d);
      livePrices(crop.name, idx, d).then((l) => { if (current) setLive(l); });
    }).catch(() => { if (current) setErr("errLoadCrop"); });
    return () => { current = false; };
  }, [crop, idx]);

  // the farmer's current district (one of the 28, independent of the crop) and, from it, the older 13-district area
  // whose price history and forecast the app uses (LGD mandal membership; labelled when it is a wider area)
  const place = useMemo(() => {
    if (!master) return null;
    // only the farmer's own choice (or their profile / older saved district): never chosen from crop or price availability
    return master.districts.find((d) => d.lgd === sel.place) ?? districtByName(master, profile?.district)
      ?? (sel.district ? currentForOld(master, sel.district) : null) ?? null;
  }, [master, sel.place, sel.district, profile?.district]);
  const area = useMemo(() => (doc ? modelArea(place, activeDistricts(doc)) : { district: null, exact: false }), [doc, place]);
  const district = useMemo(() => {
    if (!doc || !idx || !place) return null;
    const shown = activeDistricts(doc);
    if (area.district) return area.district;
    if (!place && sel.district && shown.includes(sel.district)) return sel.district;
    const mine = profile?.district ? idx.new_to_old[normKey(profile.district)] : undefined;
    if (mine && shown.includes(mine)) return mine;
    return shown.reduce((a, d) => (districtSeries(doc, d).length > districtSeries(doc, a).length ? d : a), shown[0]);
  }, [doc, idx, sel.district, profile, area.district, place]);

  const options = useMemo(() => (idx && crop ? storageOptions(idx, crop.storage_type, doc?.crop === crop.name ? doc : null) : {}), [idx, crop, doc]);
  const storageName = sel.storage && options[sel.storage] ? sel.storage : Object.keys(options)[0];
  const [own, setOwn] = useState(ownRents);
  useEffect(() => { const on = () => setOwn(ownRents()); addEventListener("ownrents", on); return () => removeEventListener("ownrents", on); }, []);
  const noCosts = storageName === NO_COSTS;
  const info: StorageInfo | null = useMemo(() => (idx && crop && options[storageName] && !noCosts
    ? storageFor(idx, doc, crop.storage_type, district, storageName, options[storageName], own[ownKey(crop.storage_type, storageName)]) : null),
    [idx, crop, doc, district, storageName, options, own, noCosts]);
  const st: Storage = info ? info.st : { loss: 0, rent: 0, rate: 0 };
  // the farmer's quantity in their own unit (per crop); every money figure uses its canonical weight (lib/quantity.ts)
  const qEntry: QtyEntry = crop ? entryFor(sel, crop.name) : { n: 0, u: "quintal" };
  const qtyQ = qEntry.n > 0 ? qtyQuintals(qEntry) : null;   // quintals; null when not entered or the weight is not known (no guessing)
  const [qtyTouched, setQtyTouched] = useState(false);
  const qtyRemembered = !!(crop && sel.qtyBy?.[crop.name] && qEntry.n > 0 && !qtyTouched);
  const qtyLabel = entryLabel(qEntry, lang);
  const setQty = (q: QtyEntry) => { setQtyTouched(true); if (crop) setSel({ qtyBy: { ...(sel.qtyBy ?? {}), [crop.name]: q } }); };
  const packKg = crop ? sel.packKg?.[crop.name] ?? {} : {};
  const setPackKg = (u: string, kg: number) => { if (crop) setSel({ packKg: { ...(sel.packKg ?? {}), [crop.name]: { ...packKg, [u]: kg } } }); };
  const isToday = date === todayIso();
  const nearToday = Math.abs(Date.parse(date) - Date.parse(todayIso())) <= 3 * DAY;
  // the farmer's variety: its own reports only (all varieties when none is chosen or it has no recent report)
  const vKey = crop ? sel.varieties?.[crop.name] ?? null : null;
  const vps = useMemo(() => (crop ? varietyPrices(live, crop.name, district) : []), [live, crop, district, catTick]); // eslint-disable-line react-hooks/exhaustive-deps
  const vSel = vKey ? vps.find((v) => v.key === vKey) ?? null : null;
  const vStatus = useVarietyStatus(crop?.name);
  const vName = vSel ? (lang === "te" ? vSel.name_te : vSel.name_en) : "";
  const liveV = useMemo(() => (vSel && vSel.price != null && crop ? onlyVariety(live, crop.name, vKey) : live), [live, vSel, vKey, crop]);
  const chooseVariety = (k: string | null) => { if (crop) setSel({ varieties: { ...(sel.varieties ?? {}), ...{ [crop.name]: k ?? "" } } }); };
  const liveG = useMemo(() => withGeo(liveV, master), [liveV, master]);
  const watchHits = useMemo(() => (crop && liveG.length ? placeWatchHits(crop.name, liveG) : []), [crop, liveG]);
  const varHits = useMemo(() => {
    if (!crop || !live.length) return [];
    const g = withGeo(live, master);
    return varWatchHits(crop.name, (v, pl, since) => g.some((x) => x.lgd === pl && x.date > since && varietyKey(crop.name, x.variety, catalogFor(crop.name)) === v));
  }, [crop, live, master]);
  const chosenMarket = place ? sel.markets?.[place.lgd] ?? "" : "";
  const placeHere = place && nearToday ? (chosenMarket && latestInPlace(liveG, place.lgd, chosenMarket)) || latestInPlace(liveG, place.lgd) : null;
  const placeKind = placeHere ? (chosenMarket && liveG.some((x) => x.marketId === chosenMarket && x.date === placeHere.date) ? "market" : "place") : null;
  const allHere = place && nearToday ? latestInPlace(withGeo(live, master), place.lgd) ?? (district ? latestIn(live, district) : null) : district && nearToday ? latestIn(live, district) : null;
  const fresh = (x: { date: string } | null | undefined) => !!x && Date.parse(date) - Date.parse(x.date) <= 7 * DAY;
  const liveHere = fresh(placeHere) ? placeHere : null;     // local verified quote, at most a week old
  const nearbyQuote = !liveHere && district && nearToday ? latestIn(liveV, district) : null;   // reference only, never the farmer's price
  const placeName = place ? (lang === "te" ? place.te : place.name) : "";
  const vState = vSel && vSel.price != null && vSel.scope === "state" && nearToday ? vSel : null;

  const pricesOnly = doc?.tier === "prices" || crop?.tier === "prices";
  const base = useMemo(() => {
    if (!doc || !district || pricesOnly) return null;
    try { return farmerForecast(doc, district, date, 1000); } catch { return null; }
  }, [doc, district, date, pricesOnly]);
  void base;
  const autoPrice = liveHere ? Math.round(liveHere.price / 10) * 10 : 0;
  const priceKey = `${crop?.name}|${district}|${date}|${vKey ?? ""}`;
  const [priceFor, setPriceFor] = useState("");
  useEffect(() => { if (!edited && autoPrice) { setPrice(String(autoPrice)); setPriceFor(priceKey); } }, [autoPrice, edited, priceKey]);
  useEffect(() => { setEdited(false); setEditing(false); }, [crop?.name, district, date, vKey]);

  const P = Number(price);
  // the farmer's unit for showing prices (kept per crop); the advice always works in Rs per quintal
  const uc: UnitChoice = (crop && sel.units?.[crop.name]) || { u: "quintal" };
  const setUnit = (c: UnitChoice) => { if (crop) setSel({ units: { ...(sel.units ?? {}), [crop.name]: c } }); };
  const unitOk = crop ? cropUnits(crop.name).report === "quintal" : false;
  const target = unitOk ? mkUnit(uc.u, uc.kg) : null;
  const inUnit = (perQ: number) => (target ? convertPrice(perQ, mkUnit("quintal"), target) : null);
  // any per-quintal quote shown in the farmer's price unit, with the unit always named (variety lines, finder)
  const uText = target ? unitLabel(uc, lang) : t("quintalWord");
  const fmtQ = (perQ: number): [string, string] => [inr(rupees(target ? inUnit(perQ)! : perQ)), `/ ${uText}`];
  const fmtLine = (perQ: number) => fmtQ(perQ).join(" ");
  const valid = P >= 100 && P <= 100000 && (edited || priceFor === priceKey);
  const f = useMemo(() => (doc && district && valid && !pricesOnly ? farmerForecast(doc, district, date, P) : null), [doc, district, date, P, valid, pricesOnly]);
  const moneyWeeks = sel.moneyWeeks ?? 12;
  const d0 = f && crop && !crop.perishable ? decide(P, f, st, moneyWeeks) : null;
  // crops where following the advice lost money on average in unseen years: advise selling (store_ok from the pipeline)
  const d = d0 && doc?.store_ok === false && d0.why === "store" ? { ...d0, best: d0.options[0], why: "pastLoss" as const } : d0;

  if (err) return <Notice kind="err">{t(err)} <button className="link" onClick={() => location.reload()}>{t("retry")}</button></Notice>;
  if (!idx || !crop) return <Spinner label={t("loading")} />;

  const cropName = lang === "te" ? crop.te : crop.name;
  // weather: the farmer's chosen district (its main older district has the weather point), never the market that
  // supplied a price or the crop's forecast area; without a chosen district, the older district the farmer set
  const wxDistrict = place ? parentsOf(place)[0] ?? null : sel.district ?? district;
  const wxPlace = place ? (lang === "te" ? place.te : place.name) : wxDistrict ? (lang === "te" && idx.district_te[wxDistrict] ? idx.district_te[wxDistrict] : wxDistrict) : "";
  const distName = (x: string) => (lang === "te" && idx.district_te[x] ? idx.district_te[x] : x);
  // price movement, "why", best mandi after transport and alerts: from the mandi reports of the chosen variety
  const cal = doc && district ? (doc.calendar.district[district] ?? doc.calendar.state) : null;
  const mo = new Date(date).getMonth();
  const seasonalPct = cal && cal[mo] != null && cal[(mo + 1) % 12] != null ? ((cal[(mo + 1) % 12]! - cal[mo]!) / cal[mo]!) * 100 : null;
  const rainAlert = !!(district && idx.weather?.districts?.[district]?.alerts?.includes("rain"));
  const hereRows = district ? liveV.filter((x) => x.oldDistrict === district) : [];
  const nowQ = vSel?.price ?? (allHere ? allHere.price : null);
  // prices-only crops: the tested outlook is their main forecast, so it stays on the main screen
  // no Andhra district series for this crop (e.g. Coconut since June): the card still shows a tested outlook from another state, labelled as such
  const outlookEl = doc && (district || place) && nearToday && <OutlookCard outlook={doc.outlook} district={district ?? null} distName={distName} cropName={cropName} P={valid ? P : null} qtyQ={qtyQ}
    st={crop.perishable || noCosts ? null : st} moneyWeeks={moneyWeeks} only={pricesOnly ? undefined : [1, 3]} fmt={fmtLine} />;
  const marketCards = doc && district && nearToday && (
    <>
      {hereRows.length > 0 && <MoveCard rows={hereRows} all={liveV} place={distName(district)} seasonalPct={seasonalPct} mspRsQ={mspOn(idx, crop.name, date)?.msp ?? null}
        rainAlert={rainAlert} uc={uc} unitOk={unitOk} />}
      <ShortCard short={doc.short} district={district} place={distName(district)} uc={uc} unitOk={unitOk} varietyChosen={!!(vSel && vSel.price != null)} />
      <MandiForecastCard crop={crop.name} market={liveHere?.market} spellings={vSel && vSel.price != null ? vSel.spellings : null} varietyLabel={vName} />
      <EvidenceCard crop={crop.name} district={district} lgd={place?.lgd ?? null} fmt={fmtLine} />
      {/* shared-model outlook: crops with their own advice get only the extra horizons here (in "More") */}
      {!pricesOnly && outlookEl}
      <SignalsCard crop={crop.name} district={district} lgd={place?.lgd ?? null} cropLabel={cropName} placeLabel={wxPlace} />
      {valid && <BetterNearby live={liveV} district={district} P={P} qtyQ={qtyQ} qtyLabel={qtyLabel} />}
      <div id="cmp-mandis" /><BestMandiCard rows={liveV} home={district} distName={distName} qtyQ={qtyQ} qtyLabel={qtyLabel} uc={uc} unitOk={unitOk} />
      <div id="price-alert" /><AlertCard crop={crop.name} cropName={cropName} variety={vSel && vSel.price != null ? vKey : null} varietyName={vName} uc={uc} unitOk={unitOk} nowQ={nowQ} />
    </>
  );

  const liveNow = new Set(liveG.filter((x) => x.marketId && Date.parse(x.date) >= Date.now() - 14 * DAY).map((x) => x.marketId!));
  const marketRows = master && place ? marketsFor(master, place.lgd, crop.name, liveNow) : [];
  const allMarketRows = master ? marketsFor(master, null, crop.name, liveNow) : [];

  const chosenName = chosenMarket && master ? master.markets.find((m) => m.id === chosenMarket)?.name ?? "" : "";
  const priceLine = !liveHere ? "" : placeHere && placeKind === "market" ? t("priceFromMarket", { date: dayLabel(liveHere.date, lang, false), market: liveHere.market })
    : placeHere ? (chosenMarket ? `${t("chosenNoPrice", { crop: cropName, market: chosenName })} ` : "") + (placeHere.markets > 1
      ? t("priceFromPlace", { date: dayLabel(liveHere.date, lang, false), market: liveHere.market, n: placeHere.markets, place: placeName })
      : t("priceFromPlace1", { date: dayLabel(liveHere.date, lang, false), market: liveHere.market, place: placeName }))
    : t("priceFromMandi", { date: dayLabel(liveHere.date, lang, false), market: liveHere.market });
  const areaNote = place && district && !area.exact ? (area.district ? t("modelWider", { old: distName(district) }) : t("modelOther", { crop: cropName, place: placeName, old: distName(district) })) : "";
  const noLocal = !!(place && nearToday && !liveHere && !edited && doc);
  // the heading says what the price is: never "today's" for an older quote (Part 3.5C.1)
  const quoteDate = !edited ? liveHere?.date ?? vState?.date ?? null : null;
  const qAge = quoteDate ? Math.round((Date.parse(date) - Date.parse(quoteDate)) / DAY) : null;
  const qDay = quoteDate ? dayLabel(quoteDate, lang) : "";
  const priceHead = edited ? t("priceHeadYours")
    : liveHere ? (place && !placeHere ? t("priceHeadNearby", { date: qDay })
      : qAge === 0 ? (isToday ? t("priceHeadToday") : t("priceHeadOn", { date: qDay }))
      : qAge != null && qAge <= 3 ? t("priceHeadLatest", { date: qDay }) : t("priceHeadPrevious", { date: qDay }))
    : t("priceHeadNoLocal", { place: placeName });

  // the advice in one sentence (also read aloud)
  let headline = "", sentence = "";
  if (d) {
    const sell = d.best.label === "sell";
    headline = sell ? t("sellNow") : t("storeFor", { h: d.best.label });
    const n = Math.round((d.bestStore.chance ?? 0) * 10);
    // totals for the farmer's quantity; per quintal while the weight of their bags is not known
    const total = (perQ: number) => (qtyQ != null ? inr(perQ * qtyQ) : t("perQuintalShort", { v: inr(perQ) }));
    sentence = d.why === "store" ? `${t("storeReason", { gain: total(d.best.gainPerQ) })} ${t("chanceWords", { n: Math.round((d.best.chance ?? 0) * 10) })}`
      : d.why === "risky" ? t("reasonRisky", { n })
      : d.why === "needMoney" ? t("reasonNeedMoney", { h: d.bestStore.label, gain: total(d.bestStore.gainPerQ) })
      : d.why === "pastLoss" ? t("reasonPastLoss", { crop: cropName })
      : t("sellReason");
  }

  const weatherEl = wxDistrict && !(sel.place && !place) && (sel.place || sel.district || profile?.district || doc) && idx.weather?.districts?.[wxDistrict] ? <WeatherStrip w={idx.weather.districts[wxDistrict]} place={wxPlace} district={wxDistrict} lgd={place?.lgd ?? null} oldName={distName(wxDistrict)} durable={!crop.perishable && !pricesOnly} /> : null;
  const moreTitle = t("moreInfo");
  const openMore = (id: string) => {
    const m = document.querySelector<HTMLDetailsElement>(".more-info"); if (m) m.open = true;
    setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };
  const shortcuts = doc && district && nearToday ? (
    <div className="shortcuts">
      <button type="button" className="chip" onClick={() => openMore("cmp-mandis")}>⚖️ {t("scCompare")}</button>
      <button type="button" className="chip" onClick={() => openMore("price-alert")}>🔔 {t("scAlert")}</button>
    </div>) : null;
  // the one spoken summary: price with its source, the farmer's crop value, the advice and how sure it is
  const sayAll = [t("priceSayHead", { head: priceHead, price: inr(P) }) + (!edited && liveHere ? ` ${priceLine}` : ""),
    qtyQ != null && valid ? t("qtyValue", { v: inr(P * qtyQ) }) : "", headline ? `${headline}. ${sentence}` : "",
    f && doc?.tier === "caution" ? t("lessSure", { crop: cropName }) : ""].filter(Boolean).join(". ");
  const unitEl = (<div className="price-unit">{doc && unitOk && <UnitPicker crop={crop.name} value={uc} onChange={setUnit} district={district ?? undefined} market={liveHere?.market} priceQ={valid ? P : undefined}
          priceNote={vSel && vSel.price == null && !edited ? t("allVarietiesShort", { crop: cropName }) : undefined} />}</div>);
  const qtyCard = (
    <Card className="qin chalk qty-card">
        <>
          <div className="lbl lbl-light">{t("howMuch")}</div>
          <QtyPicker crop={crop.name} value={qEntry} onChange={setQty} perQuintal={valid ? P : null} packKg={packKg} onPackKg={setPackKg}
            hintKg={(u) => (u === "bag" ? cropUnits(crop.name).bagHint?.kg : undefined)} />
          {qtyRemembered && <p className="tiny remembered">↺ {t("qtyRemembered")}</p>}
        </>
        {!crop.perishable && <details className="in-more">
          <summary>{t("storeOptions")}</summary>
          <div className="lbl lbl-light">{t("whereStore")}</div>
          <StoragePicker options={options} value={storageName} onChange={(s) => setSel({ storage: s })} />
          <div className="lbl lbl-light">{t("moneyWhen")}</div>
          <div className="seg wide money" role="radiogroup" aria-label={t("moneyWhen")}>
            {([0, 4, 8, 12] as const).map((w) => (
              <button type="button" key={w} role="radio" aria-checked={moneyWeeks === w} className={moneyWeeks === w ? "on" : ""}
                      onClick={() => setSel({ moneyWeeks: w })}>{t(`money${w}` as Key)}</button>))}
          </div>
        </details>}
    </Card>);
  return (
    <div className="stack">
      <Signboard slim />
      {varHits.map((w) => <Notice key={`v${w.variety}${w.place}`} kind="ok">🔔 {t("lvWatchHit", { variety: vps.find((v) => v.key === w.variety)?.[lang === "te" ? "name_te" : "name_en"] ?? w.variety })}</Notice>)}
      {watchHits.map((w) => <Notice key={w.place} kind="ok">🔔 {t("watchHit", { crop: cropName, place: master?.districts.find((d) => d.lgd === w.place)?.[lang === "te" ? "te" : "name"] ?? w.place })}</Notice>)}
      <Card className="inputs chalk">
        <h2 className="chalk-h">{t("yourCrop")}</h2>
        {master && !place && <p className="lbl lbl-light pick-place">📍 {t("chooseDistrictFirst")}</p>}
        <div className="place-row">
        {master && <DistrictPicker districts={master.districts} value={place} recent={sel.recentPlaces ?? []}
          onChange={(lgd) => { const d = master.districts.find((x) => x.lgd === lgd)!; setSel({ place: lgd, district: parentsOf(d)[0], recentPlaces: [lgd, ...(sel.recentPlaces ?? []).filter((x) => x !== lgd)].slice(0, 5) }); }} />}
        {master && place && <MarketPicker markets={marketRows} all={allMarketRows} value={chosenMarket} cropName={cropName} districtName={placeName}
          onChange={(id) => setSel({ markets: { ...(sel.markets ?? {}), [place.lgd]: id } })}
          fav={sel.favMarkets ?? []} onFav={(id) => setSel({ favMarkets: (sel.favMarkets ?? []).includes(id) ? (sel.favMarkets ?? []).filter((x) => x !== id) : [...(sel.favMarkets ?? []), id] })} />}
        </div>
        <CropPicker crops={idx.crops} value={crop.name} favourites={favs} onChange={(c) => setSel({ crop: c })}
          local={master && place ? { place: lang === "te" ? place.te : place.name, crops: districtCrops(master, place.lgd) } : undefined} />
        {doc && vps.length > 0 && <VarietyPicker crop={crop.name} vps={vps} selected={vKey || null} onSelect={chooseVariety} status={vStatus} distName={distName} fmt={fmtLine} />}
      </Card>

      <AlertHits cropName={(c) => (lang === "te" ? idx.crops.find((x) => x.name === c)?.te ?? c : c)} />


      {master && !place ? null : !doc ? <Spinner label={t("loading")} /> : pricesOnly || !district ? (   /* no Andhra district series for this crop (all stale): mandi prices, not an endless spinner */
        <>
          {/* prices-only crops: the farmer can still type an offer (no other district's price is used for the totals) */}
          <PricesOnly idx={idx} crop={crop.name} cropName={cropName} live={liveV} district={district ?? ""} distName={distName} lastSeen={doc.last_seen} listen={!valid} />
          <Card className="po-own">
            {!valid && <p className="small">{t("poOwnPrice")}</p>}
            <Field label={t("yourOfferPrice")} error={price && !valid ? t("errPrice") : null}>
              <Input type="number" inputMode="numeric" value={price} placeholder="₹" onChange={(e) => { setPrice(e.target.value); setEdited(true); }} />
            </Field>
            {unitEl}
          </Card>
          {qtyCard}
          {outlookEl}
          {valid && <Listen text={sayAll} />}
          {valid && <SellExpenses crop={crop.name} perQ={P} entry={qEntry} edited={edited} />}
          <details className="more-sec more-info"><summary>{moreTitle}</summary>{weatherEl}{marketCards}</details></>
      ) : (
        <>
          <Card>
            <div className="price-big">
              <div className="muted small price-head">{priceHead}</div>
              {unitOk && uc.u !== "quintal" && target && valid ? (<>
                <div className="pb-v">{inr(rupees(inUnit(P)!))} <small>{t("perUnit", { unit: unitLabel(uc, lang) })}</small></div>
              </>) : (
                <div className="pb-v">{valid ? inr(P) : "–"} <small>{t("perQuintal")}</small></div>
              )}
              {crop && !unitOk && <p className="muted tiny">{t("unitUnverified")}</p>}
              {vSel && vSel.price != null && <div className="var-tag">{t("varPriceOf", { variety: vName })}</div>}
              {!edited && liveHere && <div className="live-line"><span className="dot" /> {priceLine}</div>}
              {!edited && !liveHere && vState && <div className="live-line"><span className="dot" /> {t("varPriceState", { date: dayLabel(vState.date!, lang, false), n: vState.markets })}</div>}
              {!edited && nearbyQuote && <div className="small ref-line">↗ {t("nearbyRef", { market: nearbyQuote.market, date: dayLabel(nearbyQuote.date, lang, false), price: fmtLine(nearbyQuote.price) })}</div>}
              {noLocal && place && <NoLocalPrice crop={crop.name} cropName={cropName} place={place.lgd} placeName={placeName} live={liveG} master={master} />}
              {vSel && vSel.price == null && (() => {
                const tier = priceTier(vSel, vStatus[vSel.key]);
                return (
                  <div className="tier-box">
                    {place ? <PriceFinder crop={crop.name} variety={vSel.key} varietyName={vName} lgd={place.lgd} placeName={placeName}
                                          market={chosenMarket || null} distName={distName} fmt={unitOk ? fmtQ : undefined} />
                      : <>{tier !== "none" && <div className={`small tier-${tier}`}><b>{vName}:</b> {tierLine(t, lang, tier, vSel, vStatus[vSel.key], distName, fmtLine)}</div>}
                          {tier === "none" && <div className="small">{t("tierNoneFor", { variety: vName })}</div>}</>}
                    <Notice kind="warn">{t("varNoPriceUsing", { variety: vName, crop: cropName })}</Notice>
                  </div>);
              })()}
              {vSel && vSel.price != null && <p className="muted tiny">{t("varAdviceNote", { crop: cropName })}</p>}
            </div>
            {unitEl}
            {shortcuts}
            {valid && unitOk && uc.u !== "quintal" && (
              <details className="equiv more-sec"><summary>{t("howWorked")}</summary>
                <UnitWorking priceQ={P} value={uc} crop={crop.name} market={liveHere?.market} district={district ?? undefined}
                  source={!edited && liveHere ? t("unitSrcMandi", { market: liveHere.market }) : t("unitSrcYours")} />
              </details>
            )}
            {!editing && !(noLocal && !valid) ? (
              <div className="row-btns"><Button variant="ghost" onClick={() => setEditing(true)}>✏️ {t("editPrice")}</Button></div>
            ) : (
              <div className="grid2">
                <Field label={t(liveHere ? "yourPrice" : "yourOfferPrice")} error={price && !valid ? t("errPrice") : null}>
                  <Input type="number" inputMode="numeric" value={price} autoFocus onChange={(e) => { setPrice(e.target.value); setEdited(true); }} />
                </Field>
                <Field label={t("date")}>
                  <Input type="date" value={date} max="2027-12-31" min={doc.series_start} onChange={(e) => e.target.value && setDate(e.target.value)} />
                </Field>
              </div>
            )}
            {f && f.gap > 0.25 && <p className="muted small">{t("oldData", { district: distName(district), months: Math.round(f.gap * 12) })}</p>}
          </Card>
          {qtyCard}

          {d && f && (
            <section className="patti verdict-patti" aria-live="polite">
              <div className="hd"><div className="kn">{t("answer")}</div><div className="s">{cropName} · {qtyLabel} · {dayLabel(date, lang)}</div></div>
              {qtyQ != null && (d.why === "store" || d.bestStore.gainPerQ <= 0) && (
                <Tarazu sell={P * qtyQ} store={(P + d.bestStore.gainPerQ) * qtyQ} sellLabel={t("sellNow")} storeLabel={`${t("storeWord")} · ${t("weeksN", { h: d.bestStore.label })}`} />)}
              <div className={`stamp ${d.best.label === "sell" ? "sell" : "go"}`}>{headline}</div>
              <p className="verdict-p">{sentence}</p>
              {d.best.label !== "sell" && <Chance n={Math.round((d.best.chance ?? 0) * 10)} crop={crop.name} />}
              <Useful crop={crop.name} advice={d.why} />
            </section>
          )}
          {f && doc.tier === "caution" && <Notice kind="warn">{t("lessSure", { crop: cropName })}</Notice>}

          {f && crop.perishable && (() => {
            // one plain summary (4 weeks); every period and range stays under "View detailed forecast"
            const b = f.fc[4], m = Math.expm1(b.mid);
            const state = m > 0.02 ? "olSumUp" : m < -0.02 ? "olSumDown" : "olSumFlat";
            return (
              <Card className="pf-sum" title={t("outlookTitle")}>
                <p className="ol-sum"><b className={m > 0.02 ? "pos" : m < -0.02 ? "neg" : ""}>{t(state)}</b> · {t("inWeeks", { h: 4 })}</p>
                <p className="small">{t("olSumRange", { a: inr(P * Math.exp(b.q10)), b: inr(P * Math.exp(b.q90)) })} {t("perishableNote", { crop: cropName })}</p>
                <details className="more-sec"><summary>{t("olDetails")}</summary>
                  <div className="rows">{HORIZONS.map((h) => {
                    const mm = Math.expm1(f.fc[h].mid);
                    return (<div className="row" key={h}><span><b>{t("inWeeks", { h })}</b></span>
                      <b className={mm > 0.02 ? "pos" : mm < -0.02 ? "neg" : ""}>{inr(P * Math.exp(f.fc[h].mid))} {mm > 0.02 ? "▲" : mm < -0.02 ? "▼" : "•"}</b>
                      <span className="muted small">{t("between", { a: inr(P * Math.exp(f.fc[h].q10)), b: inr(P * Math.exp(f.fc[h].q90)) })}</span></div>);
                  })}</div>
                </details>
              </Card>);
          })()}

          {f && session && qtyQ != null && <SaveDecision crop={crop.name} district={district} date={date} P={P} qtyQ={qtyQ} entry={qEntry}
            storage={crop.perishable ? "Perishable" : storageName}
            recommendation={d ? (d.best.label === "sell" ? "Sell now" : `Store ${d.best.label} weeks`) : "Perishable: price outlook only"}
            gain={d ? Math.round(d.best.gainPerQ * qtyQ * 100) / 100 : null}
            forecast={f ? Object.fromEntries(HORIZONS.map((h) => [`${h}w`, { price: Math.round(P * Math.exp(f.fc[h].mid)), low: Math.round(P * Math.exp(f.fc[h].q10)), high: Math.round(P * Math.exp(f.fc[h].q90)) }])) : {}} />}

          {valid && <Listen text={sayAll} />}
          {valid && <SellExpenses crop={crop.name} perQ={P} entry={qEntry} edited={edited} />}
          <details className="more-sec more-info"><summary>{moreTitle}</summary>
          {weatherEl}
          {marketCards}
          {d && info && <StorageCard info={info} kind={crop.storage_type} option={storageName} place={distName(district)} />}
          {valid && <MspCard idx={idx} crop={crop.name} cropName={cropName} date={date} P={P} />}
          <LedTicker />
          {f && (
            <button type="button" className="btn btn-ghost details-btn" onClick={() => setDetails(!details)} aria-expanded={details}>
              {details ? "▲ " + t("hideDetails") : "▼ " + t("showDetails")}
            </button>
          )}
          {details && (
            <Card title={t("ctxTitle")} className="geo-ctx">
              <dl className="ctx-list" data-place={place?.lgd ?? ""} data-market={chosenMarket} data-quote={!edited && liveHere ? liveHere.market : ""}
                  data-weather={wxDistrict ?? ""} data-forecast={district}>
                <dt>{t("ctxPlace")}</dt><dd>{placeName || "–"}</dd>
                <dt>{t("ctxMarket")}</dt><dd>{chosenName || t("ctxAnyMarket")}</dd>
                <dt>{t("ctxQuote")}</dt><dd>{!edited && liveHere ? `${liveHere.market} · ${dayLabel(liveHere.date, lang)}` : !edited && vState ? t("ctxQuoteState") : edited ? t("priceHeadYours") : t("ctxQuoteModel")}</dd>
                <dt>{t("ctxWeather")}</dt><dd>{wxPlace || "–"}</dd>
                <dt>{t("ctxForecast")}</dt><dd>{distName(district)}{areaNote ? ` (${t("ctxOlderArea")})` : ""}</dd>
                <dt>{t("ctxQty")}</dt><dd>{qtyLabel}{qtyQ != null ? ` = ${(qtyQ * 100).toLocaleString("en-IN", { maximumFractionDigits: 3 })} kg` : ""}</dd>
              </dl>
            </Card>)}
          {f && details && <Details crop={crop.name} doc={doc} district={district} date={date} P={P} qtyQ={qtyQ} f={f} st={st} d={d} live={nearToday ? live : []} perishable={crop.perishable} storage={storageName} />}
          </details>
        </>
      )}
    </div>
  );
}

/** Weather now (live from Open-Meteo when online) and this week (daily forecast), with storage warnings. */
function WeatherStrip({ w, place, district, lgd, oldName, durable }: { w: DistrictWeather; place: string; district: string; lgd: string | null; oldName: string; durable: boolean }) {
  const { t } = useT();
  const [now, setNow] = useState<LiveWeather | null>(null);
  const [tried, setTried] = useState(false);
  const [week, setWeek] = useState<{ t: number; rh: number; rain_mm: number } | null>(null);
  useEffect(() => {
    let on = true; setWeek(null);
    if (lgd) sharedWeek(lgd).then((x) => { if (on) setWeek(x); });  // this district's own HQ forecast when the server has it
    return () => { on = false; };
  }, [lgd]);
  useEffect(() => {
    let on = true; setNow(null); setTried(false);
    const old = lastWeather(district, lgd);
    if (old) setNow(old);                                           // show the last reading at once, then refresh
    const get = () => liveWeather(district, lgd).then((x) => { if (!on) return; if (x) setNow(x); setTried(true); });
    get();
    const timer = setInterval(get, 15 * 60 * 1000);                 // keep it fresh while the screen stays open
    addEventListener("online", get);                                // back online: ask again
    return () => { on = false; clearInterval(timer); removeEventListener("online", get); };
  }, [district, lgd]);
  const k = week ?? w.week;                                         // otherwise the older district's forecast, labelled below
  const sameTown = place === oldName;                               // e.g. Kurnool: the older district HQ is the same town
  const nowNearby = !!(now && lgd && now.geo && now.geo !== `N:${lgd}` && !sameTown);
  const weekNearby = !!(lgd && !week && !sameTown);
  const alerts = w.alerts.filter((a) => ["rain", "humid", "heat"].includes(a));
  const nowLine = now ? t("wxNowLine", { sky: t(`sky_${sky(now.code)}` as Key), t: Math.round(now.t), rh: Math.round(now.rh) })
    + (now.rainChance >= 30 ? ` · ${t("wxRainChance", { p: Math.round(now.rainChance) })}` : "") : "";
  const at = now ? now.time.slice(11, 16) : "";
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const stale = now ? now.time.slice(0, 10) !== today || Date.now() - Date.parse(now.time + ":00+05:30") > 60 * 60 * 1000 : false;
  const weekLine = k ? t("wxLine", { t: Math.round(k.t), rh: Math.round(k.rh), rain: Math.round(k.rain_mm) }) : "";   // no weekly forecast this build: say nothing rather than crash
  const text = `${t("wxNowTitle", { place })}: ${now ? nowLine : ""}.${weekLine ? ` ${t("wxWeekShort")}: ${weekLine}.` : ""}`
    + (durable ? " " + alerts.map((a) => t(`wxAlert_${a}` as Key)).join(" ") : "");
  return (
    <section className={`wx ${alerts.length ? "wx-warn" : ""}`} aria-label={t("wxTitle")}>
      <b>{t("wxNowTitle", { place })}</b>
      {now ? <div className="wx-now"><span className="wx-temp">{Math.round(now.t)}°C</span><span className="small">{nowLine}<br /><span className="muted tiny">{t(stale ? "wxUpdatedAt" : "wxUpdated", { at })}</span></span></div>
        : <div className="small muted">{!tried ? t("wxNowLoading") : navigator.onLine ? t("wxNowFailed") : t("wxNowOffline")}</div>}
      {nowNearby && <div className="muted tiny wx-area">{t("wxAreaNote", { place: oldName })}</div>}
      {weekLine && <div className="small"><b>{t("wxWeekShort")}:</b> {weekLine}{weekNearby ? <span className="muted tiny"> ({t("wxAreaWeek", { place: oldName })})</span> : null}</div>}
      {durable && alerts.map((a) => <p key={a} className="wx-alert">{t(`wxAlert_${a}` as Key)}</p>)}
      <div className="muted tiny">{t("wxSource")}</div>
      <Listen text={text} />
    </section>
  );
}

/** Where the storage numbers come from: loss this season (weather), rent (farmers of the district, official, or yours). */
function StorageCard({ info, kind, option, place }: { info: StorageInfo; kind: string | null; option: string; place: string }) {
  const { t } = useT();
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState("");
  const key = ownKey(kind, option);
  const m = info.mult ?? undefined;                                   // this season's weather only (12 weeks)
  const usual = info.st.loss * 100;
  const lossNow = usual * (m ?? 1);
  const fmt = (x: number) => (x < 0.1 ? x.toFixed(3) : x < 1 ? x.toFixed(2) : x.toFixed(1)).replace(/\.?0+$/, "");
  const rentLine = info.rentFrom === "yours" ? t("rentYours") : info.rentFrom === "farmers" ? t("rentFarmers", { n: info.farmers, place })
    : info.rentFrom === "official" ? t("rentOfficial") : info.rentFrom === "none" ? t("rentNone") : t("rentEstimate");
  const n = Number(v);
  const ok = v !== "" && n >= 0 && n <= 1000;
  return (
    <Card title={t("storeCostTitle")}>
      <div className="rows">
        <div className="row"><span>{t("lossThisSeason")}</span><b>{fmt(lossNow)}% {t("aMonth")}</b>
          <span className="muted small">{m !== undefined && Math.abs(lossNow - usual) / Math.max(usual, 0.01) > 0.1
            ? t(lossNow > usual ? "lossHigher" : "lossLower", { usual: fmt(usual), place }) : t("lossUsual")}</span></div>
        {info.growth12 > 1.25 && <p className="muted small grow-note">{t("lossGrows", { x: info.growth12.toFixed(1) })}</p>}
        <div className="row"><span>{t("rentWord")}</span><b>{inr(info.st.rent)} {t("perQMonth")}</b><span className="muted small">{rentLine}</span></div>
      </div>
      {!edit ? (
        <div className="row-btns">
          <Button variant="ghost" onClick={() => { setEdit(true); setV(info.rentFrom === "yours" ? String(info.st.rent) : ""); }}>✏️ {t("rentMine")}</Button>
          {info.rentFrom === "yours" && <Button variant="ghost" onClick={() => setOwnRent(key, null)}>{t("rentReset")}</Button>}
        </div>
      ) : (
        <div className="grid2">
          <Field label={t("rentYourLabel")} error={v !== "" && !ok ? t("rentErr") : null}>
            <Input type="number" inputMode="numeric" value={v} autoFocus onChange={(e) => setV(e.target.value)} />
          </Field>
          <div className="row-btns">
            <Button disabled={!ok} onClick={() => { setOwnRent(key, n); setEdit(false); }}>{t("save")}</Button>
            <Button variant="ghost" onClick={() => setEdit(false)}>{t("cancel")}</Button>
          </div>
        </div>
      )}
      <p className="muted tiny">{t("rentTell")} <Link to="/report?rent=1">{t("rentTellLink")}</Link></p>
    </Card>
  );
}

const showVariety = (v: string) => Boolean(v) && !/^(other|local|faq)$/i.test(v.trim());

/** Crops without enough past prices: today's prices at each mandi (highest first, the farmer's district on top). */
function PricesOnly({ idx, crop, cropName, live, district, distName, lastSeen, listen }: { idx: Index; crop: string; cropName: string; live: LivePrice[]; district: string; distName: (x: string) => string; lastSeen?: CropDoc["last_seen"]; listen: boolean }) {
  const [moreOld, setMoreOld] = useState(false);
  const { t, lang } = useT();
  const latestDay = live.length ? live.reduce((a, x) => (x.date > a ? x.date : a), live[0].date) : null;
  const weekAgo = latestDay ? new Date(Date.parse(latestDay) - 7 * DAY).toISOString().slice(0, 10) : "";
  const byMarket = new Map<string, LivePrice>();
  live.filter((x) => x.date >= weekAgo).forEach((x) => { const o = byMarket.get(x.market); if (!o || x.date > o.date) byMarket.set(x.market, x); });
  const rows = [...byMarket.values()].sort((a, b) => Number(b.oldDistrict === district) - Number(a.oldDistrict === district) || b.modal - a.modal);
  const best = rows.length ? rows.reduce((a, x) => (x.modal > a.modal ? x : a), rows[0]) : null;
  const text = t("pricesOnlyText", { crop: cropName });
  return (
    <>
      <Card className="prices-only" title={t("pricesOnlyTitle", { crop: cropName })}>
        <p className="small">{text}</p>
        {best ? (
          <div className="price-big">
            <div className="muted small">{t("highestMandi")} · {best.market}{best.oldDistrict ? ` (${distName(best.oldDistrict)})` : ""}</div>
            <div className="pb-v">{inr(best.modal)} <small>{t("perQuintal")}</small></div>
            <div className="live-line"><span className="dot" /> {dayLabel(best.date, lang, false)}</div>
          </div>
        ) : <p className="muted">{t("noPriceHere", { crop: cropName })}</p>}
        {!best && lastSeen && Object.keys(lastSeen).length > 0 && (
          <div className="last-seen">
            <div className="small"><b>{t("lastSeenTitle")}</b></div>
            <ul className="list">{Object.entries(lastSeen).sort((a, b) => Number(b[0] === district) - Number(a[0] === district) || (b[1].date > a[1].date ? 1 : -1)).slice(0, moreOld ? 8 : 3).map(([d, x]) => (
              <li key={d} className={`item price-row ${d === district ? "mine" : ""}`}>
                <div><b>{distName(d)}</b><div className="muted tiny">{x.market}{x.variety ? ` · ${x.variety}` : ""} · {dayLabel(x.date, lang, false)}</div></div>
                <div className="right"><b className="pr">{inr(x.price)}</b><div className="muted tiny">{t("perQuintal")}</div></div>
              </li>))}</ul>{!moreOld && Object.keys(lastSeen).length > 3 && <button type="button" className="btn btn-plain" onClick={() => setMoreOld(true)}>{t("bizShowAll", { n: Math.min(8, Object.keys(lastSeen).length) })}</button>}
            <p className="muted tiny">{t("lastSeenNote")}</p>
          </div>)}
        {listen && <Listen text={best ? `${text} ${t("highestMandi")}: ${best.market}, ${inr(best.modal)}` : text} />}
      </Card>
      {best && idx && <MspCard idx={idx} crop={crop} cropName={cropName} date={best.date} P={best.modal} />}
      {rows.length > 0 && (
        <Card title={t("mandiPrices")} sub={t("updatedTwice")}>
          <ul className="list">{rows.slice(0, 12).map((x) => (
            <li key={x.market} className={`item price-row ${x.oldDistrict === district ? "mine" : ""}`}>
              <div><b>{x.market}</b><div className="muted tiny">{x.oldDistrict ? distName(x.oldDistrict) : x.district} · {dayLabel(x.date, lang, false)}{showVariety(x.variety) && ` · ${x.variety}`}</div></div>
              <div className="right"><b className="pr">{inr(x.modal)}</b><div className="muted tiny">{t("perQuintal")}</div></div>
            </li>))}</ul>
          <Link className="btn btn-ghost" to="/prices">{t("seeAllPrices")} →</Link>
        </Card>
      )}
    </>
  );
}

function MspCard({ idx, crop, cropName, date, P }: { idx: Index; crop: string; cropName: string; date: string; P: number }) {
  const { t } = useT();
  const m = mspOn(idx, crop, date);
  if (!m) return null;
  const diff = P - m.msp;
  const text = `${t("mspValue", { season: m.season, msp: inr(m.msp) })}. ${diff < 0 ? t("mspBelow", { diff: inr(-diff), crop: cropName }) : t("mspAbove", { diff: inr(diff) })}${crop.startsWith("Paddy") ? " " + t("mspPaddy") : ""}`;
  return (
    <Card className={`msp-card ${diff < 0 ? "below" : ""}`} title={`🏛️ ${t("mspTitle")}`}>
      <div className="msp-v">{inr(m.msp)} <small>{t("perQuintal")}</small></div>
      <div className="muted small">{m.season}{m.note ? ` · ${m.note}` : ""}</div>
      <p className="small">{diff < 0 ? t("mspBelow", { diff: inr(-diff), crop: cropName }) : t("mspAbove", { diff: inr(diff) })}</p>
      {crop.startsWith("Paddy") && <p className="small"><b>📞 {t("mspPaddy")}</b></p>}
      <Listen text={text} />
    </Card>
  );
}

/** A mandi in the same district that paid clearly more this week (2% or more). */
function BetterNearby({ live, district, P, qtyQ, qtyLabel }: { live: LivePrice[]; district: string; P: number; qtyQ: number | null; qtyLabel: string }) {
  const { t } = useT();
  const latestDay = live.length ? live.reduce((a, x) => (x.date > a ? x.date : a), live[0].date) : null;
  if (!latestDay) return null;
  const weekAgo = new Date(Date.parse(latestDay) - 7 * DAY).toISOString().slice(0, 10);
  const byMarket = new Map<string, LivePrice>();
  live.filter((x) => x.oldDistrict === district && x.date >= weekAgo).forEach((x) => { const o = byMarket.get(x.market); if (!o || x.date > o.date) byMarket.set(x.market, x); });
  const best = [...byMarket.values()].sort((a, b) => b.modal - a.modal)[0];
  // only a clear difference: 2% and at least Rs 50 per quintal (small gaps are eaten by the trip)
  if (!best || best.modal < P * 1.02 || best.modal - P < 50) return null;
  return (
    <Notice kind="ok">📍 {t("bestNearby", { market: best.market, price: inr(best.modal), diff: inr(best.modal - P) })}{" "}
      {qtyQ != null && t("travelNote", { qty: qtyLabel, total: inr((best.modal - P) * qtyQ) })}</Notice>
  );
}

/** Two big buttons: was the advice useful? (counted in the Admin page) */
function Useful({ crop, advice }: { crop: string; advice: string }) {
  const { t } = useT();
  const [done, setDone] = useState(false);
  useEffect(() => setDone(false), [crop, advice]);
  if (done) return <p className="small muted center">{t("feedbackThanks")}</p>;
  const send = (useful: boolean) => { logEvent(useful ? "useful_yes" : "useful_no", { crop, advice }); setDone(true); };
  return (
    <div className="useful"><span className="small">{t("useful")}</span>
      <button type="button" className="btn btn-ghost" onClick={() => send(true)}>👍 {t("yes")}</button>
      <button type="button" className="btn btn-ghost" onClick={() => send(false)}>👎 {t("no")}</button>
    </div>
  );
}

/** 10 crop pictures: bright ones are the cases where storing pays. */
function Chance({ n, crop }: { n: number; crop: string }) {
  return <div className="chance" aria-hidden>{Array.from({ length: 10 }, (_, i) => <span key={i} className={i < n ? "on" : ""}>{cropIcon(crop)}</span>)}</div>;
}

function Details({ crop, doc, district, date, P, qtyQ, f, st, d, live, perishable, storage }: { crop: string; doc: CropDoc; district: string; date: string; P: number; qtyQ: number | null; f: Forecast; st: Storage;
  d: ReturnType<typeof decide> | null; live: LivePrice[]; perishable: boolean; storage: string }) {
  const { t, lang } = useT();
  const t0 = Date.parse(date);
  const c = doc.check["12"];
  return (
    <>
      {d && (
        <Card title={t("threeWays")}>
          <div className="opts">{d.options.slice(1).map((o) => (
            <div key={String(o.label)} className={`opt ${o === d.best ? "best" : ""}`}>
              {o === d.best && <span className="tag">{t("best")}</span>}
              <Sack weeks={o.label as number} keep={(1 - st.loss) ** ((o.label as number) / 4.345)}
                    label={t("cropLeft", { p: Math.round(100 * (1 - st.loss) ** ((o.label as number) / 4.345)) })} />
              <div className="opt-h">{t("weeksN", { h: o.label })}</div>
              <div className="small muted">{t("priceChange")}</div>
              <div className={`big ${o.mid >= 0 ? "pos" : "neg"}`}>{o.mid >= 0 ? "▲" : "▼"} {Math.abs(Math.round(o.mid * 100))}%</div>
              <div className="small muted">{t("moneyVsNow")}</div>
              <div className={`mid-v ${o.gainPerQ >= 0 ? "pos" : "neg"}`}>{qtyQ != null ? inr(o.gainPerQ * qtyQ, true) : `${inr(o.gainPerQ, true)} / q`}</div>
              <Chance n={Math.round((o.chance ?? 0) * 10)} crop={crop} />
            </div>))}</div>
        </Card>
      )}
      {d && qtyQ != null && <Bill P={P} qtyQ={qtyQ} h={d.bestStore.label as Horizon} f={f} st={st} />}
      <Card title={t("chartTitle")}>
        <Chart
          labels={{ past: t("chartPast"), live: t("chartLive"), range: t("chartRange"), be: t("chartBreakEven") }} lang={lang}
          history={districtSeries(doc, district).filter(([tt]) => tt >= t0 - 104 * 7 * DAY && tt <= t0)}
          live={live.filter((x) => x.oldDistrict === district).map((x) => [Date.parse(x.date), x.modal] as [number, number])}
          fan={[{ t: t0, low: P, mid: P, high: P }, ...HORIZONS.map((h) => ({ t: t0 + h * 7 * DAY, low: P * Math.exp(f.fc[h].q10), mid: P * Math.exp(f.fc[h].mid), high: P * Math.exp(f.fc[h].q90) }))]}
          breakEven={perishable ? [] : [[t0, P], ...HORIZONS.map((h) => [t0 + h * 7 * DAY, P * Math.exp(breakEven(P, h, st))] as [number, number])]}
        />
      </Card>
      <Card title={t("reliable")}>
        <p className="small">{t("reliableText", { better: c.mae != null && c.mae_seasonal != null && c.mae < c.mae_seasonal ? t("better") : t("notBetter"),
          cov: c.coverage != null ? Math.round(c.coverage * 10) : 8, date: dayLabel(doc.data_through, lang) })}</p>
        {!perishable && doc.safe_backtest ? (
          <p className="small bt-safe">{t("trustBacktest", { from: doc.safe_backtest.from, to: doc.safe_backtest.to,
            stored: Math.round(doc.safe_backtest.stored_pct), lost: Math.round(doc.safe_backtest.lost_pct), gain: inr(doc.safe_backtest.gain_rs_q, true) })}</p>
        ) : !perishable && <Backtest doc={doc} storage={storage} />}
      </Card>
    </>
  );
}

function Backtest({ doc, storage }: { doc: CropDoc; storage: string }) {
  const { lang } = useT();
  const rows = doc.backtest.filter((r) => r.scenario === storage && ["Sell at harvest", "Always store 12 weeks", "Forecast rule"].includes(r.rule));
  if (!rows.length) return null;
  const name: Record<string, [string, string]> = { "Sell at harvest": ["Always sell at harvest", "కోత వెంటనే అమ్మితే"],
    "Always store 12 weeks": ["Always store 12 weeks", "ఎప్పుడూ 12 వారాలు నిల్వ చేస్తే"], "Forecast rule": ["Follow this advice", "ఈ సలహా పాటిస్తే"] };
  return (
    <div className="bt">
      <div className="small muted">{lang === "te" ? "గత సంవత్సరాల్లో, క్వింటాల్‌కు సగటు లాభం:" : "In past years, average extra money per quintal:"}</div>
      {rows.map((r) => (
        <div key={r.rule} className={`bt-row ${r.rule === "Forecast rule" ? "hl" : ""}`}>
          <span>{name[r.rule][lang === "te" ? 1 : 0]}</span>
          <b className={r["mean gain Rs/q"] > 0.5 ? "pos" : r["mean gain Rs/q"] < -0.5 ? "neg" : ""}>{inr(r["mean gain Rs/q"], true)}</b>
        </div>))}
    </div>
  );
}

function Bill({ P, qtyQ, h, f, st }: { P: number; qtyQ: number; h: Horizon; f: Forecast; st: Storage }) {
  const { t } = useT();
  const r = receipt(P, qtyQ, f.fc[h], h, st);
  return (
    <Card className="patti" title={t("bill")}>
      <div className="ln tot"><span>{t("billSellNow")}</span><i /><b>{inr(r.sellNow)}</b></div>
      <div className="sec">{t("billStore", { h })}</div>
      <div className="ln"><span>{t("billRate")}</span><i /><b>{inr(r.rate)}</b></div>
      <div className="ln neg"><span>{t("billLeft")}</span><i /><b>{(r.left * 100).toLocaleString("en-IN", { maximumFractionDigits: 1 })}</b></div>
      <div className="ln neg"><span>{t("billCosts")}</span><i /><b>{inr(-r.costs)}</b></div>
      <div className="ln tot"><span>{t("billNet")}</span><i /><b>{inr(r.net)}</b></div>
      <div className={`ln tot ${r.diff < 0 ? "neg" : "pos"}`}><span>{t("billDiff")}</span><i /><b>{inr(r.diff, true)}</b></div>
    </Card>
  );
}

function SaveDecision(p: { crop: string; district: string; date: string; P: number; qtyQ: number; entry: QtyEntry; storage: string; recommendation: string; gain: number | null; forecast: Record<string, unknown> }) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  useEffect(() => setMsg(null), [p.crop, p.district, p.date, p.P, p.qtyQ, p.storage]);
  if (!configured) return null;
  const save = async () => {
    setBusy(true); setMsg(null);
    const { error } = await supabase.from("saved_decisions").insert({
      crop: p.crop, district: p.district, decision_date: p.date, price_rs_q: p.P, quantity_q: p.qtyQ, quantity_entry: p.entry, storage_type: p.storage,
      recommendation: p.recommendation, expected_gain_rs: p.gain, forecast: p.forecast });
    setBusy(false);
    if (error) setMsg({ kind: "err", text: t(errKey(error)) });
    else { setMsg({ kind: "ok", text: t("saved") }); logEvent("save_decision", { crop: p.crop }); }
  };
  return (
    <div>
      <Button onClick={save} busy={busy}>💾 {t("saveDecision")}</Button>
      {msg && <Notice kind={msg.kind}>{msg.text} {msg.kind === "ok" && <Link to="/records">→ {t("records")}</Link>}</Notice>}
    </div>
  );
}

/** No price from the farmer's district in the last two weeks: three plain options instead of empty cards. */
function NoLocalPrice({ crop, cropName, place, placeName, live, master }: { crop: string; cropName: string; place: string; placeName: string; live: LivePrice[]; master: Master | null }) {
  const { t, lang } = useT();
  const [show, setShow] = useState<"" | "near" | "last">("");
  const [watching, setWatching] = useState(() => placeWatches().some((w) => w.crop === crop && w.place === place));
  useEffect(() => { setWatching(placeWatches().some((w) => w.crop === crop && w.place === place)); setShow(""); }, [crop, place]);
  const here = live.filter((x) => x.lgd === place).sort((a, b) => (b.date > a.date ? 1 : -1));
  const lastLive = here[0];
  const lastMaster = master ? master.markets.filter((m) => m.district === place && master.market_crops[m.id]?.[crop])
    .map((m) => ({ m, d: master.market_crops[m.id][crop][0] })).sort((a, b) => (b.d > a.d ? 1 : -1))[0] : undefined;
  // nearby: newest report of each market in the same older area first, then the rest of Andhra
  const parents = master?.districts.find((d) => d.lgd === place)?.old ?? {};
  const near = [...new Map(live.filter((x) => x.lgd !== place).sort((a, b) => Number(!!parents[b.oldDistrict ?? ""]) - Number(!!parents[a.oldDistrict ?? ""]) || (b.date > a.date ? 1 : -1))
    .map((x) => [x.market, x] as const)).values()].slice(0, 6);
  return (
    <div className="nolocal">
      <p className="small"><b>{t("noLocalPrice", { crop: cropName, place: placeName })}</b></p>
      <div className="row-btns wrap">
        <Button variant="ghost" onClick={() => setShow(show === "near" ? "" : "near")}>📍 {t("findNearby")}</Button>
        <Button variant="ghost" onClick={() => setShow(show === "last" ? "" : "last")}>🕘 {t("viewLast")}</Button>
        <Button variant="ghost" disabled={watching} onClick={() => { addPlaceWatch(crop, place); setWatching(true); }}>🔔 {t("notifyMe")}</Button>
      </div>
      {watching && <p className="muted tiny">{t("notifySet", { crop: cropName, place: placeName })}</p>}
      {show === "near" && (near.length ? (
        <ul className="list near-list">{near.map((x) => (
          <li key={x.market} className="small">{x.market}: <b>{inr(x.modal)}</b> / q · {dayLabel(x.date, lang, false)}</li>))}</ul>)
        : <p className="muted small">{t("noNearPrices")}</p>)}
      {show === "last" && <p className="small">{lastLive ? t("lastHereLine", { crop: cropName, place: placeName, price: inr(lastLive.modal), date: dayLabel(lastLive.date, lang), market: lastLive.market })
        : lastMaster ? t("lastHereDate", { crop: cropName, place: placeName, date: dayLabel(lastMaster.d, lang), market: lastMaster.m.name })
        : t("lastHereNone", { crop: cropName, place: placeName })}</p>}
    </div>);
}

const WATCH = "placeWatch";
type Watch = { crop: string; place: string; since: string };
export function placeWatches(): Watch[] { try { return JSON.parse(localStorage.getItem(WATCH) || "[]"); } catch { return []; } }
function addPlaceWatch(crop: string, place: string) {
  const w = placeWatches().filter((x) => !(x.crop === crop && x.place === place));
  try { localStorage.setItem(WATCH, JSON.stringify([...w, { crop, place, since: todayIso() }])); } catch { /* storage full */ }
}
/** Watches whose crop now has a price in that district (checked when Today opens); they are then removed. */
export function placeWatchHits(crop: string, live: LivePrice[]): Watch[] {
  const all = placeWatches();
  const hits = all.filter((w) => w.crop === crop && live.some((x) => x.lgd === w.place && x.date > w.since));
  if (hits.length) try { localStorage.setItem(WATCH, JSON.stringify(all.filter((w) => !hits.includes(w)))); } catch { /* ignore */ }
  return hits;
}
