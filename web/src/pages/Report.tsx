import { useEffect, useMemo, useState } from "react";
import { loadCrop, loadIndex, type Index } from "../lib/data";
import { districtSeries, median, type CropDoc } from "../lib/forecast";
import { supabase, errKey } from "../lib/supabase";
import { logEvent, useAuth } from "../lib/auth";
import { JoinCard } from "../components/JoinCard";
import { useSelection } from "../lib/selection";
import { useT, type Key } from "../lib/i18n";
import { cropIcon } from "../lib/crops";
import { inr, dayLabel, todayIso } from "../lib/format";
import { Button, Card, Field, Input, Notice, Select, Spinner } from "../components/ui";
import { CropPicker, StoragePicker } from "../components/Pickers";
import { useLocation } from "react-router-dom";
import { useRef } from "react";

interface Approved { crop: string; district: string; market: string; report_date: string; price_rs_q: number }

export default function Report() {
  const { guest } = useAuth();
  if (guest) return <div className="stack"><JoinCard why="joinWhyReport" /></div>;
  return <ReportInner />;
}

function ReportInner() {
  const { t, lang } = useT();
  const [sel] = useSelection();
  const [idx, setIdx] = useState<Index | null>(null);
  const [crop, setCrop] = useState(sel.crop ?? "Paddy");
  const [doc, setDoc] = useState<CropDoc | null>(null);
  const [district, setDistrict] = useState(sel.district ?? "");
  const [market, setMarket] = useState("");
  const [date, setDate] = useState(todayIso());
  const [price, setPrice] = useState("");
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; key: Key } | null>(null);
  const [approved, setApproved] = useState<Approved[] | null>(null);

  async function loadApproved() {
    const since = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    const { data } = await supabase.from("price_reports").select("crop,district,market,report_date,price_rs_q")
      .eq("status", "approved").gte("report_date", since).order("report_date", { ascending: false }).limit(300);
    setApproved((data as Approved[]) ?? []);
  }
  useEffect(() => { loadIndex().then(setIdx); loadApproved(); }, []);
  const meta = idx?.crops.find((c) => c.name === crop);
  useEffect(() => {
    if (!meta) return;
    let current = true; setDoc(null);
    loadCrop(meta.slug).then((d) => { if (current) setDoc(d); }).catch(() => { if (current) setDoc(null); });
    return () => { current = false; };
  }, [meta?.slug]);
  const districts = useMemo(() => (idx ? Object.keys(idx.markets_by_district).sort() : []), [idx]);
  const marketNames = useMemo(() => (idx && district ? idx.markets_by_district[district] ?? [] : []), [idx, district]);
  const usual = useMemo(() => {
    if (!doc) return null;
    const v = doc.codes.flatMap((d) => districtSeries(doc, d).slice(-52).map(([, p]) => p));
    return v.length ? median(v) : null;
  }, [doc]);
  const P = Number(price);
  const unusual = usual != null && P > 0 && (P < usual / 3 || P > usual * 3);
  const distName = (x: string) => (lang === "te" && idx?.district_te[x] ? idx.district_te[x] : x);

  async function send() {
    setMsg(null);
    if (!(P >= 100 && P <= 100000)) return setMsg({ kind: "err", key: "errPrice" });
    if (!district || !market.trim()) return setMsg({ kind: "err", key: "needMarket" });
    if (unusual && !sure) return setMsg({ kind: "err", key: "errPrice" });
    setBusy(true);
    const { error } = await supabase.from("price_reports").insert({ crop, district, market: market.trim(), report_date: date, price_rs_q: P });
    setBusy(false);
    if (error) return setMsg({ kind: "err", key: errKey(error) });
    logEvent("price_report", { crop });
    setMsg({ kind: "ok", key: "sentThanks" }); setPrice(""); setSure(false);
  }
  if (!idx) return <Spinner label={t("loading")} />;
  return (
    <div className="stack">
      <Card title={t("tellTitle")} sub={t("tellSub")}>
        <CropPicker crops={idx.crops} value={crop} onChange={setCrop} />
        <div className="grid2">
          <Field label={t("district")}><Select value={district} onChange={(e) => { setDistrict(e.target.value); setMarket(""); }}>
            <option value="">{t("choose")}</option>{districts.map((d) => <option key={d} value={d}>{distName(d)}</option>)}</Select></Field>
          <Field label={t("market")} hint={t("marketHint")}>
            {marketNames.length > 0 ? (
              <Select value={market} onChange={(e) => setMarket(e.target.value)}><option value="">{t("choose")}</option>
                {marketNames.map((m) => <option key={m}>{m}</option>)}</Select>
            ) : <Input value={market} maxLength={80} onChange={(e) => setMarket(e.target.value)} />}
          </Field>
          <Field label={t("priceQ")} hint={usual ? t("usualNow", { p: inr(usual) }) : undefined}>
            <Input type="number" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="2400" /></Field>
          <Field label={t("date")}><Input type="date" value={date} max={todayIso()} min={new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)}
            onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        {unusual && <label className="check"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
          <span>{t("unusual", { p: inr(P) })}</span></label>}
        <Button onClick={send} busy={busy}>📣 {t("send")}</Button>
        {msg && <Notice kind={msg.kind}>{t(msg.key)}</Notice>}
      </Card>
      <RentForm idx={idx} />
      <UnitForm idx={idx} />
      <Card title={t("othersTold")} sub={t("last30")}>
        {approved === null ? <Spinner /> : approved.length === 0 ? <p className="muted">{t("noneOthers")}</p> : (
          <ul className="list">{approved.map((a, i) => (
            <li key={i} className="item price-row"><span className="crop-ic" aria-hidden>{cropIcon(a.crop)}</span>
              <div className="grow"><b>{lang === "te" ? idx.crops.find((c) => c.name === a.crop)?.te ?? a.crop : a.crop}</b> · {a.market}
                <div className="muted tiny">{distName(a.district)} · {dayLabel(a.report_date, lang, false)}</div></div>
              <div className="right"><b className="pr">{inr(a.price_rs_q)}</b></div></li>))}</ul>
        )}
      </Card>
    </div>
  );
}

