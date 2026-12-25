// Workspace for mill owners / processors, traders, buyers and FPOs. One page, one calculation engine (lib/commerce.ts),
// the same prices, forecasts, offers and alerts as the farmer screens. What differs by role is configuration below.
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { addSaved, snapshot } from "../lib/saved";
import { loadStock, saveStock, type StockEntry } from "../lib/stock";
import { useT, type Key } from "../lib/i18n";
import { useAuth } from "../lib/auth";
import { useRole, ROLE_ICON, type Role } from "../lib/roles";
import { loadIndex, loadCrop, type Index } from "../lib/data";
import type { CropDoc } from "../lib/forecast";
import { livePrices, withGeo, type LivePrice } from "../lib/live";
import { loadMaster, marketLabel, marketXY, originXY, type Master } from "../lib/geo";
import { kmBetween, mandiPrices, oddPrices } from "../lib/market";
import { median } from "../lib/forecast";
import { loadMandiForecasts } from "../lib/data";
import { pickMandiForecast, type MandiForecasts } from "../lib/mandiForecast";
import { useSelection } from "../lib/selection";
import { DistrictPicker } from "../components/PlacePicker";
import { qtyKg, baseOf, type QtyEntry } from "../lib/quantity";
import { inr, dayLabel, todayIso } from "../lib/format";
import { supabase } from "../lib/supabase";
import { TEMPLATES, localName, processCalc, sensitivity, tradeMargin, deliveredRank, netRank, settlement, settlementCsv, shareByWeight, totalExpenses, r2,
  type Expense, type Output, type Leg, type PriceSource } from "../lib/commerce";
import { Card, Button, Field, Input, Notice, Spinner } from "../components/ui";
import { CropPicker, Listen } from "../components/Pickers";
import { QtyPicker } from "../components/QtyPicker";
import { ExpenseEditor, loadExpenses, saveExpenses } from "../components/Expenses";
import { MandiForecastCard } from "../components/MandiForecastCard";
import { EvidenceCard } from "../components/EvidenceCard";
import { AlertCard } from "../components/Market";

