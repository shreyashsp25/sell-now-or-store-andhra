// "Variety: BPT 5204 ▼" — one line on Today. Tapping it opens a simple list: search, "I don't know my variety",
// favourites, recently chosen, then every variety of the crop with the kind of price the app has for it.
// No variety is ever hidden because it has little data; varieties without a price say so.
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useT, type Key } from "../lib/i18n";
import { inr, dayLabel, tooOld } from "../lib/format";
import { cropMatches } from "../lib/translit";
import {
  UNNAMED_KEY, favVarieties, priceTier, recentVarieties, rememberVariety, toggleFavVariety, varietyStatus,
  type PriceTier, type VarietyPrice, type VarietyStatus, LABEL_KINDS } from "../lib/varieties";

const TIER_KEY: Record<PriceTier, Key> = { exact: "tierExact", nearby: "tierNearby", last: "tierLast", "other-state": "tierOtherState", none: "tierNone" };

export function useVarietyStatus(crop: string | undefined) {
  const [st, setSt] = useState<Record<string, VarietyStatus>>({});
  useEffect(() => { let on = true; setSt({}); if (crop) varietyStatus(crop).then((x) => on && setSt(x)); return () => { on = false; }; }, [crop]);
  return st;
}

/** Prices are per quintal in the data; `fmt` shows them in the farmer's chosen price unit, always with the unit named,
 *  so a variety's own quote is never read next to a converted all-varieties price without its unit (Part 3.5C.1). */
export type PriceFmt = (perQuintal: number) => string;
export const perQ: PriceFmt = (x) => `${inr(x)} / q`;
export function tierLine(t: (k: Key, v?: Record<string, string | number>) => string, lang: "en" | "te", tier: PriceTier, v: VarietyPrice | undefined, s: VarietyStatus | undefined, distName: (d: string) => string, fmt: PriceFmt = perQ) {
  switch (tier) {
    case "exact": return `${fmt(v!.price!)} · ${t("tierExact")} · ${dayLabel(v!.date!, lang, false)}`;
    case "nearby": return `${fmt(v!.price!)} · ${t("tierNearby")} · ${dayLabel(v!.date!, lang, false)}`;
    case "last": return `${fmt(s!.last_modal!)} · ${t("tierLast")} · ${dayLabel(s!.last_date!, lang)}${s!.last_district ? ` · ${distName(s!.last_district)}` : ""}`;
    case "other-state": return `${fmt(s!.ref_modal!)} · ${t("tierOtherState")}: ${s!.ref_state} · ${dayLabel(s!.ref_date!, lang, false)}`;
    default: return t("tierNone");
  }
}

