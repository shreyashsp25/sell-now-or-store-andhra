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
import { PACKAGES, UNIT_NAMES } from "../lib/units";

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
  const [receipt, setReceipt] = useState<File | null>(null);     // optional bill / patti photo: private, only our team sees it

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
    let receipt_path: string | null = null;
    if (receipt) {
      const uid = (await supabase.auth.getUser()).data.user?.id;
      if (!uid || receipt.size > 5 * 1024 * 1024) { setBusy(false); return setMsg({ kind: "err", key: "bizFileBig" }); }
      receipt_path = `${uid}/receipt-${Date.now()}-${receipt.name.replace(/[^A-Za-z0-9._-]/g, "_")}`;
      const up = await supabase.storage.from("evidence").upload(receipt_path, receipt, { contentType: receipt.type });
      if (up.error) { setBusy(false); return setMsg({ kind: "err", key: errKey(up.error) }); }
    }
    const { error } = await supabase.from("price_reports").insert({ crop, district, market: market.trim(), report_date: date, price_rs_q: P,
      source_type: "farmer", ...(receipt_path ? { receipt_path, receipt_status: "uploaded", consent_at: new Date().toISOString() } : {}) });
    setBusy(false);
    if (error) return setMsg({ kind: "err", key: errKey(error) });
    logEvent("price_report", { crop });
    setMsg({ kind: "ok", key: "sentThanks" }); setPrice(""); setSure(false); setReceipt(null);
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
        <Field label={t("receiptPhoto")} hint={t("receiptHint")}>
          <input type="file" accept="image/*,application/pdf" capture="environment" onChange={(e) => setReceipt(e.target.files?.[0] ?? null)} /></Field>
        <Button onClick={send} busy={busy}>📣 {t("send")}</Button>
        {msg && <Notice kind={msg.kind}>{t(msg.key)}</Notice>}
      </Card>
      <RentForm idx={idx} />
      <UnitForm idx={idx} />
      <QualityForm idx={idx} />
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
            {PACKAGES.filter((u) => u !== "custom").map((u) => <option key={u} value={u}>{UNIT_NAMES[u][lang === "te" ? 1 : 0]}</option>)}</Select></Field>
          <Field label={t("unitNetKg")} hint={t("unitNetKgHint")}>
            <Input type="number" inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value)} placeholder="75" /></Field>
        </div>
        <Button onClick={send} busy={busy}>📣 {t("send")}</Button>
        {msg && <Notice kind={msg.kind}>{t(msg.key)}</Notice>}
      </Card>
    </div>
  );
}

/** A farmer's own lot quality, by the crop's own parameters (from the database). Saved privately; not turned into a
 *  price until there is enough lot-level quality + price data to learn that honestly. */
