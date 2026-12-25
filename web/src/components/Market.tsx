// Market cards on Today: price movement + "why did the price change?", best mandi after transport, price alerts.
import { useEffect, useMemo, useState } from "react";
import { useT, type Key } from "../lib/i18n";
import { inr, dayLabel } from "../lib/format";
import { supabase, configured } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { priceMove, whyChanged, bestMandis, alertHit, latestAndJump, ROAD_FACTOR, type Alert, type TripCosts, type TripGeo } from "../lib/market";
import { convertPrice, rupees, unit as mkUnit } from "../lib/units";
import type { LivePrice } from "../lib/live";
import { Button, Card, Field, Input, Notice } from "./ui";
import { Listen } from "./Pickers";
import { unitLabel, type UnitChoice } from "./UnitPicker";

const pctTxt = (p: number) => `${p > 0 ? "▲" : p < 0 ? "▼" : "•"} ${Math.abs(p).toFixed(1)}%`;
/** A change in rupees with an arrow ("▼ ₹4,500"); "no change" instead of "▲ 0.0%". */
const rsTxt = (d: number, show: (q: number) => string, same: string) => (show(Math.abs(d)) === "₹0" ? same : `${d > 0 ? "▲" : "▼"} ${show(Math.abs(d))}`);
const cls = (p: number) => (p > 0.5 ? "up" : p < -0.5 ? "down" : "flat");

export function MoveCard({ rows, all, place, seasonalPct, mspRsQ, rainAlert, uc, unitOk }: {
  rows: LivePrice[]; all: LivePrice[]; place: string; seasonalPct: number | null; mspRsQ: number | null; rainAlert: boolean; uc: UnitChoice; unitOk: boolean;
}) {
  const { t, lang } = useT();
  const [open, setOpen] = useState(false);
  const m = useMemo(() => priceMove(rows), [rows]);
  const why = useMemo(() => (open ? whyChanged(rows, all, { seasonalPct, mspRsQ, rainAlert }) : []), [open, rows, all, seasonalPct, mspRsQ, rainAlert]);
  if (!m) return null;
  const target = unitOk ? mkUnit(uc.u, uc.kg) : null;
  const show = (q: number) => (target ? inr(Math.round(rupees(convertPrice(q, mkUnit("quintal"), target)!))) : inr(Math.round(q)));   // whole rupees ("rose ₹2.50" looked odd)
  const unitTxt = target ? unitLabel(uc, lang) : t("quintalWord");
  // rupees, not percent: "▼ ₹4,500" (the old price beside it); the lead sentence says the main move in words
  const rowOf = (label: Key, p: Exclude<typeof m.prev, null>) => (
    <div className={`mv-row ${cls(p.pct)}`} key={label}>
      <span>{t(label)} <span className="muted tiny">({dayLabel(p.date, lang, false)}: {show(p.value)})</span></span>
      <b>{rsTxt(m.now - p.value, show, t("mvSame"))}</b>
    </div>
  );
  const main = m.month ?? m.week ?? m.prev;
  const mainKey: Key = main === m.month ? "mvLeadMonth" : main === m.week ? "mvLeadWeek" : "mvLeadPrev";
  const lead = main ? (Math.abs(m.now - main.value) < 0.5 ? t("mvLeadSame", { when: t(mainKey) }) : t(m.now > main.value ? "mvLeadUp" : "mvLeadDown", { d: show(Math.abs(m.now - main.value)), when: t(mainKey) })) : "";
  const say = lead;
  void pctTxt;
  return (
    <Card title={t("mvTitle")} sub={t("mvSub", { place, date: dayLabel(m.date, lang, false), price: show(m.now), unit: unitTxt })}>
      {lead && <p className={`mv-lead ${main && m.now > main.value ? "pos" : main && m.now < main.value ? "neg" : ""}`}><b>{lead}</b></p>}
      <div className="mv">
        {m.prev && rowOf("mvPrev", m.prev)}
        {m.week ? rowOf("mvWeek", m.week) : <p className="muted small">{t("mvNoWeek")}</p>}
        {m.month && rowOf("mvMonth", m.month)}
      </div>
      <button type="button" className="link why-btn" aria-expanded={open} onClick={() => setOpen((x) => !x)}>❓ {t("whyTitle")} {open ? "▲" : "▼"}</button>
      {open && (
        <ul className="why">
          {why.map((w, i) => <li key={i} className={w.dir}>{t(w.key as Key, w.v as Record<string, string>)}</li>)}
          <li className="muted tiny">{t("whyNote")}</li>
        </ul>
      )}
      {say && <Listen text={say} />}
    </Card>
  );
}

