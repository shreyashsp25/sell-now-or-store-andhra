// Workspace for mill owners / processors, traders, buyers and FPOs. One page, one calculation engine (lib/commerce.ts),
// the same prices, forecasts, offers and alerts as the farmer screens. What differs by role is configuration below.
import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { useT, type Key } from "../lib/i18n";
import { useAuth } from "../lib/auth";
import { useRole, ROLE_ICON, type Role } from "../lib/roles";
import { loadIndex, loadCrop, type Index } from "../lib/data";
import type { CropDoc } from "../lib/forecast";
import { livePrices, type LivePrice } from "../lib/live";
import { qtyKg, entryLabel, baseOf, type QtyEntry } from "../lib/quantity";
import { inr } from "../lib/format";
import { supabase } from "../lib/supabase";
import { TEMPLATES, processCalc, sensitivity, tradeMargin, deliveredRank, netRank, settlement, settlementCsv, totalExpenses, r2,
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
const dayAge = (d: string) => Math.round((Date.now() - new Date(d + "T00:00:00").getTime()) / 86400000);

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
  const [idx, setIdx] = useState<Index | null>(null);
  const [doc, setDoc] = useState<CropDoc | null>(null);
  const [live, setLive] = useState<LivePrice[] | null>(null);
  const [crop, setCrop] = useStored<string>(`biz:${role}:crop`, role === "farmer" ? "Paddy" : DEFAULT_CROP[role]);
  const [qty, setQty] = useStored<QtyEntry>(`biz:${role}:qty`, { n: 10, u: "quintal" });
  const [packKg, setPackKg] = useState<Record<string, number>>({});
  useEffect(() => { loadIndex().then(setIdx).catch(() => setIdx(null)); }, []);
  const meta = idx?.crops.find((c) => c.name === crop) ?? null;
  useEffect(() => {
    if (!idx || !meta) return;
    let on = true; setLive(null); setDoc(null);
    loadCrop(meta.slug).catch(() => null).then((d) => { if (!on) return; setDoc(d); livePrices(crop, idx, d, 30).then((l) => on && setLive(l)).catch(() => on && setLive([])); });
    return () => { on = false; };
  }, [idx, crop]);  // eslint-disable-line react-hooks/exhaustive-deps
  if (role === "farmer") return <Navigate to="/" replace />;
  if (!idx) return <Spinner label={t("loading")} />;
  const cropName = lang === "te" ? meta?.te ?? crop : crop;
  const markets = live ? latestByMarket(live) : [];
  const kg = qtyKg(qty);
  return (
    <div className="stack biz">
      <Card className="inputs">
        <h2 className="biz-h">{ROLE_ICON[role]} {t(`roleWork_${role}` as Key)}</h2>
        <p className="small">{t(`roleWhat_${role}` as Key)}</p>
        <div className="lbl">{t(role === "mill" ? "bizRawCrop" : "yourCrop")}</div>
        <CropPicker crops={idx.crops} value={crop} onChange={setCrop} />
        <div className="lbl">{t(role === "fpo" ? "fpoQtyNote" : "howMuch")}</div>
        {role !== "fpo" && <QtyPicker crop={crop} value={qty} onChange={setQty} packKg={packKg} onPackKg={(u, k) => setPackKg({ ...packKg, [u]: k })} />}
        {kg == null && role !== "fpo" && baseOf(qty).kind !== "weight" && <Notice kind="warn">{t("bizNeedWeight")}</Notice>}
      </Card>
      <MarketTable rows={markets} loading={live == null} cropName={cropName} />
      {role === "mill" && <MillCalc crop={crop} kg={kg} markets={markets} />}
      {role === "trader" && <TradeCalc kg={kg} markets={markets} />}
      {role === "buyer" && <BuyCalc kg={kg} markets={markets} />}
      {role === "fpo" && <FpoCalc crop={crop} markets={markets} />}
      <details className="more-sec">
        <summary>{t(role === "trader" || role === "fpo" ? "bizSellOrHold" : "bizBuyOrWait")}</summary>
        <MandiForecastCard crop={crop} market={markets[0]?.market} />
        <p className="muted small">{t("bizForecastNote")}</p>
      </details>
      {role !== "mill" && <details className="more-sec"><summary>{t("bizOffers")}</summary>
        <EvidenceCard crop={crop} district={null} lgd={null} fmt={(q) => `${inr(q)} ${t("perQuintal")}`} /></details>}
      <details className="more-sec"><summary>{t(role === "buyer" ? "bizTargetAlert" : "bizAlerts")}</summary>
        <AlertCard crop={crop} cropName={cropName} variety={null} varietyName="" uc={{ u: "quintal" }} unitOk nowQ={markets[0]?.modal ?? null} /></details>
      {doc == null && live != null && <p className="muted tiny">{t("bizNoDoc")}</p>}
      <p className="muted tiny">{t("bizQtyLine", { q: entryLabel(qty, lang) })}</p>
    </div>
  );
}

