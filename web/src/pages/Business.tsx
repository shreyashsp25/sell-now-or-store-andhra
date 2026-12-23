// Workspace for mill owners / processors, traders, buyers and FPOs. One page, one calculation engine (lib/commerce.ts),
// the same prices, forecasts, offers and alerts as the farmer screens. What differs by role is configuration below.
import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { addSaved, snapshot } from "../lib/saved";
import { useT, type Key } from "../lib/i18n";
import { useAuth } from "../lib/auth";
import { useRole, ROLE_ICON, type Role } from "../lib/roles";
import { loadIndex, loadCrop, type Index } from "../lib/data";
import type { CropDoc } from "../lib/forecast";
import { livePrices, type LivePrice } from "../lib/live";
import { qtyKg, baseOf, type QtyEntry } from "../lib/quantity";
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
const showV = (v?: string) => !!v && !/^(other|local|faq|-)$/i.test(v.trim());
const dShort = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });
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
  const { section } = useParams();
  const [idx, setIdx] = useState<Index | null>(null);
  const [doc, setDoc] = useState<CropDoc | null>(null);
  const [live, setLive] = useState<LivePrice[] | null>(null);
  const [crop, setCrop] = useStored<string>(`biz:${role}:crop`, role === "farmer" ? "Paddy" : DEFAULT_CROP[role]);
  const [qty, setQty] = useStored<QtyEntry>(`biz:${role}:qty`, { n: 0, u: "quintal" });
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
  const kg = qty.n > 0 ? qtyKg(qty) : null;
  const fpoPage = role === "fpo" ? (section === "members" ? "members" : section === "sales" ? "sales" : "home") : null;
  return (
    <div className="stack biz">
      <Card className="inputs">
        <h2 className="biz-h">{ROLE_ICON[role]} {t(`roleWork_${role}` as Key)}</h2>
        {fpoPage !== "members" && <>
          <div className="lbl">{t(role === "mill" ? "bizRawCrop" : "yourCrop")}</div>
          <CropPicker crops={idx.crops} value={crop} onChange={setCrop} />
        </>}
        {role !== "fpo" && <>
          <div className="lbl">{t(`bizQty_${role}` as Key)}</div>
          <QtyPicker crop={crop} value={qty} onChange={setQty} packKg={packKg} onPackKg={(u, k) => setPackKg({ ...packKg, [u]: k })} />
          {qty.n > 0 && kg == null && baseOf(qty).kind !== "weight" && <Notice kind="warn">{t("bizNeedWeight")}</Notice>}
        </>}
      </Card>
      {role === "buyer" && <MarketTable rows={markets} loading={live == null} cropName={cropName} cheapFirst={role === "buyer"} />}
      {role === "mill" && <MillCalc crop={crop} kg={kg} markets={markets} />}
      {role === "trader" && <TradeCalc kg={kg} markets={markets} />}
      {role === "buyer" && <BuyCalc kg={kg} markets={markets} />}
      {role === "fpo" && <FpoCalc crop={crop} markets={markets} page={fpoPage!} />}
      {(role === "mill" || role === "trader" || fpoPage === "home") && <MarketTable rows={markets} loading={live == null} cropName={cropName} />}
      {fpoPage !== "members" && <details className="more-sec">
        <summary>{t(role === "trader" || role === "fpo" ? "bizSellOrHold" : "bizBuyOrWait")}</summary>
        <MandiForecastCard crop={crop} market={markets[0]?.market} />
        <p className="muted small">{t("bizForecastNote")}</p>
      </details>}
      {(role === "buyer" || role === "trader") && <details className="more-sec"><summary>{t("bizOffers")}</summary>
        <EvidenceCard crop={crop} district={null} lgd={null} fmt={(q) => `${inr(q)} ${t("perQuintal")}`} /></details>}
      {role !== "buyer" && fpoPage !== "members" && <details className="more-sec"><summary>{t("bizAlerts")}</summary>
        <AlertCard crop={crop} cropName={cropName} variety={null} varietyName="" uc={{ u: "quintal" }} unitOk nowQ={markets[0]?.modal ?? null} /></details>}
      {doc == null && live != null && <p className="muted tiny">{t("bizNoDoc")}</p>}
    </div>
  );
}

