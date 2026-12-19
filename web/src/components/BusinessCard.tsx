// Optional business account (Profile page): traders, commission agents, millers, processors, exporters, wholesalers
// and FPOs (and farmers who want to be verified contributors) can register, then post buyer offers with quantity,
// quality, validity, delivery and payment terms and an optional evidence photo. Nothing is public until an admin
// verifies the account and the offer (database policies and triggers enforce this, not this screen).
import { useEffect, useState } from "react";
import { supabase, errKey } from "../lib/supabase";
import { useT, type Key } from "../lib/i18n";
import { todayIso, inr } from "../lib/format";
import { PACKAGES, UNIT_NAMES } from "../lib/units";
import { Button, Card, Field, Input, Notice, Select } from "./ui";

const ROLES = ["farmer", "trader", "commission_agent", "rice_miller", "processor", "exporter", "wholesaler", "fpo"] as const;
const KG: Record<string, number> = { quintal: 100, kg: 1, tonne: 1000 };
interface Contributor { role: string; org_name: string | null; status: string }
interface Offer { id: number; crop: string; price: number; price_unit: string; unit_kg: number | null; valid_until: string; status: string; suspicious_reason: string | null }

export function BusinessCard({ userId, crops }: { userId: string; crops: { name: string; te: string }[] }) {
  const { t, lang } = useT();
  const [me, setMe] = useState<Contributor | null | undefined>(undefined);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [reg, setReg] = useState({ role: "trader", org_name: "", licence_no: "" });
  const [o, setO] = useState({ crop: crops[0]?.name ?? "Paddy", variety: "", grade: "", quality_terms: "", min_qty: "", qty_unit: "quintal",
    price: "", price_unit: "quintal", unit_kg: "", place: "", valid_until: "", delivery_terms: "", payment_terms: "" });
  const [file, setFile] = useState<File | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; key: Key } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    const { data } = await supabase.from("contributors").select("role,org_name,status").eq("user_id", userId).maybeSingle();
    setMe((data as Contributor) ?? null);
    const r = await supabase.from("buyer_offers").select("id,crop,price,price_unit,unit_kg,valid_until,status,suspicious_reason").eq("user_id", userId).order("created_at", { ascending: false }).limit(20);
    setOffers((r.data ?? []) as Offer[]);
  };
  useEffect(() => { load(); }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function register() {
    setBusy(true); setMsg(null);
    const { error } = await supabase.from("contributors").insert({ user_id: userId, role: reg.role, org_name: reg.org_name.trim() || null, licence_no: reg.licence_no.trim() || null });
    setBusy(false);
    if (error) setMsg({ kind: "err", key: errKey(error) }); else { setMsg({ kind: "ok", key: "bizRegistered" }); load(); }
  }
  async function post() {
    setMsg(null);
    const price = Number(o.price), unitKg = KG[o.price_unit] ?? Number(o.unit_kg);
    if (!(price > 0) || !(unitKg > 0) || !o.valid_until || o.valid_until < todayIso()) return setMsg({ kind: "err", key: "bizCheck" });
    setBusy(true);
    let evidence_path: string | null = null;
    if (file) {
      if (file.size > 5 * 1024 * 1024) { setBusy(false); return setMsg({ kind: "err", key: "bizFileBig" }); }
      evidence_path = `${userId}/offer-${Date.now()}-${file.name.replace(/[^A-Za-z0-9._-]/g, "_")}`;
      const up = await supabase.storage.from("evidence").upload(evidence_path, file, { contentType: file.type });
      if (up.error) { setBusy(false); return setMsg({ kind: "err", key: errKey(up.error) }); }
    }
    const { error } = await supabase.from("buyer_offers").insert({
      crop: o.crop, variety: o.variety.trim() || null, grade: o.grade.trim() || null, quality_terms: o.quality_terms.trim() || null,
      min_qty: o.min_qty ? Number(o.min_qty) : null, qty_unit: o.min_qty ? o.qty_unit : null, price, price_unit: o.price_unit, unit_kg: unitKg,
      place: o.place.trim() || null, valid_until: o.valid_until, delivery_terms: o.delivery_terms.trim() || null, payment_terms: o.payment_terms.trim() || null, evidence_path });
    setBusy(false);
    if (error) setMsg({ kind: "err", key: errKey(error) }); else { setMsg({ kind: "ok", key: "bizPosted" }); setFile(null); load(); }
  }
  const withdraw = async (id: number) => { await supabase.from("buyer_offers").update({ status: "withdrawn" }).eq("id", id); load(); };
  const unitOpts = ["quintal", "kg", "tonne", ...PACKAGES];
  const name = (u: string) => (UNIT_NAMES[u] ?? UNIT_NAMES.custom)[lang === "te" ? 1 : 0];

  if (me === undefined) return null;
  return (
    <Card title={t("bizTitle")} sub={t("bizSub")}>
      {msg && <Notice kind={msg.kind}>{t(msg.key)}</Notice>}
      {me === null ? (
        <div className="form">
          <Field label={t("bizRole")}><Select value={reg.role} onChange={(e) => setReg({ ...reg, role: e.target.value })}>
            {ROLES.map((r) => <option key={r} value={r}>{t(`role_${r}` as Key)}</option>)}</Select></Field>
          <Field label={t("bizOrg")}><Input value={reg.org_name} onChange={(e) => setReg({ ...reg, org_name: e.target.value })} /></Field>
          <Field label={t("bizLicence")}><Input value={reg.licence_no} onChange={(e) => setReg({ ...reg, licence_no: e.target.value })} /></Field>
          <Button onClick={register} disabled={busy}>{t("bizRegister")}</Button>
        </div>
      ) : (
        <>
          <p className="small biz-status" data-status={me.status}>{t("bizStatus", { role: t(`role_${me.role}` as Key), status: t(me.status === "verified" ? "bizVerified" : me.status === "suspended" ? "bizSuspended" : "bizPending") })}</p>
          {me.status !== "suspended" && me.role !== "farmer" && (
            <details className="biz-offer"><summary>{t("bizNewOffer")}</summary>
              <div className="form">
                <Field label={t("crop")}><Select value={o.crop} onChange={(e) => setO({ ...o, crop: e.target.value })}>
                  {crops.map((c) => <option key={c.name} value={c.name}>{lang === "te" ? c.te : c.name}</option>)}</Select></Field>
                <Field label={t("bizVariety")}><Input value={o.variety} onChange={(e) => setO({ ...o, variety: e.target.value })} /></Field>
                <Field label={t("bizQuality")}><Input value={o.quality_terms} placeholder={t("bizQualityPh")} onChange={(e) => setO({ ...o, quality_terms: e.target.value })} /></Field>
                <div className="row2">
                  <Field label={t("bizPrice")}><Input type="number" inputMode="decimal" value={o.price} onChange={(e) => setO({ ...o, price: e.target.value })} /></Field>
                  <Field label={t("bizPer")}><Select value={o.price_unit} onChange={(e) => setO({ ...o, price_unit: e.target.value })}>{unitOpts.map((u) => <option key={u} value={u}>{name(u)}</option>)}</Select></Field>
                </div>
                {!KG[o.price_unit] && <Field label={t("bizUnitKg")}><Input type="number" inputMode="decimal" value={o.unit_kg} onChange={(e) => setO({ ...o, unit_kg: e.target.value })} /></Field>}
                <div className="row2">
                  <Field label={t("bizMinQty")}><Input type="number" inputMode="decimal" value={o.min_qty} onChange={(e) => setO({ ...o, min_qty: e.target.value })} /></Field>
                  <Field label={t("bizPer")}><Select value={o.qty_unit} onChange={(e) => setO({ ...o, qty_unit: e.target.value })}>{unitOpts.map((u) => <option key={u} value={u}>{name(u)}</option>)}</Select></Field>
                </div>
                <Field label={t("bizPlace")}><Input value={o.place} onChange={(e) => setO({ ...o, place: e.target.value })} /></Field>
                <Field label={t("bizValid")}><Input type="date" value={o.valid_until} min={todayIso()} onChange={(e) => setO({ ...o, valid_until: e.target.value })} /></Field>
                <Field label={t("bizDelivery")}><Input value={o.delivery_terms} placeholder={t("bizDeliveryPh")} onChange={(e) => setO({ ...o, delivery_terms: e.target.value })} /></Field>
                <Field label={t("bizPayment")}><Input value={o.payment_terms} placeholder={t("bizPaymentPh")} onChange={(e) => setO({ ...o, payment_terms: e.target.value })} /></Field>
                <Field label={t("bizEvidence")}><input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
                <Button onClick={post} disabled={busy}>{t("bizPost")}</Button>
                <p className="muted tiny">{t("bizReviewNote")}</p>
              </div>
            </details>)}
          {offers.length > 0 && <ul className="list">{offers.map((x) => (
            <li key={x.id} className="item"><div><b>{x.crop}</b> · {inr(x.price)} / {name(x.price_unit)}<div className="muted tiny">{t("bizUntil", { d: x.valid_until })} · {t(`offer_${x.status}` as Key)}{x.suspicious_reason ? ` · ${t("bizFlagged")}` : ""}</div></div>
              {(x.status === "pending" || x.status === "verified") && <button className="link" onClick={() => withdraw(x.id)}>{t("bizWithdraw")}</button>}</li>))}</ul>}
        </>)}
    </Card>
  );
}
