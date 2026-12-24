import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminNetwork } from "../components/AdminNetwork";
import { supabase, errKey } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useT, storageLabel, type Key } from "../lib/i18n";
import { inr, dayLabel, csv, download, mobileOf, validPin } from "../lib/format";
import { Button, Card, Field, Input, Notice, Select, Spinner, Stat } from "../components/ui";
import { loadSupport, saveSupport, digits10 } from "../lib/support";
import { PACKAGES } from "../lib/units";
import { fetchAll } from "../lib/paging";

type Row = Record<string, any>;
type Tab = "netTab" | "pricesTold" | "rentsTold" | "unitsTold" | "unitTab" | "masterTab" | "srcTab" | "susTitle" | "varTab" | "covTab" | "histTab" | "farmers" | "savedAdvice" | "feedbackN" | "activity";
const TABS: Tab[] = ["netTab", "pricesTold", "rentsTold", "unitsTold", "unitTab", "masterTab", "srcTab", "susTitle", "varTab", "covTab", "histTab", "farmers", "savedAdvice", "feedbackN", "activity"];

export default function Admin() {
  const { t } = useT();
  const { isAdmin, session } = useAuth();
  const [tab, setTab] = useState<Tab>("pricesTold");   // the network tab is first in the list, prices stay the default
  const [ov, setOv] = useState<Row | null>(null);
  const [feed, setFeed] = useState<Row | null>(null);
  const [profiles, setProfiles] = useState<Row[]>([]);
  const [guests, setGuests] = useState<number | null>(null);
  const [err, setErr] = useState<Key | null>(null);
  const load = useCallback(async () => {
    const [a, b, c] = await Promise.all([supabase.from("admin_overview").select("*").maybeSingle(), supabase.rpc("price_feed_status"),
      fetchAll<Row>((f, t) => supabase.from("profiles").select("*").order("created_at", { ascending: false }).order("id").range(f, t), { max: 100000 }).then((data) => ({ data }), (error) => ({ data: [] as Row[], error }))]);
    if (a.error) return setErr(errKey(a.error));
    setOv(a.data); setFeed(b.data ?? null); setProfiles(c.data ?? []);
    const since = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
    const g = await supabase.from("guest_counts").select("n").gte("day", since);
    setGuests(g.error ? null : (g.data ?? []).reduce((x: number, r: Row) => x + Number(r.n), 0));
  }, []);
  useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);
  const who = useMemo(() => Object.fromEntries(profiles.map((p) => [p.id, `${p.full_name ?? ""} ${mobileOf(p.email) ?? p.email ?? ""}`.trim()])), [profiles]);
  if (!isAdmin) return <Notice kind="err">{t("adminOnly")}</Notice>;
  if (err) return <Notice kind="err">{t(err)}</Notice>;
  if (!ov) return <Spinner />;
  return (
    <div className="stack">
      <Card title={t("adminTitle")}>
        <div className="stats">
          <Stat label={t("farmers")} value={ov.users} /><Stat label={t("newWeek")} value={ov.new_users_7d} />
          <Stat label={t("activeWeek")} value={ov.active_users_7d} /><Stat label={t("savedAdvice")} value={ov.saved_decisions} />
          <Stat label={t("pricesTold")} value={ov.price_reports} /><Stat label={t("toCheck")} value={ov.pending_reports} tone={ov.pending_reports ? "neg" : undefined} />
          <Stat label={t("feedbackN")} value={ov.feedback} />
          {guests !== null && <Stat label={t("guestsWeek")} value={guests} />}
        </div>
        {feed && <Notice kind={feed.last_error ? "warn" : "ok"}>{t("livePricesStatus", { day: feed.latest_day ?? "–",
          week: Number(feed.rows_last_7_days).toLocaleString("en-IN"), total: Number(feed.rows_total).toLocaleString("en-IN") })}
          {feed.last_error ? ` · ⚠ ${feed.last_error}` : ""}</Notice>}
      </Card>
      <HelpContact />
      <div className="seg wide scroll">{TABS.map((x) => <button key={x} className={tab === x ? "on" : ""} onClick={() => setTab(x)}>{t(x)}</button>)}</div>
      {tab === "netTab" && <AdminNetwork />}
      {tab === "pricesTold" && <Reports who={who} onChange={load} />}
      {tab === "rentsTold" && <Reports who={who} onChange={load} table="storage_rents" />}
      {tab === "unitsTold" && <Reports who={who} onChange={load} table="unit_reports" />}
      {tab === "unitTab" && <Units />}
      {tab === "masterTab" && <MasterData />}
      {tab === "srcTab" && <Sources />}
      {tab === "susTitle" && <Suspicious />}
      {tab === "varTab" && <Varieties />}
      {tab === "covTab" && <Coverage />}
      {tab === "histTab" && <History who={who} />}
      {tab === "farmers" && <Farmers rows={profiles} me={session!.user.id} onChange={load} />}
      {tab === "savedAdvice" && <Simple table="saved_decisions" title="savedAdvice" who={who} cols={["created_at", "crop", "district", "decision_date", "price_rs_q", "quantity_q", "recommendation", "expected_gain_rs", "outcome_price_rs_q"]} />}
      {tab === "feedbackN" && <Simple table="feedback" title="feedbackN" who={who} cols={["created_at", "rating", "message"]} />}
      {tab === "activity" && <Activity />}
    </div>
  );
}