function MarketTable({ rows, loading, cropName }: { rows: LivePrice[]; loading: boolean; cropName: string }) {
  const { t } = useT();
  return (
    <Card title={t("bizLatest", { crop: cropName })} sub={t("bizLatestSub")}>
      {loading ? <Spinner label={t("loading")} /> : !rows.length ? <p className="small">{t("bizNoPrices")}</p> : (
        <table className="tbl biz-mk"><thead><tr><th>{t("mandi")}</th><th>{t("bizPriceQ")}</th><th>{t("date")}</th></tr></thead>
          <tbody>{rows.slice(0, 8).map((r) => (
            <tr key={r.market}><td>{r.market}<small className="muted"> {r.district}</small></td><td><b>{inr(r.modal)}</b></td>
              <td className={dayAge(r.date) > 7 ? "warn-text" : ""}>{r.date.slice(5).split("-").reverse().join("/")}{dayAge(r.date) > 7 ? ` · ${t("bizOld")}` : ""}</td></tr>))}</tbody></table>)}
    </Card>
  );
}

/** A price with its source: a mandi's latest quote, or the user's own figure. */
function PriceIn({ label, markets, value, onChange }: { label: string; markets: LivePrice[]; value: { perQ: number | null; source: PriceSource; name: string; date?: string }; onChange: (v: { perQ: number | null; source: PriceSource; name: string; date?: string }) => void }) {
  const { t } = useT();
  const pick = value.source === "market" ? value.name : "__own";
  return (
    <Field label={label}>
      <select className="inp" value={pick} onChange={(e) => {
        const m = markets.find((x) => x.market === e.target.value);
        onChange(m ? { perQ: m.modal, source: "market", name: m.market, date: m.date } : { perQ: null, source: "manual", name: t("srcManual") });
      }}>
        <option value="__own">{t("srcManualPick")}</option>
        {markets.map((m) => <option key={m.market} value={m.market}>{m.market} · {inr(m.modal)} · {m.date}</option>)}
      </select>
      {value.source !== "market" && <Input type="number" inputMode="decimal" min={0} aria-label={`${label} ${t("perQuintal")}`} placeholder={t("bizTypePriceQ")} value={value.perQ ?? ""}
        onChange={(e) => onChange({ ...value, perQ: num(e.target.value) })} />}
      <small className="src-tag">{value.source === "market" ? t("srcMarket", { m: value.name, d: value.date ?? "" }) : t("srcManual")}</small>
    </Field>
  );
}

function SaveCalc({ kind, title, data }: { kind: string; title: string; data: unknown }) {
  const { t } = useT();
  const { session } = useAuth();
  const [msg, setMsg] = useState<Key | null>(null);
  if (!session) return <p className="muted tiny">{t("bizSaveSignIn")}</p>;
  return <div className="row-btns"><Button variant="ghost" onClick={async () => {
    const { error } = await supabase.from("saved_calcs").insert({ kind, title: title.slice(0, 120), data });
    setMsg(error ? "saveFailed" : "bizSaved");
  }}>💾 {t("bizSave")}</Button>{msg && <span className="small">{t(msg)}</span>}</div>;
}

const Row = ({ k, v, strong, tone }: { k: string; v: string; strong?: boolean; tone?: "pos" | "neg" }) =>
  <div className="row"><span>{k}</span>{strong ? <b className={tone}>{v}</b> : <span className={tone}>{v}</span>}</div>;