/** Tell what a warehouse / cold store near you charges. After an admin checks it, the district's rent in the advice
 *  becomes the middle of what farmers told (3 or more reports), instead of the official or estimated rent. */
function RentForm({ idx }: { idx: Index }) {
  const { t, lang } = useT();
  const [sel] = useSelection();
  const loc = useLocation();
  const ref = useRef<HTMLDivElement>(null);
  const kinds = Object.keys(idx.storage_sets);
  const [kind, setKind] = useState(idx.crops.find((c) => c.name === sel.crop)?.storage_type ?? "Durable");
  const opts = idx.storage_sets[kind] ?? idx.storage_sets.Durable;
  const paid = Object.fromEntries(Object.entries(opts).filter(([, v]) => v[1] > 0));
  const [option, setOption] = useState("");
  const opt = option && paid[option] ? option : Object.keys(paid)[0] ?? "";
  const [district, setDistrict] = useState(sel.district ?? "");
  const [place, setPlace] = useState("");
  const [rent, setRent] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; key: Key } | null>(null);
  const districts = useMemo(() => Object.keys(idx.markets_by_district).sort(), [idx]);
  const distName = (x: string) => (lang === "te" && idx.district_te[x] ? idx.district_te[x] : x);
  useEffect(() => { if (loc.search.includes("rent=1")) ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [loc.search]);
  const R = Number(rent);
  async function send() {
    setMsg(null);
    if (!district) return setMsg({ kind: "err", key: "needDistrict" });
    if (rent === "" || !(R >= 0 && R <= 1000)) return setMsg({ kind: "err", key: "rentErr" });
    setBusy(true);
    const { error } = await supabase.from("storage_rents").insert({ district, kind, option: opt, place: place.trim() || null, rent_rs_q: R });
    setBusy(false);
    if (error) return setMsg({ kind: "err", key: errKey(error) });
    logEvent("rent_report", { kind });
    setMsg({ kind: "ok", key: "sentThanks" }); setRent(""); setPlace("");
  }
  return (
    <div ref={ref} id="rent">
      <Card title={t("rentFormTitle")} sub={t("rentFormSub")}>
        <Field label={t("rentKind")}><Select value={kind} onChange={(e) => { setKind(e.target.value); setOption(""); }}>
          {kinds.map((k) => <option key={k} value={k}>{t(`kind:${k}` as Key)}</option>)}</Select></Field>
        <StoragePicker options={paid} value={opt} onChange={setOption} rentOnly />
        <div className="grid2">
          <Field label={t("rentDistrict")}><Select value={district} onChange={(e) => setDistrict(e.target.value)}>
            <option value="">{t("choose")}</option>{districts.map((d) => <option key={d} value={d}>{distName(d)}</option>)}</Select></Field>
          <Field label={t("rentPlace")}><Input value={place} maxLength={80} onChange={(e) => setPlace(e.target.value)} /></Field>
          <Field label={t("rentYourLabel")} hint={t("rentHint")}>
            <Input type="number" inputMode="numeric" value={rent} onChange={(e) => setRent(e.target.value)} placeholder="40" /></Field>
        </div>
        <Button onClick={send} busy={busy}>📣 {t("send")}</Button>
        {msg && <Notice kind={msg.kind}>{t(msg.key)}</Notice>}
      </Card>
    </div>
  );
}