function Reports({ who, onChange, table = "price_reports" }: { who: Record<string, string>; onChange: () => void; table?: "price_reports" | "storage_rents" | "unit_reports" }) {
  const rentRows = table === "storage_rents";
  const unitRows = table === "unit_reports";
  const { t, lang } = useT();
  const [status, setStatus] = useState("pending");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [msg, setMsg] = useState<Key | null>(null);
  const load = useCallback(async () => {
    try {
      setRows(await fetchAll<Row>((f, t) => {
        let q = supabase.from(table).select("*").order("created_at", { ascending: false }).order("id");
        if (status !== "all") q = q.eq("status", status);
        return q.range(f, t);
      }, { max: 100000 }));
    } catch (error) { setMsg(errKey(error as never)); setRows([]); }
  }, [status, table]);
  useEffect(() => { setRows(null); load(); }, [load]);
  const review = async (ids: number[], s: string) => {
    const me = (await supabase.auth.getUser()).data.user?.id;
    const { error } = await supabase.from(table).update({ status: s, reviewed_by: me, reviewed_at: new Date().toISOString() }).in("id", ids);
    if (error) setMsg(errKey(error)); else { load(); onChange(); }
  };
  const names: Record<string, Key> = { pending: "waiting", approved: "approved", rejected: "rejected", all: "all" };
  return (
    <Card title={t(unitRows ? "unitsTold" : rentRows ? "rentsTold" : "pricesTold")} sub={unitRows ? t("unitsToldSub") : rentRows ? t("rentsToldSub") : undefined} right={<Select value={status} onChange={(e) => setStatus(e.target.value)}>
      {Object.entries(names).map(([s, k]) => <option key={s} value={s}>{t(k)}</option>)}</Select>}>
      {msg && <Notice kind="err">{t(msg)}</Notice>}
      {rows === null ? <Spinner /> : rows.length === 0 ? <p className="muted">{t("nothingHere")}</p> : (
        <>
          {status === "pending" && <Button variant="ghost" onClick={() => review(rows.map((r) => r.id), "approved")}>✅ {t("approveAll", { n: rows.length })}</Button>}
          <ul className="list">{rows.map((r) => (
            <li key={r.id} className="item"><div className="item-h static">
              {unitRows ? (
                <div className="grow"><b>{r.crop}</b> · {t(`unit_${r.unit}` as Key)} · {r.market ?? ""} <span className="muted">({r.district})</span>
                  <div className="muted small">{dayLabel(String(r.created_at).slice(0, 10), lang)} · {who[r.user_id] ?? "?"}</div></div>
              ) : rentRows ? (
                <div className="grow"><b>{storageLabel(t, r.option)}</b> · {r.place ?? ""} <span className="muted">({r.district})</span>
                  <div className="muted small">{dayLabel(String(r.created_at).slice(0, 10), lang)} · {who[r.user_id] ?? "?"}{r.note ? ` · ${r.note}` : ""}</div></div>
              ) : (
                <div className="grow"><b>{r.crop}</b> · {r.market} <span className="muted">({r.district})</span>
                  <div className="muted small">{dayLabel(r.report_date, lang)} · {who[r.user_id] ?? "?"}</div></div>
              )}
              <div className="right"><b>{unitRows ? `${r.net_kg} kg` : inr(rentRows ? r.rent_rs_q : r.price_rs_q)}{rentRows && <small> {t("perQMonth")}</small>}</b><div className="small">{t(names[r.status] ?? "waiting")}</div>
                <div className="row-btns tight">
                  {r.status !== "approved" && <button className="link pos" onClick={() => review([r.id], "approved")}>{t("approve")}</button>}
                  {r.status !== "rejected" && <button className="link neg" onClick={() => review([r.id], "rejected")}>{t("reject")}</button>}
                </div></div>
            </div></li>))}</ul>
        </>
      )}
    </Card>
  );
}

function Farmers({ rows, me, onChange }: { rows: Row[]; me: string; onChange: () => void }) {
  const { t, lang } = useT();
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [pinFor, setPinFor] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [calledBack, setCalledBack] = useState(false);   // a new PIN only after calling back the registered number
  const setRole = async (id: string, role: string) => {
    const { error } = await supabase.from("profiles").update({ role }).eq("id", id);
    if (error) setMsg({ kind: "err", text: t(errKey(error)) }); else onChange();
  };
  const savePin = async (p: Row) => {
    if (!validPin(pin)) return setMsg({ kind: "err", text: t("errPin") });
    if (!calledBack) return setMsg({ kind: "err", text: t("pinCallBackFirst") });
    const { error } = await supabase.rpc("admin_set_pin", { target: p.id, new_pin: pin });
    if (error) return setMsg({ kind: "err", text: t(errKey(error)) });
    setMsg({ kind: "ok", text: t("pinSetFor", { who: p.full_name ?? mobileOf(p.email) ?? "" }) }); setPinFor(null); setPin(""); setCalledBack(false);
  };
  const out = rows.map((p) => ({ name: p.full_name, mobile: mobileOf(p.email) ?? p.phone, district: p.district, village: p.village,
    crops: (p.main_crops ?? []).join(" "), acres: p.farm_acres, role: p.role, joined: String(p.created_at).slice(0, 10) }));
  return (
    <Card title={`${t("farmers")} (${rows.length})`} right={<Button variant="plain" onClick={() => download("farmers.csv", csv(out))}>⬇ {t("download")}</Button>}>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <ul className="list">{rows.map((p) => (
        <li key={p.id} className="item"><div className="item-h static">
          <div className="grow"><b>{p.full_name ?? "—"}</b> <span className="muted small">📱 {mobileOf(p.email) ?? p.email}</span>
            <div className="muted small">{[p.district, p.village, (p.main_crops ?? []).join(", ")].filter(Boolean).join(" · ")}</div>
            <div className="muted tiny">{dayLabel(String(p.created_at).slice(0, 10), lang)}</div>
            {pinFor === p.id && <><label className="small pin-check"><input type="checkbox" checked={calledBack} onChange={(e) => setCalledBack(e.target.checked)} /> {t("pinCalledBack", { mobile: mobileOf(p.email) ?? "" })}</label>
              <div className="row-btns"><Input value={pin} inputMode="numeric" maxLength={6} placeholder="123456" className="pin"
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} aria-label={t("newPin")} />
              <Button disabled={!calledBack} onClick={() => savePin(p)}>{t("setPin")}</Button></div></>}
          </div>
          <div className="right"><span className="pill">{p.role === "admin" ? t("admin") : t("farmers")}</span>
            <div><button className="link small" onClick={() => { setPinFor(pinFor === p.id ? null : p.id); setPin(""); }}>🔑 {t("setPin")}</button></div>
            {p.id !== me && <div><button className="link small" onClick={() => setRole(p.id, p.role === "admin" ? "farmer" : "admin")}>
              {p.role === "admin" ? t("makeFarmer") : t("makeAdmin")}</button></div>}</div>
        </div></li>))}</ul>
    </Card>
  );
}