function MarketTable({ rows, loading, cropName, cheapFirst }: { rows: LivePrice[]; loading: boolean; cropName: string; cheapFirst?: boolean }) {
  const { t } = useT();
  const [all, setAll] = useState(false);
  const [q, setQ] = useState("");
  // most relevant first: fresh quotes (a week) before older ones; buyers see the cheapest, others the newest
  const fresh = (r: LivePrice) => dayAge(r.date) <= 7;
  const sorted = [...rows].sort((a, b) => Number(fresh(b)) - Number(fresh(a)) || (cheapFirst ? a.modal - b.modal : b.date.localeCompare(a.date) || b.modal - a.modal));
  const shown = (q.trim() ? sorted.filter((r) => `${r.market} ${r.district}`.toLowerCase().includes(q.trim().toLowerCase())) : sorted).slice(0, all || q.trim() ? 200 : 3);
  return (
    <Card title={t("bizLatest", { crop: cropName })} sub={t(cheapFirst ? "bizLatestSubBuy" : "bizLatestSub")}>
      {loading ? <Spinner label={t("loading")} /> : !rows.length ? <p className="small">{t("bizNoPrices")}</p> : (<>
        {(all || rows.length > 3) && <input className="inp" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`🔍 ${t("bizFindMandi")}`} aria-label={t("bizFindMandi")} />}
        <table className="tbl biz-mk"><thead><tr><th>{t("mandi")}</th><th>{t("bizPriceQ")}</th><th>{t("date")}</th></tr></thead>
          <tbody>{shown.map((r) => (
            <tr key={r.market}><td>{r.market}<small className="muted"> {r.district}</small></td><td><b>{inr(r.modal)}</b></td>
              <td className={dayAge(r.date) > 7 ? "warn-text" : ""}>{r.date.slice(5).split("-").reverse().join("/")}{dayAge(r.date) > 7 ? ` · ${t("bizOld")}` : ""}</td></tr>))}</tbody></table>
        {rows.length > 3 && !q.trim() && <button type="button" className="btn btn-plain" onClick={() => setAll(!all)}>{all ? t("bizShowFewer") : t("bizShowAll", { n: rows.length })}</button>}
      </>)}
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
        {markets.map((m) => <option key={m.market} value={m.market}>{m.market} · {inr(m.modal)} · {dShort(m.date)}</option>)}
      </select>
      {value.source !== "market" && <Input type="number" inputMode="decimal" min={0} aria-label={`${label} ${t("perQuintal")}`} placeholder={t("bizTypePriceQ")} value={value.perQ ?? ""}
        onChange={(e) => onChange({ ...value, perQ: num(e.target.value) })} />}
      <small className="src-tag">{value.source === "market" ? t("srcMarket", { m: value.name, d: value.date ?? "" }) : t("srcManual")}</small>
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
function MillCalc({ crop, kg, markets }: { crop: string; kg: number | null; markets: LivePrice[] }) {
  const { t, lang } = useT();
  const [tpl, setTpl] = useStored<string>("biz:mill:tpl", "rice");
  const fresh = (k: string): Output[] => TEMPLATES[k].outputs.map((o) => ({ name: lang === "te" ? o.te : o.en, pct: null, perQ: null, main: o.main }));
  const [outs, setOuts] = useStored<Output[]>("biz:mill:outs", fresh("rice"));
  const [buy, setBuy] = useStored<{ perQ: number | null; source: PriceSource; name: string; date?: string }>("biz:mill:buy", { perQ: null, source: "manual", name: "" });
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
  const ready = !r.errors.length && r.profit != null;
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
      <p className="muted tiny">{t("millNoDefaults")}{TEMPLATES[tpl].raw && TEMPLATES[tpl].raw !== crop ? ` ${t("millTplRaw", { crop: TEMPLATES[tpl].raw })}` : ""}</p>
      <div className="lbl">{t("millOutputs")}</div><p className="muted tiny">{t("millOutputsSub")}</p>
      {outs.map((o, i) => (
        <div className="out-row" key={i}>
          <input className="inp" aria-label={t("millProduct")} value={o.name} onChange={(e) => setO(i, { name: e.target.value })} />
          <input className="inp num" aria-label={`${o.name} %`} type="number" inputMode="decimal" placeholder="%" value={o.pct ?? ""} onChange={(e) => setO(i, { pct: num(e.target.value) })} />
          <label className="small"><input type="radio" name="main" checked={!!o.main} onChange={() => setOuts(outs.map((x, j) => ({ ...x, main: j === i })))} /> {t("millMain")}</label>
          <button type="button" className="btn btn-plain x" aria-label={t("remove")} onClick={() => setOuts(outs.filter((_, j) => j !== i))}>✕</button>
        </div>))}
      <button type="button" className="chip" onClick={() => setOuts([...outs, { name: "", pct: null, perQ: null }])}>+ {t("millAddOutput")}</button>
      <div className="grid2">{mm("actual", "millMoist")}{mm("standard", "millMoistStd")}{mm("quality", "millQuality")}{mm("loss", "millLoss")}</div>
      <div className="lbl">{t("bizCosts")}</div>
      <div className="grid2">{mm("bags", "ctxBags")}{mm("trips", "ctxTrips")}{mm("days", "ctxDays")}</div>
      <ExpenseEditor list={exp} onChange={setExp} total={r.otherCost} />
    </details>
  );
  return (<>
    {!setupOpen ? null : setupBlock}
    <section className="patti" aria-live="polite">
      <div className="hd"><div className="kn">{t("millResult")}</div></div>
      {!setupDone && <Notice kind="info">{t("millNeedSetup")}</Notice>}
      {r.errors.filter((e) => (e !== "missingPct" || setupDone) && e !== "rawKg").map((e) => <Notice key={e} kind="err">{t(`mErr_${e}` as Key)}</Notice>)}
      {setupDone && r.warnings.map((w) => <Notice key={w} kind="warn">{t(`mWarn_${w}` as Key)}</Notice>)}
      {ready && <div className="mill-big">
        <div><small>{t("millProfit")}</small><b className={r.profit! >= 0 ? "pos" : "neg"}>{inr(r.profit)}</b>{r.margin != null && <small>{(r.margin * 100).toFixed(1)}%</small>}</div>
        <div><small>{t("millBreakEven")}</small><b>{inr(r.breakEvenRawPerQ)}</b><small>{t("perQuintal")}</small></div>
        <div><small>{t("millInvest")}</small><b>{inr(r.totalCost)}</b></div>
      </div>}
      {!r.errors.length && <details className="more-sec"><summary>{t("millBreakdown")}</summary><div className="rows">
        <Row k={t("millDry")} v={`${r2(r.dryKg).toLocaleString("en-IN")} kg`} />
        {r.outputs.map((o) => <Row key={o.name} k={`${o.name}${o.main ? " ★" : ""}`} v={`${r2(o.kg).toLocaleString("en-IN")} kg · ${o.revenue == null ? "–" : inr(o.revenue)}`} />)}
        <Row k={t("millRevenue")} v={r.revenue == null ? "–" : inr(r.revenue)} strong />
        <Row k={t("millRawCost")} v={r.rawCost == null ? "–" : inr(r.rawCost)} />
        <Row k={t("millOtherCost")} v={`${inr(r.otherCost.total)}${r.otherCost.unknown.length ? " + ?" : ""}`} />
        {r.costPerMainQ != null && <Row k={t("millCostMain")} v={`${inr(r.costPerMainQ)} ${t("perQuintal")}`} />}
      </div></details>}
      {r.breakEvenRawPerQ != null && <Listen text={t("millSay", { be: inr(r.breakEvenRawPerQ), p: r.profit == null ? "–" : inr(r.profit) })} />}
      <p className="muted tiny">{t("millEstimate")}</p>
    </section>
    <Card title={t("millToday")}>
      <PriceIn label={t("millBuyPrice")} markets={markets} value={buy} onChange={setBuy} />
      <div className="lbl">{t("millSellPrices")}</div>
      {outs.map((o, i) => (
        <label className="out-price" key={i}><span>{o.name || t("millProduct")}{o.main ? " ★" : ""}</span>
          <input className="inp num" type="number" inputMode="decimal" aria-label={`${o.name} ${t("perQuintal")}`} placeholder={t("bizPriceQShort")} value={o.perQ ?? ""} onChange={(e) => setO(i, { perQ: num(e.target.value) })} /></label>))}
      <p className="muted tiny">{t("millPriceSrc")}</p>
    </Card>
    {setupOpen ? null : setupBlock}
    {grid && <details className="more-sec"><summary>{t("millSens")}</summary><p className="muted tiny">{t("millSensSub")}</p>
      <table className="tbl sens"><thead><tr><th>{t("millSensBuy")}</th>{grid[0].map((c) => <th key={c.sell}>{c.sell > 0 ? "+" : ""}{c.sell * 100}%</th>)}</tr></thead>
        <tbody>{grid.map((row) => <tr key={row[0].buy}><th>{row[0].buy > 0 ? "+" : ""}{row[0].buy * 100}%</th>{row.map((c) => <td key={c.sell} className={c.profit! >= 0 ? "pos" : "neg"}>{inr(c.profit)}</td>)}</tr>)}</tbody></table>
    </details>}
    <SaveCalc kind="mill" title={`${crop} · ${t(`tpl_${tpl}` as Key)} · ${kg ? `${(kg / 100).toLocaleString("en-IN")} q` : ""}`} summary={{ profit: r.profit, breakEven: r.breakEvenRawPerQ, invest: r.totalCost }} />
  </>);
}