export function BestMandiCard({ rows, home, distName, qtyQ, qtyLabel, uc, unitOk, geo, mandiName, qtyEntered = qtyQ != null, placeOf }: {
  rows: LivePrice[]; home: string; distName: (d: string) => string;
  geo?: TripGeo;                       // the farmer's start and each mandi's own map point (km between mandis, not district centres)
  mandiName?: (market: string) => string;   // the mandi's name in the farmer's language
  qtyEntered?: boolean;                // the farmer has typed an amount (false: ask for it, not for a bag weight)
  placeOf?: (marketId: string | null, oldDistrict: string) => string;   // the mandi's own (current) district name
  qtyQ: number | null;                 // the farmer's quantity in quintals (null: weight not known yet, e.g. bag size not chosen)
  qtyLabel: string;                    // the same quantity as the farmer entered it ("25 bags of 80 kg")
  uc: UnitChoice; unitOk: boolean;
}) {
  const { t, lang } = useT();
  const [rate, setRate] = useState(() => { try { return localStorage.getItem("tripRsPerKm") ?? ""; } catch { return ""; } });
  useEffect(() => { try { localStorage.setItem("tripRsPerKm", rate); } catch { /* ignore */ } }, [rate]);
  const r = Number(rate);
  const [costs, setCosts] = useState<TripCosts>(() => { try { return JSON.parse(localStorage.getItem("tripCosts") || "{}"); } catch { return {}; } });
  useEffect(() => { try { localStorage.setItem("tripCosts", JSON.stringify(costs)); } catch { /* ignore */ } }, [costs]);
  const setC = (k: keyof TripCosts, v: string) => setCosts((c) => ({ ...c, [k]: v === "" ? undefined : Number(v) }));
  const list = useMemo(() => (rate !== "" && r >= 0 ? bestMandis(rows, home, r, qtyQ ?? 0, 7, costs, geo) : []), [rows, home, r, qtyQ, rate, costs, geo]);
  const mName = mandiName ?? ((x: string) => x);
  const target = unitOk ? mkUnit(uc.u, uc.kg) : null;
  const show = (q: number) => (target ? inr(Math.round(rupees(convertPrice(q, mkUnit("quintal"), target)!))) : inr(Math.round(q)));   // whole rupees
  const tiny = (q: number) => Math.round(target ? rupees(convertPrice(q, mkUnit("quintal"), target)!) : q) < 1;   // under ₹1: not worth a "− ₹0"
  const unitTxt = target ? unitLabel(uc, lang) : t("quintalWord");
  if (!rows.length) return null;
  const best = list.find((o) => !o.odd);   // an odd price (another quality?) is never "best"
  const oddList = list.filter((o) => o.odd);
  return (
    <Card title={t("bmTitle")} sub={qtyQ != null ? t("bmSub", { qty: qtyLabel }) : undefined}>
      <Field label={t("bmRate")} hint={t("bmRateHint", { f: ROAD_FACTOR })}>
        <Input type="number" inputMode="decimal" value={rate} placeholder="30" onChange={(e) => setRate(e.target.value)} />
      </Field>
      <details className="bm-more">
        <summary className="small">{t("bmMore")}</summary>
        <Field label={t("bmVehicle")}><Input type="number" inputMode="decimal" value={costs.vehicleQ ?? ""} onChange={(e) => setC("vehicleQ", e.target.value)} /></Field>
        <label className="small"><input type="checkbox" checked={!!costs.returnTrip} onChange={(e) => setCosts((c) => ({ ...c, returnTrip: e.target.checked }))} /> {t("bmReturn")}</label>
        <Field label={t("bmCommission")}><Input type="number" inputMode="decimal" value={costs.commissionPct ?? ""} onChange={(e) => setC("commissionPct", e.target.value)} /></Field>
        <Field label={t("bmFee")}><Input type="number" inputMode="decimal" value={costs.feePct ?? ""} onChange={(e) => setC("feePct", e.target.value)} /></Field>
        <Field label={t("bmHandling")}><Input type="number" inputMode="decimal" value={costs.handlingPerQ ?? ""} onChange={(e) => setC("handlingPerQ", e.target.value)} /></Field>
      </details>
      {qtyQ == null ? <p className="muted small">{t(qtyEntered ? "qtyNoTotal" : "qtyEnterFirst")}</p> : rate === "" ? <p className="muted small">{t("bmNeedRate")}</p> : (
        <>
          {best && best.gainTotal > 0 && <Notice kind="ok">{t("bmBest", { market: mName(best.market), gain: inr(Math.round(best.gainTotal)) })}</Notice>}
          <ol className="bm">
            {list.slice(0, 8).map((o) => (
              <li key={o.market} className={`${o.home ? "home" : ""} ${o.odd ? "odd" : ""}`}>
                <div><b>{mName(o.market)}</b><div className="muted tiny">{placeOf ? placeOf(o.marketId, o.oldDistrict) : distName(o.oldDistrict)} · {o.distKind === "mandi_points" ? t("kmAbout", { km: Math.round(o.km) })
                  : o.distKind === "same_district" ? t("bmSameDistrict") : t("kmCentres", { km: Math.round(o.km) })}{o.trips > 1 && ` · ${t("bmTrips", { n: o.trips })}`} · {dayLabel(o.date, lang, false)}</div></div>
                <div className="right"><b>{show(o.netQ)}</b><div className="muted tiny">{t("bmPrice", { p: show(o.priceQ) })}{o.travelQ > 0 && !tiny(o.travelQ) && ` − ${show(o.travelQ)}`}{o.costsQ > 0.5 && !tiny(o.costsQ) && ` − ${t("bmCostsLine", { c: show(o.costsQ) })}`} / {unitTxt}</div></div>
              </li>))}
          </ol>
          {oddList.length > 0 && <p className="small warn-text">⚠️ {t("bmOdd", { list: oddList.map((o) => `${mName(o.market)} ${show(o.priceQ)}`).join(", ") })}</p>}
          <p className="muted tiny">{t("bmNote")}</p>
        </>
      )}
    </Card>
  );
}