function Simple({ table, title, cols, who }: { table: string; title: Key; cols: string[]; who: Record<string, string> }) {
  const { t } = useT();
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => { fetchAll<Row>((f, t) => supabase.from(table).select("*").order("created_at", { ascending: false }).order("id").range(f, t), { max: 100000 }).then(setRows, () => setRows([])); }, [table]);
  if (!rows) return <Spinner />;
  const out = rows.map((r) => ({ farmer: who[r.user_id] ?? "", ...Object.fromEntries(cols.map((c) => [c, c === "created_at" ? String(r[c]).slice(0, 16).replace("T", " ") : r[c]])) }));
  return (
    <Card title={`${t(title)} (${rows.length})`} right={<Button variant="plain" onClick={() => download(`${table}.csv`, csv(out))}>⬇ {t("download")}</Button>}>
      {rows.length === 0 ? <p className="muted">{t("nothingHere")}</p> : (
        <div className="table-wrap"><table className="tbl"><thead><tr>{Object.keys(out[0]).map((c) => <th key={c}>{c.replace(/_/g, " ")}</th>)}</tr></thead>
          <tbody>{out.map((r, i) => <tr key={i}>{Object.values(r).map((v, j) => <td key={j}>{v == null ? "" : String(v)}</td>)}</tr>)}</tbody></table></div>
      )}
    </Card>
  );
}

function Activity() {
  const { t } = useT();
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => { fetchAll<Row>((f, t) => supabase.from("app_events").select("event,created_at").order("created_at", { ascending: false }).order("event").range(f, t), { max: 100000 }).then(setRows, () => setRows([])); }, []);
  if (!rows) return <Spinner />;
  const days = new Map<string, Record<string, number>>();
  rows.forEach((r) => { const d = String(r.created_at).slice(0, 10); const m = days.get(d) ?? {}; m[r.event] = (m[r.event] ?? 0) + 1; days.set(d, m); });
  const list = [...days.entries()].slice(0, 30);
  const max = Math.max(1, ...list.map(([, m]) => Object.values(m).reduce((a, b) => a + b, 0)));
  return (
    <Card title={t("activity")}>
      {list.length === 0 ? <p className="muted">{t("nothingHere")}</p> : <div className="bars">{list.map(([d, m]) => {
        const n = Object.values(m).reduce((a, b) => a + b, 0);
        return <div key={d} className="bar-row"><span className="tiny">{d.slice(5)}</span><div className="bar"><i style={{ width: `${(100 * n) / max}%` }} /></div>
          <span className="tiny">{n} <span className="muted">({Object.entries(m).map(([k, v]) => `${k.replace("_", " ")} ${v}`).join(", ")})</span></span></div>;
      })}</div>}
    </Card>
  );
}

/** The phone number farmers see under "Forgot PIN?" on the sign-in screen. */
function HelpContact() {
  const { t } = useT();
  const [v, setV] = useState({ name: "", phone: "", whatsapp: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  useEffect(() => { loadSupport().then((s) => s && setV(s)); }, []);
  const save = async () => {
    setMsg(null);
    if (digits10(v.phone).length !== 10 || (v.whatsapp && digits10(v.whatsapp).length !== 10)) return setMsg({ kind: "err", text: t("errMobile") });
    setBusy(true);
    const { error } = await saveSupport(v);
    setBusy(false);
    setMsg(error ? { kind: "err", text: t(errKey(error)) } : { kind: "ok", text: t("savedOk") });
  };
  return (
    <Card title={`☎️ ${t("helpForFarmers")}`} sub={t("helpForFarmersHint")}>
      <Field label={t("helperName")}><Input value={v.name} maxLength={60} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
      <div className="grid2">
        <Field label={t("helperPhone")}><Input type="tel" inputMode="numeric" value={v.phone} maxLength={14} onChange={(e) => setV({ ...v, phone: e.target.value })} /></Field>
        <Field label={t("helperWa")}><Input type="tel" inputMode="numeric" value={v.whatsapp} maxLength={14} onChange={(e) => setV({ ...v, whatsapp: e.target.value })} /></Field>
      </div>
      <Button onClick={save} busy={busy}>{t("save")}</Button>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
    </Card>
  );
}

/** Mandi reports far from the usual price of the same crop + variety (robust check in the database, admins only). */
function Suspicious() {
  const { t, lang } = useT();
  const [rows, setRows] = useState<{ arrival_date: string; market: string; district: string; crop: string; variety: string; modal_price: number; typical: number; ratio: number }[] | null>(null);
  useEffect(() => { supabase.rpc("suspicious_prices", { days: 14 }).then(({ data }) => setRows(data ?? [])); }, []);
  return (
    <Card title={t("susTitle")} sub={t("susSub")}>
      {rows == null ? <Spinner /> : !rows.length ? <p className="muted">{t("susNone")}</p> : (
        <div className="table-wrap"><table className="tbl"><thead><tr><th>{t("date")}</th><th>Market</th><th>Crop</th><th>₹/q</th><th>Usual</th><th>×</th></tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={i}><td>{dayLabel(r.arrival_date, lang, false)}</td><td>{r.market}<div className="muted tiny">{r.district}</div></td><td>{r.crop}<div className="muted tiny">{r.variety}</div></td>
              <td>{inr(r.modal_price)}</td><td>{inr(r.typical)}</td><td className={r.ratio > 1 ? "pos" : "neg"}>{r.ratio}</td></tr>))}</tbody></table></div>)}
    </Card>
  );
}