const CHOICES = (u: string | null) => (u && u.includes("/") && !/\d|kg|nuts|bag|fruit|nut|oz|tex/.test(u) ? u.split("/") : null);
function QualityForm({ idx }: { idx: Index }) {
  const { t, lang } = useT();
  const [sel] = useSelection();
  const [crop, setCrop] = useState(sel.crop ?? "Paddy");
  const [params, setParams] = useState<{ key: string; name_en: string; name_te: string; unit: string | null }[] | null>(null);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [basis, setBasis] = useState<"self" | "lab">("self");
  const [lab, setLab] = useState("");
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; key: Key } | null>(null);
  const [mine, setMine] = useState<Record<string, any>[]>([]); // eslint-disable-line @typescript-eslint/no-explicit-any
  const [specs, setSpecs] = useState<{ param: string; max_value: number; spec: string; source: string }[]>([]);
  useEffect(() => { supabase.from("quality_specs").select("*").eq("crop", crop).then(({ data }) => setSpecs(data ?? [])); }, [crop]);
  useEffect(() => {
    let on = true; setParams(null); setVals({});
    supabase.from("quality_params").select("*").in("crop", [crop, "*"]).eq("active", true).order("sort").then(({ data }) => {
      if (!on) return;
      const own = (data ?? []).filter((p) => p.crop === crop);
      setParams(own.length ? own : (data ?? []).filter((p) => p.crop === "*"));
    });
    return () => { on = false; };
  }, [crop]);
  const loadMine = () => supabase.from("lot_quality").select("*").order("created_at", { ascending: false }).limit(20).then(({ data }) => setMine(data ?? []));
  useEffect(() => { loadMine(); }, []);
  async function send() {
    setMsg(null);
    const clean = Object.fromEntries(Object.entries(vals).filter(([, v]) => v.trim() !== "").map(([k, v]) => [k, v.trim()]));
    if (!Object.keys(clean).length) return setMsg({ kind: "err", key: "qlNeedOne" });
    const P = price === "" ? null : Number(price);
    if (P != null && !(P > 0)) return setMsg({ kind: "err", key: "qlBadPrice" });
    setBusy(true);
    const { error } = await supabase.from("lot_quality").insert({ crop, basis, lab_name: basis === "lab" ? lab.trim() || null : null, vals: clean, sold_price_rs_q: P });
    setBusy(false);
    if (error) return setMsg({ kind: "err", key: errKey(error) });
    logEvent("lot_quality", { crop, basis });
    setMsg({ kind: "ok", key: "qlSaved" }); setVals({}); setPrice(""); loadMine();
  }
  const pname = (p: { name_en: string; name_te: string }) => (lang === "te" ? p.name_te : p.name_en);
  return (
    <div id="quality">
      <Card title={t("qlTitle")} sub={t("qlSub")}>
        <CropPicker crops={idx.crops} value={crop} favourites={[]} onChange={setCrop} />
        <div className="row-btns">{(["self", "lab"] as const).map((b) => <button key={b} type="button" className={`chip ${basis === b ? "on" : ""}`} onClick={() => setBasis(b)}>{t(b === "self" ? "qlSelf" : "qlLab")}</button>)}</div>
        {basis === "lab" && <Field label={t("qlLabName")}><Input value={lab} maxLength={120} onChange={(e) => setLab(e.target.value)} /></Field>}
        {params === null ? <Spinner /> : (
          <div className="grid2">{params.map((p) => {
            const ch = CHOICES(p.unit);
            return (
              <Field key={p.key} label={`${pname(p)}${p.unit && !ch && p.unit !== "—" ? ` (${p.unit})` : ""}`}>
                {ch ? <Select value={vals[p.key] ?? ""} onChange={(e) => setVals({ ...vals, [p.key]: e.target.value })}>
                  <option value="">{t("choose")}</option>{ch.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
                  : <Input inputMode={p.unit === "—" ? "text" : "decimal"} value={vals[p.key] ?? ""} maxLength={40} onChange={(e) => setVals({ ...vals, [p.key]: e.target.value })} />}
              </Field>);
          })}
            <Field label={t("qlPrice")} hint={t("qlPriceHint")}><Input type="number" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
          </div>)}
        {specs.length > 0 && params && (() => {
          const typed = specs.filter((x) => vals[x.param] != null && vals[x.param].trim() !== "" && Number.isFinite(Number(vals[x.param])));
          const over = typed.filter((x) => Number(vals[x.param]) > x.max_value);
          return (
            <div className="faq">
              <b>{t("faqTitle")}</b>
              <ul>{specs.map((x) => {
                const p = params.find((q) => q.key === x.param); const v = vals[x.param];
                const has = v != null && v.trim() !== "" && Number.isFinite(Number(v));
                return <li key={x.param} className={!has ? "" : Number(v) > x.max_value ? "bad" : "good"}>
                  {p ? pname(p) : x.param}: {t("faqMax", { v: x.max_value })}{has ? ` · ${t("faqYours", { v })} ${Number(v) > x.max_value ? "✗" : "✓"}` : ""}</li>;
              })}</ul>
              {typed.length > 0 && <p className="small">{over.length ? t("faqOver") : typed.length === specs.length ? t("faqOk") : t("faqSoFar")}</p>}
              <p className="muted tiny">{t("faqNote", { src: specs[0].source })}</p>
            </div>);
        })()}
        <Button onClick={send} busy={busy}>💾 {t("save")}</Button>
        {msg && <Notice kind={msg.kind}>{t(msg.key)}</Notice>}
        <p className="muted tiny">{t("qlNoPrice")}</p>
        {mine.length > 0 && (
          <ul className="list ql-mine">{mine.map((m) => (
            <li key={m.id} className="item"><div className="item-h static"><div className="grow">
              <b>{lang === "te" ? idx.crops.find((c) => c.name === m.crop)?.te ?? m.crop : m.crop}</b> · <span className={`ql-tag ${m.basis}`}>{t(m.basis === "lab" ? "qlLabTag" : "qlSelfTag")}</span>
              <div className="muted small">{dayLabel(String(m.created_at).slice(0, 10), lang)}{m.lab_name ? ` · ${m.lab_name}` : ""}{m.sold_price_rs_q ? ` · ${inr(m.sold_price_rs_q)}/q` : ""}</div>
              <div className="small">{Object.entries(m.vals ?? {}).map(([k, v]) => { const p = m.crop === crop ? params?.find((x) => x.key === k) : undefined; return `${p ? pname(p) : k}: ${v}`; }).join(", ")}</div></div>
              <button className="link neg" onClick={() => supabase.from("lot_quality").delete().eq("id", m.id).then(loadMine)}>{t("calcRemove")}</button>
            </div></li>))}</ul>)}
      </Card>
    </div>
  );
}