/** "Tell the bag size at your mandi": checked by an admin, then offered to others once 2 farmers agree. */
function UnitForm({ idx }: { idx: Index }) {
  const { t, lang } = useT();
  const [sel] = useSelection();
  const loc = useLocation();
  const ref = useRef<HTMLDivElement>(null);
  const [crop, setCrop] = useState(sel.crop ?? "Paddy");
  const [district, setDistrict] = useState(sel.district ?? "");
  const [market, setMarket] = useState("");
  const [unit, setUnit] = useState("bag");
  const [kg, setKg] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; key: Key } | null>(null);
  const districts = useMemo(() => Object.keys(idx.markets_by_district).sort(), [idx]);
  const markets = district ? idx.markets_by_district[district] ?? [] : [];
  const distName = (x: string) => (lang === "te" && idx.district_te[x] ? idx.district_te[x] : x);
  useEffect(() => { if (loc.search.includes("unit=1")) ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [loc.search]);
  const K = Number(kg);
  async function send() {
    setMsg(null);
    if (!district) return setMsg({ kind: "err", key: "needDistrict" });
    if (!(K > 0 && K <= 500)) return setMsg({ kind: "err", key: "unitKgErr" });
    setBusy(true);
    const { error } = await supabase.from("unit_reports").insert({ crop, district, market: market || null, unit, net_kg: K });
    setBusy(false);
    if (error) return setMsg({ kind: "err", key: errKey(error) });
    logEvent("unit_report", { crop, unit });
    setMsg({ kind: "ok", key: "sentThanks" }); setKg("");
  }
  return (
    <div ref={ref} id="unit">
      <Card title={t("unitFormTitle")} sub={t("unitFormSub")}>
        <CropPicker crops={idx.crops} value={crop} favourites={[]} onChange={setCrop} />
        <div className="grid2">
          <Field label={t("rentDistrict")}><Select value={district} onChange={(e) => { setDistrict(e.target.value); setMarket(""); }}>
            <option value="">{t("choose")}</option>{districts.map((d) => <option key={d} value={d}>{distName(d)}</option>)}</Select></Field>
          <Field label={t("unitMarket")}><Select value={market} onChange={(e) => setMarket(e.target.value)} disabled={!district}>
            <option value="">{t("unitAnyMarket")}</option>{markets.map((m) => <option key={m} value={m}>{m}</option>)}</Select></Field>
          <Field label={t("unitWhat")}><Select value={unit} onChange={(e) => setUnit(e.target.value)}>
            {(["bag", "crate", "box"] as const).map((u) => <option key={u} value={u}>{t(`unit_${u}` as Key)}</option>)}</Select></Field>
          <Field label={t("unitNetKg")} hint={t("unitNetKgHint")}>
            <Input type="number" inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value)} placeholder="75" /></Field>
        </div>
        <Button onClick={send} busy={busy}>📣 {t("send")}</Button>
        {msg && <Notice kind={msg.kind}>{t(msg.key)}</Notice>}
      </Card>
    </div>
  );
}