/** Master data (Part 3.5A): district-by-district market coverage and names in the feed that the master does not know. */
/** Price sources, scheduled jobs (with their real run history), the 10-year backfill and recent failed fetches. */
function Sources() {
  const { t } = useT();
  const [prov, setProv] = useState<Row[] | null>(null);
  const [jobs, setJobs] = useState<Row[]>([]);
  const [back, setBack] = useState<Row[]>([]);
  const [fails, setFails] = useState<Row[]>([]);
  const [busy, setBusy] = useState("");
  const load = useCallback(() => {
    supabase.from("price_providers").select("*").order("priority").then(({ data }) => setProv(data ?? []));
    supabase.from("ingestion_jobs").select("*").order("jobname").then(({ data }) => setJobs(data ?? []));
    supabase.from("backfill_progress").select("*").then(({ data }) => setBack(data ?? []));
    supabase.from("ingestion_log").select("*").or("status.is.null,status.neq.200").order("at", { ascending: false }).limit(50).then(({ data }) => setFails(data ?? []));
  }, []);
  useEffect(load, [load]);
  if (!prov) return <Spinner />;
  const ts = (v: unknown) => (v ? String(v).slice(0, 16).replace("T", " ") : "–");
  return (
    <>
      <Card title={t("srcProviders")}>
        <div className="table-wrap"><table className="tbl small"><thead><tr><th>{t("srcName")}</th><th>{t("srcStatus")}</th><th>{t("srcHealth")}</th><th>{t("srcLastOk")}</th><th>{t("srcLastObs")}</th><th>{t("srcNotes")}</th></tr></thead>
          <tbody>{prov.map((p) => <tr key={p.id}><td><b>{p.name}</b><br /><span className="muted tiny">{p.id}{p.redistributes ? ` · ${t("srcCopies")}: ${p.redistributes}` : ""}</span></td>
            <td>{p.status}</td><td>{p.health}</td><td>{ts(p.last_success)}</td><td>{p.last_observation ?? "–"}</td><td className="tiny">{p.notes}</td></tr>)}</tbody></table></div>
        <Button variant="ghost" onClick={() => download("price_providers.csv", csv(prov))}>⬇ CSV</Button>
      </Card>
      <Card title={t("srcJobs")}>
        <div className="table-wrap"><table className="tbl small"><thead><tr><th>{t("srcJob")}</th><th>{t("srcSchedule")}</th><th>{t("srcLastRun")}</th><th>{t("srcStatus")}</th><th>{t("srcRuns7")}</th><th>{t("srcFailed7")}</th></tr></thead>
          <tbody>{jobs.map((j) => <tr key={j.jobname}><td>{j.jobname}</td><td>{j.schedule} UTC</td><td>{ts(j.last_run)}</td><td>{j.last_status ?? "–"}</td><td>{j.runs_7d ?? 0}</td><td>{j.failed_7d ?? 0}</td></tr>)}</tbody></table></div>
      </Card>
      <Card title={t("srcBackfill")}>
        {back.map((b) => <p key={b.job} className="small"><b>{b.job}</b>: {b.done} / {b.days} {t("srcDays")} · {b.todo} {t("srcTodo")} · {b.given_up} {t("srcGivenUp")} · {b.rows_stored ?? 0} {t("srcRows")} · {t("srcOldest")} {b.oldest_done ?? "–"}</p>)}
      </Card>
      <Card title={t("srcFails")}>
        {fails.length ? <ul className="list">{fails.map((f) => <li key={f.id} className="small">{ts(f.at)} · {f.kind} {f.day ?? ""} · {f.status ?? "–"} · {f.error}</li>)}</ul> : <p className="muted small">{t("srcNoFails")}</p>}
        <Button variant="ghost" disabled={!!busy} onClick={async () => { setBusy("r"); await supabase.rpc("admin_retry_failed"); setBusy(""); load(); }}>{t("srcRetry")}</Button>
      </Card>
    </>);
}