const LOCAL = "priceAlerts";
const readLocal = (): Alert[] => { try { return JSON.parse(localStorage.getItem(LOCAL) || "[]"); } catch { return []; } };
async function loadAlerts(signedIn: boolean): Promise<Alert[]> {
  if (signedIn && configured) { const { data } = await supabase.from("price_alerts").select("*").eq("active", true); return (data as Alert[]) ?? []; }
  return readLocal();
}
/** Latest median price per quintal for a crop (optionally a variety and district) from the last 4 days. */
async function latestFor(a: Alert): Promise<{ now: number; pct: number | null } | null> {
  // every quote of the last 16 days in one request (the old .limit(3000) was cut to 1,000 unordered rows by the API)
  const { cropQuotes } = await import("../lib/live");
  const data = await cropQuotes(a.crop, 16);
  if (!data?.length) return null;
  const { catalogFor, varietyKey } = await import("../lib/varieties");
  const defs = catalogFor(a.crop);
  // the alert's own mandi when it names one (otherwise any mandi in Andhra), and its variety when it has one
  const same = (x: string) => x.replace(/\s+APMC$/i, "").trim().toLowerCase();   // "Adoni APMC" = "Adoni" (alerts saved before 24 Dec used the short name)
  // a district alert (no mandi named) watches the mandis of that current district (LGD code)
  let inDistrict: ((r: { market: string; district: string | null }) => boolean) | null = null;
  if (a.district && !a.market) {
    const { loadMaster } = await import("../lib/geo");
    const m = await loadMaster().catch(() => null);
    if (m) {
      const dist = new Map(m.markets.map((x) => [x.id, x.district]));
      inDistrict = (r) => { const id = m.aliases[r.market] ?? m.aliases[`${r.market}|${r.district}`]; return !!id && dist.get(id) === a.district; };
    }
  }
  const rows = data.filter((r) => (!a.variety || varietyKey(a.crop, r.variety ?? "", defs) === a.variety) && (!a.market || same(String(r.market)) === same(a.market))
    && (!inDistrict || inDistrict(r)));
  return latestAndJump(rows.map((r) => ({ day: r.arrival_date, p: Number(r.modal_price) })));
}