// ───────────── mill / processor ─────────────
function MillCalc({ crop, kg, markets }: { crop: string; kg: number | null; markets: LivePrice[] }) {
  const { t, lang } = useT();
  const [tpl, setTpl] = useStored<string>("biz:mill:tpl", "rice");
  const fresh = (k: string): Output[] => TEMPLATES[k].outputs.map((o) => ({ name: lang === "te" ? o.te : o.en, pct: null, perQ: null, main: o.main }));
  const [outs, setOuts] = useStored<Output[]>("biz:mill:outs", fresh("rice"));
  const [buy, setBuy] = useState<{ perQ: number | null; source: PriceSource; name: string; date?: string }>({ perQ: null, source: "manual", name: "" });
  const [m, setM] = useStored<{ actual: string; standard: string; quality: string; loss: string; bags: string; trips: string; days: string }>("biz:mill:m",
    { actual: "", standard: "", quality: "", loss: "", bags: "", trips: "", days: "" });
  const [exp, setExp] = useState<Expense[]>(() => loadExpenses("mill"));
  useEffect(() => saveExpenses("mill", exp), [exp]);
  const input = { rawKg: kg ?? 0, rawPerQ: buy.perQ, moisture: { actual: num(m.actual), standard: num(m.standard) }, qualityDeductPct: num(m.quality),
    outputs: outs, lossPct: num(m.loss), expenses: exp, ctx: { bags: num(m.bags), trips: num(m.trips), days: num(m.days) } };
  const r = processCalc(input);
  const grid = r.profit != null ? sensitivity(input) : null;
  const setO = (i: number, p: Partial<Output>) => setOuts(outs.map((o, j) => (j === i ? { ...o, ...p } : o)));
  const mm = (k: keyof typeof m, label: Key) => <Field label={t(label)}><Input type="number" inputMode="decimal" min={0} value={m[k]} onChange={(e) => setM({ ...m, [k]: e.target.value })} /></Field>;
  return (<>
    <Card title={t("millSetup")}>
      <Field label={t("millTemplate")}>
        <select className="inp" value={tpl} onChange={(e) => { setTpl(e.target.value); setOuts(fresh(e.target.value)); }}>
          {Object.keys(TEMPLATES).map((k) => <option key={k} value={k}>{t(`tpl_${k}` as Key)}</option>)}
        </select>
      </Field>
      <p className="muted tiny">{t("millNoDefaults")}{TEMPLATES[tpl].raw && TEMPLATES[tpl].raw !== crop ? ` ${t("millTplRaw", { crop: TEMPLATES[tpl].raw })}` : ""}</p>
      <PriceIn label={t("millBuyPrice")} markets={markets} value={buy} onChange={setBuy} />
      <div className="grid2">{mm("actual", "millMoist")}{mm("standard", "millMoistStd")}{mm("quality", "millQuality")}{mm("loss", "millLoss")}</div>
    </Card>
    <Card title={t("millOutputs")} sub={t("millOutputsSub")}>
      {outs.map((o, i) => (
        <div className="out-row" key={i}>
          <input className="inp" aria-label={t("millProduct")} value={o.name} onChange={(e) => setO(i, { name: e.target.value })} />
          <input className="inp num" aria-label={`${o.name} %`} type="number" inputMode="decimal" placeholder="%" value={o.pct ?? ""} onChange={(e) => setO(i, { pct: num(e.target.value) })} />
          <input className="inp num" aria-label={`${o.name} ${t("perQuintal")}`} type="number" inputMode="decimal" placeholder={t("bizPriceQShort")} value={o.perQ ?? ""} onChange={(e) => setO(i, { perQ: num(e.target.value) })} />
          <label className="small"><input type="radio" name="main" checked={!!o.main} onChange={() => setOuts(outs.map((x, j) => ({ ...x, main: j === i })))} /> {t("millMain")}</label>
          <button type="button" className="btn btn-plain x" aria-label={t("remove")} onClick={() => setOuts(outs.filter((_, j) => j !== i))}>✕</button>
        </div>))}
      <button type="button" className="chip" onClick={() => setOuts([...outs, { name: "", pct: null, perQ: null }])}>+ {t("millAddOutput")}</button>
      <p className="muted tiny">{t("millPriceSrc")}</p>
    </Card>
    <Card title={t("bizCosts")}>
      <div className="grid2">{mm("bags", "ctxBags")}{mm("trips", "ctxTrips")}{mm("days", "ctxDays")}</div>
      <ExpenseEditor list={exp} onChange={setExp} total={r.otherCost} />
    </Card>
    <section className="patti" aria-live="polite">
      <div className="hd"><div className="kn">{t("millResult")}</div></div>
      {r.errors.map((e) => <Notice key={e} kind="err">{t(`mErr_${e}` as Key)}</Notice>)}
      {r.warnings.map((w) => <Notice key={w} kind="warn">{t(`mWarn_${w}` as Key)}</Notice>)}
      {!r.errors.length && <div className="rows">
        <Row k={t("millDry")} v={`${r2(r.dryKg).toLocaleString("en-IN")} kg`} />
        {r.outputs.map((o) => <Row key={o.name} k={`${o.name}${o.main ? " ★" : ""}`} v={`${r2(o.kg).toLocaleString("en-IN")} kg · ${o.revenue == null ? "–" : inr(o.revenue)}`} />)}
        <Row k={t("millRevenue")} v={r.revenue == null ? "–" : inr(r.revenue)} strong />
        <Row k={t("millRawCost")} v={r.rawCost == null ? "–" : inr(r.rawCost)} />
        <Row k={t("millOtherCost")} v={`${inr(r.otherCost.total)}${r.otherCost.unknown.length ? " + ?" : ""}`} />
        <Row k={t("millTotalCost")} v={r.totalCost == null ? "–" : inr(r.totalCost)} />
        <Row k={t("millProfit")} v={r.profit == null ? "–" : `${inr(r.profit)}${r.margin != null ? ` (${(r.margin * 100).toFixed(1)}%)` : ""}`} strong tone={r.profit != null ? (r.profit >= 0 ? "pos" : "neg") : undefined} />
        <Row k={t("millBreakEven")} v={r.breakEvenRawPerQ == null ? "–" : `${inr(r.breakEvenRawPerQ)} ${t("perQuintal")}`} strong />
        {r.costPerMainQ != null && <Row k={t("millCostMain")} v={`${inr(r.costPerMainQ)} ${t("perQuintal")}`} />}
      </div>}
      {r.breakEvenRawPerQ != null && <Listen text={t("millSay", { be: inr(r.breakEvenRawPerQ), p: r.profit == null ? "–" : inr(r.profit) })} />}
      <p className="muted tiny">{t("millEstimate")}</p>
    </section>
    {grid && <Card title={t("millSens")} sub={t("millSensSub")}>
      <table className="tbl sens"><thead><tr><th>{t("millSensBuy")}</th>{grid[0].map((c) => <th key={c.sell}>{c.sell > 0 ? "+" : ""}{c.sell * 100}%</th>)}</tr></thead>
        <tbody>{grid.map((row) => <tr key={row[0].buy}><th>{row[0].buy > 0 ? "+" : ""}{row[0].buy * 100}%</th>{row.map((c) => <td key={c.sell} className={c.profit! >= 0 ? "pos" : "neg"}>{inr(c.profit)}</td>)}</tr>)}</tbody></table>
    </Card>}
    <SaveCalc kind="mill" title={`${crop} · ${t(`tpl_${tpl}` as Key)}`} data={{ input, result: { profit: r.profit, breakEven: r.breakEvenRawPerQ } }} />
  </>);
}