function MasterData() {
  const { t } = useT();
  const [cov, setCov] = useState<Row[] | null>(null);
  const [rev, setRev] = useState<Row[] | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; key: Key } | null>(null);
  const load = useCallback(() => {
    supabase.from("district_market_coverage").select("*").order("name").then(({ data }) => setCov(data ?? []));
    fetchAll<Row>((f, t) => supabase.from("master_review").select("*").eq("status", "open").order("last_seen", { ascending: false }).order("id").range(f, t)).then(setRev, () => setRev([]));
  }, []);
  useEffect(load, [load]);
  async function mark(r: Row, status: "resolved" | "ignored") {
    const { error } = await supabase.from("master_review").update({ status }).eq("id", r.id);
    setMsg(error ? { kind: "err", key: errKey(error) } : { kind: "ok", key: "saved" }); load();
  }
  const sum = (k: string) => (cov ?? []).reduce((a, r) => a + Number(r[k] ?? 0), 0);
  const cols = ["committees", "yards", "sub_yards", "other_markets", "reporting_latest_day", "historical_only", "committees_without_price_source", "mandals"];
  return (<>
    <Card title={t("mdCovTitle")} sub={t("mdCovSub")}>
      {cov == null ? <Spinner /> : (
        <div className="table-wrap"><table className="tbl"><thead><tr><th>{t("district")}</th>{cols.map((c) => <th key={c}>{t(`md_${c}` as Key)}</th>)}</tr></thead>
          <tbody>{cov.map((r) => <tr key={r.lgd_code}><td>{r.name}<div className="muted tiny">LGD {r.lgd_code}</div></td>{cols.map((c) => <td key={c}>{r[c]}</td>)}</tr>)}
            <tr><td><b>{t("all")}</b> ({cov.length})</td>{cols.map((c) => <td key={c}><b>{sum(c)}</b></td>)}</tr></tbody></table></div>)}
      <Button variant="ghost" onClick={() => cov && download("district_market_coverage.csv", csv(cov))}>⬇ CSV</Button>
    </Card>
    <Card title={t("mdRevTitle")} sub={t("mdRevSub")}>
      {msg && <Notice kind={msg.kind}>{t(msg.key)}</Notice>}
      {rev == null ? <Spinner /> : !rev.length ? <p className="muted">{t("uaNone")}</p> : (
        <ul className="list">{rev.map((r) => (
          <li key={r.id} className="item"><div className="item-h static"><div className="grow">
            <b>{r.value}</b> <span className="muted small">· {t(`mdk_${r.kind}` as Key)}</span>
            <div className="muted tiny">{JSON.stringify(r.detail)}</div>
            <div className="row-btns"><button className="link" onClick={() => mark(r, "resolved")}>{t("mdResolved")}</button>
              <button className="link" onClick={() => mark(r, "ignored")}>{t("discIgnore")}</button></div></div></div></li>))}</ul>)}
    </Card>
  </>);
}

/** Measurement system admin: (1) quotes that look like a reporting-unit change (kept out of the app while open or
 *  confirmed); (2) trading-unit rules with source and dates. Rules are ended (valid_to), never deleted, so the history
 *  of what a "bag" meant on a given day stays. Every change is logged (change_history). */