const DEFAULT_CROP: Record<Exclude<Role, "farmer">, string> = { mill: "Paddy", trader: "Paddy", buyer: "Paddy", fpo: "Paddy" };
const num = (s: string) => (s.trim() === "" || !Number.isFinite(Number(s)) ? null : Number(s));
const rs2 = (v: number) => `₹${v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const showV = (v?: string) => !!v && !/^(other|local|faq|-)$/i.test(v.trim());
const dShort = (d: string, lang: "en" | "te" = "en") => dayLabel(d, lang, false);
const dayAge = (d: string) => Math.round((Date.now() - new Date(d + "T00:00:00").getTime()) / 86400000);

/** Map and names shared by the business calculators: the business's own district, distances from it, Telugu mandi names. */
interface Geo { master: Master | null; origin: [number, number] | null; km: (m: LivePrice) => number | null; mName: (m: string) => string; place: (m: LivePrice) => string; lang: "en" | "te" }
const GeoCtx = createContext<Geo>({ master: null, origin: null, km: () => null, mName: (m) => m, place: (m) => m.district, lang: "en" });
const useGeo = () => useContext(GeoCtx);

function useStored<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => { try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : init; } catch { return init; } });
  return [v, (x: T) => { setV(x); try { localStorage.setItem(key, JSON.stringify(x)); } catch { /* private mode */ } }];
}

/** Latest price in each mandi (Agmarknet), newest first. */
function latestByMarket(live: LivePrice[]) {
  const m = new Map<string, LivePrice>();
  live.forEach((x) => { const o = m.get(x.market); if (!o || x.date > o.date) m.set(x.market, x); });
  return [...m.values()].sort((a, b) => b.date.localeCompare(a.date) || b.modal - a.modal);
}

export default function Business() {
  const { t, lang } = useT();
  const { role } = useRole();
  const { section } = useParams();
  const [idx, setIdx] = useState<Index | null>(null);
  const [doc, setDoc] = useState<CropDoc | null>(null);
  const [liveAll, setLiveAll] = useState<{ crop: string; rows: LivePrice[] } | null>(null);
  // one crop for every tab (Mill, Markets, Alerts): the shared selection; the workspace keeps a copy for saved calculations
  const [sel, setSel] = useSelection();
  const [bizCrop, setBizCrop] = useStored<string>(`biz:${role}:crop`, role === "farmer" ? "Paddy" : DEFAULT_CROP[role]);
  const crop = sel.crop ?? bizCrop;
  const setCrop = (c: string) => { setBizCrop(c); setSel({ crop: c }); };
  // where the business is (asked once): distances, nearest mandis and the area's usual price come from it
  const [bizPlace, setBizPlace] = useStored<string>(`biz:${role}:place`, sel.place ?? "");
  const [master, setMaster] = useState<Master | null>(null);
  useEffect(() => { loadMaster().then(setMaster).catch(() => undefined); }, []);
  const [mfc, setMfc] = useState<MandiForecasts | null>(null);
  useEffect(() => { loadMandiForecasts().then(setMfc).catch(() => undefined); }, []);
  const [qty, setQty] = useStored<QtyEntry>(`biz:${role}:qty`, { n: 0, u: "quintal" });
  const [packKg, setPackKg] = useState<Record<string, number>>({});
  useEffect(() => { loadIndex().then(setIdx).catch(() => setIdx(null)); }, []);
  const meta = idx?.crops.find((c) => c.name === crop) ?? null;
  useEffect(() => {
    if (!idx || !meta) return;
    let on = true; setLiveAll(null); setDoc(null);
    loadCrop(meta.slug).catch(() => null).then((d) => { if (!on) return; setDoc(d); livePrices(crop, idx, d, 30).then((l) => on && setLiveAll({ crop, rows: l })).catch(() => on && setLiveAll({ crop, rows: [] })); });
    return () => { on = false; };
  }, [idx, crop]);  // eslint-disable-line react-hooks/exhaustive-deps
  // a paddy mill's example needs this week's rice price (real Rice mandi reports, the middle one in the area, else Andhra)
  const [riceMid, setRiceMid] = useState<number | null>(null);
  useEffect(() => {
    if (role !== "mill" || crop !== "Paddy" || !idx) { setRiceMid(null); return; }
    const rm = idx.crops.find((c) => c.name === "Rice"); if (!rm) return;
    let on = true;
    loadCrop(rm.slug).catch(() => null).then((d) => livePrices("Rice", idx, d, 10)).then((l) => {
      if (!on) return;
      const wk = l.filter((x) => dayAge(x.date) <= 7);
      setRiceMid(wk.length ? median(wk.map((x) => x.modal)) : null);
    }).catch(() => undefined);
    return () => { on = false; };
  }, [role, crop, idx]);
  // prices belong to one crop: right after a crop change the old crop's are still in memory and are not used
  const live = liveAll && liveAll.crop === crop ? liveAll.rows : null;
  if (role === "farmer") return <Navigate to="/" replace />;
  if (!idx) return <Spinner label={t("loading")} />;
  const cropName = lang === "te" ? meta?.te ?? crop : crop;
  const liveG = live ? withGeo(live, master) : [];
  const markets = live ? latestByMarket(liveG) : [];
  const placeD = master?.districts.find((d) => d.lgd === bizPlace) ?? null;
  const origin = master && bizPlace ? originXY(master, bizPlace, null) : null;
  const geo: Geo = { master, origin, lang,
    km: (m) => { const p = origin && marketXY(master, m.marketId); return p ? kmBetween(origin!, p) : null; },
    mName: (m) => marketLabel(master, m, lang),
    place: (m) => { const d = m.lgd ? master?.districts.find((k) => k.lgd === m.lgd) : null; return d ? (lang === "te" ? d.te : d.name) : m.district; } };
  // the usual (middle) price in the business's own district this week, else in all of Andhra: never the highest mandi
  const fresh7 = markets.filter((m) => dayAge(m.date) <= 7);
  const area = placeD ? fresh7.filter((m) => m.lgd === placeD.lgd) : [];
  const areaMid = area.length ? median(area.map((m) => m.modal)) : fresh7.length ? median(fresh7.map((m) => m.modal)) : null;
  // the mandi forecast shown is for the user's own area: a mandi of their district, else the nearest one within ~100 km
  // with a tested forecast (a buyer in Annamayya was shown Singanamala's, the first mandi in the list)
  const fcMarket = (() => {
    const withFc = mandiPrices(markets).filter((m) => pickMandiForecast(mfc, crop, m.market));
    if (!withFc.length || !bizPlace) return null;
    const own = withFc.filter((m) => m.lgd === bizPlace);
    const near = withFc.map((m) => ({ m, km: geo.km(m) })).filter((x) => x.km != null && x.km <= 100).sort((a, b) => a.km! - b.km!);
    return (own.length ? own.sort((a, b) => (geo.km(a) ?? 999) - (geo.km(b) ?? 999))[0] : near[0]?.m) ?? null;
  })();
  const hasFc = !!fcMarket;
  const kg = qty.n > 0 ? qtyKg(qty) : null;
  const fpoPage = role === "fpo" ? (section === "members" ? "members" : section === "sales" ? "sales" : "home") : null;
  return (
    <GeoCtx.Provider value={geo}>
    <div className="stack biz">
      <Card className="inputs">
        <h2 className="biz-h">{ROLE_ICON[role]} {t(`roleWork_${role}` as Key)}</h2>
        <div className="lbl">{t(role === "mill" ? "bizRawCrop" : fpoPage === "members" ? "fpoMembersCrop" : "yourCrop")}</div>
        <CropPicker crops={idx.crops} value={crop} onChange={setCrop} />
        {master && fpoPage !== "members" && <>
          <div className="lbl">{t(role === "buyer" ? "bizDeliverTo" : `bizWhere_${role}` as Key)}</div>
          <DistrictPicker districts={master.districts} value={placeD} recent={sel.recentPlaces ?? []} onChange={setBizPlace} />
        </>}
        {role !== "fpo" && <>
          <div className="lbl">{t(`bizQty_${role}` as Key)}</div>
          <QtyPicker crop={crop} value={qty} onChange={setQty} packKg={packKg} onPackKg={(u, k) => setPackKg({ ...packKg, [u]: k })} />
          {qty.n > 0 && kg == null && baseOf(qty).kind !== "weight" && <Notice kind="warn">{t("bizNeedWeight")}</Notice>}
        </>}
      </Card>
      {role === "buyer" && <MarketTable rows={markets} loading={live == null} cropName={cropName} cheapFirst={role === "buyer"} varietyFilter />}
      {/* key={crop}: a calculator never keeps another crop's prices or result (the mill showed a profit from milling cotton into rice) */}
      {role === "mill" && <MillCalc key={crop} crop={crop} group={meta?.group ?? ""} cn={(c) => (lang === "te" ? idx.crops.find((x) => x.name === c)?.te ?? c : c)} kg={kg} markets={markets} areaMid={areaMid} riceMid={riceMid} />}
      {role === "trader" && <TradeCalc key={crop} crop={crop} kg={kg} markets={markets} />}
      {role === "buyer" && <BuyCalc key={crop} kg={kg} markets={markets} />}
      {role === "fpo" && <FpoCalc key={crop} crop={crop} cropTe={meta?.te ?? crop} markets={markets} page={fpoPage!} />}
      {(role === "mill" || role === "trader" || fpoPage === "home") && <MarketTable rows={markets} loading={live == null} cropName={cropName} cheapFirst={role === "mill"} />}
      {/* "Buy now or wait?" only when a tested forecast exists (no heading over nothing) */}
      {fpoPage !== "members" && hasFc && <details className="more-sec">
        <summary>{t(role === "trader" || role === "fpo" ? "bizSellOrHold" : "bizBuyOrWait")}</summary>
        <MandiForecastCard crop={crop} market={fcMarket?.market} marketLabel={fcMarket ? geo.mName(fcMarket.market) : undefined} />
        <p className="muted small">{t("bizForecastNote")}</p>
      </details>}
      {(role === "buyer" || role === "trader") && <OffersSection crop={crop} role={role} />}
      {fpoPage !== "members" && <details className="more-sec" id="biz-alerts"><summary>{t("bizAlerts")}</summary>
        <AlertCard crop={crop} cropName={cropName} variety={null} varietyName="" uc={{ u: "quintal" }} unitOk nowQ={areaMid}
          district={bizPlace || null} districtName={placeD ? (lang === "te" ? placeD.te || placeD.name : placeD.name) : ""} /></details>}
      {doc == null && live != null && <p className="muted tiny">{t("bizNoDoc")}</p>}
    </div>
    </GeoCtx.Provider>
  );
}

/** Verified buyer offers: what they are, how many today, and where to post one (Me > Business account). */
function OffersSection({ crop, role }: { crop: string; role: Role }) {
  const { t } = useT();
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    let on = true;
    supabase.from("buyer_offers").select("id", { count: "exact", head: true }).eq("crop", crop).eq("status", "verified").gte("valid_until", todayIso())
      .then(({ count }) => on && setN(count ?? 0), () => on && setN(0));
    return () => { on = false; };
  }, [crop]);
  return (
    <details className="more-sec"><summary>{t("bizOffers")}{n != null ? ` (${n})` : ""}</summary>
      <p className="small">{t("offersWhat")}</p>
      {n === 0 ? <p className="small"><b>{t("offersNone")}</b></p> : <EvidenceCard crop={crop} district={null} lgd={null} fmt={(q) => `${inr(q)} ${t("perQuintal")}`} />}
      {role === "buyer" && <Link className="btn btn-ghost" to="/profile#business">📝 {t("offersPost")}</Link>}
    </details>);
}

function MarketTable({ rows, loading, cropName, cheapFirst, varietyFilter }: { rows: LivePrice[]; loading: boolean; cropName: string; cheapFirst?: boolean; varietyFilter?: boolean }) {
  const { t, lang } = useT();
  const g = useGeo();
  const [all, setAll] = useState(false);
  const [q, setQ] = useState("");
  const [by, setBy] = useState<"price" | "near" | "new">(cheapFirst ? "price" : "new");
  const [v, setV] = useState("");
  // fresh quotes (a week) before older ones; then cheapest (mills, buyers), nearest to the business, or newest
  const fresh = (r: LivePrice) => dayAge(r.date) <= 7;
  const varieties = [...new Set(rows.filter(fresh).map((r) => r.variety).filter(showV))].sort();
  const base = v ? rows.filter((r) => r.variety === v) : rows;
  const km = (r: LivePrice) => g.km(r) ?? Infinity;
  const sorted = [...base].sort((a, b) => Number(fresh(b)) - Number(fresh(a))
    || (by === "near" ? km(a) - km(b) : by === "price" ? (cheapFirst ? a.modal - b.modal : b.modal - a.modal) : b.date.localeCompare(a.date) || b.modal - a.modal));
  const shown = (q.trim() ? sorted.filter((r) => `${r.market} ${g.mName(r.market)} ${r.district}`.toLowerCase().includes(q.trim().toLowerCase())) : sorted).slice(0, all || q.trim() ? 200 : 5);
  return (
    <Card title={t("bizLatest", { crop: cropName })} sub={t(cheapFirst ? "bizLatestSubBuy" : "bizLatestSub")}>
      {loading ? <Spinner label={t("loading")} /> : !rows.length ? <p className="small">{t("bizNoPrices")}</p> : (<>
        <div className="seg wide">{(["price", "near", "new"] as const).map((k) => <button key={k} type="button" className={by === k ? "on" : ""} disabled={k === "near" && !g.origin}
          onClick={() => setBy(k)}>{t(k === "price" ? (cheapFirst ? "sortCheapest" : "sortHighest") : k === "near" ? "sortNearest" : "sortNewest")}</button>)}</div>
        {!g.origin && <p className="muted tiny">{t("sortNeedPlace")}</p>}
        {varietyFilter && varieties.length > 1 && <Field label={t("varLabel")}><select className="inp" value={v} onChange={(e) => setV(e.target.value)}>
          <option value="">{t("alAllVarieties")}</option>{varieties.map((x) => <option key={x} value={x}>{x}</option>)}</select></Field>}
        {(all || rows.length > 5) && <input className="inp" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`🔍 ${t("bizFindMandi")}`} aria-label={t("bizFindMandi")} />}
        <table className="tbl biz-mk"><thead><tr><th>{t("mandi")}</th><th>{t("bizPriceQ")}</th><th>{t("date")}</th></tr></thead>
          <tbody>{shown.map((r) => { const k = g.km(r); return (
            <tr key={r.market}><td>{g.mName(r.market)}<small className="muted"> {g.place(r)}{k != null ? ` · ${t("kmShort", { km: Math.round(k) })}` : ""}{showV(r.variety) ? ` · ${r.variety}` : ""}</small></td><td><b>{inr(r.modal)}</b></td>
              <td className={dayAge(r.date) > 7 ? "warn-text" : ""}>{dShort(r.date, lang)}{dayAge(r.date) > 7 ? ` · ${t("bizOld")}` : ""}</td></tr>); })}</tbody></table>
        {base.length > 5 && !q.trim() && <button type="button" className="btn btn-plain" onClick={() => setAll(!all)}>{all ? t("bizShowFewer") : t("bizShowAll", { n: base.length })}</button>}
      </>)}
    </Card>
  );
}

/** A price with its source: a mandi's latest quote, or the user's own figure. */
function PriceIn({ label, markets, value, onChange }: { label: string; markets: LivePrice[]; value: { perQ: number | null; source: PriceSource; name: string; date?: string }; onChange: (v: { perQ: number | null; source: PriceSource; name: string; date?: string }) => void }) {
  const { t, lang } = useT();
  const g = useGeo();
  const pick = value.source === "market" ? value.name : "__own";
  return (
    <Field label={label}>
      <select className="inp" value={pick} onChange={(e) => {
        const m = markets.find((x) => x.market === e.target.value);
        onChange(m ? { perQ: m.modal, source: "market", name: m.market, date: m.date } : { perQ: null, source: "manual", name: t("srcManual") });
      }}>
        <option value="__own">{t("srcManualPick")}</option>
        {markets.map((m) => <option key={m.market} value={m.market}>{g.mName(m.market)} · {inr(m.modal)} · {dShort(m.date, lang)}</option>)}
      </select>
      {value.source !== "market" && <Input type="number" inputMode="decimal" min={0} aria-label={`${label} ${t("perQuintal")}`} placeholder={t("bizTypePriceQ")} value={value.perQ ?? ""}
        onChange={(e) => onChange({ ...value, perQ: num(e.target.value) })} />}
      <small className="src-tag">{value.source === "market" ? t("srcMarket", { m: g.mName(value.name), d: value.date ? dShort(value.date, lang) : "" }) : value.name || t("srcManual")}</small>
    </Field>
  );
}

/** Save this workspace's inputs (exactly as entered) and a short summary: to the account when signed in, else on this phone. */
function SaveCalc({ kind, title, summary }: { kind: string; title: string; summary: Record<string, number | null | undefined> }) {
  const { t } = useT();
  const { session } = useAuth();
  const [msg, setMsg] = useState<Key | null>(null);
  return <div className="row-btns wrap"><Button variant="ghost" onClick={async () => {
    const ok = await addSaved(!!session, kind, title, { snapshot: snapshot(kind), summary: Object.fromEntries(Object.entries(summary).filter(([, v]) => v != null)) as Record<string, number> });
    setMsg(!ok ? "saveFailed" : session ? "bizSaved" : "bizSavedPhone");
  }}>💾 {t("bizSave")}</Button><Link className="btn btn-plain" to="/saved">📂 {t("savedTitle")}</Link>{msg && <span className="small">{t(msg)}</span>}</div>;
}

const Row = ({ k, v, strong, tone }: { k: string; v: string; strong?: boolean; tone?: "pos" | "neg" }) =>
  <div className="row"><span>{k}</span>{strong ? <b className={tone}>{v}</b> : <span className={tone}>{v}</span>}</div>;

// ───────────── mill / processor ─────────────
/** A mill setup fits the crop when it is made for it (paddy -> rice), for its group (any pulse -> dal, any oilseed -> oil) or is custom. */
export function tplFits(tpl: string, crop: string, group: string): boolean {
  const raw = TEMPLATES[tpl]?.raw ?? "";
  if (!raw || tpl === "custom" || raw === crop) return true;
  if (tpl === "dal") return /pulse/i.test(group);
  if (tpl === "oil") return /oil/i.test(group);
  return false;
}
function MillCalc({ crop, group, cn, kg, markets, areaMid, riceMid = null }: { crop: string; group: string; cn: (crop: string) => string; kg: number | null; markets: LivePrice[]; areaMid: number | null;
  riceMid?: number | null }) {   // this week's middle Rice mandi price (for the rice-mill example)
  const { t, lang } = useT();
  // everything is kept per crop. A mill that used the app before 25 Dec has one shared setup: it stays with the crop it was made for.
  const legacy = <T,>(k: string): T | null => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : null; } catch { return null; } };
  const oldTpl = legacy<string>("biz:mill:tpl");
  const keepOld = !!oldTpl && TEMPLATES[oldTpl]?.raw === crop;
  const startTpl = keepOld ? oldTpl! : (Object.keys(TEMPLATES).find((k) => TEMPLATES[k].raw === crop) ?? Object.keys(TEMPLATES).find((k) => k !== "custom" && tplFits(k, crop, group) && TEMPLATES[k].raw !== "") ?? "custom");
  const [tpl, setTpl] = useStored<string>(`biz:mill:${crop}:tpl`, startTpl);
  const fresh = (k: string): Output[] => TEMPLATES[k].outputs.map((o) => ({ name: lang === "te" ? o.te : o.en, pct: null, perQ: null, main: o.main }));
  const [outs, setOuts] = useStored<Output[]>(`biz:mill:${crop}:outs`, (keepOld && legacy<Output[]>("biz:mill:outs")) || fresh(startTpl));
  const [buy, setBuy] = useStored<{ perQ: number | null; source: PriceSource; name: string; date?: string }>(`biz:mill:${crop}:buy`,
    (keepOld && legacy<{ perQ: number | null; source: PriceSource; name: string; date?: string }>("biz:mill:buy")) || { perQ: null, source: "manual", name: "" });
  const [m, setM] = useStored<{ actual: string; standard: string; quality: string; loss: string; bags: string; trips: string; days: string }>(`biz:mill:${crop}:m`,
    (keepOld && legacy<{ actual: string; standard: string; quality: string; loss: string; bags: string; trips: string; days: string }>("biz:mill:m")) || { actual: "", standard: "", quality: "", loss: "", bags: "", trips: "", days: "" });
  const fits = tplFits(tpl, crop, group);
  const [exp, setExp] = useState<Expense[]>(() => loadExpenses("mill"));
  useEffect(() => saveExpenses("mill", exp), [exp]);
  const input = { rawKg: kg ?? 0, rawPerQ: buy.perQ, moisture: { actual: num(m.actual), standard: num(m.standard) }, qualityDeductPct: num(m.quality),
    outputs: outs, lossPct: num(m.loss), expenses: exp, ctx: { bags: num(m.bags), trips: num(m.trips), days: num(m.days) } };
  const r = processCalc(input);
  const grid = r.profit != null ? sensitivity(input) : null;
  const setO = (i: number, p: Partial<Output>) => setOuts(outs.map((o, j) => (j === i ? { ...o, ...p } : o)));
  const mm = (k: keyof typeof m, label: Key) => <Field label={t(label)}><Input type="number" inputMode="decimal" min={0} value={m[k]} onChange={(e) => setM({ ...m, [k]: e.target.value })} /></Field>;
  const ready = fits && !r.errors.length && r.profit != null;   // no profit from a setup made for another crop
  const setupDone = outs.every((o) => o.pct != null);
  const [setupOpen] = useState(!setupDone);          // first use: setup comes first and open; afterwards folded below the result
  const setupBlock = (
    <details className="more-sec mill-setup" open={setupOpen || undefined}>
      <summary>⚙️ {t("millSetupTitle")}</summary>
      <p className="muted tiny">{t("millSetupSaved")}</p>
      <Field label={t("millTemplate")}>
        <select className="inp" value={tpl} onChange={(e) => { setTpl(e.target.value); setOuts(fresh(e.target.value)); }}>
          {Object.keys(TEMPLATES).map((k) => <option key={k} value={k}>{t(`tpl_${k}` as Key)}</option>)}
        </select>
      </Field>
      <p className="muted tiny">{t("millNoDefaults")}{TEMPLATES[tpl].raw && TEMPLATES[tpl].raw !== crop ? ` ${t("millTplRaw", { crop: cn(TEMPLATES[tpl].raw) })}` : ""}</p>
      <div className="lbl">{t("millOutputs")}</div><p className="muted tiny">{t("millOutputsSub")}</p>
      <p className="muted tiny">{t("millMainHelp")}</p>
      {outs.map((o, i) => (
        <div className="out-row" key={i}>
          <input className="inp" aria-label={t("millProduct")} value={localName(o.name, lang)} onChange={(e) => setO(i, { name: e.target.value })} />
          <input className="inp num" aria-label={`${o.name} %`} type="number" inputMode="decimal" placeholder="%" value={o.pct ?? ""} onChange={(e) => setO(i, { pct: num(e.target.value) })} />
          <label className="small"><input type="radio" name="main" checked={!!o.main} onChange={() => setOuts(outs.map((x, j) => ({ ...x, main: j === i })))} /> {t("millMain")}</label>
          <button type="button" className="btn btn-plain x" aria-label={t("remove")} onClick={() => setOuts(outs.filter((_, j) => j !== i))}>✕</button>
        </div>))}
      <button type="button" className="chip" onClick={() => setOuts([...outs, { name: "", pct: null, perQ: null }])}>+ {t("millAddOutput")}</button>
      <div className="grid2">{mm("actual", "millMoist")}{mm("standard", "millMoistStd")}{mm("quality", "millQuality")}{mm("loss", "millLoss")}</div>
      <p className="muted tiny">{t("millWordsHelp")}</p>
      <div className="lbl">{t("bizCosts")}</div>
      <div className="grid2">{mm("bags", "ctxBags")}{mm("trips", "ctxTrips")}{mm("days", "ctxDays")}</div>
      <ExpenseEditor list={exp} onChange={setExp} total={r.otherCost} />
    </details>
  );
  // a filled example to edit: today's usual paddy price here and FCI's standard raw-rice outturn (67%); the mill's own
  // numbers replace them. Only for rice, where a published standard exists; nothing else is filled in.
  // a filled rice-mill example that keeps every product: rice 67% (FCI outturn), husk 20% and bran 10% (FAO, typical
  // Indica paddy), 3% loss; paddy and rice prices from this week's mandis. Broken rice is inside FCI's 67%; bran and husk
  // have no mandi price, so the result is "at least" until the mill types theirs (it removed them and showed nothing).
  const example = () => {
    setTpl("rice");
    const share: Record<string, number> = { Rice: 67, "Broken rice": 0, Bran: 10, Husk: 20 };
    setOuts(TEMPLATES.rice.outputs.map((o) => ({ name: lang === "te" ? o.te : o.en, pct: share[o.en] ?? 0, main: o.main,
      perQ: o.main && riceMid != null ? Math.round(riceMid / 10) * 10 : null })));
    setM({ ...m, loss: "3" });
    if (areaMid != null) setBuy({ perQ: Math.round(areaMid / 10) * 10, source: "manual", name: t("millExampleSrc") });
  };
  const noCosts = exp.length === 0 && !num(m.bags) && !num(m.trips) && !num(m.days);
  const pricesCard = (
    <Card title={t("millToday")}>
      <PriceIn label={t("millBuyPrice")} markets={markets} value={buy} onChange={setBuy} />
      <div className="lbl">{t("millSellPrices")}</div>
      {outs.map((o, i) => (
        <label className="out-price" key={i}><span>{localName(o.name, lang) || t("millProduct")}{o.main ? " ★" : ""}</span>
          <input className="inp num" type="number" inputMode="decimal" aria-label={`${o.name} ${t("perQuintal")}`} placeholder={t("bizPriceQShort")} value={o.perQ ?? ""} onChange={(e) => setO(i, { perQ: num(e.target.value) })} /></label>))}
      <p className="muted tiny">{t("millPriceSrc")}</p>
    </Card>);
  return (<>
    {/* setup, then today's prices, then the result they produce */}
    {!setupDone && crop === "Paddy" && <div className="row-btns"><Button variant="ghost" onClick={example}>🧪 {t("millExample")}</Button></div>}
    {setupBlock}
    {pricesCard}
    <section className="patti" aria-live="polite">
      <div className="hd"><div className="kn">{t("millResult")}</div></div>
      {!setupDone && <Notice kind="info">{t("millNeedSetup")}</Notice>}
      {r.errors.filter((e) => (e !== "missingPct" || setupDone) && e !== "rawKg").map((e) => <Notice key={e} kind="err">{t(`mErr_${e}` as Key)}</Notice>)}
      {setupDone && r.warnings.map((w) => <Notice key={w} kind="warn">{t(`mWarn_${w}` as Key)}</Notice>)}
      {!fits && <Notice kind="warn">⚠️ {t("millTplWrong", { raw: cn(TEMPLATES[tpl].raw), crop: cn(crop) })}</Notice>}
      {!ready && fits && r.profitAtLeast != null && <div className="mill-big">
        <div><small>{t("millProfitAtLeast")}</small><b className={r.profitAtLeast >= 0 ? "pos" : "neg"}>{inr(r.profitAtLeast)}</b>
          <small className="warn-text">{t("millUnpriced", { list: r.unpriced.map((x) => localName(x, lang)).join(", ") })}</small></div></div>}
      {ready && <div className="mill-big">
        <div><small>{t("millProfit")}</small><b className={r.profit! >= 0 ? "pos" : "neg"}>{inr(r.profit)}</b>{noCosts ? <small className="warn-text">{t("millCostsMissing")}</small> : r.margin != null && <small>{(r.margin * 100).toFixed(1)}%</small>}</div>
        <div><small>{t("millBreakEven")}</small><b>{inr(r.breakEvenRawPerQ)}</b><small>{t("perQuintal")}</small></div>
        <div><small>{t("millInvest")}</small><b>{inr(r.totalCost)}</b></div>
      </div>}
      {!r.errors.length && <details className="more-sec"><summary>{t("millBreakdown")}</summary><div className="rows">
        <Row k={t("millDry")} v={`${r2(r.dryKg).toLocaleString("en-IN")} kg`} />
        {r.outputs.map((o) => <Row key={o.name} k={`${localName(o.name, lang)}${o.main ? " ★" : ""}`} v={`${r2(o.kg).toLocaleString("en-IN")} kg · ${o.revenue == null ? "–" : inr(o.revenue)}`} />)}
        <Row k={t("millRevenue")} v={r.revenue == null ? "–" : inr(r.revenue)} strong />
        <Row k={t("millRawCost")} v={r.rawCost == null ? "–" : inr(r.rawCost)} />
        <Row k={t("millOtherCost")} v={`${inr(r.otherCost.total)}${r.otherCost.unknown.length ? " + ?" : ""}`} />
        {r.costPerMainQ != null && <Row k={t("millCostMain")} v={`${inr(r.costPerMainQ)} ${t("perQuintal")}`} />}
      </div></details>}
      {r.breakEvenRawPerQ != null && <Listen text={t("millSay", { be: inr(r.breakEvenRawPerQ), p: r.profit == null ? "–" : inr(r.profit) })} />}
      {ready && noCosts && <Notice kind="warn">{t("millCostsMissingLong")}</Notice>}
      <p className="muted tiny">{t("millEstimate")}</p>
    </section>
    {ready && kg && <ToStock item={crop} kg={kg} perQ={buy.perQ} />}
    {grid && <details className="more-sec"><summary>{t("millSens")}</summary><p className="muted tiny">{t("millSensSub")}</p>
      <table className="tbl sens"><thead><tr><th>{t("millSensBuy")}</th>{grid[0].map((c) => <th key={c.sell}>{c.sell > 0 ? "+" : ""}{c.sell * 100}%</th>)}</tr></thead>
        <tbody>{grid.map((row) => <tr key={row[0].buy}><th>{row[0].buy > 0 ? "+" : ""}{row[0].buy * 100}%</th>{row.map((c) => <td key={c.sell} className={c.profit! >= 0 ? "pos" : "neg"}>{inr(c.profit)}</td>)}</tr>)}</tbody></table>
    </details>}
    <SaveCalc kind="mill" title={`${crop} · ${t(`tpl_${tpl}` as Key)} · ${kg ? `${(kg / 100).toLocaleString("en-IN")} q` : ""}`} summary={{ profit: r.profit, breakEven: r.breakEvenRawPerQ, invest: r.totalCost }} />
  </>);
}

/** Markets chosen for comparison, each with the user's own transport, commission, market fee and other costs.
 *  Commission and market fee are shares of the sale value, turned into rupees for the whole lot. */
type LegExtra = { transport: string; other: string; on: boolean; comm?: string; fee?: string };
function useLegs(markets: LivePrice[], key: string, kg: number | null = null) {
  const [extra, setExtra] = useStored<Record<string, LegExtra>>(`biz:${key}:legs`, {});
  const legs: Leg[] = markets.filter((m) => extra[m.market]?.on).map((m) => {
    const e = extra[m.market]!;
    const shares = kg ? ((num(e.comm ?? "") ?? 0) + (num(e.fee ?? "") ?? 0)) / 100 * (kg / 100) * m.modal : 0;
    const other = num(e.other ?? "");
    return { name: m.market, perQ: m.modal, source: "market", date: m.date, transport: num(e.transport ?? ""), other: other == null && !shares ? null : (other ?? 0) + shares };
  });
  return { legs, extra, setExtra };
}
/** Road km between two mandis (both map points known), else null. */
function kmMandis(master: Master | null, a: LivePrice | undefined, b: LivePrice): number | null {
  const p = a && marketXY(master, a.marketId), q = marketXY(master, b.marketId);
  return p && q ? kmBetween(p, q) : null;
}
function LegPicker({ markets, extra, setExtra, cheapFirst, from, refVariety, kg }: { markets: LivePrice[]; extra: Record<string, LegExtra>; setExtra: (x: Record<string, LegExtra>) => void; cheapFirst?: boolean;
  from?: LivePrice;                    // where the lorry starts (the buying mandi); else the business's own district
  refVariety?: string | null;          // the variety bought: other varieties are marked
  kg?: number | null }) {
  const { t, lang } = useT();
  const g = useGeo();
  const [q, setQ] = useState("");
  const [rate, setRate] = useStored("biz:lorryRate", "");
  if (!markets.length) return <p className="small">{t("bizNoPrices")}</p>;
  const set = (m: string, p: Partial<LegExtra>) => setExtra({ ...extra, [m]: Object.assign({ transport: "", other: "", on: false }, extra[m], p) });
  const kmOf = (m: LivePrice) => (from ? kmMandis(g.master, from, m) : g.km(m));
  const picked = markets.filter((m) => extra[m.market]?.on);
  // suggestions: three most relevant not yet picked (fresh first; cheapest for buying, dearest for selling), or search all
  const rest = markets.filter((m) => !extra[m.market]?.on).sort((a, b) => Number(dayAge(b.date) <= 7) - Number(dayAge(a.date) <= 7) || (cheapFirst ? a.modal - b.modal : b.modal - a.modal));
  const sugg = q.trim() ? rest.filter((m) => `${m.market} ${g.mName(m.market)} ${m.district}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 12) : rest.slice(0, 3);
  const r = num(rate);
  return (<div className="legs">
    <Field label={t("lorryRate")} hint={t("lorryRateHint")}><Input type="number" inputMode="decimal" min={0} value={rate} placeholder="₹ / km" onChange={(e) => setRate(e.target.value)} /></Field>
    {picked.map((m) => {
      const e = extra[m.market]!;
      const k = kmOf(m);
      const odd = refVariety && showV(m.variety) && showV(refVariety) && m.variety !== refVariety;
      return (<div className="leg on" key={m.market}>
        <label><input type="checkbox" checked onChange={() => set(m.market, { on: false })} /> <b>{g.mName(m.market)}</b> <span className="leg-p">{inr(m.modal)} · {dShort(m.date, lang)}{showV(m.variety) ? ` · ${m.variety}` : ""}{k != null ? ` · ${t("kmShort", { km: Math.round(k) })}` : ""}</span></label>
        {odd && <p className="small warn-text">⚠️ {t("legOtherVariety", { v: m.variety, ref: refVariety! })}</p>}
        <div className="grid2">
          <Field label={t("legTransport")}><Input type="number" inputMode="decimal" min={0} value={e.transport} placeholder="₹ ?" onChange={(x) => set(m.market, { transport: x.target.value })} /></Field>
          <Field label={t("legOther")}><Input type="number" inputMode="decimal" min={0} value={e.other} placeholder="₹ 0" onChange={(x) => set(m.market, { other: x.target.value })} /></Field>
          <Field label={t("bmCommission")}><Input type="number" inputMode="decimal" min={0} value={e.comm ?? ""} placeholder="%" onChange={(x) => set(m.market, { comm: x.target.value })} /></Field>
          <Field label={t("bmFee")}><Input type="number" inputMode="decimal" min={0} value={e.fee ?? ""} placeholder="%" onChange={(x) => set(m.market, { fee: x.target.value })} /></Field>
        </div>
        {k != null && r != null && r > 0 && <button type="button" className="btn btn-plain" onClick={() => set(m.market, { transport: String(Math.round(k * r)) })}>
          🚚 {t("legEstimate", { km: Math.round(k), rate: inr(r), total: inr(Math.round(k * r)) })}</button>}
      </div>);
    })}
    <input className="inp" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`🔍 ${t("bizFindMandi")}`} aria-label={t("bizFindMandi")} />
    {sugg.map((m) => { const k = kmOf(m); return <div className="leg" key={m.market}><label><input type="checkbox" checked={false} onChange={() => set(m.market, { on: true })} /> <b>{g.mName(m.market)}</b> <span className="leg-p">{inr(m.modal)} · {dShort(m.date, lang)}{showV(m.variety) ? ` · ${m.variety}` : ""}{k != null ? ` · ${t("kmShort", { km: Math.round(k) })}` : ""}{dayAge(m.date) > 7 ? ` · ${t("bizOld")}` : ""}</span></label></div>; })}
    <p className="muted tiny">{t("legNote")}</p>
    {void kg}
  </div>);
}