/** Markets chosen for comparison, each with the user's own transport and other costs for the whole lot. */
function useLegs(markets: LivePrice[], key: string) {
  const [extra, setExtra] = useStored<Record<string, { transport: string; other: string; on: boolean }>>(`biz:${key}:legs`, {});
  const legs: Leg[] = markets.filter((m) => extra[m.market]?.on).map((m) => ({ name: m.market, perQ: m.modal, source: "market", date: m.date,
    transport: num(extra[m.market]?.transport ?? ""), other: num(extra[m.market]?.other ?? "") }));
  return { legs, extra, setExtra };
}
function LegPicker({ markets, extra, setExtra, max = 4 }: { markets: LivePrice[]; extra: Record<string, { transport: string; other: string; on: boolean }>; setExtra: (x: Record<string, { transport: string; other: string; on: boolean }>) => void; max?: number }) {
  const { t } = useT();
  const onCount = Object.values(extra).filter((x) => x.on).length;
  if (!markets.length) return <p className="small">{t("bizNoPrices")}</p>;
  return (<div className="legs">
    {markets.slice(0, 8).map((m) => {
      const e = extra[m.market] ?? { transport: "", other: "", on: false };
      const set = (p: Partial<typeof e>) => setExtra({ ...extra, [m.market]: { ...e, ...p } });
      return (<div className={`leg ${e.on ? "on" : ""}`} key={m.market}>
        <label><input type="checkbox" checked={e.on} disabled={!e.on && onCount >= max} onChange={(x) => set({ on: x.target.checked })} /> <b>{m.market}</b> · {inr(m.modal)} · {m.date}</label>
        {e.on && <div className="grid2">
          <Field label={t("legTransport")}><Input type="number" inputMode="decimal" min={0} value={e.transport} placeholder="₹ ?" onChange={(x) => set({ transport: x.target.value })} /></Field>
          <Field label={t("legOther")}><Input type="number" inputMode="decimal" min={0} value={e.other} placeholder="₹ 0" onChange={(x) => set({ other: x.target.value })} /></Field>
        </div>}
      </div>);
    })}
    <p className="muted tiny">{t("legNote")}</p>
  </div>);
}