function Units() {
  const { t, lang } = useT();
  const { session } = useAuth();
  const [flags, setFlags] = useState<Row[] | null>(null);
  const [status, setStatus] = useState("open");
  const [rules, setRules] = useState<Row[] | null>(null);
  const [edit, setEdit] = useState<Row | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; key: Key } | null>(null);
  const loadFlags = useCallback(() => { setFlags(null); supabase.rpc("unit_anomaly_list", { p_status: status }).then(({ data }) => setFlags(data ?? [])); }, [status]);
  const loadRules = useCallback(() => { supabase.from("unit_rules").select("*").order("commodity").order("valid_from", { ascending: false }).then(({ data }) => setRules(data ?? [])); }, []);
  useEffect(loadFlags, [loadFlags]);
  useEffect(loadRules, [loadRules]);
  async function review(r: Row, st: "unit_change" | "genuine") {
    const { error } = await supabase.from("unit_anomalies").update({ status: st, reviewed_by: session!.user.id, reviewed_at: new Date().toISOString() })
      .match({ arrival_date: r.arrival_date, market: r.market, commodity: r.commodity, variety: r.variety, grade: r.grade });
    setMsg(error ? { kind: "err", key: errKey(error) } : { kind: "ok", key: "saved" }); loadFlags();
  }
  async function saveRule() {
    if (!edit) return;
    const kg = Number(edit.net_kg);
    if (!String(edit.commodity ?? "").trim() || !(kg > 0 && kg <= 500)) return setMsg({ kind: "err", key: "urNeedKg" });
    if (String(edit.source ?? "").trim().length < 3) return setMsg({ kind: "err", key: "urNeedSource" });
    const row = { commodity: String(edit.commodity).trim(), unit: edit.unit ?? "bag", net_kg: kg, market: String(edit.market ?? "").trim() || null,
      district: String(edit.district ?? "").trim() || null, basis: edit.basis ?? "admin", source: String(edit.source).trim(),
      source_url: String(edit.source_url ?? "").trim() || null, valid_from: edit.valid_from || new Date().toISOString().slice(0, 10), verified: !!edit.verified };
    const { error } = await supabase.from("unit_rules").insert(row);
    if (error) return setMsg({ kind: "err", key: errKey(error) });
    setMsg({ kind: "ok", key: "saved" }); setEdit(null); loadRules();
  }
  async function patchRule(r: Row, patch: Row) {
    const { error } = await supabase.from("unit_rules").update(patch).eq("id", r.id);
    setMsg(error ? { kind: "err", key: errKey(error) } : { kind: "ok", key: "saved" }); loadRules();
  }
  const today = new Date().toISOString().slice(0, 10);
  return (<>
    <Card title={t("uaTitle")} sub={t("uaSub")}>
      {msg && <Notice kind={msg.kind}>{t(msg.key)}</Notice>}
      <Select value={status} onChange={(e) => setStatus(e.target.value)}>
        {["open", "unit_change", "genuine", "all"].map((x) => <option key={x} value={x}>{t(`ua_${x}` as Key)}</option>)}</Select>
      {flags == null ? <Spinner /> : !flags.length ? <p className="muted">{t("uaNone")}</p> : (
        <div className="table-wrap"><table className="tbl"><thead><tr><th>{t("date")}</th><th>Market</th><th>Crop</th><th>₹</th><th>Usual</th><th>{t("uaGuess")}</th><th /></tr></thead>
          <tbody>{flags.map((r, i) => (
            <tr key={i}><td>{dayLabel(r.arrival_date, lang, false)}</td><td>{r.market}</td><td>{r.commodity}<div className="muted tiny">{r.variety}</div></td>
              <td>{inr(Number(r.modal_price))}</td><td>{inr(Math.round(Number(r.series_median)))}</td><td>{r.guess}<div className="muted tiny">{r.status}</div></td>
              <td><div className="row-btns">
                {r.status !== "unit_change" && <button className="link" onClick={() => review(r, "unit_change")}>{t("uaKeepOut")}</button>}
                {r.status !== "genuine" && <button className="link" onClick={() => review(r, "genuine")}>{t("uaGenuine")}</button>}
              </div></td></tr>))}</tbody></table></div>)}
    </Card>
    <Card title={t("urTitle")} sub={t("urSub")}>
      {edit ? (
        <div className="var-edit">
          <div className="grid2">
            <Field label={t("crop")}><Input value={edit.commodity ?? ""} onChange={(e) => setEdit({ ...edit, commodity: e.target.value })} /></Field>
            <Field label={t("unitWhat")}><Select value={edit.unit ?? "bag"} onChange={(e) => setEdit({ ...edit, unit: e.target.value })}>
              {PACKAGES.filter((u) => u !== "custom").map((u) => <option key={u} value={u}>{u}</option>)}</Select></Field>
            <Field label={t("unitPackKg")}><Input type="number" inputMode="decimal" value={edit.net_kg ?? ""} onChange={(e) => setEdit({ ...edit, net_kg: e.target.value })} /></Field>
            <Field label={t("urFrom")}><Input type="date" value={edit.valid_from ?? today} onChange={(e) => setEdit({ ...edit, valid_from: e.target.value })} /></Field>
            <Field label="Market"><Input value={edit.market ?? ""} placeholder={t("urAnyMarket")} onChange={(e) => setEdit({ ...edit, market: e.target.value })} /></Field>
            <Field label="District"><Input value={edit.district ?? ""} placeholder={t("urAnyDistrict")} onChange={(e) => setEdit({ ...edit, district: e.target.value })} /></Field>
          </div>
          <Field label={t("urBasis")}><Select value={edit.basis ?? "admin"} onChange={(e) => setEdit({ ...edit, basis: e.target.value })}>
            {["official", "published", "farmer_reports", "admin"].map((b) => <option key={b} value={b}>{b}</option>)}</Select></Field>
          <Field label={t("urSource")} hint={t("urSourceHint")}><Input value={edit.source ?? ""} maxLength={400} onChange={(e) => setEdit({ ...edit, source: e.target.value })} /></Field>
          <Field label={t("urUrl")}><Input value={edit.source_url ?? ""} placeholder="https://" onChange={(e) => setEdit({ ...edit, source_url: e.target.value })} /></Field>
          <label className="chk"><input type="checkbox" checked={!!edit.verified} onChange={(e) => setEdit({ ...edit, verified: e.target.checked })} /> {t("urVerified")}</label>
          <div className="row-btns"><Button onClick={saveRule}>{t("save")}</Button><Button variant="ghost" onClick={() => setEdit(null)}>{t("cancel")}</Button></div>
        </div>
      ) : <Button variant="ghost" onClick={() => setEdit({ unit: "bag", basis: "admin", valid_from: today })}>＋ {t("urAdd")}</Button>}
      {rules == null ? <Spinner /> : !rules.length ? <p className="muted">{t("urNone")}</p> : (
        <ul className="list">{rules.map((r) => (
          <li key={r.id} className="item"><div className="item-h static">
            <div className="grow"><b>{r.commodity}: {r.net_kg} kg {r.unit}</b> · {r.market || r.district || "AP"}
              {!r.verified && <span className="muted"> ({t("urUnverified")})</span>}
              <div className="muted small">{r.valid_from} → {r.valid_to ?? t("urNow")} · {r.basis} · {r.source}</div>
              <div className="row-btns">
                {!r.verified && <button className="link" onClick={() => patchRule(r, { verified: true })}>{t("urVerify")}</button>}
                {!r.valid_to && <button className="link" onClick={() => patchRule(r, { valid_to: today })}>{t("urEnd")}</button>}
              </div></div>
          </div></li>))}</ul>)}
    </Card>
  </>);
}