/** "Save to stock": the purchase being worked out goes into the stock book as an incoming entry. */
function ToStock({ item, kg, perQ }: { item: string; kg: number; perQ: number | null }) {
  const { t } = useT();
  const { role } = useRole();
  const [done, setDone] = useState(false);
  return <div className="row-btns wrap"><Button variant="ghost" disabled={done} onClick={() => {
    const e: StockEntry = { id: `s${Date.now()}`, date: todayIso(), item, kind: "in", kg, perQ, group: role === "mill" ? "raw" : undefined, note: "calc" };
    saveStock(role, [e, ...loadStock(role)]); setDone(true);
  }}>📦 {t("toStock")}</Button>{done && <Link className="btn btn-plain" to="/stock">{t("toStockDone")} →</Link>}</div>;
}

// ───────────── trader ─────────────
/** A mandi price more than 35% from the middle of the fresh mandi prices: probably another quality, never the 🏆
 *  (groundnut at ₹3,800 won for buyers while the others were ₹6,600 and more). Prices the user typed are not judged. */
function useOdd(markets: LivePrice[]) {
  return useMemo(() => {
    const mp = mandiPrices(markets);
    const odd = oddPrices(mp, (r) => r.modal);
    const names = new Set([...odd].map((r) => r.market));
    return (name: string) => names.has(name);
  }, [markets]);
}
function TradeCalc({ crop, kg, markets }: { crop: string; kg: number | null; markets: LivePrice[] }) {
  const { t, lang } = useT();
  const g = useGeo();
  const [rate] = useStored("biz:lorryRate", "");
  const [buy, setBuy] = useStored<{ perQ: number | null; source: PriceSource; name: string; date?: string }>(`biz:trader:${crop}:buy`, { perQ: null, source: "manual", name: "" });
  const [buyCost, setBuyCost] = useStored("biz:trader:buyCost", "");
  const [hold, setHold] = useStored("biz:trader:hold", { days: "", perDay: "" });
  // automatic comparison across every mandi with a quote in the last week: cheapest place to buy against the dearest
  // places to sell, before costs (shown as gross differences; costs are added in the shortlist below)
  const freshM = markets.filter((m) => dayAge(m.date) <= 7);
  // like with like: a gap counts only between quotes of the same variety (different grades of paddy are not one product)
  const pairs = (() => {
    if (buy.perQ != null) {
      const v = buy.source === "market" ? markets.find((m) => m.market === buy.name)?.variety : undefined;
      const fm = buy.source === "market" ? markets.find((m) => m.market === buy.name) : undefined;
      return freshM.filter((m) => m.market !== buy.name && m.modal > buy.perQ! && m.modal <= buy.perQ! * 1.35 && (v == null || m.variety === v))
        .map((m) => ({ from: buy.source === "market" ? buy.name : t("srcManual"), fromP: buy.perQ!, fromM: fm, to: m })).sort((a, b) => b.to.modal - a.to.modal).slice(0, 3);
    }
    const byV = new Map<string, LivePrice[]>();
    freshM.forEach((m) => { const k = `${m.variety}|${m.grade}`; byV.set(k, [...(byV.get(k) ?? []), m]); });
    return [...byV.values()].filter((l) => l.length > 1).flatMap((l) => {
      const lo = [...l].sort((a, b) => a.modal - b.modal)[0];
      // a gap of more than 35% between quotes of the "same" product usually means a different quality: left out
      return l.filter((m) => m !== lo && m.modal > lo.modal && m.modal <= lo.modal * 1.35).map((m) => ({ from: lo.market, fromP: lo.modal, fromM: lo as LivePrice | undefined, to: m }));
    }).sort((a, b) => (b.to.modal - b.fromP) - (a.to.modal - a.fromP)).slice(0, 3);
  })();
  const { legs, extra, setExtra } = useLegs(markets, "trader", kg);
  const buyM = buy.source === "market" ? markets.find((m) => m.market === buy.name) : undefined;
  // a route tapped fills the form: buy at the cheaper mandi, sell at the dearer one
  const pickRoute = (p: (typeof pairs)[number]) => {
    if (p.fromM) setBuy({ perQ: p.fromM.modal, source: "market", name: p.fromM.market, date: p.fromM.date });
    setExtra({ ...extra, [p.to.market]: Object.assign({ transport: "", other: "", on: false }, extra[p.to.market], { on: true }) });
  };
  const lorry = num(rate);
  const allTransport = legs.length > 0 && legs.every((l) => l.transport != null);
  const res = kg ? legs.map((l) => ({ l, m: tradeMargin(kg, { name: buy.name, perQ: buy.perQ, source: buy.source, transport: null, other: num(buyCost) }, l, { days: num(hold.days), perDay: num(hold.perDay) }) }))
    .sort((a, b) => (b.m.net ?? -Infinity) - (a.m.net ?? -Infinity)) : [];
  const isOdd = useOdd(markets);
  const trWin = res.findIndex(({ l, m }) => m.net != null && !isOdd(l.name));
  return (<>
    <Card title={t("trAuto")} sub={t("trAutoSub", { n: freshM.length })}>
      {!pairs.length ? <p className="small">{t("trAutoNone")}</p> : <div className="rows">{pairs.map((p) => {
        const k = kmMandis(g.master, p.fromM, p.to);
        const left = k != null && lorry && kg ? p.to.modal - p.fromP - (k * lorry) / (kg / 100) : null;
        return (
        <button type="button" className="row route" key={p.from + p.to.market} onClick={() => pickRoute(p)}>
          <span>{g.mName(p.from)} → <b>{g.mName(p.to.market)}</b><small className="muted"> · {showV(p.to.variety) ? `${p.to.variety} · ` : ""}{dShort(p.to.date, lang)}{k != null ? ` · ${t("kmShort", { km: Math.round(k) })}` : ""}</small></span>
          <b className="pos">+{inr(p.to.modal - p.fromP)}/{t("quintalWord")}{left != null && <small className={left >= 0 ? "pos" : "neg"}><br />{t("trLeft", { v: inr(left) })}</small>}</b></button>); })}</div>}
      {pairs.length > 0 && <p className="muted tiny">{t("trTapRoute")}{!lorry ? ` ${t("trNeedLorry")}` : ""}</p>}
      <p className="muted tiny">{t("trAutoNote")}</p>
    </Card>
    <Card title={t("trBuy")}>
      <PriceIn label={t("trBuyPrice")} markets={markets} value={buy} onChange={setBuy} />
      <Field label={t("trBuyCosts")}><Input type="number" inputMode="decimal" min={0} value={buyCost} placeholder="₹ 0" onChange={(e) => setBuyCost(e.target.value)} /></Field>
      <div className="grid2">
        <Field label={t("trHoldDays")}><Input type="number" inputMode="numeric" min={0} value={hold.days} onChange={(e) => setHold({ ...hold, days: e.target.value })} /></Field>
        <Field label={t("trHoldPerDay")}><Input type="number" inputMode="decimal" min={0} value={hold.perDay} onChange={(e) => setHold({ ...hold, perDay: e.target.value })} /></Field>
      </div>
    </Card>
    <Card title={t("trSell")} sub={t("trSellSub")}><LegPicker markets={markets} extra={extra} setExtra={setExtra} from={buyM} refVariety={buyM?.variety ?? null} kg={kg} /></Card>
    {res.length > 0 && <section className="patti" aria-live="polite">
      <div className="hd"><div className="kn">{t("trResult")}</div></div>
      <div className="rows">{res.map(({ l, m }, i) => (
        <div className="row" key={l.name}><span>{i === trWin && allTransport ? "🏆 " : ""}<b>{g.mName(l.name)}</b>{l.transport == null ? <small className="warn-text"> · {t("legNoTransport")}</small> : null}{isOdd(l.name) && <small className="warn-text"> · ⚠️ {t("oddTag")}</small>}</span>
          <b className={m.net == null ? "" : m.net >= 0 ? "pos" : "neg"}>{m.net == null ? t("trNeedBuy") : `${inr(m.net)} · ${inr(m.perQ)}/${t("quintalWord")}`}</b></div>))}</div>
      {!allTransport && <Notice kind="warn">{t("noWinnerYet")}</Notice>}
      {res[0]?.m.missing.includes("holding") && <Notice kind="warn">{t("trHoldMissing")}</Notice>}
      <p className="muted tiny">{t("trNoRiskFree")}</p>
    </section>}
    <SaveCalc kind="trader" title={`${t("trResult")} · ${legs.map((l) => l.name).join(", ")}`} summary={{ bestNet: res[0]?.m.net ?? null, buyPrice: buy.perQ }} />
  </>);
}

