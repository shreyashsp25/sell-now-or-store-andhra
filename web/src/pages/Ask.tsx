// Ask a question (type or speak, Telugu or English). Answers come only from the app's own data and arithmetic.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useT, type Key } from "../lib/i18n";
import { loadCrop, loadIndex, mspOn, type Index } from "../lib/data";
import { livePrices } from "../lib/live";
import { median } from "../lib/forecast";
import { inr, dayLabel, num, todayIso } from "../lib/format";
import { convertQty, convertRate, parse, type Intent } from "../lib/ask";
import { useSelection } from "../lib/selection";
import { Card, Notice, Spinner } from "../components/ui";
import { Listen } from "../components/Pickers";

const trim = (v: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(v);
type Answer = { text: string; link?: { to: string; label: Key } } | null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const SR: any = typeof window !== "undefined" ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;

export default function Ask() {
  const { t, lang } = useT();
  const [, setSel] = useSelection();
  const [idx, setIdx] = useState<Index | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [ans, setAns] = useState<Answer>(null);
  const [asked, setAsked] = useState("");
  const [listening, setListening] = useState(false);
  const rec = useRef<{ stop: () => void } | null>(null);
  useEffect(() => { loadIndex().then(setIdx).catch(() => undefined); }, []);
  const cropName = (c: string) => (lang === "te" ? idx?.crops.find((x) => x.name === c)?.te ?? c : c);
  const distName = (d: string) => (lang === "te" ? idx?.district_te[d] ?? d : d);
  const uName = (u: string, kg?: number | null) => (u === "bag" ? t("askBagOf", { kg: kg ?? "" }) : t(`unit_${u}` as Key));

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
        return { text: t("askBags", { n: num(i.count), kg: num(i.bagKg), total: num(kg), q: trim(kg / 100), tn: trim(kg / 1000) }), link: { to: "/calc", label: "calcOpen" } };
      }
      case "msp": {
        const m = mspOn(idx, i.crop, todayIso());
        return { text: m ? t("askMsp", { crop: cropName(i.crop), msp: inr(m.msp), season: m.season }) : t("askNoMsp", { crop: cropName(i.crop) }) };
      }
      case "sell":
        if (i.crop) setSel({ crop: i.crop });
        return { text: t("askSell", { crop: i.crop ? cropName(i.crop) : "" }), link: { to: "/", label: "askOpenAdvice" } };
      case "best":
        if (i.crop) setSel({ crop: i.crop });
        return { text: t("askBest"), link: { to: "/", label: "askOpenAdvice" } };
      case "price": {
        const meta = idx.crops.find((c) => c.name === i.crop)!;
        const doc = await loadCrop(meta.slug).catch(() => null);
        const live = await livePrices(i.crop, idx, doc, 10);
        const rows = i.district ? live.filter((r) => r.oldDistrict === i.district) : live;
        if (!rows.length) return { text: t(i.district ? "askNoPriceHere" : "askNoPrice", { crop: cropName(i.crop), place: i.district ? distName(i.district) : "" }) };
        const day = rows.reduce((a, r) => (r.date > a ? r.date : a), rows[0].date);
        const d = rows.filter((r) => r.date === day);
        const p = median(d.map((r) => r.modal));
        setSel({ crop: i.crop, ...(i.district ? { district: i.district } : {}) });
        return {
          text: t("askPrice", { crop: cropName(i.crop), place: i.district ? distName(i.district) : t("rcAll"), date: dayLabel(day, lang, false), p: inr(p), kg: inr(Math.round(p) / 100), n: d.length,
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
    try { setAns(await answer(parse(s, idx))); } catch { setAns({ text: t("askError") }); }
    setBusy(false);
  }
  function listen() {
    if (!SR) return;
    if (listening) { rec.current?.stop(); return; }
    const r = new SR();
    r.lang = lang === "te" ? "te-IN" : "en-IN"; r.interimResults = false; r.maxAlternatives = 1;
    r.onresult = (e: { results: { 0: { transcript: string } }[] }) => { const s = e.results[0][0].transcript; setQ(s); go(s); };
    r.onend = () => setListening(false); r.onerror = () => setListening(false);
    rec.current = r; setListening(true); r.start();
  }
  const examples: Key[] = ["askEx1", "askEx2", "askEx3", "askEx4", "askEx5"];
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
          <p className="ask-text">{ans.text}</p>
          {ans.link && <Link className="btn btn-primary" to={ans.link.to}>{t(ans.link.label)}</Link>}
          <Listen text={ans.text} />
        </Card>
      )}
      <Card title={t("askTry")}>
        <div className="ask-ex">{examples.map((k) => <button key={k} type="button" className="chip" onClick={() => { setQ(t(k)); go(t(k)); }}>{t(k)}</button>)}</div>
        <Notice kind="info">{t("askHonest")}</Notice>
      </Card>
    </div>
  );
}