/** Markets chosen for comparison, each with the user's own transport and other costs for the whole lot. */
function useLegs(markets: LivePrice[], key: string) {
  const [extra, setExtra] = useStored<Record<string, { transport: string; other: string; on: boolean }>>(`biz:${key}:legs`, {});
  const legs: Leg[] = markets.filter((m) => extra[m.market]?.on).map((m) => ({ name: m.market, perQ: m.modal, source: "market", date: m.date,
    transport: num(extra[m.market]?.transport ?? ""), other: num(extra[m.market]?.other ?? "") }));
  return { legs, extra, setExtra };
}
function LegPicker({ markets, extra, setExtra, cheapFirst }: { markets: LivePrice[]; extra: Record<string, { transport: string; other: string; on: boolean }>; setExtra: (x: Record<string, { transport: string; other: string; on: boolean }>) => void; cheapFirst?: boolean }) {
  const { t } = useT();
  const [q, setQ] = useState("");
  if (!markets.length) return <p className="small">{t("bizNoPrices")}</p>;
  const set = (m: string, p: Partial<{ transport: string; other: string; on: boolean }>) => setExtra({ ...extra, [m]: Object.assign({ transport: "", other: "", on: false }, extra[m], p) });
  const picked = markets.filter((m) => extra[m.market]?.on);
  // suggestions: three most relevant not yet picked (fresh first; cheapest for buying, dearest for selling), or search all
  const rest = markets.filter((m) => !extra[m.market]?.on).sort((a, b) => Number(dayAge(b.date) <= 7) - Number(dayAge(a.date) <= 7) || (cheapFirst ? a.modal - b.modal : b.modal - a.modal));
  const sugg = q.trim() ? rest.filter((m) => `${m.market} ${m.district}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 12) : rest.slice(0, 3);
  return (<div className="legs">
    {picked.map((m) => {
      const e = extra[m.market]!;
      return (<div className="leg on" key={m.market}>
        <label><input type="checkbox" checked onChange={() => set(m.market, { on: false })} /> <b>{m.market}</b> <span className="leg-p">{inr(m.modal)} · {dShort(m.date)}{showV(m.variety) ? ` · ${m.variety}` : ""}</span></label>
        <div className="grid2">
          <Field label={t("legTransport")}><Input type="number" inputMode="decimal" min={0} value={e.transport} placeholder="₹ ?" onChange={(x) => set(m.market, { transport: x.target.value })} /></Field>
          <Field label={t("legOther")}><Input type="number" inputMode="decimal" min={0} value={e.other} placeholder="₹ 0" onChange={(x) => set(m.market, { other: x.target.value })} /></Field>
        </div>
      </div>);
    })}
    <input className="inp" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`🔍 ${t("bizFindMandi")}`} aria-label={t("bizFindMandi")} />
    {sugg.map((m) => <div className="leg" key={m.market}><label><input type="checkbox" checked={false} onChange={() => set(m.market, { on: true })} /> <b>{m.market}</b> <span className="leg-p">{inr(m.modal)} · {dShort(m.date)}{showV(m.variety) ? ` · ${m.variety}` : ""}{dayAge(m.date) > 7 ? ` · ${t("bizOld")}` : ""}</span></label></div>)}
    <p className="muted tiny">{t("legNote")}</p>
  </div>);
}

// ───────────── trader ─────────────
function TradeCalc({ kg, markets }: { kg: number | null; markets: LivePrice[] }) {
  const { t } = useT();
  const [buy, setBuy] = useStored<{ perQ: number | null; source: PriceSource; name: string; date?: string }>("biz:trader:buy", { perQ: null, source: "manual", name: "" });
  const [buyCost, setBuyCost] = useStored("biz:trader:buyCost", "");
  const [hold, setHold] = useStored("biz:trader:hold", { days: "", perDay: "" });
  // automatic comparison across every mandi with a quote in the last week: cheapest place to buy against the dearest
  // places to sell, before costs (shown as gross differences; costs are added in the shortlist below)
  const freshM = markets.filter((m) => dayAge(m.date) <= 7);
  // like with like: a gap counts only between quotes of the same variety (different grades of paddy are not one product)
  const pairs = (() => {
    if (buy.perQ != null) {
      const v = buy.source === "market" ? markets.find((m) => m.market === buy.name)?.variety : undefined;
      return freshM.filter((m) => m.market !== buy.name && m.modal > buy.perQ! && m.modal <= buy.perQ! * 1.35 && (v == null || m.variety === v))
        .map((m) => ({ from: buy.source === "market" ? buy.name : t("srcManual"), fromP: buy.perQ!, to: m })).sort((a, b) => b.to.modal - a.to.modal).slice(0, 3);
    }
    const byV = new Map<string, LivePrice[]>();
    freshM.forEach((m) => { const k = `${m.variety}|${m.grade}`; byV.set(k, [...(byV.get(k) ?? []), m]); });
    return [...byV.values()].filter((l) => l.length > 1).flatMap((l) => {
      const lo = [...l].sort((a, b) => a.modal - b.modal)[0];
      // a gap of more than 35% between quotes of the "same" product usually means a different quality: left out
      return l.filter((m) => m !== lo && m.modal > lo.modal && m.modal <= lo.modal * 1.35).map((m) => ({ from: lo.market, fromP: lo.modal, to: m }));
    }).sort((a, b) => (b.to.modal - b.fromP) - (a.to.modal - a.fromP)).slice(0, 3);
  })();
  const { legs, extra, setExtra } = useLegs(markets, "trader");
  const res = kg ? legs.map((l) => ({ l, m: tradeMargin(kg, { name: buy.name, perQ: buy.perQ, source: buy.source, transport: null, other: num(buyCost) }, l, { days: num(hold.days), perDay: num(hold.perDay) }) }))
    .sort((a, b) => (b.m.net ?? -Infinity) - (a.m.net ?? -Infinity)) : [];
  return (<>
    <Card title={t("trAuto")} sub={t("trAutoSub", { n: freshM.length })}>
      {!pairs.length ? <p className="small">{t("trAutoNone")}</p> : <div className="rows">{pairs.map((p) => (
        <div className="row" key={p.from + p.to.market}><span>{p.from} → <b>{p.to.market}</b><small className="muted"> · {showV(p.to.variety) ? `${p.to.variety} · ` : ""}{dShort(p.to.date)}</small></span>
          <b className="pos">+{inr(p.to.modal - p.fromP)}/{t("quintalWord")}</b></div>))}</div>}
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
    <Card title={t("trSell")} sub={t("trSellSub")}><LegPicker markets={markets} extra={extra} setExtra={setExtra} /></Card>
    {res.length > 0 && <section className="patti" aria-live="polite">
      <div className="hd"><div className="kn">{t("trResult")}</div></div>
      <div className="rows">{res.map(({ l, m }, i) => (
        <div className="row" key={l.name}><span>{i === 0 && m.net != null ? "🏆 " : ""}<b>{l.name}</b>{l.transport == null ? <small className="warn-text"> · {t("legNoTransport")}</small> : null}</span>
          <b className={m.net == null ? "" : m.net >= 0 ? "pos" : "neg"}>{m.net == null ? t("trNeedBuy") : `${inr(m.net)} · ${inr(m.perQ)}/${t("quintalWord")}`}</b></div>))}</div>
      {res[0]?.m.missing.includes("holding") && <Notice kind="warn">{t("trHoldMissing")}</Notice>}
      <p className="muted tiny">{t("trNoRiskFree")}</p>
    </section>}
    <SaveCalc kind="trader" title={`${t("trResult")} · ${legs.map((l) => l.name).join(", ")}`} summary={{ bestNet: res[0]?.m.net ?? null, buyPrice: buy.perQ }} />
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
    <Card title={t("byCompare")} sub={t("byCompareSub")}><LegPicker markets={markets} extra={extra} setExtra={setExtra} cheapFirst />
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
    <SaveCalc kind="buyer" title={`${t("byResult")} · ${all.map((l) => l.name).join(", ")}`} summary={{ cheapest: res[0]?.total ?? null }} />
  </>);
}

// ───────────── FPO ─────────────
// One source of quantity: the members' contributions. Lots are kept apart by crop, variety and grade.
interface Org { id: string; name: string }
interface Rec { id?: string; member_name: string; qty_kg: number; variety?: string | null; grade?: string | null; qty_label?: string | null; paid?: boolean; member_user?: string | null }
interface MemberName { user_id: string; name: string; mobile_end: string; member_role: string }
const FPO_UNITS = ["kg", "quintal", "tonne", "bag", "sack"] as const;
function FpoCalc({ crop, markets, page }: { crop: string; markets: LivePrice[]; page: "home" | "members" | "sales" }) {
  const { t, lang } = useT();
  const { session } = useAuth();
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [org, setOrg] = useStored<string>("biz:fpo:org", "");
  const [recs, setRecs] = useState<Rec[]>([]);
  const [names, setNames] = useState<MemberName[]>([]);
  const [localRecs, setLocalRecs] = useStored<Rec[]>("biz:fpo:local", []);
  const [newOrg, setNewOrg] = useState("");
  const [invite, setInvite] = useState("");
  const [form, setForm] = useState({ name: "", n: "", u: "quintal", packKg: "", variety: "", grade: "", user: "" });
  const [price, setPrice] = useStored<{ perQ: number | null; source: PriceSource; name: string; date?: string }>("biz:fpo:price", { perQ: null, source: "manual", name: "" });
  const [lot, setLot] = useState("");
  const [exp, setExp] = useState<Expense[]>(() => loadExpenses("fpo"));
  const [msg, setMsg] = useState<string>("");
  useEffect(() => saveExpenses("fpo", exp), [exp]);
  const signedOrg = !!(session && org);
  const loadOrgs = async () => { if (!session) return; const r = await supabase.from("fpo_orgs").select("id,name").order("created_at"); setOrgs((r.data as Org[]) ?? []); };
  const loadRecs = async () => {
    if (!signedOrg) return setRecs([]);
    const r = await supabase.from("fpo_records").select("id,member_name,qty_kg,variety,grade,qty_label,paid,member_user").eq("org_id", org).eq("crop", crop).order("created_at");
    setRecs(((r.data as Rec[]) ?? []).map((x) => ({ ...x, qty_kg: Number(x.qty_kg) })));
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
  const ex = totalExpenses(exp, { kg: totalKg });
  const rows = useMemo(() => (price.perQ != null && list.length ? settlement(list.map((r) => ({ name: r.member_name, kg: r.qty_kg })), price.perQ, ex.total) : []), [list, price.perQ, ex.total]);
  const { legs, extra, setExtra } = useLegs(markets, "fpo");
  const ranked = totalKg ? netRank(totalKg, legs) : [];
  const lotName = (k: string) => k.replace(/^ · | · $/g, "") || t("fpoLotAll");
  const add = async () => {
    const q: QtyEntry = { n: Number(form.n), u: form.u, ...(form.u === "bag" || form.u === "sack" ? { kg: Number(form.packKg) } : {}) };
    const b = baseOf(q);
    if (!form.name.trim() || !(Number(form.n) > 0) || b.kind !== "weight") return setMsg(t("fpoAddBad"));
    const kg = b.grams / 1000, label = `${form.n} ${form.u}${q.kg ? ` × ${q.kg} kg` : ""}`;
    const rec: Rec = { member_name: form.name.trim(), qty_kg: kg, variety: form.variety.trim() || null, grade: form.grade.trim() || null, qty_label: label };
    if (signedOrg) {
      const { error } = await supabase.from("fpo_records").insert({ org_id: org, crop, ...rec, member_user: form.user || null });
      if (error) return setMsg(t("saveFailed"));
      loadRecs();
    } else setLocalRecs([...localRecs, { ...rec, crop } as Rec]);
    setForm({ ...form, name: "", n: "", user: "" }); setMsg("");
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
    <Card title={t("fpoContrib")} sub={t("fpoTotal", { kg: allKg.toLocaleString("en-IN"), q: (allKg / 100).toLocaleString("en-IN") })}>
      <div className="rows">{all.map((r, i) => <div className="row" key={r.id ?? i}><span>{r.member_name}<small className="muted"> · {lotName(lotKey(r))}</small></span>
        <span>{r.qty_label ?? `${r.qty_kg.toLocaleString("en-IN")} kg`}</span>
        <button type="button" className="btn btn-plain x" aria-label={t("remove")} onClick={() => remove(r)}>✕</button></div>)}</div>
      <div className="grid2">
        <Field label={t("fpoMember")}><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        {names.length > 0 && <Field label={t("fpoLinkAccount")}><select className="inp" value={form.user} onChange={(e) => setForm({ ...form, user: e.target.value })}>
          <option value="">{t("fpoNoAccount")}</option>{names.map((m) => <option key={m.user_id} value={m.user_id}>{m.name} …{m.mobile_end}</option>)}</select></Field>}
        <Field label={t("stockQty")}><Input type="number" inputMode="decimal" min={0} value={form.n} onChange={(e) => setForm({ ...form, n: e.target.value })} /></Field>
        <Field label={t("qtyUnit")}><select className="inp" value={form.u} onChange={(e) => setForm({ ...form, u: e.target.value })}>{FPO_UNITS.map((u) => <option key={u} value={u}>{t(`unit_${u}` as never)}</option>)}</select></Field>
        {(form.u === "bag" || form.u === "sack") && <Field label={t("unitOtherKg")}><Input type="number" inputMode="decimal" min={0} value={form.packKg} onChange={(e) => setForm({ ...form, packKg: e.target.value })} /></Field>}
        <Field label={t("fpoVariety")}><Input value={form.variety} onChange={(e) => setForm({ ...form, variety: e.target.value })} /></Field>
        <Field label={t("fpoGrade")}><Input value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })} /></Field>
      </div>
      <Button onClick={add}>{t("fpoAdd")}</Button>{msg && <Notice kind="info">{msg}</Notice>}
    </Card>
  </>);
  if (page === "sales") return (<>
    {summary}
    <Card title={t("fpoSettle")} className="print-area">
      {lotPicker}
      <PriceIn label={t("fpoPrice")} markets={markets} value={price} onChange={setPrice} />
      <div className="lbl">{t("fpoShared")}</div>
      <ExpenseEditor list={exp} onChange={setExp} total={ex} />
      {ex.unknown.length > 0 && <Notice kind="warn">{t("fpoUnknownCosts")}</Notice>}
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
      <LegPicker markets={markets} extra={extra} setExtra={setExtra} />
      {ranked.length > 0 && <div className="rows">{ranked.map((r, i) => <div className="row" key={r.name}><span>{i === 0 && r.net != null ? "🏆 " : ""}{r.name}{r.transportUnknown && <small className="warn-text"> · {t("legNoTransport")}</small>}</span><b>{inr(r.net)}</b></div>)}</div>}
    </Card>
  </>);
  void lang;
}