// ───────────── buyer ─────────────
function BuyCalc({ kg, markets }: { kg: number | null; markets: LivePrice[] }) {
  const { t } = useT();
  const g = useGeo();
  const { legs, extra, setExtra } = useLegs(markets, "buyer", kg);
  const [own, setOwn] = useState({ name: "", price: "", transport: "" });
  const all = own.name && num(own.price) != null ? [...legs, { name: own.name, perQ: num(own.price), source: "offer" as PriceSource, transport: num(own.transport), other: null }] : legs;
  const res = kg ? deliveredRank(kg, all) : [];
  const allTransport = res.length > 0 && res.every((r) => !r.transportUnknown);
  const isOdd = useOdd(markets);
  const byWin = res.findIndex((r) => r.total != null && (r.source === "offer" || !isOdd(r.name)));
  return (<>
    <Card title={t("byCompare")} sub={t("byCompareSub")}><LegPicker markets={markets} extra={extra} setExtra={setExtra} cheapFirst kg={kg} />
      <div className="lbl">{t("byOwnOffer")}</div>
      <div className="grid2">
        <Field label={t("byOfferFrom")}><Input value={own.name} onChange={(e) => setOwn({ ...own, name: e.target.value })} /></Field>
        <Field label={t("bizPriceQ")}><Input type="number" inputMode="decimal" min={0} value={own.price} onChange={(e) => setOwn({ ...own, price: e.target.value })} /></Field>
        <Field label={t("legTransport")}><Input type="number" inputMode="decimal" min={0} value={own.transport} placeholder="₹ ?" onChange={(e) => setOwn({ ...own, transport: e.target.value })} /></Field>
      </div>
    </Card>
    {res.length > 0 && <section className="patti" aria-live="polite">
      <div className="hd"><div className="kn">{t("byResult")}</div></div>
      <div className="rows">{res.map((r, i) => (
        <div className="row" key={r.name}><span>{i === byWin && allTransport ? "🏆 " : ""}<b>{g.mName(r.name)}</b> <small className="src-tag">{t(r.source === "offer" ? "srcOfferTyped" : "srcIndicative")}</small>
          {r.transportUnknown && <small className="warn-text"> · {t("legNoTransport")}</small>}{r.source !== "offer" && isOdd(r.name) && <small className="warn-text"> · ⚠️ {t("oddTag")}</small>}</span>
          <b>{r.total == null ? "–" : `${inr(r.total)} · ${inr(r.perQDelivered)}/${t("quintalWord")}`}</b></div>))}</div>
      {!allTransport && <Notice kind="warn">{t("noWinnerYet")}</Notice>}
      <p className="muted tiny">{t("byIndicativeNote")}</p>
    </section>}
    <SaveCalc kind="buyer" title={`${t("byResult")} · ${all.map((l) => l.name).join(", ")}`} summary={{ cheapest: res[0]?.total ?? null }} />
  </>);
}

