// "Show price per": kg / quintal / tonne / bag of N kg / crate or box of N kg; remembered per crop.
import { useEffect, useState } from "react";
import { useT, type Key } from "../lib/i18n";
import { UNIT_NAMES, cropUnits } from "../lib/units";
import { supabase, configured } from "../lib/supabase";

export interface ReportedSize { district: string; market: string; unit: string; net_kg: number; n: number }
const sizeCache = new Map<string, Promise<ReportedSize[]>>();
/** Bag / crate / box sizes that at least 2 farmers reported for this crop (approved by an admin). */
export function reportedSizes(crop: string): Promise<ReportedSize[]> {
  if (!configured) return Promise.resolve([]);
  if (!sizeCache.has(crop))
    sizeCache.set(crop, Promise.resolve(supabase.rpc("unit_sizes", { p_crop: crop })).then(({ data }) => (data as ReportedSize[]) ?? []).catch(() => []));
  return sizeCache.get(crop)!;
}

export interface UnitChoice { u: string; kg?: number }
export const unitLabel = (c: UnitChoice, lang: "en" | "te") => {
  const n = UNIT_NAMES[c.u]?.[lang === "te" ? 1 : 0] ?? c.u;
  return c.kg ? (lang === "te" ? `${c.kg} కిలోల ${n}` : `${c.kg} kg ${n}`) : n;
};

export function UnitPicker({ crop, value, onChange, district }: { crop: string; value: UnitChoice; onChange: (c: UnitChoice) => void; district?: string }) {
  const { t, lang } = useT();
  const cu = cropUnits(crop);
  const [sizes, setSizes] = useState<ReportedSize[]>([]);
  useEffect(() => { let on = true; reportedSizes(crop).then((x) => on && setSizes(x)); return () => { on = false; }; }, [crop]);
  const here = sizes.filter((x) => x.unit === value.u).sort((a, b) => Number(b.district === district) - Number(a.district === district) || b.n - a.n).slice(0, 4);
  if (!cu.offer.length) return null;
  const pkg = value.u === "bag" || value.u === "crate" || value.u === "box";
  return (
    <div className="unit-pick">
      <div className="muted small">{t("unitShowPer")}</div>
      <div className="unit-chips" role="radiogroup" aria-label={t("unitShowPer")}>
        {cu.offer.map((u) => (
          <button key={u} type="button" role="radio" aria-checked={value.u === u} className={`chip ${value.u === u ? "on" : ""}`}
            onClick={() => onChange(u === "bag" || u === "crate" || u === "box" ? { u, kg: value.u === u ? value.kg : u === "bag" ? cu.bagHint?.kg : undefined } : { u })}>
            {UNIT_NAMES[u][lang === "te" ? 1 : 0]}
          </button>
        ))}
      </div>
      {pkg && (
        <label className="unit-kg">
          <span>{t(value.u === "bag" ? "unitBagKg" : "unitPackKg")}</span>
          <input type="number" inputMode="decimal" min={1} max={500} step="0.5" value={value.kg ?? ""} placeholder={t("unitKgPh")}
            onChange={(e) => { const v = Number(e.target.value); onChange({ u: value.u, kg: e.target.value === "" || !(v > 0) ? undefined : Math.min(v, 500) }); }} />
          <span>{t("kgWord")}</span>
        </label>
      )}
      {pkg && here.length > 0 && (
        <div className="unit-told">
          <span className="muted tiny">{t("unitTold")}</span>
          {here.map((x, i) => (
            <button key={i} type="button" className={`chip small ${value.kg === x.net_kg ? "on" : ""}`} onClick={() => onChange({ u: value.u, kg: x.net_kg })}>
              {x.net_kg} {t("kgWord")} · {x.market || x.district} ({t("unitToldN", { n: x.n })})
            </button>))}
        </div>
      )}
      {value.u === "bag" && cu.bagHint && <p className="muted tiny">{t(cu.bagHint.note as Key)}</p>}
      {pkg && !value.kg && <p className="muted tiny">{t("unitNeedKg")}</p>}
    </div>
  );
}
