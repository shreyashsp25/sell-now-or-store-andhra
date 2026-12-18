import { useAuth } from "../lib/auth";
import { JoinCard } from "../components/JoinCard";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase, errKey } from "../lib/supabase";
import { useT, type Key } from "../lib/i18n";
import { loadIndex, type Index } from "../lib/data";
import { cropIcon } from "../lib/crops";
import { inr, dayLabel, todayIso } from "../lib/format";
import { Button, Card, Field, Input, Notice, Spinner } from "../components/ui";
import { entryLabel, type QtyEntry } from "../lib/quantity";

interface Decision { id: number; created_at: string; crop: string; district: string | null; decision_date: string; price_rs_q: number; quantity_q: number;
  quantity_entry?: QtyEntry | null;    // as the farmer entered it (Part 3.5C.1); older rows only have quantity_q
  storage_type: string | null; recommendation: string; expected_gain_rs: number | null; outcome_price_rs_q: number | null; outcome_date: string | null }
interface Report { id: number; crop: string; market: string; district: string; report_date: string; price_rs_q: number; status: string }
const STATUS: Record<string, Key> = { pending: "waiting", approved: "approved", rejected: "rejected" };

/** The advice in the farmer's language, from what was stored ("Sell now", "Store 8 weeks", ...). */
export function adviceText(rec: string, t: (k: Key, v?: Record<string, string | number>) => string) {
  const m = rec.match(/Store (\d+) weeks/);
  if (m) return t("storeFor", { h: m[1] });
  if (rec.startsWith("Sell")) return t("sellNow");
  return t("outlookTitle");
}

export default function Records() {
  const { guest } = useAuth();
  if (guest) return <div className="stack"><JoinCard why="joinWhyList" /></div>;
  return <RecordsInner />;
}

function RecordsInner() {
  const { t, lang } = useT();
  const [idx, setIdx] = useState<Index | null>(null);
  const [dec, setDec] = useState<Decision[] | null>(null);
  const [rep, setRep] = useState<Report[] | null>(null);
  const [err, setErr] = useState<Key | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const load = useCallback(async () => {
    const me = (await supabase.auth.getUser()).data.user?.id;
    if (!me) { setErr("errSession"); return; }
    const [a, b] = await Promise.all([
      supabase.from("saved_decisions").select("*").eq("user_id", me).order("created_at", { ascending: false }).limit(500),
      supabase.from("price_reports").select("id,crop,market,district,report_date,price_rs_q,status").eq("user_id", me).order("created_at", { ascending: false }).limit(500)]);
    if (a.error || b.error) { setErr(errKey(a.error ?? b.error)); return; }
    setDec((a.data as Decision[]) ?? []); setRep((b.data as Report[]) ?? []);
  }, []);
  useEffect(() => { load(); loadIndex().then(setIdx).catch(() => undefined); }, [load]);
  if (err) return <Notice kind="err">{t(err)}</Notice>;
  if (!dec || !rep) return <Spinner label={t("loading")} />;
  const cropName = (c: string) => (lang === "te" ? idx?.crops.find((x) => x.name === c)?.te ?? c : c);
  return (
    <div className="stack">
      <Card title={t("mySaved")}>
        {dec.length === 0 ? <p className="muted">{t("noneSaved")} <Link to="/">→ {t("today")}</Link></p> : (
          <ul className="list">{dec.map((d) => {
            const result = d.outcome_price_rs_q != null ? (d.outcome_price_rs_q - d.price_rs_q) * d.quantity_q : null;
            return (
              <li key={d.id} className="item">
                <button className="item-h" onClick={() => setOpen(open === d.id ? null : d.id)} aria-expanded={open === d.id}>
                  <span className="crop-ic" aria-hidden>{cropIcon(d.crop)}</span>
                  <div className="grow"><b>{cropName(d.crop)}</b><div className="muted small">{dayLabel(d.decision_date, lang)} · {inr(d.price_rs_q)} / q · {d.quantity_entry ? `${entryLabel(d.quantity_entry, lang)} (${Number(d.quantity_q).toLocaleString("en-IN", { maximumFractionDigits: 3 })} ${t("quintals")})` : `${d.quantity_q} ${t("quintals")}`}</div>
                    <span className={`pill ${d.recommendation.startsWith("Sell") ? "pill-red" : ""}`}>{adviceText(d.recommendation, t)}</span></div>
                  {result != null && <div className="right"><div className="tiny muted">{result >= 0 ? t("gained") : t("lost")}</div>
                    <b className={result >= 0 ? "pos" : "neg"}>{inr(result, true)}</b></div>}
                </button>
                {open === d.id && <DecisionDetail d={d} onChange={load} />}
              </li>);
          })}</ul>
        )}
      </Card>
      <Card title={t("myPricesSent")}>
        {rep.length === 0 ? <p className="muted">{t("noneSent")} <Link to="/report">→ {t("report")}</Link></p> : (
          <ul className="list">{rep.map((r) => (
            <li key={r.id} className="item"><div className="item-h static">
              <span className="crop-ic" aria-hidden>{cropIcon(r.crop)}</span>
              <div className="grow"><b>{cropName(r.crop)}</b> · {r.market}<div className="muted small">{dayLabel(r.report_date, lang)}</div>
                <span className={`pill ${r.status === "rejected" ? "pill-red" : r.status === "pending" ? "pill-gold" : ""}`}>{t(STATUS[r.status] ?? "waiting")}</span></div>
              <div className="right"><b>{inr(r.price_rs_q)}</b>
                {r.status === "pending" && <div><button className="link small" onClick={async () => { await supabase.from("price_reports").delete().eq("id", r.id); load(); }}>{t("withdraw")}</button></div>}</div>
            </div></li>))}</ul>
        )}
      </Card>
    </div>
  );
}

function DecisionDetail({ d, onChange }: { d: Decision; onChange: () => void }) {
  const { t } = useT();
  const [price, setPrice] = useState(String(d.outcome_price_rs_q ?? Math.round(d.price_rs_q)));
  const [date, setDate] = useState(d.outcome_date ?? todayIso());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Key | null>(null);
  const [confirm, setConfirm] = useState(false);
  const saveSale = async () => {
    const v = Number(price);
    if (!(v >= 100 && v <= 100000)) { setMsg("errPrice"); return; }
    setBusy(true); setMsg(null);
    const { error } = await supabase.from("saved_decisions").update({ outcome_price_rs_q: v, outcome_date: date }).eq("id", d.id);
    setBusy(false);
    if (error) setMsg(errKey(error)); else onChange();
  };
  return (
    <div className="item-b">
      <div className="grid2">
        <Field label={t("soldAt")}><Input type="number" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
        <Field label={t("soldOn")}><Input type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <div className="row-btns">
        <Button onClick={saveSale} busy={busy}>✅ {t("iSold")}</Button>
        {!confirm ? <Button variant="plain" onClick={() => setConfirm(true)}>🗑️ {t("delete")}</Button>
          : <Button variant="danger" onClick={async () => { await supabase.from("saved_decisions").delete().eq("id", d.id); onChange(); }}>{t("yesDelete")}</Button>}
      </div>
      {msg && <Notice kind="err">{t(msg)}</Notice>}
    </div>
  );
}
