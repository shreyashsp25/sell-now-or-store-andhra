// "Show price per": one compact button ("80 kg bag ▼  ₹2,400") that opens a sheet with weights, the crop's usual
// packages (sizes 20-100 kg or any typed weight) and, when known, the package size used at the farmer's market
// (sourced rule) or reported by farmers. The choice is remembered per crop by the caller (sel.units).
// Packages never convert without a weight; the label always shows the weight in use.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useT, type Key } from "../lib/i18n";
import { UNIT_NAMES, PACKAGES, PACK_SIZES, cropUnits, isPackage, pickRule, convertPrice, steps, unit as mkUnit, rupees, type UnitRule } from "../lib/units";
import { supabase, configured } from "../lib/supabase";
import { inr } from "../lib/format";

export interface ReportedSize { district: string; market: string; unit: string; net_kg: number; n: number }
const sizeCache = new Map<string, Promise<ReportedSize[]>>();
/** Package sizes that at least 2 farmers reported for this crop (approved by an admin). */
export function reportedSizes(crop: string): Promise<ReportedSize[]> {
  if (!configured) return Promise.resolve([]);
  if (!sizeCache.has(crop))
    sizeCache.set(crop, Promise.resolve(supabase.rpc("unit_sizes", { p_crop: crop })).then(({ data }) => (data as ReportedSize[]) ?? []).catch(() => []));
  return sizeCache.get(crop)!;
}
const ruleCache = new Map<string, Promise<UnitRule[]>>();
/** Verified trading-unit rules for a crop (public.unit_rules; each has a source and dates). */
export function unitRules(crop: string): Promise<UnitRule[]> {
  if (!configured) return Promise.resolve([]);
  if (!ruleCache.has(crop))
    ruleCache.set(crop, Promise.resolve(supabase.from("unit_rules").select("commodity,unit,net_kg,pieces,district,market,variety_key,valid_from,valid_to,verified,source,source_url")
      .eq("commodity", crop).eq("verified", true)).then(({ data }) => ((data ?? []) as UnitRule[]).map((r) => ({ ...r, net_kg: r.net_kg == null ? null : Number(r.net_kg) }))).catch(() => []));
  return ruleCache.get(crop)!;
}

export interface UnitChoice { u: string; kg?: number }
export const unitLabel = (c: UnitChoice, lang: "en" | "te") => {
  const n = UNIT_NAMES[c.u]?.[lang === "te" ? 1 : 0] ?? c.u;
  return c.kg ? (lang === "te" ? `${c.kg} కిలోల ${n}` : `${c.kg} kg ${n}`) : n;
};
const today = () => new Date().toISOString().slice(0, 10);