export function VarietyPicker({ crop, vps, selected, onSelect, status, distName, fmt = perQ }: {
  crop: string; vps: VarietyPrice[]; selected: string | null; onSelect: (key: string | null) => void;
  status: Record<string, VarietyStatus>; distName: (d: string) => string; fmt?: PriceFmt;
}) {
  const { t, lang } = useT();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [fav, setFav] = useState<string[]>(() => favVarieties(crop));
  const [recent, setRecent] = useState<string[]>(() => recentVarieties(crop));
  useEffect(() => { setFav(favVarieties(crop)); setRecent(recentVarieties(crop)); setQ(""); }, [crop]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc); document.body.classList.add("sheet-open");
    return () => { window.removeEventListener("keydown", esc); document.body.classList.remove("sheet-open"); };
  }, [open]);
  const name = (v: Pick<VarietyPrice, "name_en" | "name_te">) => (lang === "te" ? v.name_te : v.name_en);
  const sel = selected ? vps.find((v) => v.key === selected) : undefined;
  const ql = q.trim();
  const match = (v: VarietyPrice) => !ql || cropMatches(ql, v.name_en, v.name_te) || v.spellings.some((s) => s.toLowerCase().includes(ql.toLowerCase()));
  const tierOf = (v: VarietyPrice) => priceTier(v, status[v.key]);
  const rank: Record<PriceTier, number> = { exact: 0, nearby: 1, last: 2, "other-state": 3, none: 4 };
  const sorted = useMemo(() => [...vps].filter((v) => v.key !== UNNAMED_KEY)
    .sort((a, b) => rank[tierOf(a)] - rank[tierOf(b)] || (b.price ?? 0) - (a.price ?? 0) || (status[b.key]?.n_obs ?? 0) - (status[a.key]?.n_obs ?? 0)),
  [vps, status]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (k: string | null) => {
    if (k) { rememberVariety(crop, k); setRecent(recentVarieties(crop)); }
    onSelect(k); setOpen(false); setQ("");
  };
  const row = (v: VarietyPrice, prefix = "") => {
    const tier = tierOf(v);
    return (
      <div key={prefix + v.key} className={`vp-row ${selected === v.key ? "on" : ""} ${tier === "none" ? "off" : ""}`}>
        <button type="button" className="vp-main" role="radio" aria-checked={selected === v.key} onClick={() => pick(v.key)}>
          <b>{name(v)}</b>
          {v.kind && v.kind !== "cultivar" && v.kind !== "unresolved" && <span className="muted tiny">{t(`vk_${v.kind}` as Key)}</span>}
          <span className={`muted tiny tier-${tier}`}>{tierLine(t, lang, tier, v, status[v.key], distName, fmt)}</span>
        </button>
        <button type="button" className={`vp-fav ${fav.includes(v.key) ? "on" : ""}`} aria-pressed={fav.includes(v.key)}
          aria-label={t(fav.includes(v.key) ? "varUnfav" : "varFav")} onClick={() => setFav(toggleFavVariety(crop, v.key))}>{fav.includes(v.key) ? "★" : "☆"}</button>
      </div>);
  };
  const favRows = sorted.filter((v) => fav.includes(v.key));
  const recentRows = recent.map((k) => sorted.find((v) => v.key === k)).filter((v): v is VarietyPrice => !!v && !fav.includes(v.key));
  // market labels (grain class, grade, form, brand, size) without a recent price go to a folded section
  const isLabel = (v: VarietyPrice) => !!v.kind && LABEL_KINDS.includes(v.kind) && v.price == null;
  // without a search: only varieties with some verified price (today, recent, last ever, other state); those with
  // none fold away (still found by search), so nobody scrolls past a hundred empty rows
  // a variety whose only price is more than a year old (some chilli "last prices" are from 2005) folds away too
  const stale = (v: VarietyPrice) => tierOf(v) === "last" && !!status[v.key]?.last_date && tooOld(status[v.key]!.last_date!);
  const list = sorted.filter((v) => match(v) && (ql ? true : !isLabel(v) && tierOf(v) !== "none" && !stale(v)));
  const labels = ql ? [] : sorted.filter(isLabel);
  const unpriced = ql ? [] : sorted.filter((v) => !isLabel(v) && (tierOf(v) === "none" || stale(v)));
  const label = sel ? name(sel) : <><span className="lbl-long">{t("varDontKnow")}</span><span className="lbl-short">{t("varAnyShort")}</span></>;
  const selTier = sel ? tierOf(sel) : null;

  return (
    <div className="vp">
      <button type="button" className="vp-current" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className="muted small">{t("varLabel")}</span>
        <b>{label}</b><span aria-hidden>▼</span>
      </button>
      {sel && selTier && <div className={`muted tiny vp-sub tier-${selTier}`}>{tierLine(t, lang, selTier, sel, status[sel.key], distName, fmt)}</div>}
      {open && createPortal(
        <div className="sheet-bg" onClick={() => setOpen(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label={t("varTitle")} onClick={(e) => e.stopPropagation()}>
            <div className="sheet-h"><b>{t("varTitle")}</b><button type="button" className="link" onClick={() => setOpen(false)}>{t("close")}</button></div>
            <input className="var-search" type="search" value={q} autoFocus onChange={(e) => setQ(e.target.value)} placeholder={t("varSearch")} aria-label={t("varSearch")} />
            <div className="sheet-body" role="radiogroup">
              {!ql && (
                <button type="button" role="radio" aria-checked={!selected} className={`vp-dk ${!selected ? "on" : ""}`} onClick={() => pick(null)}>
                  <b>{t("varDontKnow")}</b><span className="muted tiny">{t("varDontKnowSub")}</span>
                </button>)}
              {!ql && favRows.length > 0 && <><div className="vp-h">★ {t("varFavs")}</div>{favRows.map((v) => row(v, "f"))}</>}
              {!ql && recentRows.length > 0 && <><div className="vp-h">{t("varRecent")}</div>{recentRows.map((v) => row(v, "r"))}</>}
              <div className="vp-h">{ql ? t("varResults", { n: list.length }) : t("varAllList", { n: list.length })}</div>
              {list.map((v) => row(v))}
              {unpriced.length > 0 && (
                <details className="vp-labels vp-unpriced">
                  <summary>{t("varUnpricedHead", { n: unpriced.length })}</summary>
                  <p className="muted tiny">{t("varUnpricedNote")}</p>
                  {unpriced.map((v) => row(v, "u"))}
                </details>)}
              {labels.length > 0 && (
                <details className="vp-labels">
                  <summary>{t("varLabelsHead", { n: labels.length })}</summary>
                  <p className="muted tiny">{t("varLabelsNote")}</p>
                  {labels.map((v) => row(v, "l"))}
                </details>)}
              {ql && !list.length && <p className="muted small">{t("varNone")}</p>}
              <p className="muted tiny">{t("varTierNote")}</p>
            </div>
          </div>
        </div>, document.body)}
    </div>
  );
}

export { TIER_KEY };