// ───────────── trader ─────────────
function TradeCalc({ kg, markets }: { kg: number | null; markets: LivePrice[] }) {
  const { t } = useT();
  const [buy, setBuy] = useState<{ perQ: number | null; source: PriceSource; name: string; date?: string }>({ perQ: null, source: "manual", name: "" });
  const [buyCost, setBuyCost] = useState("");
  const [hold, setHold] = useState({ days: "", perDay: "" });
  const { legs, extra, setExtra } = useLegs(markets, "trader");
  const res = kg ? legs.map((l) => ({ l, m: tradeMargin(kg, { name: buy.name, perQ: buy.perQ, source: buy.source, transport: null, other: num(buyCost) }, l, { days: num(hold.days), perDay: num(hold.perDay) }) }))
    .sort((a, b) => (b.m.net ?? -Infinity) - (a.m.net ?? -Infinity)) : [];
  return (<>
    <Card title={t("trBuy")}>
      <PriceIn label={t("trBuyPrice")} markets={markets} value={buy} onChange={setBuy} />
      <Field label={t("trBuyCosts")}><Input type="number" inputMode="decimal" min={0} value={buyCost} placeholder="₹ 0" onChange={(e) => setBuyCost(e.target.value)} /></Field>
      <div className="grid2">
        <Field label={t("trHoldDays")}><Input type="number" inputMode="numeric" min={0} value={hold.days} onChange={(e) => setHold({ ...hold, days: e.target.value })} /></Field>
        <Field label={t("trHoldPerDay")}><Input type="number" inputMode="decimal" min={0} value={hold.perDay} onChange={(e) => setHold({ ...hold, perDay: e.target.value })} /></Field>
      </div>
    </Card>
    <Card title={t("trSell")} sub={t("trSellSub")}><LegPicker markets={markets} extra={extra} setExtra={setExtra} /></Card>
    {res.length > 0 && <section className="patti" aria-live="polite">
      <div className="hd"><div className="kn">{t("trResult")}</div></div>
      <div className="rows">{res.map(({ l, m }, i) => (
        <div className="row" key={l.name}><span>{i === 0 && m.net != null ? "🏆 " : ""}<b>{l.name}</b>{l.transport == null ? <small className="warn-text"> · {t("legNoTransport")}</small> : null}</span>
          <b className={m.net == null ? "" : m.net >= 0 ? "pos" : "neg"}>{m.net == null ? t("trNeedBuy") : `${inr(m.net)} · ${inr(m.perQ)}/${t("quintalWord")}`}</b></div>))}</div>
      {res[0]?.m.missing.includes("holding") && <Notice kind="warn">{t("trHoldMissing")}</Notice>}
      <p className="muted tiny">{t("trNoRiskFree")}</p>
    </section>}
    <SaveCalc kind="trader" title={`${t("trResult")} · ${legs.map((l) => l.name).join(", ")}`} data={{ buy, buyCost, hold, legs, kg }} />
  </>);
}

