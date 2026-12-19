// Admin: contributor approval, buyer-offer and receipt verification, private observations (review + CSV import),
// commodity review queue and market-location confirmation (Prompt 2). Admin-only by database policy.
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useT } from "../lib/i18n";
import { fetchAll } from "../lib/paging";
import { Button, Card, Notice } from "./ui";

type Row = Record<string, unknown> & { id?: number };
const s = (x: unknown) => (x == null ? "–" : String(x));

async function openEvidence(path: string) {
  const { data } = await supabase.storage.from("evidence").createSignedUrl(path, 300);
  if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
}

/** CSV with a header line; each row becomes one private observation (unverified, internal only unless stated). */
export function parseObsCsv(text: string): { rows: Row[]; errors: string[] } {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { rows: [], errors: ["need a header line and at least one row"] };
  const split = (l: string) => { const out: string[] = []; let cur = "", q = false;
    for (const ch of l) { if (ch === '"') q = !q; else if (ch === "," && !q) { out.push(cur.trim()); cur = ""; } else cur += ch; }
    out.push(cur.trim()); return out; };
  const head = split(lines[0]).map((h) => h.toLowerCase());
  const need = ["provider_id", "source_url", "observed_date", "commodity", "unit", "price_category", "transaction_status"];
  const miss = need.filter((n) => !head.includes(n));
  if (miss.length) return { rows: [], errors: [`missing columns: ${miss.join(", ")}`] };
  const rows: Row[] = [], errors: string[] = [];
  lines.slice(1).forEach((l, i) => {
    const v = split(l); const r: Row = {};
    head.forEach((h, j) => { if (v[j] !== undefined && v[j] !== "") r[h] = v[j]; });
    for (const k of ["price_min", "price_max", "price_value", "unit_kg"]) if (r[k] != null) { const n = Number(r[k]); if (!Number.isFinite(n) || n < 0) { errors.push(`row ${i + 2}: ${k} not a number`); return; } r[k] = n; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s(r.observed_date))) { errors.push(`row ${i + 2}: observed_date must be YYYY-MM-DD`); return; }
    if (r.price_min == null && r.price_max == null && r.price_value == null) { errors.push(`row ${i + 2}: no price`); return; }
    const kg = r.unit_kg as number | undefined;
    if (kg && kg > 0) {
      const f = 100 / kg;
      if (r.price_min != null) r.price_per_quintal_min = Math.round((r.price_min as number) * f * 100) / 100;
      if (r.price_max != null) r.price_per_quintal_max = Math.round((r.price_max as number) * f * 100) / 100;
      else if (r.price_value != null) r.price_per_quintal_max = r.price_per_quintal_min = Math.round((r.price_value as number) * f * 100) / 100;
    }
    r.channel = r.channel ?? "admin_import"; r.permission = r.permission ?? "internal_only"; r.verification = "unverified";
    r.dedupe_hash = `import|${s(r.provider_id)}|${s(r.observed_date)}|${s(r.commodity)}|${s(r.variety_raw)}|${s(r.location)}|${s(r.price_min)}|${s(r.price_max)}|${s(r.price_value)}`;
    rows.push(r);
  });
  return { rows, errors };
}