/** Banner on Today: alerts whose price has been reached (checked each time the app opens). */
export function AlertHits({ cropName }: { cropName: (c: string) => string }) {
  const { t, lang } = useT();
  const { session } = useAuth();
  const [hits, setHits] = useState<{ a: Alert; p: number; pct: number | null }[]>([]);
  useEffect(() => {
    let on = true;
    (async () => {
      if (!configured) return;
      const list = await loadAlerts(!!session);
      const out: { a: Alert; p: number; pct: number | null }[] = [];
      for (const a of list.slice(0, 10)) { const r = await latestFor(a); if (r && alertHit(a, r.now, r.pct)) out.push({ a, p: r.now, pct: r.pct }); }
      if (!on) return;
      setHits(out);
      if (out.length && "Notification" in window && Notification.permission === "granted")
        try { new Notification(t("alHitTitle"), { body: out.map((h) => cropName(h.a.crop)).join(", ") }); } catch { /* not allowed here */ }
    })();
    return () => { on = false; };
  }, [session]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!hits.length) return null;
  return (
    <Notice kind="ok">
      🔔 {hits.map((h, i) => {
        const u = mkUnit(h.a.unit, h.a.unit_kg);
        const uTxt = u ? unitLabel({ u: h.a.unit, kg: h.a.unit_kg ?? undefined }, lang) : t("quintalWord");
        const show = (q: number) => `${inr(rupees(u ? convertPrice(q, mkUnit("quintal"), u)! : q))} / ${uTxt}`;
        if (h.a.direction === "jump")
          return <span key={i} className="al-hit">{t(h.pct! > 0 ? "alHitUp" : "alHitDown", { crop: cropName(h.a.crop), pct: Math.abs(h.pct!).toFixed(1), price: show(h.p) })} </span>;
        return <span key={i} className="al-hit">{t(h.a.direction === "above" ? "alHitAbove" : "alHitBelow", { crop: cropName(h.a.crop), price: show(h.p), target: show(h.a.target_rs_q) })} </span>;
      })}
    </Notice>
  );
}

