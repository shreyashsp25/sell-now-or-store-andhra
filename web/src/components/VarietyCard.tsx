// Variety picker with each variety's own mandi price: compare at a glance, tap to use your variety's price.
import { useMemo, useState } from "react";
import { useT } from "../lib/i18n";
import { inr, dayLabel } from "../lib/format";
import { UNNAMED_KEY, type VarietyPrice } from "../lib/varieties";
import { Card } from "./ui";
import { Listen } from "./Pickers";

const SHOW = 6;

export function VarietyCard({ vps, selected, onSelect, cropName, district, distName, allPrice }: {
  vps: VarietyPrice[]; selected: string | null; onSelect: (key: string | null) => void;
  cropName: string; district: string; distName: (d: string) => string; allPrice: number | null;
}) {
  const { t, lang } = useT();
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);
  const [noPriceOpen, setNoPriceOpen] = useState(false);
  const [marketsOpen, setMarketsOpen] = useState(false);
  const name = (v: Pick<VarietyPrice, "name_en" | "name_te">) => (lang === "te" ? v.name_te : v.name_en);
  const priced = vps.filter((v) => v.price != null);
  const unpriced = vps.filter((v) => v.price == null);
  const max = Math.max(1, ...priced.map((v) => v.price ?? 0));
  const ql = q.trim().toLowerCase();
  const match = (v: VarietyPrice) => !ql || v.name_en.toLowerCase().includes(ql) || v.name_te.includes(q.trim()) || v.spellings.some((s) => s.toLowerCase().includes(ql));
  const shown = useMemo(() => {
    const p = priced.filter(match);
    if (ql || all) return p;
    const top = p.slice(0, SHOW);
    const sel = p.find((v) => v.key === selected);
    return sel && !top.includes(sel) ? [...top, sel] : top;
  }, [priced, ql, all, selected]); // eslint-disable-line react-hooks/exhaustive-deps
  const sel = vps.find((v) => v.key === selected) ?? null;
  const where = (v: VarietyPrice) => v.scope === "district" ? distName(district) : t("varAndhra");
  const sayText = sel
    ? sel.price != null ? t("varSay", { variety: name(sel), price: inr(sel.price), place: where(sel), date: dayLabel(sel.date!, lang, false) }) : t("varNoPrice", { variety: name(sel) })
    : t("varSayAll", { crop: cropName });

  return (
    <Card className="variety-card" title={t("varTitle")} sub={t("varSub", { crop: cropName })}>
      {(priced.length + unpriced.length) > SHOW && (
        <input className="var-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("varSearch")} aria-label={t("varSearch")} />
      )}
      <div className="var-list" role="radiogroup" aria-label={t("varTitle")}>
        {!ql && (
          <button type="button" role="radio" aria-checked={!selected} className={`var-row ${!selected ? "on" : ""}`} onClick={() => onSelect(null)}>
            <span className="var-main"><b>{t("varAll")}</b><span className="muted tiny">{t("varAllSub")}</span></span>
            <span className="var-price">{allPrice ? inr(allPrice) : "–"}</span>
          </button>
        )}
        {shown.map((v) => (
          <button key={v.key} type="button" role="radio" aria-checked={selected === v.key} className={`var-row ${selected === v.key ? "on" : ""}`} onClick={() => onSelect(v.key)}>
            <span className="var-main">
              <b>{name(v)}</b>
              <span className="muted tiny">{where(v)} · {dayLabel(v.date!, lang, false)} · {t("varMarkets", { n: v.markets })}</span>
              <span className="var-bar" aria-hidden><i style={{ width: `${Math.max(6, ((v.price ?? 0) / max) * 100)}%` }} /></span>
            </span>
            <span className="var-price">{inr(v.price!)}</span>
          </button>
        ))}
        {!ql && !all && priced.length > SHOW && (
          <button type="button" className="link var-more" onClick={() => setAll(true)}>{t("varShowAll", { n: priced.length })}</button>
        )}
        {ql && !shown.length && !unpriced.some(match) && <p className="muted small">{t("varNone")}</p>}
      </div>

      {unpriced.filter(match).length > 0 && (
        <div className="var-unpriced">
          <button type="button" className="link" aria-expanded={noPriceOpen || !!ql} onClick={() => setNoPriceOpen((x) => !x)}>
            {t("varNoPriceList", { n: unpriced.filter(match).length })} {noPriceOpen || ql ? "▲" : "▼"}
          </button>
          {(noPriceOpen || ql) && (
            <div className="var-list">
              {unpriced.filter(match).map((v) => (
                <button key={v.key} type="button" role="radio" aria-checked={selected === v.key} className={`var-row off ${selected === v.key ? "on" : ""}`} onClick={() => onSelect(v.key)}>
                  <span className="var-main"><b>{name(v)}</b><span className="muted tiny">{t("varNoRecent")}</span></span>
                  <span className="var-price muted">–</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {sel && sel.price != null && sel.latest.length > 0 && (
        <details className="var-markets" open={marketsOpen} onToggle={(e) => setMarketsOpen((e.target as HTMLDetailsElement).open)}>
          <summary>{t("varByMarket", { variety: name(sel) })}</summary>
          {marketsOpen && <ul>
            {sel.latest.slice(0, 15).map((x) => (
              <li key={x.market}>
                <span><b>{x.market}</b><span className="muted tiny"> {x.oldDistrict ? distName(x.oldDistrict) : x.district} · {dayLabel(x.date, lang, false)}</span></span>
                <span className="var-mp">{inr(x.modal)}{x.min && x.max && x.max > x.min ? <span className="muted tiny"> ({inr(x.min)}–{inr(x.max)})</span> : null}</span>
              </li>
            ))}
          </ul>}
        </details>
      )}
      {sel && sel.key === UNNAMED_KEY && <p className="muted tiny">{t("varUnnamedNote")}</p>}
      <p className="muted tiny">{t("varSource")}</p>
      <Listen text={sayText} />
    </Card>
  );
}