export function AdminNetwork() {
  const { t } = useT();
  const [contrib, setContrib] = useState<Row[]>([]);
  const [offers, setOffers] = useState<Row[]>([]);
  const [receipts, setReceipts] = useState<Row[]>([]);
  const [obs, setObs] = useState<Row[]>([]);
  const [queue, setQueue] = useState<Row[]>([]);
  const [geo, setGeo] = useState<Row[]>([]);
  const [csv, setCsv] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const load = async () => {
    const [c, o, r, p, q, g] = await Promise.all([
      supabase.from("contributors").select("*").order("created_at", { ascending: false }).limit(100),
      supabase.from("buyer_offers").select("*").order("created_at", { ascending: false }).limit(100),
      supabase.from("price_reports").select("id,crop,district,market,report_date,price_rs_q,receipt_path,receipt_status,status").neq("receipt_status", "none").order("created_at", { ascending: false }).limit(100),
      fetchAll<Row>((a, b) => supabase.from("market_observations_private").select("id,provider_id,channel,observed_date,commodity,variety_raw,location,price_min,price_max,price_value,unit,price_category,transaction_status,verification,permission,source_url").order("id", { ascending: false }).range(a, b), { max: 300 }),
      supabase.from("commodity_review").select("*").order("decision"),
      supabase.from("market_locations").select("id,market_id,display_name,lat,lon,precision,status,source").eq("status", "candidate").limit(100),
    ]);
    setContrib((c.data ?? []) as Row[]); setOffers((o.data ?? []) as Row[]); setReceipts((r.data ?? []) as Row[]);
    setObs(p); setQueue((q.data ?? []) as Row[]); setGeo((g.data ?? []) as Row[]);
  };
  useEffect(() => { load(); }, []);
  const set = async (table: string, key: string, id: unknown, patch: Row) => {
    const { error } = await supabase.from(table).update(patch).eq(key, id as string);
    setNote(error ? error.message : t("netSaved")); load();
  };
  async function importCsv() {
    const { rows, errors } = parseObsCsv(csv);
    if (errors.length) return setNote(errors.slice(0, 5).join(" · "));
    const { error } = await supabase.from("market_observations_private").upsert(rows, { onConflict: "dedupe_hash", ignoreDuplicates: true });
    setNote(error ? error.message : t("netImported", { n: rows.length })); if (!error) { setCsv(""); load(); }
  }
  async function confirmGeo(g: Row) {
    const r1 = await supabase.from("market_locations").update({ status: "verified", verified_at: new Date().toISOString() }).eq("id", g.id as number);
    const r2 = r1.error ? r1 : await supabase.from("markets").update({ lat: g.lat, lon: g.lon, location_precision: g.precision, location_source: `${s(g.source)} (admin confirmed)` }).eq("id", g.market_id as string);
    setNote(r2.error ? r2.error.message : t("netSaved")); load();
  }
  const pend = (rows: Row[], k = "status") => rows.filter((r) => r[k] === "pending");
  return (
    <div className="stack admin-net">
      {note && <Notice kind="ok">{note}</Notice>}
      <Card title={t("netContrib")} sub={t("netPendingN", { n: pend(contrib).length })}>
        <ul className="list">{contrib.map((c) => (
          <li key={s(c.user_id)} className="item"><div><b>{s(c.org_name)}</b> · {s(c.role)} · {s(c.status)}<div className="muted tiny">{t("bizLicence")}: {s(c.licence_no)} · {s(c.district_lgd)}</div></div>
            <div className="row-btns">{c.status !== "verified" && <Button variant="ghost" onClick={() => set("contributors", "user_id", c.user_id, { status: "verified" })}>{t("netVerify")}</Button>}
              {c.status !== "suspended" && <Button variant="ghost" onClick={() => set("contributors", "user_id", c.user_id, { status: "suspended" })}>{t("netSuspend")}</Button>}</div></li>))}</ul>
      </Card>
      <Card title={t("netOffers")} sub={t("netPendingN", { n: pend(offers).length })}>
        <ul className="list">{offers.map((o) => (
          <li key={s(o.id)} className="item"><div><b>{s(o.crop)}</b> {s(o.variety)} · ₹{s(o.price)}/{s(o.price_unit)} (₹{s(o.price_per_quintal)}/q) · {s(o.status)}
            <div className="muted tiny">{s(o.place)} · {t("bizUntil", { d: s(o.valid_until) })} · {s(o.delivery_terms)} · {s(o.payment_terms)}{o.suspicious_reason ? ` · ⚠ ${s(o.suspicious_reason)}` : ""}{o.dup_of ? ` · dup of #${s(o.dup_of)}` : ""}</div></div>
            <div className="row-btns">{o.evidence_path ? <Button variant="ghost" onClick={() => openEvidence(s(o.evidence_path))}>{t("netEvidence")}</Button> : null}
              {o.status === "pending" && <><Button variant="ghost" onClick={() => set("buyer_offers", "id", o.id, { status: "verified" })}>{t("netVerify")}</Button>
                <Button variant="ghost" onClick={() => set("buyer_offers", "id", o.id, { status: "rejected" })}>{t("netReject")}</Button></>}</div></li>))}</ul>
      </Card>
      <Card title={t("netReceipts")} sub={t("netReceiptsSub")}>
        <ul className="list">{receipts.map((r) => (
          <li key={s(r.id)} className="item"><div><b>{s(r.crop)}</b> · ₹{s(r.price_rs_q)}/q · {s(r.market)} · {s(r.report_date)}<div className="muted tiny">{t("netReceipt")}: {s(r.receipt_status)} · {t("netReport")}: {s(r.status)}</div></div>
            <div className="row-btns">{r.receipt_path ? <Button variant="ghost" onClick={() => openEvidence(s(r.receipt_path))}>{t("netEvidence")}</Button> : null}
              {r.receipt_status === "uploaded" && <><Button variant="ghost" onClick={() => set("price_reports", "id", r.id, { receipt_status: "verified" })}>{t("netVerify")}</Button>
                <Button variant="ghost" onClick={() => set("price_reports", "id", r.id, { receipt_status: "rejected" })}>{t("netReject")}</Button></>}</div></li>))}</ul>
      </Card>
      <Card title={t("netObs")} sub={t("netObsSub", { n: obs.length })}>
        <div className="table-wrap"><table className="tbl"><thead><tr><th>Source</th><th>Date</th><th>Commodity</th><th>Price</th><th>Kind</th><th>Status</th><th /></tr></thead>
          <tbody>{obs.slice(0, 80).map((o) => (
            <tr key={s(o.id)}><td>{s(o.provider_id)} · {s(o.channel)}</td><td>{s(o.observed_date)}</td><td>{s(o.commodity)} {s(o.variety_raw)} · {s(o.location)}</td>
              <td>{o.price_value != null ? s(o.price_value) : `${s(o.price_min)}–${s(o.price_max)}`} / {s(o.unit)}</td><td>{s(o.price_category)}</td><td>{s(o.verification)} · {s(o.permission)}</td>
              <td>{o.verification === "unverified" && <><button className="link" onClick={() => set("market_observations_private", "id", o.id, { verification: "corroborated", reviewed_at: new Date().toISOString() })}>{t("netCorroborate")}</button> · <button className="link" onClick={() => set("market_observations_private", "id", o.id, { verification: "rejected", reviewed_at: new Date().toISOString() })}>{t("netReject")}</button></>}</td></tr>))}</tbody></table></div>
        <details><summary>{t("netImport")}</summary>
          <p className="muted tiny">provider_id,source_url,observed_date,commodity,variety_raw,location,state,price_min,price_max,price_value,unit,unit_kg,price_category,transaction_status,evidence,channel,permission</p>
          <textarea className="input" rows={6} value={csv} onChange={(e) => setCsv(e.target.value)} aria-label={t("netImport")} />
          <Button onClick={importCsv}>{t("netImportBtn")}</Button>
          <p className="muted tiny">{t("netImportNote")}</p>
        </details>
      </Card>
      <Card title={t("netQueue")} sub={t("netQueueSub")}>
        <ul className="list">{queue.map((q) => (
          <li key={s(q.name)} className="item"><div><b>{s(q.name)}</b> · {s(q.decision)}{q.base_crop ? ` ← ${s(q.base_crop)}` : ""}{q.app_crop ? ` → ${s(q.app_crop)}` : ""}<div className="muted tiny">{s(q.basis)}</div></div></li>))}</ul>
      </Card>
      <Card title={t("netGeo")} sub={t("netGeoSub", { n: geo.length })}>
        <ul className="list">{geo.map((g) => (
          <li key={s(g.id)} className="item"><div><b>{s(g.market_id)}</b><div className="muted tiny">{s(g.display_name)} · {s(g.lat)}, {s(g.lon)} · {s(g.precision)}</div></div>
            <div className="row-btns"><a className="btn btn-ghost" href={`https://www.openstreetmap.org/?mlat=${s(g.lat)}&mlon=${s(g.lon)}#map=15/${s(g.lat)}/${s(g.lon)}`} target="_blank" rel="noopener noreferrer">{t("netMap")}</a>
              <Button variant="ghost" onClick={() => confirmGeo(g)}>{t("netVerify")}</Button>
              <Button variant="ghost" onClick={() => set("market_locations", "id", g.id, { status: "rejected" })}>{t("netReject")}</Button></div></li>))}</ul>
      </Card>
    </div>
  );
}
