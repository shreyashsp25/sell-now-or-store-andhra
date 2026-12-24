// "How much crop do you have?": amount + its own unit (independent of the price display unit), the net weight of one
// package when the unit is a bag / crate / box, and an optional section for mixed package weights, empty-package
// weight and loose crop. All arithmetic is in lib/quantity.ts; this file only collects the farmer's entry.
import { useEffect, useState } from "react";
import { useT } from "../lib/i18n";
import { PACK_SIZES, baseOf, convertEntry, qtyKind, qtyUnits, tidy, entryValue, type QtyEntry } from "../lib/quantity";
import { UNIT_NAMES } from "../lib/units";
import { inr } from "../lib/format";

// unit names in the dropdown (plural in English, as farmers say them)
const OPT: Record<string, [string, string]> = {
  g: ["grams", "గ్రాములు"], kg: ["kg", "కిలోలు"], quintal: ["quintals", "క్వింటాళ్లు"], tonne: ["tonnes", "టన్నులు"],
  bag: ["bags", "బస్తాలు"], sack: ["sacks", "సంచులు"], gunny: ["gunny bags", "గోనె సంచులు"], crate: ["crates", "క్రేట్లు"],
  box: ["boxes", "పెట్టెలు"], carton: ["cartons", "అట్టపెట్టెలు"], basket: ["baskets", "బుట్టలు"], bale: ["bales", "బేళ్లు"],
  custom: ["packages", "ప్యాకెట్లు"], piece: ["pieces", "ఒక్కొక్కటి"], dozen: ["dozens", "డజన్లు"], hundred: ["hundreds", "వందలు"],
  thousand: ["thousands", "వేలు"],
};
const STEP: Record<string, number> = { g: 100, kg: 50, quintal: 5, tonne: 0.5 };
/** Pieces in one count unit (for the "total" line). */
const WEIGHT_G: Record<string, number> = { g: 1, kg: 1000, quintal: 100000, tonne: 1000000 };