// ───────────── buyer ─────────────
function BuyCalc({ kg, markets }: { kg: number | null; markets: LivePrice[] }) {
  const { t } = useT();
  const { legs, extra, setExtra } = useLegs(markets, "buyer");
  const [own, setOwn] = useState({ name: "", price: "", transport: "" });
  const all = own.name && num(own.price) != null ? [...legs, { name: own.name, perQ: num(own.price), source: "offer" as PriceSource, transport: num(own.transport), other: null }] : legs;
  const res = kg ? deliveredRank(kg, all) : [];
  return (<>
    <Card title={t("byCompare")} sub={t("byCompareSub")}><LegPicker markets={markets} extra={extra} setExtra={setExtra} />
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
        <div className="row" key={r.name}><span>{i === 0 && r.total != null ? "🏆 " : ""}<b>{r.name}</b> <small className="src-tag">{t(r.source === "offer" ? "srcOfferTyped" : "srcIndicative")}</small>
          {r.transportUnknown && <small className="warn-text"> · {t("legNoTransport")}</small>}</span>
          <b>{r.total == null ? "–" : `${inr(r.total)} · ${inr(r.perQDelivered)}/${t("quintalWord")}`}</b></div>))}</div>
      <p className="muted tiny">{t("byIndicativeNote")}</p>
    </section>}
    <SaveCalc kind="buyer" title={`${t("byResult")} · ${all.map((l) => l.name).join(", ")}`} data={{ legs: all, kg }} />
  </>);
}