export function AlertCard({ crop, cropName, variety, varietyName, uc, unitOk, nowQ, market = null, marketName = "", district = null, districtName = "" }: {
  crop: string; cropName: string; variety: string | null; varietyName: string; uc: UnitChoice; unitOk: boolean; nowQ: number | null;
  district?: string | null;            // the user's current district (LGD): watched by default when no mandi is named
  districtName?: string;
  market?: string | null;              // the farmer's own mandi (feed name): the alert watches that mandi, not the whole state
  marketName?: string;                 // the same mandi in the farmer's language
}) {
  const { t, lang } = useT();
  const { session } = useAuth();
  const [list, setList] = useState<Alert[]>([]);
  const [dir, setDir] = useState<"above" | "below" | "jump">("above");
  const [val, setVal] = useState("");
  const [msg, setMsg] = useState<Key | null>(null);
  const u = unitOk ? mkUnit(uc.u, uc.kg) : mkUnit("quintal");
  const unitTxt = unitOk && u ? unitLabel(uc, lang) : t("quintalWord");
  const reload = () => loadAlerts(!!session).then((l) => setList(l.filter((a) => a.crop === crop)));
  const [dNames, setDNames] = useState<Record<string, string>>({});   // district names for alerts of other districts
  useEffect(() => { import("../lib/geo").then(({ loadMaster }) => loadMaster()).then((m) => setDNames(Object.fromEntries(m.districts.map((d) => [d.lgd, lang === "te" ? d.te || d.name : d.name])))).catch(() => undefined); }, [lang]);
  useEffect(() => { reload(); }, [crop, session]); // eslint-disable-line react-hooks/exhaustive-deps
  async function add() {
    setMsg(null);
    const v = Number(val);
    if (dir === "jump" ? !(v >= 3 && v <= 100) : !(v > 0) || !u) return setMsg(dir === "jump" ? "alJumpBad" : "alBad");
    const a: Alert = dir === "jump"
      ? { crop, variety, district: market ? null : district, market, direction: "jump", target_rs_q: v, unit: "percent", unit_kg: null }
      : { crop, variety, district: market ? null : district, market, direction: dir, target_rs_q: convertPrice(v, u!, mkUnit("quintal"))!, unit: u!.id, unit_kg: u!.netKg ?? null };
    if (session && configured) { const { error } = await supabase.from("price_alerts").insert(a); if (error) return setMsg("alSaveErr"); }
    else { try { localStorage.setItem(LOCAL, JSON.stringify([...readLocal(), { ...a, id: Date.now() }])); } catch { return setMsg("alSaveErr"); } }
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => undefined);
    setVal(""); setMsg("alSaved"); reload();
  }
  async function remove(a: Alert) {
    if (session && configured) await supabase.from("price_alerts").delete().eq("id", a.id!);
    else localStorage.setItem(LOCAL, JSON.stringify(readLocal().filter((x) => x.id !== a.id)));
    reload();
  }
  const show = (a: Alert) => { if (a.direction === "jump") return t("alJumpShow", { pct: a.target_rs_q }); const au = mkUnit(a.unit, a.unit_kg); return `${inr(rupees(au ? convertPrice(a.target_rs_q, mkUnit("quintal"), au)! : a.target_rs_q))} / ${au ? unitLabel({ u: a.unit, kg: a.unit_kg ?? undefined }, lang) : t("quintalWord")}`; };
  return (
    <Card title={t("alTitle")} sub={t("alSub", { crop: variety ? `${cropName} · ${varietyName}` : cropName })}>
      <p className="small al-where">📍 {market ? t("alAtMandi", { m: marketName || market }) : district ? t("alInDistrict", { d: districtName || district }) : t("alAnyMandi")}</p>
      <div className="row-btns">
        {(["above", "below", "jump"] as const).map((d) => <button key={d} type="button" className={`chip ${dir === d ? "on" : ""}`} onClick={() => setDir(d)}>{t(d === "above" ? "alAbove" : d === "below" ? "alBelow" : "alJump")}</button>)}
      </div>
      {dir === "jump" ? (
        <Field label={t("alJumpPct")} hint={t("alJumpHint")}>
          <Input type="number" inputMode="decimal" value={val} placeholder="10" onChange={(e) => setVal(e.target.value)} />
        </Field>
      ) : (
        <Field label={t("alPrice", { unit: unitTxt })} hint={nowQ && u ? t("alNow", { p: inr(rupees(convertPrice(nowQ, mkUnit("quintal"), u)!)) }) : undefined}>
          <Input type="number" inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} />
        </Field>
      )}
      <Button onClick={add}>🔔 {t("alAdd")}</Button>
      {msg && <p className={msg === "alSaved" ? "small" : "small err"}>{t(msg)}</p>}
      {list.length > 0 && <ul className="al-list">{list.map((a) => (
        <li key={a.id}><span><b>{cropName}</b> · {a.variety ? (a.variety === variety ? varietyName : a.variety) : t("alAllVarieties")} · {a.market ? (a.market === market && marketName ? marketName : a.market.replace(/\s+APMC$/i, "")) : a.district ? t("alInDistrictShort", { d: a.district === district && districtName ? districtName : dNames[a.district] ?? a.district }) : t("alAnyMandiShort")}<br />
          {a.direction === "jump" ? "" : `${t(a.direction === "above" ? "alAbove" : "alBelow")} `}{show(a)}</span><button type="button" className="link" onClick={() => remove(a)}>{t("calcRemove")}</button></li>))}</ul>}
      <p className="small al-how">{t(session ? "alHowSigned" : "alHowGuest")}</p>
      {session && <PushToggle userId={session.user.id} />}
    </Card>
  );
}