export function QtyPicker({ crop, value, onChange, perQuintal, packKg, onPackKg, hintKg }: {
  crop: string; value: QtyEntry; onChange: (q: QtyEntry) => void;
  perQuintal?: number | null;                         // the price in use, for "total estimated value" (rupees per quintal)
  packKg: Record<string, number>; onPackKg: (u: string, kg: number) => void;   // remembered package weights for this crop
  hintKg?: (u: string) => number | undefined;          // a sourced package size (unit rule / published bag size)
}) {
  const { t, lang } = useT();
  const te = lang === "te";
  const [hold, setHold] = useState<{ u: string; grams: number } | null>(null);   // physical amount kept while a weight is chosen
  const [typed, setTyped] = useState<string | null>(null);   // what the farmer is typing (may be empty while editing)
  // a change made elsewhere (unit, package weight, +/−) replaces what was being typed
  useEffect(() => { setTyped((x) => (x !== null && x !== "" && (Number(x) === value.n || Number(x) < 0) ? x : null)); }, [value.n, value.u, value.kg]);
  const [custom, setCustom] = useState(false);
  const units = qtyUnits(crop);
  const more = units.more.filter((u) => !units.main.includes(u));
  const main = [...units.main, ...more].includes(value.u) ? units.main : [value.u, ...units.main];
  const negative = typed !== null && typed.trim() !== "" && Number(typed) < 0;
  const kind = qtyKind(value.u);
  const needsKg = kind === "package";
  const countUnit = kind === "count";
  const b = baseOf(value);
  const name = (u: string) => OPT[u]?.[te ? 1 : 0] ?? UNIT_NAMES[u]?.[te ? 1 : 0] ?? u;
  const one = (u: string) => UNIT_NAMES[u]?.[te ? 1 : 0] ?? u;

  const setN = (n: number) => { setHold(null); onChange({ ...value, n: Math.max(0, tidy(n)) }); };
  function setUnit(u: string) {
    if (u === value.u) return;
    const k = qtyKind(u);
    const kg = k === "package" ? packKg[u] ?? hintKg?.(u) : k === "count" ? packKg[u] : undefined;
    const grams = b.kind === "weight" ? b.grams : hold?.grams ?? null;
    if (grams != null) {
      const per = k === "weight" ? WEIGHT_G[u] : kg != null ? Math.round(kg * 1000) : null;
      if (per) { setHold(null); onChange({ n: tidy(grams / per), u, ...(k !== "weight" && kg != null ? { kg } : {}) }); return; }
      // the weight of one package is not known: keep the physical amount and convert once a weight is chosen
      // (the amount box stays empty meanwhile, so 60 quintals is never shown as 60 bags)
      setHold({ u, grams }); onChange({ n: 0, u }); return;
    }
    const conv = convertEntry(value, u, kg);          // count <-> count, volume <-> volume
    setHold(null);
    onChange(conv ?? { n: 0, u });                    // nothing to convert from: the farmer types the amount
  }
  function setKg(kg: number | undefined) {
    if (kg != null && !(kg > 0 && kg <= 2000)) return;
    if (kg != null) onPackKg(value.u, kg);
    if (kg != null && hold && hold.u === value.u) { onChange({ ...value, kg, n: tidy(hold.grams / Math.round(kg * 1000)) }); setHold(null); return; }
    const next: QtyEntry = { ...value }; if (kg == null) delete next.kg; else next.kg = kg;
    onChange(next);
  }
  const lots = value.lots ?? [];
  const setLots = (l: { n: number; kg: number }[]) => onChange({ ...value, lots: l.length ? l : undefined });
  const step = STEP[value.u] ?? 5;
  const val = b.kind === "weight" && perQuintal ? entryValue(perQuintal, value) : null;
  const holding = !!hold && hold.u === value.u;
  const kgFmt = (x: number) => x.toLocaleString("en-IN", { maximumFractionDigits: 3 });

  return (
    <div className="qty-pick">
      <div className="stepper qty-stepper">
        <button type="button" aria-label="−" onClick={() => setN(value.n - step > 0 ? value.n - step : value.n)}>−</button>
        <label>
          <input type="number" inputMode="decimal" min={0} step="any" value={typed ?? (holding || !(value.n > 0) ? "" : value.n)} placeholder="0" aria-label={t("qtyWord")}
            aria-invalid={negative || undefined}
            onKeyDown={(e) => { if (e.key === "-" || e.key === "e" || e.key === "E") e.preventDefault(); }}   // no minus quantities
            onChange={(e) => { const s = e.target.value; setTyped(s); const v = Number(s); if (s !== "" && Number.isFinite(v) && v >= 0) setN(Math.min(v, 10000000)); else if (v < 0) setN(0); }}
            onBlur={() => { if (negative) return; if (typed !== null && typed.trim() === "" && value.n > 0) setN(0); setTyped(null); }} />   {/* a box left empty means no amount, not the old one */}
        </label>
        <button type="button" aria-label="+" onClick={() => setN(value.n + step)}>+</button>
      </div>
      <label className="qty-unit">
        <select value={value.u} onChange={(e) => setUnit(e.target.value)} aria-label={t("qtyUnit")}>
          {main.map((u) => <option key={u} value={u}>{name(u)}</option>)}
          {more.length > 0 && <optgroup label={t("qtyOtherUnits")}>{more.filter((u) => !main.includes(u)).map((u) => <option key={u} value={u}>{name(u)}</option>)}</optgroup>}
        </select>
      </label>

      {(needsKg || countUnit) && (
        <div className="qty-kg">
          <div className="lbl lbl-light">{needsKg ? (value.u === "bag" ? t("qtyPerBag") : t("qtyPerPack", { unit: one(value.u) })) : t("qtyPerCount", { unit: one(value.u) })}</div>
          <label className="qty-unit">
            <select value={custom || (value.kg != null && !(PACK_SIZES as readonly number[]).includes(value.kg)) ? "custom" : value.kg ?? ""}
              aria-label={needsKg ? t("qtyPerBag") : t("qtyPerCount", { unit: one(value.u) })}
              onChange={(e) => { if (e.target.value === "custom") { setCustom(true); return; } setCustom(false); setKg(e.target.value === "" ? undefined : Number(e.target.value)); }}>
              <option value="">{needsKg ? t("qtyChooseKg") : t("qtyNoKg")}</option>
              {needsKg && PACK_SIZES.map((k) => <option key={k} value={k}>{k} {t("kgWord")}</option>)}
              <option value="custom">{t("unitOtherKg")}</option>
            </select>
          </label>
          {(custom || (value.kg != null && !(PACK_SIZES as readonly number[]).includes(value.kg)) || (countUnit && value.kg == null && custom)) && (
            <label className="unit-kg">
              <input type="number" inputMode="decimal" min={0.001} step="any" value={value.kg ?? ""} placeholder={t("unitKgPh")} aria-label={t("unitOtherKg")}
                onChange={(e) => { const v = Number(e.target.value); if (e.target.value === "") setKg(undefined); else if (v > 0) setKg(v); }} />
              <span>{t("kgWord")}</span>
            </label>)}
        </div>)}

      {negative && <p className="field-err qty-neg" role="alert">{t("qtyNegative")}</p>}
      <p className="qty-total" aria-live="polite">
        {negative ? t("qtyEnterHint")
          : !(value.n > 0) && !holding ? t("qtyEnterHint")
          : holding || b.kind === "unknown" && b.why === "needKg" ? t("qtyNeedKg", { unit: one(value.u) })
          : b.kind === "weight" ? t("qtyTotal", { kg: kgFmt(b.grams / 1000), q: kgFmt(b.grams / 100000) })
          : b.kind === "count" ? t("qtyTotalCount", { n: kgFmt(b.pieces) })
          : t("qtyInvalid")}
        {val != null && value.n > 0 && <><br /><b>{t("qtyValue", { v: inr(val) })}</b>{perQuintal != null && <span className="muted tiny qty-at"> {t("qtyAt", { p: inr(perQuintal) })}</span>}</>}
      </p>
      {b.kind === "count" && perQuintal != null && <p className="muted tiny">{t("qtyCountNoValue", { unit: one(value.u) })}</p>}

      {needsKg && (
        <details className="qty-adv">
          <summary>{t("qtyAdvanced")}</summary>
          <label className="unit-kg"><span>{t("qtyTare")}</span>
            <input type="number" inputMode="decimal" min={0} step="any" value={value.tareKg ?? ""} aria-label={t("qtyTare")}
              onChange={(e) => { const v = Number(e.target.value); const n = { ...value }; if (e.target.value === "" || v === 0) delete n.tareKg; else if (v > 0) n.tareKg = v; onChange(n); }} />
            <span>{t("kgWord")}</span></label>
          {lots.map((l, i) => (
            <div className="qty-lot" key={i}>
              <input type="number" inputMode="decimal" min={0} step="any" value={l.n} aria-label={t("qtyLotN")}
                onChange={(e) => setLots(lots.map((x, j) => (j === i ? { ...x, n: Math.max(0, Number(e.target.value) || 0) } : x)))} />
              <span>{name(value.u)} ×</span>
              <input type="number" inputMode="decimal" min={0.001} step="any" value={l.kg} aria-label={t("qtyLotKg")}
                onChange={(e) => { const v = Number(e.target.value); if (v > 0) setLots(lots.map((x, j) => (j === i ? { ...x, kg: v } : x))); }} />
              <span>{t("kgWord")}</span>
              <button type="button" className="link" onClick={() => setLots(lots.filter((_, j) => j !== i))}>{t("qtyRemove")}</button>
            </div>))}
          <button type="button" className="btn btn-ghost" onClick={() => setLots([...lots, { n: 1, kg: 50 }])}>+ {t("qtyMoreLots")}</button>
          <label className="unit-kg"><span>{t("qtyLoose")}</span>
            <input type="number" inputMode="decimal" min={0} step="any" value={value.looseKg ?? ""} aria-label={t("qtyLoose")}
              onChange={(e) => { const v = Number(e.target.value); const n = { ...value }; if (e.target.value === "" || v === 0) delete n.looseKg; else if (v > 0) n.looseKg = v; onChange(n); }} />
            <span>{t("kgWord")}</span></label>
          <p className="muted tiny">{t("unitNeverGuess")}</p>
        </details>)}
    </div>
  );
}
