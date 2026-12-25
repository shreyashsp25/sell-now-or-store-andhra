// Ask a question (type or speak, Telugu or English). Answers come only from the app's own data and arithmetic.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useT, storageLabel, type Key } from "../lib/i18n";
import { loadCrop, loadIndex, mspOn, normKey, type Index } from "../lib/data";
import { decide, farmerForecast, breakEven } from "../lib/forecast";
import { loadMaster, OLD_DISTRICT_EN, type Master } from "../lib/geo";
import { storageFor } from "../lib/storage";
import { livePrices } from "../lib/live";
import { catalogFor, loadVarietyCatalog, varietyKey } from "../lib/varieties";
import { median } from "../lib/forecast";
import { inr, dayLabel, num, todayIso } from "../lib/format";
import { convertQty, convertRate, parseFollowUp, type Intent } from "../lib/ask";
import { useSelection } from "../lib/selection";
import { useAuth } from "../lib/auth";
import { Card, Notice, Spinner } from "../components/ui";
import { Listen } from "../components/Pickers";
import { useNavigate } from "react-router-dom";
import { useRole, type Role } from "../lib/roles";
import { valueAt } from "../lib/commerce";

const trim = (v: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(v);
type Answer = { text: string; link?: { to: string; label: Key; role?: Role; crop?: string } } | null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const SR: any = typeof window !== "undefined" ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;

export default function Ask() {
  const { t, lang } = useT();
  const [sel, setSel] = useSelection();
  const { role, choose } = useRole();
  const nav = useNavigate();
  const [understood, setUnderstood] = useState("");
  const last = useRef<{ crop: string | null; district: string | null }>({ crop: sel.crop ?? null, district: sel.district ?? null });
  const [clarify, setClarify] = useState<string | null>(null);
  const lastIntent = useRef<ReturnType<typeof parseFollowUp> | null>(null);
  const [idx, setIdx] = useState<Index | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [ans, setAns] = useState<Answer>(null);
  const [asked, setAsked] = useState("");
  const [listening, setListening] = useState(false);
  const rec = useRef<{ stop: () => void } | null>(null);
  useEffect(() => { loadIndex().then(setIdx).catch(() => undefined); loadVarietyCatalog().catch(() => undefined); }, []);
  const { profile } = useAuth();
  const cropName = (c: string) => (lang === "te" ? idx?.crops.find((x) => x.name === c)?.te ?? c : c);
  const distName = (d: string) => (lang === "te" ? idx?.district_te[d] ?? d : OLD_DISTRICT_EN[d] ?? d);   // "Chittor" is shown as Chittoor
  // the user's own district by its current name (Home's place), e.g. Annamayya, not the older "Chittor"
  const ownPlace = () => { const p = sel.place && master ? master.districts.find((x) => x.lgd === sel.place) : null; return p ? (lang === "te" ? p.te || p.name : p.name) : null; };
  const [master, setMaster] = useState<Master | null>(null);
  useEffect(() => { loadMaster().then(setMaster).catch(() => undefined); }, []);
  // a mandi named by its feed key ("adoni"): its name in the user's language
  const mandiOf = (key: string) => { const m = master?.markets.find((x) => normKey(x.name.split(",")[0]) === key || normKey(x.name) === key);
    return m ? (lang === "te" && m.te ? m.te : m.name.split(",")[0]) : key.charAt(0).toUpperCase() + key.slice(1); };
  const uName = (u: string, kg?: number | null) => (u === "bag" ? t("askBagOf", { kg: kg ?? "" }) : t(`unit_${u}` as Key));

  /** Latest Andhra mandi price for a crop (median of the newest day), with its date and number of mandis. */
  async function latest(crop: string, district: string | null) {
    const meta = idx!.crops.find((c) => c.name === crop)!;
    const doc = await loadCrop(meta.slug).catch(() => null);
    const live = await livePrices(crop, idx!, doc, 10);
    const rows = district ? live.filter((r) => r.oldDistrict === district) : live;
    if (!rows.length) return null;
    const day = rows.reduce((a, r) => (r.date > a ? r.date : a), rows[0].date);
    const d = rows.filter((r) => r.date === day);
    return { day, d, p: median(d.map((r) => r.modal)) };
  }
  function summary(i: Intent): string {
    const c = "crop" in i && i.crop ? cropName(i.crop) : "";
    switch (i.kind) {
      case "price": return t("undPrice", { crop: c, place: i.market ? mandiOf(i.market) : i.district ? distName(i.district) : t("rcAll") });
      case "cannot": return t(i.what === "yield" ? "undYield" : "undFacility");
      case "bags": return t(i.money ? "undBagsMoney" : "undBags", { n: num(i.count), kg: num(i.bagKg), crop: c || (sel.crop ? cropName(sel.crop) : "") });
      case "convert": return t("undConvert", { v: trim(i.value), from: uName(i.from, i.bagKg), to: uName(i.to, i.bagKg) });
      case "msp": return t("undMsp", { crop: c });
      case "sell": return t("undSell", { crop: c || "–" });
      case "best": return t("undBest", { crop: c || "–" });
      case "buy": return t("undBuy", { crop: c || "–" });
      case "breakeven": return t("undBreakeven");
      case "weather": return t("undWeather", { place: i.district ? distName(i.district) : ownPlace() ?? (sel.district ? distName(sel.district) : "–") });
      case "value": return t("undValue", { v: trim(i.qty), u: uName(i.unit), crop: c });
      case "outlook": return t("undOutlook", { crop: c || (sel.crop ? cropName(sel.crop) : "–") });
      case "storage": return t("undStorage", { crop: c || "–" });
      case "unknown": return "";
    }
  }
  async function answer(i: Intent): Promise<Answer> {
    if (!idx) return null;
    switch (i.kind) {
      case "unknown": return { text: t(i.why === "noCrop" ? "askNoCrop" : "askUnknown") };
      case "convert": {
        if (i.price) {
          const r = convertRate(i.value, i.from, i.to, i.bagKg);
          if (r == null) return { text: t("askNeedBagKg") };
          return { text: t("askRate", { v: inr(i.value), from: uName(i.from, i.bagKg), r: inr(Math.round(r * 100) / 100), to: uName(i.to, i.bagKg) }) };
        }
        const r = convertQty(i.value, i.from, i.to, i.bagKg);
        if (r == null) return { text: t("askNeedBagKg") };
        return { text: t("askQty", { v: trim(i.value), from: uName(i.from, i.bagKg), r: trim(r), to: uName(i.to, i.bagKg) }) };
      }
      case "bags": {
        const kg = i.count * i.bagKg;
        const base = t("askBags", { n: num(i.count), kg: num(i.bagKg), total: num(kg), q: trim(kg / 100), tn: trim(kg / 1000) });
        const crop = i.crop ?? (i.money ? sel.crop ?? null : null);
        if (!i.money || !crop) return { text: i.money ? `${base} ${t("askNameCrop")}` : base, link: { to: "/calc", label: "calcOpen" } };
        const l = await latest(crop, i.district);
        if (!l) return { text: `${base} ${t("askNoPrice", { crop: cropName(crop), place: "" })}`, link: { to: "/calc", label: "calcOpen" } };
        return { text: `${base} ${t("askBagsMoney", { crop: cropName(crop), p: inr(l.p), date: dayLabel(l.day, lang, false), n: l.d.length, v: inr(valueAt(l.p, kg)) })}`, link: { to: "/", label: "askOpenAdvice" } };
      }
      case "buy": {
        if (!i.crop) return { text: t("askNoCrop") };
        const l = await latest(i.crop, null);
        const head = l ? t("askBuyPrice", { crop: cropName(i.crop), p: inr(l.p), date: dayLabel(l.day, lang, false), n: l.d.length }) : t("askNoPrice", { crop: cropName(i.crop), place: "" });
        try { localStorage.setItem("biz:buyer:crop", JSON.stringify(i.crop)); localStorage.setItem("biz:mill:crop", JSON.stringify(i.crop)); } catch { /* private mode */ }
        return { text: `${head} ${t("askBuyHow")}`, link: { to: "/biz", label: "askOpenBuyer", role: role === "mill" ? "mill" : "buyer" } };
      }
      case "breakeven":
        return { text: t("askBreakeven"), link: { to: "/biz", label: "askOpenMill", role: "mill" } };
      case "weather": {
        const d = i.district ?? sel.district ?? null;
        const w = d ? idx.weather?.districts?.[d] : null;
        if (!d) return { text: t("askWeatherWhere") };
        const wPlace = !i.district && ownPlace() ? ownPlace()! : distName(d);
        if (!w || !w.week) return { text: t("askWeatherNone", { place: wPlace }) };
        const alerts = (w.alerts ?? []) as unknown[];
        return { text: t("askWeather", { place: wPlace, t: Math.round(w.week.t), tmax: Math.round(w.week.tmax ?? w.week.t), rh: Math.round(w.week.rh), rain: Math.round(w.week.rain_mm), date: dayLabel(String(idx.weather!.updated).slice(0, 10), lang, false) })
          + (alerts.length ? ` ${t("askWeatherAlert", { n: alerts.length })}` : ""), link: { to: "/", label: "askOpenAdvice" } };
      }
      case "value": {
        // the money for a quantity: the latest mandi price there (else all Andhra) times the amount
        const kg = convertQty(i.qty, i.unit, "kg", i.bagKg);
        if (kg == null) return { text: t("askNeedBagKg") };
        const where = i.district ?? sel.district ?? null;
        const l = (where ? await latest(i.crop, where) : null) ?? await latest(i.crop, null);
        if (!l) return { text: t("askNoPrice", { crop: cropName(i.crop), place: "" }) };
        const placeTxt = where && l.d.every((r) => r.oldDistrict === where) ? distName(where) : t("rcAll");
        return { text: t("askValue", { v: trim(i.qty), u: uName(i.unit), q: trim(kg / 100), crop: cropName(i.crop), p: inr(Math.round(l.p)), place: placeTxt,
          date: dayLabel(l.day, lang, false), total: inr(Math.round(valueAt(l.p, kg))) }), link: { to: "/", label: "askOpenAdvice" } };
      }
      case "outlook": {
        // the same tested short forecast Home shows; nothing tested: said plainly
        const crop = i.crop ?? sel.crop ?? null;
        if (!crop) return { text: t("askNoCrop") };
        const meta = idx.crops.find((c) => c.name === crop);
        const doc = meta ? await loadCrop(meta.slug).catch(() => null) : null;
        const d = i.district ?? sel.district ?? null;
        const here = d ? doc?.short?.district[d] : undefined;
        const ok = here ? (["1", "2", "4"] as const).filter((h) => doc!.short!.check[h]?.ok && here.h[h]) : [];
        const place = !i.district && ownPlace() ? ownPlace()! : d ? distName(d) : t("rcAll");
        if (!here || !ok.length) return { text: t("askOutlookNone", { crop: cropName(crop), place }), link: { to: "/", label: "askOpenAdvice", crop } };
        const h = ok[0], it = here.h[h], p = here.price * it.mid, pct = (it.mid - 1) * 100;
        const say = Math.abs(pct) < 1 ? t("fcStayNear", { p: inr(Math.round(p)) }) : t(pct > 0 ? "fcMayRise" : "fcMayFall", { p: inr(Math.round(p)) });
        return { text: t("askOutlook", { crop: cropName(crop), place, w: t(`shW${h}` as Key), say, now: inr(Math.round(here.price)) }), link: { to: "/", label: "askOpenAdvice", crop } };
      }
      case "storage":
        if (!i.crop) return { text: t("askNoCrop") };
        return { text: t("askStorage", { crop: cropName(i.crop) }), link: { to: "/", label: "askOpenAdvice", crop: i.crop } };
      case "cannot":
        // what this box cannot work out, then the closest help it can give
        return i.what === "yield" ? { text: t("askCantYield", { crop: i.crop ? cropName(i.crop) : t("yourCropWord") }), link: { to: "/calc", label: "calcOpen" } }
          : { text: t("askCantFacility"), link: { to: "/", label: "askOpenAdvice" } };
      case "msp": {
        const m = mspOn(idx, i.crop, todayIso());
        return { text: m ? t("askMsp", { crop: cropName(i.crop), msp: inr(m.msp), season: m.season }) : t("askNoMsp", { crop: cropName(i.crop) }) };
      }
      case "sell": {
        // the advice itself, worked out here the same way as Home (the user's crop on Home is not changed)
        if (!i.crop) return { text: t("askSell", { crop: "" }), link: { to: "/", label: "askOpenAdvice" } };
        const meta = idx.crops.find((c) => c.name === i.crop)!;
        if (meta.perishable) return { text: t("askSellPerish", { crop: cropName(i.crop) }), link: { to: "/", label: "askOpenAdvice", crop: i.crop } };
        const doc = await loadCrop(meta.slug).catch(() => null);
        const dist = sel.district && meta.districts.includes(sel.district) ? sel.district : null;
        const l = await latest(i.crop, dist);
        if (!doc || !l || doc.tier === "prices" || !dist) return { text: t("askSellNoAdvice", { crop: cropName(i.crop) }), link: { to: "/", label: "askOpenAdvice", crop: i.crop } };
        let f; try { f = farmerForecast(doc, dist, todayIso(), l.p); } catch { f = null; }
        if (!f) return { text: t("askSellNoAdvice", { crop: cropName(i.crop) }), link: { to: "/", label: "askOpenAdvice", crop: i.crop } };
        // the crop's first storage choice (as Home starts with), from its own research numbers or the shared table
        const opts: Record<string, [number, number, number]> = doc.storage ? Object.fromEntries(Object.entries(doc.storage).map(([o, v]) => [o, [v.loss, v.rent, v.rate] as [number, number, number]]))
          : idx.storage_sets[meta.storage_type ?? "Durable"] ?? idx.storage_sets.Durable;
        const first = Object.keys(opts)[0];
        const st = storageFor(idx, doc, meta.storage_type, dist, first, opts[first], undefined).st;   // the same units and season as Home
        const wait = sel.moneyWeeks ?? 12;
        const dcs = decide(l.p, f, st, wait);
        // the same rule as Home: where storing lost money in past years, the advice is to sell
        const sell = dcs.best.label === "sell" || doc.store_ok === false;
        const be = l.p * Math.exp(breakEven(l.p, 12, st));
        const head = t("askSellHead", { crop: cropName(i.crop), place: distName(dist), p: inr(l.p), date: dayLabel(l.day, lang, false) });
        let verdict = sell ? t("askSellNow", { be: inr(Math.round(be / 10) * 10) }) : t("askStoreWeeks", { h: dcs.best.label, gain: inr(Math.round(dcs.best.gainPerQ)) });
        const mspNow = mspOn(idx, i.crop, todayIso());   // below the support price: say so first, as Home does
        if (mspNow && Math.round(mspNow.msp - l.p) >= 1) verdict = `${t("mspFirstWhy", { diff: inr(Math.round(mspNow.msp - l.p)), msp: inr(mspNow.msp), crop: cropName(i.crop) })} ${t("mspIfNot")} ${verdict}`;
        const assume = t(sel.moneyWeeks == null ? "askSellAssume" : "askSellAssumed", { storage: storageLabel(t, first) });
        return { text: `${head} ${verdict} ${assume}`, link: { to: "/", label: "askOpenAdvice", crop: i.crop } };
      }
      case "best":
        return { text: t("askBest"), link: { to: "/", label: "askOpenAdvice" } };
      case "price": {
        const meta = idx.crops.find((c) => c.name === i.crop)!;
        const doc = await loadCrop(meta.slug).catch(() => null);
        const all = await livePrices(i.crop, idx, doc, 10);
        // a variety named in the question: its own reports; none found: said (it was ignored silently), then all varieties
        const vRows = i.variety ? all.filter((r) => varietyKey(i.crop, r.variety ?? "", catalogFor(i.crop)) === i.variety) : all;
        const vNote = i.variety && !vRows.length ? `${t("askNoVariety", { v: i.varietyName ?? i.variety, crop: cropName(i.crop) })} ` : "";
        const live = vRows.length ? vRows : all;
        const cropLbl = i.variety && vRows.length ? `${cropName(i.crop)} (${i.varietyName})` : cropName(i.crop);
        // a named mandi: that mandi's own reports; a place the app does not know: said, then all of Andhra
        if (i.market) {
          const mrows = live.filter((r) => normKey(r.market) === i.market);
          if (!mrows.length) return { text: t("askNoPriceMandi", { crop: cropName(i.crop), m: mandiOf(i.market) }), link: { to: "/prices", label: "askOpenPrices" } };
          const md = mrows.reduce((a, r) => (r.date > a ? r.date : a), mrows[0].date);
          const mo = mrows.filter((r) => r.date === md);
          const mp = median(mo.map((r) => r.modal));
          return { text: vNote + t("askPrice", { crop: cropLbl, place: mandiOf(i.market), date: dayLabel(md, lang, false), p: inr(mp), kg: inr(Math.round(mp) / 100), n: mo.length,
            lo: inr(Math.min(...mo.map((r) => r.modal))), hi: inr(Math.max(...mo.map((r) => r.modal))) }), link: { to: "/prices", label: "askOpenPrices" } };
        }
        const rows = i.district ? live.filter((r) => r.oldDistrict === i.district) : live;
        const unknown = i.unknownPlace ? `${t("askPlaceUnknown", { place: i.unknownPlace })} ` : "";
        if (!rows.length) {
          const none = vNote + t(i.district ? "askNoPriceHere" : "askNoPrice", { crop: cropLbl, place: i.district ? distName(i.district) : "" });
          if (!i.district || !live.length) return { text: none };
          // none in the asked district: the latest Andhra price elsewhere, clearly marked as not theirs
          const day2 = live.reduce((a, r) => (r.date > a ? r.date : a), live[0].date);
          const d2 = live.filter((r) => r.date === day2);
          const places = [...new Set(d2.map((r) => (r.oldDistrict ? distName(r.oldDistrict) : r.market)))].slice(0, 2).join(", ");
          return { text: `${none} ${t("askAlsoAndhra", { p: inr(median(d2.map((r) => r.modal))), date: dayLabel(day2, lang, false), places })}`, link: { to: "/prices", label: "askOpenPrices" } };
        }
        const day = rows.reduce((a, r) => (r.date > a ? r.date : a), rows[0].date);
        const d = rows.filter((r) => r.date === day);
        const p = median(d.map((r) => r.modal));
        return {
          text: unknown + vNote + t("askPrice", { crop: cropLbl, place: i.district ? distName(i.district) : t("rcAll"), date: dayLabel(day, lang, false), p: inr(p), kg: inr(Math.round(p) / 100), n: d.length,
            lo: inr(Math.min(...d.map((r) => r.modal))), hi: inr(Math.max(...d.map((r) => r.modal))) }),
          link: { to: "/prices", label: "askOpenPrices" },
        };
      }
    }
  }
  async function go(text: string) {
    const s = text.trim();
    if (!s || !idx) return;
    setBusy(true); setAsked(s); setAns(null);
    const intent = parseFollowUp(s, idx, last.current);
    if ("crop" in intent && intent.crop) last.current.crop = intent.crop;
    if ("district" in intent && intent.district) last.current.district = intent.district;
    setClarify(intent.kind === "unknown" && intent.why === "noCrop" || ((intent.kind === "sell" || intent.kind === "best" || intent.kind === "buy") && !intent.crop) ? s : null);
    lastIntent.current = intent;
    setUnderstood(summary(intent));
    try { setAns(await answer(intent)); } catch { setAns({ text: t("askError") }); }
    setBusy(false);
  }
  // language switched after asking: say the same answer again in the new language (the stored text was in the old one)
  useEffect(() => {
    const intent = lastIntent.current;
    if (!intent || !idx) return;
    setUnderstood(summary(intent));
    answer(intent).then(setAns).catch(() => setAns({ text: t("askError") }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);
  function listen() {
    if (!SR) return;
    if (listening) { rec.current?.stop(); return; }
    const r = new SR();
    r.lang = lang === "te" ? "te-IN" : "en-IN"; r.interimResults = false; r.maxAlternatives = 1;
    r.onresult = (e: { results: { 0: { transcript: string } }[] }) => { const s = e.results[0][0].transcript; setQ(s); go(s); };
    r.onend = () => setListening(false); r.onerror = () => setListening(false);
    rec.current = r; setListening(true); r.start();
  }
  // suggestions for the active role, filled with the crop and quantity the user is working with
  const bizCrop = (() => { try { return JSON.parse(localStorage.getItem(`biz:${role}:crop`) || "null"); } catch { return null; } })() as string | null;
  const curCrop = role === "farmer" ? sel.crop ?? "Paddy" : bizCrop ?? "Paddy";
  const cn = cropName(curCrop);
  const qe = role === "farmer" && sel.qtyBy?.[curCrop];
  const examples: string[] = ({
    farmer: [t("exPrice", { crop: cn }), qe && qe.u === "bag" && qe.kg ? t("exBagsMoney", { n: qe.n, kg: qe.kg, crop: cn }) : t("askEx6"), t("exSell", { crop: cn }), t("exMsp", { crop: cn }), t("askEx2")],
    mill: [t("askEx8"), t("exBuy", { crop: cn }), t("exPrice", { crop: cn }), t("askEx2")],
    trader: [t("exBest", { crop: cn }), t("exPrice", { crop: cn }), t("exBuy", { crop: cn }), t("askEx3")],
    buyer: [t("exBuy", { crop: cn }), t("exPrice", { crop: cn }), t("askEx2"), t("askEx3")],
    fpo: [t("exPrice", { crop: cn }), t("exBest", { crop: cn }), t("exMsp", { crop: cn }), t("askEx3")],
  } as Record<string, string[]>)[role];
  if (!idx) return <Spinner label={t("loading")} />;
  return (
    <div className="stack">
      <Card title={t("askTitle")} sub={t("askSub")}>
        <form className="ask-form" onSubmit={(e) => { e.preventDefault(); go(q); }}>
          <input className="inp" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("askPlaceholder")} aria-label={t("askTitle")} />
          {SR && <button type="button" className={`btn btn-ghost mic ${listening ? "on" : ""}`} onClick={listen} aria-label={t("askSpeak")}>{listening ? "■" : "🎤"}</button>}
          <button type="submit" className="btn btn-primary">{t("askGo")}</button>
        </form>
        {SR ? <p className="muted tiny">{t(listening ? "askListening" : "askSpeakHint")}</p> : <p className="muted tiny">{t("askNoVoice")}</p>}
      </Card>
      {busy && <Spinner />}
      {ans && (
        <Card className="ask-answer">
          <p className="muted small">“{asked}”</p>
          {understood && <p className="ask-und small">🧾 {t("askUnderstood")} <b>{understood}</b></p>}
          {clarify && idx && <div className="ask-clarify"><p className="small">{t("askWhichCrop")}</p><div className="chips">
            {[...new Set([sel.crop, ...(profile?.main_crops ?? []), "Paddy", "Cotton", "Groundnut", "Maize", "Dry Chillies"].filter(Boolean) as string[])].slice(0, 6)
              .map((c) => <button type="button" key={c} className="chip" onClick={() => { const nq = `${clarify} ${cropName(c)}`; setQ(nq); go(nq); }}>{cropName(c)}</button>)}</div></div>}
          <p className="ask-text">{ans.text}</p>
          {ans.link && !ans.link.role && <Link className="btn btn-primary" to={ans.link.to} onClick={() => { if (ans.link?.crop) setSel({ crop: ans.link.crop }); }}>{t(ans.link.label)}</Link>}
          {ans.link?.role && <button type="button" className="btn btn-primary" onClick={() => { choose(ans.link!.role!); nav(ans.link!.to); }}>{t(ans.link.label)}</button>}
          <Listen text={ans.text} />
        </Card>
      )}
      <Card title={t("askTry")}>
        <div className="ask-ex">{examples.map((k) => <button key={k} type="button" className="chip" onClick={() => { setQ(k); go(k); }}>{k}</button>)}</div>
        <Notice kind="info">{t("askHonest")}</Notice>
      </Card>
    </div>
  );
}