/** Admins add, rename (English/Telugu), give mandi spellings to, or hide crop varieties. Every change is kept in the history. */
function Varieties() {
  const { t } = useT();
  const [crops, setCrops] = useState<string[]>([]);
  const [crop, setCrop] = useState("Paddy");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [edit, setEdit] = useState<Row | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; key: Key } | null>(null);
  useEffect(() => { import("../lib/data").then(({ loadIndex }) => loadIndex().then((i) => setCrops(i.crops.map((c) => c.name).sort()))); }, []);
  const load = useCallback(async () => {
    let data: Row[] | null = null, error: unknown = null;
    try { data = await fetchAll<Row>((f, t) => supabase.from("crop_varieties").select("*").eq("crop", crop).order("sort").order("key").range(f, t)); } catch (e) { error = e; }
    if (error) setMsg({ kind: "err", key: errKey(error) }); setRows(data ?? []);
  }, [crop]);
  useEffect(() => { setRows(null); setEdit(null); load(); }, [load]);
  async function save() {
    if (!edit) return;
    setMsg(null);
    const name_en = String(edit.name_en ?? "").trim(), name_te = String(edit.name_te ?? "").trim();
    if (!name_en || !name_te) return setMsg({ kind: "err", key: "varNeedNames" });
    const aliases = String(edit.aliasText ?? "").split(",").map((x: string) => x.trim()).filter(Boolean);
    const key = edit.key || name_en.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const row = { crop, key, name_en, name_te, aliases, active: edit.active !== false, sort: edit.sort ?? (rows?.length ?? 0) + 1, updated_at: new Date().toISOString() };
    const { error } = edit.key ? await supabase.from("crop_varieties").update(row).eq("crop", crop).eq("key", edit.key) : await supabase.from("crop_varieties").insert(row);
    if (error) return setMsg({ kind: "err", key: errKey(error) });
    try { localStorage.removeItem("varietyCatalog"); } catch { /* ignore */ }
    setMsg({ kind: "ok", key: "saved" }); setEdit(null); load();
  }
  return (
    <Card title={t("varTab")} sub={t("varAdminSub")}>
      <Field label={t("crop")}><Select value={crop} onChange={(e) => setCrop(e.target.value)}>{crops.map((c) => <option key={c} value={c}>{c}</option>)}</Select></Field>
      {msg && <Notice kind={msg.kind}>{t(msg.key)}</Notice>}
      {edit && (
        <div className="var-edit">
          <div className="grid2">
            <Field label={t("varNameEn")}><Input value={edit.name_en ?? ""} onChange={(e) => setEdit({ ...edit, name_en: e.target.value })} /></Field>
            <Field label={t("varNameTe")}><Input value={edit.name_te ?? ""} onChange={(e) => setEdit({ ...edit, name_te: e.target.value })} /></Field>
          </div>
          <Field label={t("varAliases")} hint={t("varAliasesHint")}><Input value={edit.aliasText ?? ""} onChange={(e) => setEdit({ ...edit, aliasText: e.target.value })} /></Field>
          <label className="chk"><input type="checkbox" checked={edit.active !== false} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> {t("varActive")}</label>
          <div className="row-btns"><Button onClick={save}>{t("save")}</Button><Button variant="ghost" onClick={() => setEdit(null)}>{t("cancel")}</Button></div>
        </div>
      )}
      {!edit && <Button variant="ghost" onClick={() => setEdit({ active: true, aliasText: "" })}>＋ {t("varAdd")}</Button>}
      {rows === null ? <Spinner /> : (
        <ul className="list">{rows.map((r) => (
          <li key={r.key} className="item"><div className="item-h static">
            <div className="grow"><b>{r.name_en}</b> · {r.name_te}{r.active ? "" : <span className="muted"> ({t("varHidden")})</span>}
              <div className="muted small">{(r.aliases ?? []).join(", ") || "—"}</div></div>
            <button className="link" onClick={() => setEdit({ ...r, aliasText: (r.aliases ?? []).join(", ") })}>{t("edit")}</button>
          </div></li>))}</ul>
      )}
    </Card>
  );
}

/** Who changed varieties, bag sizes, storage rents and settings, with before and after. */
function History({ who }: { who: Record<string, string> }) {
  const { t, lang } = useT();
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => { supabase.from("change_history").select("*").order("at", { ascending: false }).limit(200).then(({ data }) => setRows(data ?? [])); }, []);
  const diff = (o: Row | null, n: Row | null) => {
    if (!o) return t("histAdded"); if (!n) return t("histDeleted");
    return Object.keys(n).filter((k) => k !== "updated_at" && k !== "reviewed_at" && JSON.stringify(o[k]) !== JSON.stringify(n[k]))
      .map((k) => `${k}: ${JSON.stringify(o[k])} → ${JSON.stringify(n[k])}`).join("; ") || "—";
  };
  return (
    <Card title={t("histTab")} sub={t("histSub")}>
      {rows === null ? <Spinner /> : !rows.length ? <p className="muted">{t("nothingHere")}</p> : (
        <ul className="list">{rows.map((r) => (
          <li key={r.id} className="item"><div className="item-h static"><div className="grow">
            <b>{r.tbl}</b> · {r.row_key ?? ""} <span className="muted small">{dayLabel(String(r.at).slice(0, 10), lang)} · {who[r.by_user] ?? (r.by_user ? "?" : "system")}</span>
            <div className="small hist-diff">{diff(r.old_row, r.new_row)}</div></div></div></li>))}</ul>
      )}
    </Card>
  );
}

/** Coverage matrix: every catalogue variety with its price availability, history, sources, forecast eligibility and
 *  what the daily recovery job found. Plus names the feeds reported that the catalogue does not know yet. */