// ───────────── FPO ─────────────
interface Org { id: string; name: string }
interface Rec { id?: string; member_name: string; qty_kg: number }
function FpoCalc({ crop, markets }: { crop: string; markets: LivePrice[] }) {
  const { t } = useT();
  const { session } = useAuth();
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [org, setOrg] = useStored<string>("biz:fpo:org", "");
  const [recs, setRecs] = useState<Rec[]>([]);
  const [localRecs, setLocalRecs] = useStored<Rec[]>("biz:fpo:local", []);
  const [newOrg, setNewOrg] = useState("");
  const [form, setForm] = useState({ name: "", kg: "" });
  const [price, setPrice] = useState<{ perQ: number | null; source: PriceSource; name: string; date?: string }>({ perQ: null, source: "manual", name: "" });
  const [exp, setExp] = useState<Expense[]>(() => loadExpenses("fpo"));
  const [msg, setMsg] = useState<Key | null>(null);
  useEffect(() => saveExpenses("fpo", exp), [exp]);
  const loadOrgs = async () => { if (!session) return; const r = await supabase.from("fpo_orgs").select("id,name").order("created_at"); setOrgs((r.data as Org[]) ?? []); };
  const loadRecs = async () => { if (!session || !org) return setRecs([]); const r = await supabase.from("fpo_records").select("id,member_name,qty_kg").eq("org_id", org).eq("crop", crop).order("created_at"); setRecs(((r.data as Rec[]) ?? []).map((x) => ({ ...x, qty_kg: Number(x.qty_kg) }))); };
  useEffect(() => { loadOrgs(); }, [session]);  // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadRecs(); }, [org, crop, session]);  // eslint-disable-line react-hooks/exhaustive-deps
  const list = session && org ? recs : localRecs;
  const totalKg = list.reduce((s, r) => s + r.qty_kg, 0);
  const ex = totalExpenses(exp, { kg: totalKg });
  const rows = useMemo(() => (price.perQ != null && list.length ? settlement(list.map((r) => ({ name: r.member_name, kg: r.qty_kg })), price.perQ, ex.total) : []), [list, price.perQ, ex.total]);
  const { legs, extra, setExtra } = useLegs(markets, "fpo");
  const ranked = totalKg ? netRank(totalKg, legs) : [];
  const add = async () => {
    const k = num(form.kg);
    if (!form.name.trim() || !(k && k > 0)) return setMsg("fpoAddBad");
    if (session && org) {
      const { error } = await supabase.from("fpo_records").insert({ org_id: org, member_name: form.name.trim(), crop, qty_kg: k });
      if (error) return setMsg("saveFailed");
      loadRecs();
    } else setLocalRecs([...localRecs, { member_name: form.name.trim(), qty_kg: k }]);
    setForm({ name: "", kg: "" }); setMsg(null);
  };
  const remove = async (i: number) => {
    const r = list[i];
    if (session && org && r.id) { await supabase.from("fpo_records").delete().eq("id", r.id); loadRecs(); }
    else setLocalRecs(localRecs.filter((_, j) => j !== i));
  };
  const download = () => {
    const blob = new Blob([settlementCsv(rows, price.perQ ?? 0)], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `settlement-${crop.replace(/[^A-Za-z0-9]+/g, "-")}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  return (<>
    <Card title={t("fpoOrg")}>
      {!session ? <p className="small">{t("fpoGuest")}</p> : <>
        {orgs.length > 0 && <Field label={t("fpoChoose")}><select className="inp" value={org} onChange={(e) => setOrg(e.target.value)}>
          <option value="">{t("choose")}</option>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>}
        <div className="grid2"><Field label={t("fpoNew")}><Input value={newOrg} onChange={(e) => setNewOrg(e.target.value)} /></Field>
          <Button variant="ghost" disabled={newOrg.trim().length < 2} onClick={async () => {
            const { data, error } = await supabase.from("fpo_orgs").insert({ name: newOrg.trim() }).select("id").single();
            if (error) return setMsg("saveFailed");
            setNewOrg(""); await loadOrgs(); setOrg((data as { id: string }).id);
          }}>{t("fpoCreate")}</Button></div>
        <p className="muted tiny">{t("fpoPrivacy")}</p></>}
    </Card>
    <Card title={t("fpoMembers")} sub={t("fpoTotal", { kg: totalKg.toLocaleString("en-IN"), q: (totalKg / 100).toLocaleString("en-IN") })}>
      <div className="rows">{list.map((r, i) => <div className="row" key={r.id ?? i}><span>{r.member_name}</span><span>{r.qty_kg.toLocaleString("en-IN")} kg</span>
        <button type="button" className="btn btn-plain x" aria-label={t("remove")} onClick={() => remove(i)}>✕</button></div>)}</div>
      <div className="grid2">
        <Field label={t("fpoMember")}><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label={t("fpoKg")}><Input type="number" inputMode="decimal" min={0} value={form.kg} onChange={(e) => setForm({ ...form, kg: e.target.value })} /></Field>
      </div>
      <Button onClick={add}>{t("fpoAdd")}</Button>{msg && <Notice kind="warn">{t(msg)}</Notice>}
    </Card>
    <Card title={t("fpoSellWhere")} sub={t("trSellSub")}>
      <LegPicker markets={markets} extra={extra} setExtra={setExtra} />
      {ranked.length > 0 && <div className="rows">{ranked.map((r, i) => <div className="row" key={r.name}><span>{i === 0 && r.net != null ? "🏆 " : ""}{r.name}{r.transportUnknown && <small className="warn-text"> · {t("legNoTransport")}</small>}</span><b>{inr(r.net)}</b></div>)}</div>}
    </Card>
    <Card title={t("fpoSettle")}>
      <PriceIn label={t("fpoPrice")} markets={markets} value={price} onChange={setPrice} />
      <div className="lbl">{t("fpoShared")}</div>
      <ExpenseEditor list={exp} onChange={setExp} total={ex} />
      {ex.unknown.length > 0 && <Notice kind="warn">{t("fpoUnknownCosts")}</Notice>}
      {rows.length > 0 && <>
        <table className="tbl"><thead><tr><th>{t("fpoMember")}</th><th>kg</th><th>{t("fpoGross")}</th><th>{t("fpoCost")}</th><th>{t("fpoNet")}</th></tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}><td>{r.name}</td><td>{r.kg.toLocaleString("en-IN")}</td><td>{rs2(r.gross)}</td><td>{rs2(r.cost)}</td><td><b>{rs2(r.net)}</b></td></tr>)}</tbody></table>
        <p className="muted tiny">{t("fpoAllocNote")}</p>
        <div className="row-btns"><Button variant="ghost" onClick={download}>⬇️ {t("fpoDownload")}</Button></div>
      </>}
    </Card>
  </>);
}