/** Background alerts (Web Push): price alerts without a variety are checked every 2 hours on the server and sent to
 *  this phone even when the app is closed. Shown only to signed-in farmers on browsers that support it. */
/** Kinds of background messages and their language; the phone keeps in-app alerts either way. */
function PushPrefs() {
  const { t, lang } = useT();
  const [p, setP] = useState<{ categories: string[]; lang: string } | null>(null);
  useEffect(() => { import("../lib/push").then((m) => m.pushPrefs()).then(setP).catch(() => setP(null)); }, []);
  if (!p) return null;
  const set = async (np: { categories: string[]; lang: string }) => { setP(np); await (await import("../lib/push")).setPushPrefs(np); };
  return (
    <div className="push-prefs">
      {(["target", "sudden"] as const).map((c) => (
        <label key={c} className="chip"><input type="checkbox" checked={p.categories.includes(c)} disabled={p.categories.length === 1 && p.categories.includes(c)}
          onChange={() => set({ ...p, categories: p.categories.includes(c) ? p.categories.filter((x) => x !== c) : [...p.categories, c] })} /> {t(`pushCat_${c}` as Key)}</label>))}
      {p.lang !== lang && <button type="button" className="btn btn-plain" onClick={() => set({ ...p, lang })}>{t("pushLangHere")}</button>}
    </div>);
}

function PushToggle({ userId }: { userId: string }) {
  const { t, lang } = useT();
  const [st, setSt] = useState<import("../lib/push").PushState | "busy">("busy");
  const [note, setNote] = useState("");
  useEffect(() => { import("../lib/push").then((m) => m.pushState()).then(setSt).catch(() => setSt("unsupported")); }, []);
  if (st === "unsupported") return <p className="muted tiny">{t("pushUnsupported")}</p>;
  const P = () => import("../lib/push");
  return (
    <div className="push-box">
      {st === "on" ? <>
        <p className="small">✅ {t("pushOn")}</p>
        <PushPrefs />
        <div className="row-btns">
          <Button variant="ghost" onClick={async () => { const r = await (await P()).testPush(); setNote(r && r.ok > 0 ? t("pushTestSent") : t("pushTestFail")); }}>{t("pushTest")}</Button>
          <Button variant="ghost" onClick={async () => setSt(await (await P()).disablePush())}>{t("pushOff")}</Button>
        </div></> :
        st === "blocked" ? <p className="small err">{t("pushBlocked")}</p> :
        <Button variant="ghost" onClick={async () => { setSt("busy"); try { setSt(await (await P()).enablePush(userId, lang)); } catch { setSt("off"); setNote(t("pushTestFail")); } }}>🔔 {t("pushEnable")}</Button>}
      {note && <p className="muted tiny">{note}</p>}
      <p className="muted tiny">{t("pushNote")}</p>
    </div>
  );
}