function Coverage() {
  const { t, lang } = useT();
  const [crops, setCrops] = useState<string[]>([]);
  const [crop, setCrop] = useState("Paddy");
  const [only, setOnly] = useState<"all" | "gaps">("all");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [cells, setCells] = useState<Row[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [disc, setDisc] = useState<Row[]>([]);
  useEffect(() => { supabase.from("catalogue_commodities").select("crop").order("crop").then(({ data }) => setCrops((data ?? []).map((r) => r.crop))); }, []);
  useEffect(() => {
    setRows(null); setOpen(null);
    fetchAll<Row>((f, t) => supabase.from("variety_coverage_summary").select("*").eq("crop", crop).order("n_obs", { ascending: false }).order("variety_key").range(f, t)).then(setRows, () => setRows([]));
    supabase.from("discovered_names").select("*").eq("status", "new").order("n", { ascending: false }).limit(50).then(({ data }) => setDisc(data ?? []));
  }, [crop]);
  useEffect(() => {
    if (!open) return setCells([]);
    fetchAll<Row>((f, t) => supabase.from("variety_coverage").select("*").eq("crop", crop).eq("variety_key", open).order("last_date", { ascending: false }).order("market").order("district").range(f, t)).then(setCells, () => setCells([]));
  }, [open, crop]);
  const shown = (rows ?? []).filter((r) => only === "all" || !r.current_price);
  const csv = () => {
    const cols = ["crop", "variety_key", "name_en", "catalogue_status", "current_price", "n_obs", "first_date", "last_date", "districts", "markets", "sources", "completeness", "n_weeks", "forecast_eligibility", "recovery_status", "recovery_detail"];
    const esc = (v: unknown) => `"${String(Array.isArray(v) ? v.join("; ") : v ?? "").replace(/"/g, '""')}"`;
    const text = [cols.join(","), ...(rows ?? []).map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" })); a.download = `coverage-${crop}.csv`; a.click();
  };
  const n = rows?.length ?? 0, cur = rows?.filter((r) => r.current_price).length ?? 0, hist = rows?.filter((r) => !r.current_price && r.n_obs > 0).length ?? 0;
  return (
    <>
      <Card title={t("covTab")} sub={t("covSub")}>
        <div className="grid2">
          <Field label={t("crop")}><Select value={crop} onChange={(e) => setCrop(e.target.value)}>{crops.map((c) => <option key={c} value={c}>{c}</option>)}</Select></Field>
          <Field label={t("covShow")}><Select value={only} onChange={(e) => setOnly(e.target.value as "all" | "gaps")}>
            <option value="all">{t("covAll")}</option><option value="gaps">{t("covGaps")}</option></Select></Field>
        </div>
        {rows && <p className="small">{t("covCounts", { n, cur, hist, none: n - cur - hist })}</p>}
        <Button variant="ghost" onClick={csv}>⬇ {t("covCsv")}</Button>
        {rows === null ? <Spinner /> : (
          <div className="table-wrap"><table className="tbl cov">
            <thead><tr><th>{t("varLabel")}</th><th>{t("covNow")}</th><th>{t("covObs")}</th><th>{t("covLast")}</th><th>{t("covForecast")}</th><th>{t("covRecovery")}</th></tr></thead>
            <tbody>{shown.map((r) => (
              <tr key={r.variety_key} className={open === r.variety_key ? "on" : ""} onClick={() => setOpen(open === r.variety_key ? null : r.variety_key)}>
                <td><b>{r.name_en}</b>{r.needs_review && <span className="muted tiny"> · {t("covReview")}</span>}<div className="muted tiny">{r.catalogue_status} · {(r.sources ?? []).join(", ") || "—"}</div></td>
                <td className={r.current_price ? "pos" : "neg"}>{r.current_price ? "✓" : "✗"}</td>
                <td>{r.n_obs}<div className="muted tiny">{r.districts}d · {r.markets}m</div></td>
                <td>{r.last_date ? dayLabel(r.last_date, lang, false) : "—"}<div className="muted tiny">{r.completeness}</div></td>
                <td className="small">{r.forecast_eligibility}<div className="muted tiny">{r.n_weeks} wk</div></td>
                <td className="small">{r.recovery_status ?? "—"}<div className="muted tiny">{r.recovery_detail ?? ""}</div></td>
              </tr>))}</tbody></table></div>)}
        {open && cells.length > 0 && (
          <div className="table-wrap"><table className="tbl">
            <thead><tr><th>District</th><th>Mandi</th><th>{t("covObs")}</th><th>{t("covLast")}</th><th>₹/q</th><th>{t("covNow")}</th></tr></thead>
            <tbody>{cells.map((c, i) => (<tr key={i}><td>{c.district}</td><td>{c.market}</td><td>{c.n_obs}</td><td>{c.last_date ? dayLabel(c.last_date, lang, false) : "—"}</td>
              <td>{c.last_modal ? inr(c.last_modal) : "—"}</td><td>{c.current_price ? "✓" : ""}</td></tr>))}</tbody></table></div>)}
      </Card>
      <Card title={t("discTitle")} sub={t("discSub")}>
        {!disc.length ? <p className="muted">{t("nothingHere")}</p> : (
          <ul className="list">{disc.map((d, i) => (
            <li key={i} className="item"><div className="item-h static"><div className="grow">
              <b>{d.kind === "commodity" ? d.commodity : `${d.crop}: ${d.variety}`}</b>
              <div className="muted small">{d.kind} · {d.state} · {d.n}× · {dayLabel(d.first_seen, lang, false)} → {dayLabel(d.last_seen, lang, false)}</div></div>
              <button className="link" onClick={() => supabase.from("discovered_names").update({ status: "ignored" }).match({ kind: d.kind, state: d.state, commodity: d.commodity, variety: d.variety })
                .then(() => setDisc(disc.filter((x) => x !== d)))}>{t("discIgnore")}</button>
            </div></li>))}</ul>)}
      </Card>
    </>
  );
}