export function UnitPicker({ crop, value, onChange, district, market, priceQ, priceNote }: {
  crop: string; value: UnitChoice; onChange: (c: UnitChoice) => void; district?: string; market?: string; priceQ?: number;
  priceNote?: string;                  // what the price beside the unit is, when it is not the chosen variety's own
}) {
  const { t, lang } = useT();
  const cu = cropUnits(crop);
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const [sizes, setSizes] = useState<ReportedSize[]>([]);
  const [rules, setRules] = useState<UnitRule[]>([]);
  useEffect(() => { let on = true; reportedSizes(crop).then((x) => on && setSizes(x)); unitRules(crop).then((x) => on && setRules(x)); return () => { on = false; }; }, [crop]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc); document.body.classList.add("sheet-open");
    return () => { window.removeEventListener("keydown", esc); document.body.classList.remove("sheet-open"); };
  }, [open]);
  if (!cu.offer.length) return null;
  const L = (u: string) => UNIT_NAMES[u]?.[lang === "te" ? 1 : 0] ?? u;
  const ruleFor = (u: string) => pickRule(rules, { commodity: crop, unit: u, district, market, day: today() });
  const startKg = (u: string) => ruleFor(u)?.net_kg ?? (u === "bag" ? cu.bagHint?.kg : undefined);
  const pkg = isPackage(value.u);
  const weights = ["kg", "quintal", "tonne"];
  const packs = cu.offer.filter((u) => isPackage(u));
  const otherPacks = PACKAGES.filter((u) => !packs.includes(u));
  const choose = (u: string) => onChange(isPackage(u) ? { u, kg: value.u === u ? value.kg : startKg(u) } : { u });
  const here = sizes.filter((x) => x.unit === value.u).sort((a, b) => Number(b.district === district) - Number(a.district === district) || b.n - a.n).slice(0, 4);
  const rule = pkg ? ruleFor(value.u) : null;
  const target = mkUnit(value.u, value.kg);
  const shown = priceQ != null && target ? convertPrice(priceQ, mkUnit("quintal"), target) : null;
  const chip = (u: string) => (
    <button key={u} type="button" role="radio" aria-checked={value.u === u} className={`chip ${value.u === u ? "on" : ""}`} onClick={() => choose(u)}>{L(u)}</button>);

  return (
    <div className="unit-pick">
      <button type="button" className="up-current" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className="muted small">{t("unitShowPer")}</span>
        <b>{pkg && !value.kg ? L(value.u) : unitLabel(value, lang)}</b>
        {shown != null && <span className="up-price">{inr(rupees(shown))}</span>}
        <span aria-hidden>▼</span>
      </button>
      {pkg && !value.kg && <p className="muted tiny">{t("unitNeedKg")}</p>}
      {priceNote && shown != null && <p className="muted tiny up-note">{priceNote}</p>}
      {open && createPortal(
        <div className="sheet-bg" onClick={() => setOpen(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label={t("unitShowPer")} onClick={(e) => e.stopPropagation()}>
            <div className="sheet-h"><b>{t("unitShowPer")}</b><button type="button" className="link" onClick={() => setOpen(false)}>{t("close")}</button></div>
            <div className="sheet-body">
              <div className="muted small">{t("unitWeight")}</div>
              <div className="unit-chips" role="radiogroup" aria-label={t("unitWeight")}>{weights.filter((u) => cu.offer.includes(u)).map(chip)}</div>
              <div className="muted small">{t("unitPackage")}</div>
              <div className="unit-chips" role="radiogroup" aria-label={t("unitPackage")}>
                {packs.map(chip)}
                {more && otherPacks.map(chip)}
                {!more && <button type="button" className="chip ghost" onClick={() => setMore(true)}>{t("unitMorePacks")}</button>}
              </div>
              {pkg && (<>
                <div className="muted small">{t(value.u === "bag" ? "unitBagKg" : "unitPackKg")}</div>
                <div className="unit-chips" role="radiogroup" aria-label={t("unitPackKg")}>
                  {PACK_SIZES.map((k) => (
                    <button key={k} type="button" role="radio" aria-checked={value.kg === k} className={`chip small ${value.kg === k ? "on" : ""}`} onClick={() => onChange({ u: value.u, kg: k })}>{k}</button>))}
                </div>
                <label className="unit-kg">
                  <span>{t("unitOtherKg")}</span>
                  <input type="number" inputMode="decimal" min={0.5} max={500} step="0.5" value={value.kg ?? ""} placeholder={t("unitKgPh")}
                    onChange={(e) => { const v = Number(e.target.value); onChange({ u: value.u, kg: e.target.value === "" || !(v > 0) ? undefined : Math.min(v, 500) }); }} />
                  <span>{t("kgWord")}</span>
                </label>
                {rule?.net_kg != null && (
                  <button type="button" className={`chip small up-rule ${value.kg === rule.net_kg ? "on" : ""}`} onClick={() => onChange({ u: value.u, kg: rule.net_kg! })}>
                    {t("unitRuleHere", { kg: rule.net_kg, unit: L(value.u), place: rule.market || rule.district || "AP" })}
                  </button>)}
                {here.length > 0 && (
                  <div className="unit-told">
                    <span className="muted tiny">{t("unitTold")}</span>
                    {here.map((x, i) => (
                      <button key={i} type="button" className={`chip small ${value.kg === x.net_kg ? "on" : ""}`} onClick={() => onChange({ u: value.u, kg: x.net_kg })}>
                        {x.net_kg} {t("kgWord")} · {x.market || x.district} ({t("unitToldN", { n: x.n })})
                      </button>))}
                  </div>)}
                {value.u === "bag" && cu.bagHint && <p className="muted tiny">{t(cu.bagHint.note as Key)}</p>}
                <p className="muted tiny">{t("unitNeverGuess")}</p>
              </>)}
              <button type="button" className="btn btn-primary" onClick={() => setOpen(false)} disabled={pkg && !value.kg}>{t("unitDone")}</button>
            </div>
          </div>
        </div>, document.body)}
    </div>
  );
}

/** "How is this worked out?": original quote, per-kg step, chosen unit, and where the package weight came from. */
export function UnitWorking({ priceQ, value, crop, market, district, source }: { priceQ: number; value: UnitChoice; crop: string; market?: string; district?: string; source: string }) {
  const { t, lang } = useT();
  const [rules, setRules] = useState<UnitRule[]>([]);
  useEffect(() => { let on = true; unitRules(crop).then((x) => on && setRules(x)); return () => { on = false; }; }, [crop]);
  const target = mkUnit(value.u, value.kg);
  const st = steps(priceQ, mkUnit("quintal"), target);
  if (!target || !st.length) return null;
  const rule = isPackage(value.u) ? pickRule(rules, { commodity: crop, unit: value.u, district, market, day: today() }) : null;
  const fromRule = rule && rule.net_kg === value.kg;
  const others = (["kg", "quintal", "tonne"] as const).filter((u) => u !== value.u);
  const perKg = st.find((x) => x.k === "perKg")?.price ?? priceQ / 100;
  return (
    <details className="up-work">
      <summary>{t("unitHow")}</summary>
      <ol className="small">
        {st.map((x, i) => (
          <li key={i}>{x.k === "reported" ? t("unitStepReported", { price: inr(x.price), source })
            : x.k === "perKg" ? t("unitStepKg", { price: inr(priceQ), perKg: inr(rupees(x.price)) })
            : t("unitStepTimes", { perKg: inr(rupees(perKg)), kg: x.kg ?? 0, price: inr(rupees(x.price)), unit: unitLabel(value, lang) })}</li>))}
      </ol>
      {isPackage(value.u) && <p className="muted tiny">{fromRule ? t("unitKgFromRule", { source: rule!.source }) : t("unitKgFromYou")}</p>}
      <div className="equiv-list" aria-label={t("unitEquiv")}>{others.map((u) => <span key={u}>{inr(rupees(convertPrice(priceQ, mkUnit("quintal"), mkUnit(u))!))} / {unitLabel({ u }, lang)}</span>)}</div>
    </details>
  );
}