// ───────────── FPO ─────────────
// One source of quantity: the members' contributions. Lots are kept apart by crop, variety and grade.
interface Org { id: string; name: string }
interface Rec { id?: string; member_name: string; qty_kg: number; variety?: string | null; grade?: string | null; qty_label?: string | null; paid?: boolean; member_user?: string | null;
  member_phone?: string | null; member_village?: string | null }
interface MemberName { user_id: string; name: string; mobile_end: string; member_role: string }
const FPO_UNITS = ["kg", "quintal", "tonne", "bag", "sack"] as const;
function FpoCalc({ crop, cropTe, markets, page }: { crop: string; cropTe: string; markets: LivePrice[]; page: "home" | "members" | "sales" }) {
  const { t, lang } = useT();
  const { session } = useAuth();
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [org, setOrg] = useStored<string>("biz:fpo:org", "");
  const [recs, setRecs] = useState<Rec[]>([]);
  const [names, setNames] = useState<MemberName[]>([]);
  const [localRecs, setLocalRecs] = useStored<Rec[]>("biz:fpo:local", []);
  const [newOrg, setNewOrg] = useState("");
  const [invite, setInvite] = useState("");
  const [form, setForm] = useState({ name: "", n: "", u: "quintal", packKg: "", variety: "", grade: "", user: "", phone: "", village: "" });
  const [editing, setEditing] = useState<string | null>(null);      // the record being edited (its id)
  const [known, setKnown] = useState<{ member_name: string; member_phone: string | null; member_village: string | null }[]>([]);
  const [price, setPrice] = useStored<{ perQ: number | null; source: PriceSource; name: string; date?: string }>(`biz:fpo:${crop}:price`, { perQ: null, source: "manual", name: "" });
  const [lot, setLot] = useState("");
  const [exp, setExp] = useState<Expense[]>(() => loadExpenses("fpo"));
  const [msg, setMsg] = useState<string>("");
  useEffect(() => saveExpenses("fpo", exp), [exp]);
  const signedOrg = !!(session && org);
  const loadOrgs = async () => { if (!session) return; const r = await supabase.from("fpo_orgs").select("id,name").order("created_at"); setOrgs((r.data as Org[]) ?? []); };
  const loadRecs = async () => {
    if (!signedOrg) return setRecs([]);
    const r = await supabase.from("fpo_records").select("id,member_name,qty_kg,variety,grade,qty_label,paid,member_user,member_phone,member_village").eq("org_id", org).eq("crop", crop).order("created_at");
    setRecs(((r.data as Rec[]) ?? []).map((x) => ({ ...x, qty_kg: Number(x.qty_kg) })));
    // the FPO's saved member list: everyone it has recorded before, any crop (name + phone + village)
    const k = await supabase.from("fpo_records").select("member_name,member_phone,member_village").eq("org_id", org).order("created_at", { ascending: false }).limit(1000);
    const seen = new Map<string, { member_name: string; member_phone: string | null; member_village: string | null }>();
    for (const x of ((k.data as typeof known) ?? [])) { const key = `${x.member_name}|${x.member_phone ?? ""}`; if (!seen.has(key)) seen.set(key, x); }
    setKnown([...seen.values()]);
    const n = await supabase.rpc("fpo_member_names", { o: org }); setNames((n.data as MemberName[]) ?? []);
  };
  const [myInv, setMyInv] = useState<{ id: string; org_name: string }[]>([]);
  const [pending, setPending] = useState<{ id: string; mobile: string; expires_at: string }[]>([]);
  const loadInvites = async () => {
    if (!session) return;
    const m = await supabase.rpc("my_fpo_invites"); setMyInv((m.data as { id: string; org_name: string }[]) ?? []);
    if (org) { const p = await supabase.from("fpo_invites").select("id,mobile,expires_at").eq("org_id", org).eq("status", "pending"); setPending((p.data as typeof pending) ?? []); }
  };
  useEffect(() => { loadOrgs(); }, [session]);  // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadInvites(); }, [session, org]);  // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadRecs(); }, [org, crop, session]);  // eslint-disable-line react-hooks/exhaustive-deps
  const all = signedOrg ? recs : localRecs.filter((r) => !("crop" in r) || (r as Rec & { crop?: string }).crop === crop);
  const lotKey = (r: Rec) => [r.variety || "", r.grade || ""].join(" · ");
  const lots = [...new Set(all.map(lotKey))];
  const curLot = lots.includes(lot) ? lot : lots[0] ?? "";
  const list = all.filter((r) => lotKey(r) === curLot);
  const totalKg = list.reduce((s, r) => s + r.qty_kg, 0);
  const allKg = all.reduce((s, r) => s + r.qty_kg, 0);
  // shared costs are entered once for the whole crop and split over its lots by weight (₹3,000 transport was charged
  // in full to every lot: members of two lots paid ₹6,000 for a ₹3,000 cost)
  const exAll = totalExpenses(exp, { kg: allKg });
  const ex = { ...exAll, total: shareByWeight(exAll.total, totalKg, allKg) };
  const rows = useMemo(() => (price.perQ != null && list.length ? settlement(list.map((r) => ({ name: r.member_name, kg: r.qty_kg })), price.perQ, ex.total) : []), [list, price.perQ, ex.total]);
  const { legs, extra, setExtra } = useLegs(markets, "fpo", null);
  const g = useGeo();
  const ranked = totalKg ? netRank(totalKg, legs) : [];
  const isOdd = useOdd(markets);
  const lotName = (k: string) => k.replace(/^ · | · $/g, "") || t("fpoLotAll");
  // the one missing thing is named: a bag without its weight, a phone that is not 10 digits, no name, no amount
  const recFrom = (f: typeof form): Rec | Key => {
    const isPack = f.u === "bag" || f.u === "sack";
    if (!f.name.trim()) return "fpoNeedName";
    if (!(Number(f.n) > 0)) return "fpoNeedQty";
    if (isPack && !(Number(f.packKg) > 0)) return "fpoNeedBagKg";
    const phone = f.phone.replace(/\D/g, "");
    if (phone && phone.length !== 10) return "fpoBadPhone";
    const q: QtyEntry = { n: Number(f.n), u: f.u, ...(isPack ? { kg: Number(f.packKg) } : {}) };
    const b = baseOf(q);
    if (b.kind !== "weight") return "fpoAddBad";
    return { member_name: f.name.trim(), qty_kg: b.grams / 1000, variety: f.variety.trim() || null, grade: f.grade.trim() || null,
      qty_label: `${f.n} ${t(`unit_${f.u}` as Key)}${q.kg ? ` × ${q.kg} kg` : ""}`, member_phone: phone || null, member_village: f.village.trim().slice(0, 80) || null };
  };
  const add = async () => {
    const rec = recFrom(form);
    if (typeof rec === "string") return setMsg(t(rec));
    if (signedOrg) {
      const { error } = editing ? await supabase.from("fpo_records").update(rec).eq("id", editing)
        : await supabase.from("fpo_records").insert({ org_id: org, crop, ...rec, member_user: form.user || null });
      if (error) return setMsg(t("saveFailed"));
      loadRecs();
    } else if (editing) setLocalRecs(localRecs.map((x) => (x.id === editing ? { ...x, ...rec } : x)));
    else setLocalRecs([...localRecs, { ...rec, crop, id: `local-${Date.now()}` } as Rec]);   // an id on this phone, so it can be edited
    setForm({ ...form, name: "", n: "", user: "", phone: "", village: "" }); setEditing(null); setMsg("");
  };
  const edit = (r: Rec) => { setEditing(r.id ?? null); setForm({ ...form, name: r.member_name, n: String(r.qty_kg), u: "kg", packKg: "", variety: r.variety ?? "", grade: r.grade ?? "", user: r.member_user ?? "", phone: r.member_phone ?? "", village: r.member_village ?? "" }); };
  // many deliveries at once from a file: name, phone, village, quantity, unit, bag kg, variety, grade (one row each)
  const importCsv = async (file: File) => {
    const lines = (await file.text()).split(/\r?\n/).map((l) => l.split(",").map((x) => x.trim().replace(/^"|"$/g, ""))).filter((c) => c.length >= 4 && c[0]);
    const body = lines[0] && /name/i.test(lines[0][0]) ? lines.slice(1) : lines;
    const good: Rec[] = [], bad: number[] = [];
    body.forEach((c, i) => { const r = recFrom({ name: c[0], phone: c[1] ?? "", village: c[2] ?? "", n: c[3] ?? "", u: (c[4] || "quintal").toLowerCase(), packKg: c[5] ?? "", variety: c[6] ?? "", grade: c[7] ?? "", user: "" });
      if (typeof r === "string") bad.push(i + 1); else good.push(r); });
    if (good.length && signedOrg) { const { error } = await supabase.from("fpo_records").insert(good.map((r) => ({ org_id: org, crop, ...r }))); if (error) return setMsg(t("saveFailed")); loadRecs(); }
    else if (good.length) setLocalRecs([...localRecs, ...good.map((r, i) => ({ ...r, crop, id: `local-${Date.now()}-${i}` }) as Rec)]);
    setMsg(t("fpoImported", { n: good.length, bad: bad.length ? bad.slice(0, 10).join(", ") : "–" }));
  };
  const remove = async (r: Rec) => {
    if (signedOrg && r.id) { await supabase.from("fpo_records").delete().eq("id", r.id); loadRecs(); }
    else setLocalRecs(localRecs.filter((x) => x !== r));
  };
  const togglePaid = async (r: Rec) => {
    if (signedOrg && r.id) { await supabase.from("fpo_records").update({ paid: !r.paid }).eq("id", r.id); loadRecs(); }
    else setLocalRecs(localRecs.map((x) => (x === r ? { ...x, paid: !x.paid } : x)));
  };
  const download = () => {
    const blob = new Blob([settlementCsv(rows, price.perQ ?? 0)], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `settlement-${crop.replace(/[^A-Za-z0-9]+/g, "-")}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  const lotPicker = lots.length > 1 && <Field label={t("fpoLot")}><select className="inp" value={curLot} onChange={(e) => setLot(e.target.value)}>{lots.map((k) => <option key={k} value={k}>{lotName(k)}</option>)}</select></Field>;
  const summary = (
    <Card title={t("fpoSummary")} sub={t("fpoTotal", { kg: allKg.toLocaleString("en-IN"), q: (allKg / 100).toLocaleString("en-IN") })}>
      {!all.length ? <p className="small">{t("fpoNoContrib")}</p> : <div className="rows">{lots.map((k) => {
        const kg = all.filter((r) => lotKey(r) === k).reduce((s, r) => s + r.qty_kg, 0);
        return <div className="row" key={k}><span>{lotName(k)}</span><b>{(kg / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })} q</b></div>;
      })}</div>}
      {!session && <p className="muted tiny">{t("fpoGuest")}</p>}
    </Card>);
  if (page === "members") return (<>
    {myInv.length > 0 && <Card title={t("fpoInvitesForYou")}>{myInv.map((i) => (
      <div className="row" key={i.id}><span>🤝 <b>{i.org_name}</b></span><Button onClick={async () => {
        const { data } = await supabase.rpc("fpo_accept_invite", { inv: i.id }); setMsg(t(`fpoAcc_${data ?? "error"}` as Key)); await loadOrgs(); loadInvites();
      }}>{t("fpoAccept")}</Button></div>))}</Card>}
    <Card title={t("fpoOrg")}>
      {!session ? <p className="small">{t("fpoGuest")}</p> : <>
        {orgs.length > 0 && <Field label={t("fpoChoose")}><select className="inp" value={org} onChange={(e) => setOrg(e.target.value)}>
          <option value="">{t("choose")}</option>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>}
        <div className="grid2"><Field label={t("fpoNew")}><Input value={newOrg} onChange={(e) => setNewOrg(e.target.value)} /></Field>
          <Button variant="ghost" disabled={newOrg.trim().length < 2} onClick={async () => {
            const { data, error } = await supabase.from("fpo_orgs").insert({ name: newOrg.trim() }).select("id").single();
            if (error) return setMsg(t("saveFailed"));
            setNewOrg(""); await loadOrgs(); setOrg((data as { id: string }).id);
          }}>{t("fpoCreate")}</Button></div>
        {org && <div className="grid2"><Field label={t("fpoInvite")}><Input type="tel" inputMode="numeric" value={invite} placeholder="98xxxxxxxx" onChange={(e) => setInvite(e.target.value)} /></Field>
          <Button variant="ghost" onClick={async () => {
            const { data, error } = await supabase.rpc("fpo_invite", { o: org, mobile: invite });
            setMsg(error ? t("saveFailed") : t(`fpoInvite_${data as string}` as Key)); if (!error && data === "invited") { setInvite(""); loadInvites(); }
          }}>{t("fpoInviteBtn")}</Button></div>}
        {names.length > 0 && <div className="rows">{names.map((m) => <div className="row" key={m.user_id}><span>{m.name}{m.member_role === "manager" ? ` · ${t("fpoManager")}` : ""}</span><span className="muted">…{m.mobile_end}</span>
          {m.user_id !== session?.user.id && <button type="button" className="btn btn-plain x" aria-label={`${t("fpoRemove")} ${m.name}`} onClick={async () => {
            if (!confirm(t("fpoRemoveAsk", { name: m.name }))) return;
            const { data } = await supabase.rpc("fpo_remove_member", { o: org, u: m.user_id }); setMsg(t(`fpoRm_${data ?? "error"}` as Key)); loadRecs();
          }}>✕</button>}</div>)}</div>}
        {pending.length > 0 && <div className="lbl">{t("fpoPending")}</div>}
        {pending.map((p) => <div className="row" key={p.id}><span>…{p.mobile.slice(-4)} · {t("fpoUntil", { d: new Date(p.expires_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) })}</span>
          <button type="button" className="btn btn-plain" onClick={async () => { await supabase.from("fpo_invites").update({ status: "revoked" }).eq("id", p.id); loadInvites(); }}>{t("fpoRevoke")}</button></div>)}
        {org && names.length === 0 && <div className="row-btns"><Button variant="ghost" onClick={async () => {
          if (!confirm(t("fpoLeaveAsk"))) return;
          const { data } = await supabase.rpc("fpo_remove_member", { o: org, u: session!.user.id }); setMsg(t(`fpoRm_${data ?? "error"}` as Key)); loadOrgs();
        }}>🚪 {t("fpoLeave")}</Button></div>}
        <p className="muted tiny">{t("fpoPrivacy")}</p></>}
    </Card>
    <Card title={t("fpoContrib")} sub={`${t("fpoCropIs", { crop: lang === "te" ? cropTe : crop })} · ${t("fpoTotal", { kg: allKg.toLocaleString("en-IN"), q: (allKg / 100).toLocaleString("en-IN") })}`}>
      <div className="rows">{all.map((r, i) => <div className="row" key={r.id ?? i}><span>{r.member_name}<small className="muted">{r.member_village ? ` · ${r.member_village}` : ""}{r.member_phone ? ` · …${r.member_phone.slice(-4)}` : ""} · {lotName(lotKey(r))}</small></span>
        <span>{r.qty_label ?? `${r.qty_kg.toLocaleString("en-IN")} kg`}</span>
        {r.id && <button type="button" className="btn btn-plain" aria-label={`${t("edit")} ${r.member_name}`} onClick={() => edit(r)}>✏️</button>}
        <button type="button" className="btn btn-plain x" aria-label={t("remove")} onClick={() => remove(r)}>✕</button></div>)}</div>
      {/* works without an account (kept on this phone), as the page says; signing in is offered before the first entry, not after */}
      {!signedOrg && <Notice kind="warn">{t(session ? "fpoNoOrgLocal" : "fpoGuestForm")} {!session && <Link to="/login">{t("signIn")} →</Link>}</Notice>}
      <>
      {editing && <p className="small"><b>{t("fpoEditing")}</b> <button type="button" className="link" onClick={() => { setEditing(null); setForm({ ...form, name: "", n: "", phone: "", village: "" }); }}>{t("cancel")}</button></p>}
      <div className="grid2">
        <Field label={t("fpoMember")}><Input value={form.name} list="fpo-known" onChange={(e) => {
          const k = known.find((x) => x.member_name === e.target.value);
          setForm({ ...form, name: e.target.value, ...(k ? { phone: k.member_phone ?? "", village: k.member_village ?? "" } : {}) }); }} />
          <datalist id="fpo-known">{known.map((k) => <option key={`${k.member_name}|${k.member_phone ?? ""}`} value={k.member_name}>{[k.member_village, k.member_phone ? `…${k.member_phone.slice(-4)}` : ""].filter(Boolean).join(" · ")}</option>)}</datalist></Field>
        <Field label={t("fpoPhone")}><Input type="tel" inputMode="numeric" value={form.phone} placeholder="98xxxxxxxx" onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
        <Field label={t("fpoVillage")}><Input value={form.village} onChange={(e) => setForm({ ...form, village: e.target.value })} /></Field>
        {names.length > 0 && <Field label={t("fpoLinkAccount")}><select className="inp" value={form.user} onChange={(e) => setForm({ ...form, user: e.target.value })}>
          <option value="">{t("fpoNoAccount")}</option>{names.map((m) => <option key={m.user_id} value={m.user_id}>{m.name} …{m.mobile_end}</option>)}</select></Field>}
        <Field label={t("stockQty")}><Input type="number" inputMode="decimal" min={0} value={form.n} onChange={(e) => setForm({ ...form, n: e.target.value })} /></Field>
        <Field label={t("qtyUnit")}><select className="inp" value={form.u} onChange={(e) => setForm({ ...form, u: e.target.value })}>{FPO_UNITS.map((u) => <option key={u} value={u}>{t(`unit_${u}` as never)}</option>)}</select></Field>
        {(form.u === "bag" || form.u === "sack") && <Field label={t("unitOtherKg")}><Input type="number" inputMode="decimal" min={0} value={form.packKg} onChange={(e) => setForm({ ...form, packKg: e.target.value })} /></Field>}
        <Field label={t("fpoVariety")}><Input value={form.variety} onChange={(e) => setForm({ ...form, variety: e.target.value })} /></Field>
        <Field label={t("fpoGrade")}><Input value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })} /></Field>
      </div>
      <Button onClick={add}>{editing ? t("save") : t("fpoAdd")}</Button>
      <details className="more-sec"><summary>{t("fpoImport")}</summary><p className="muted tiny">{t("fpoImportHow")}</p>
        <input type="file" accept=".csv,text/csv" onChange={(e) => { const f = e.target.files?.[0]; if (f) importCsv(f); e.target.value = ""; }} /></details>
      </>
      {msg && <Notice kind="info">{msg}</Notice>}
    </Card>
  </>);
  if (page === "sales") return (<>
    {summary}
    <Card title={t("fpoSettle")} className="print-area">
      {lotPicker}
      <PriceIn label={t("fpoPrice")} markets={markets} value={price} onChange={setPrice} />
      <div className="lbl">{t("fpoShared")}</div>
      <ExpenseEditor list={exp} onChange={setExp} total={exAll} />
      {exAll.unknown.length > 0 && <Notice kind="warn">{t("fpoUnknownCosts")}</Notice>}
      {lots.length > 1 && exAll.total > 0 && <p className="small">{t("fpoCostSplit", { lot: lotName(curLot), kg: totalKg.toLocaleString("en-IN"), all: allKg.toLocaleString("en-IN"), share: inr(Math.round(ex.total)), total: inr(Math.round(exAll.total)) })}</p>}
      {rows.length > 0 && <>
        <div className="settle">{rows.map((r, i) => (
          <div className={`settle-row ${list[i]?.paid ? "paid-on" : ""}`} key={i}>
            <div className="settle-top"><b>{r.name}</b><span className="muted"> · {r.kg.toLocaleString("en-IN")} kg</span><b className="settle-net">{rs2(r.net)}</b></div>
            <div className="settle-sub"><span>{t("fpoGross")} {rs2(r.gross)} − {t("fpoCost")} {rs2(r.cost)}</span>
              <label className="paid"><input type="checkbox" checked={!!list[i]?.paid} onChange={() => togglePaid(list[i])} aria-label={`${r.name} ${t("fpoPaid")}`} /> {t("fpoPaid")}</label></div>
          </div>))}</div>
        <p className="muted tiny">{t("fpoAllocNote")}</p>
        <div className="row-btns wrap"><Button variant="ghost" onClick={download}>⬇️ {t("fpoDownload")}</Button><Button variant="ghost" onClick={() => window.print()}>🖨️ {t("fpoPrint")}</Button></div>
        <SaveCalc kind="fpo" title={`${crop} · ${lotName(curLot)} · ${(totalKg / 100).toLocaleString("en-IN")} q`} summary={{ price: price.perQ, total: rows.reduce((x, r) => x + r.net, 0) }} />
      </>}
    </Card>
  </>);
  return (<>
    {summary}
    {all.length === 0 && <Notice kind="info">{t("fpoGoMembers")}</Notice>}
    <Card title={t("fpoSellWhere")} sub={t("trSellSub")}>
      {lotPicker}
      <LegPicker markets={markets} extra={extra} setExtra={setExtra} kg={totalKg || null} />
      {ranked.length > 0 && <div className="rows">{ranked.map((r, i) => <div className="row" key={r.name}><span>{i === ranked.findIndex((x) => x.net != null && !isOdd(x.name)) && ranked.every((x) => !x.transportUnknown) ? "🏆 " : ""}{g.mName(r.name)}{r.transportUnknown && <small className="warn-text"> · {t("legNoTransport")}</small>}{isOdd(r.name) && <small className="warn-text"> · ⚠️ {t("oddTag")}</small>}</span><b>{inr(r.net)}</b></div>)}</div>}
    </Card>
  </>);
  void lang;
}
