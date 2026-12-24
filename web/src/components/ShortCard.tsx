// Next 1, 2 and 4 weeks: only horizons that beat "the price stays the same" on weeks the model never saw.
// SHAP factors say what moved the model's number; they are not proven causes.
import { useState } from "react";
import { useT, type Key } from "../lib/i18n";
import { inr, dayLabel } from "../lib/format";
import { convertPrice, rupees, unit as mkUnit } from "../lib/units";
import type { ShortDoc } from "../lib/forecast";
import { Card } from "./ui";
import { Listen } from "./Pickers";
import { unitLabel, type UnitChoice } from "./UnitPicker";

const H = ["1", "2", "4"];
const FACTOR_KEY: Record<string, Key> = { level: "shLevel", recent: "shRecent", jumpy: "shJumpy", state: "shState", season: "shSeason", district: "shDistrict" };

export function ShortCard({ short, district, place, uc, unitOk, varietyChosen }: { short: ShortDoc | undefined; district: string; place: string; uc: UnitChoice; unitOk: boolean; varietyChosen: boolean }) {
  const { t, lang } = useT();
  const [open, setOpen] = useState(false);
  if (!short) return null;
  const here = short.district[district];
  const passed = H.filter((h) => short.check[h]?.ok && here?.h[h]);
  const target = unitOk ? mkUnit(uc.u, uc.kg) : null;
  const show = (q: number) => (target ? inr(rupees(convertPrice(q, mkUnit("quintal"), target)!)) : inr(Math.round(q)));
  const unitTxt = target ? unitLabel(uc, lang) : t("quintalWord");
  const hidden = H.filter((h) => !passed.includes(h));
  if (!passed.length) return null;                     // nothing tested here: no card (the main advice already says what is known)
  const first = here!.h[passed[0]];
  // one sentence per period in rupees ("may stay near ₹22,000"); ranges and test numbers are for experts
  const sentence = (h: string) => {
    const it = here!.h[h], p = here!.price * it.mid, pct = (it.mid - 1) * 100;
    return Math.abs(pct) < 1 ? t("fcStayNear", { p: show(p) }) : t(pct > 0 ? "fcMayRise" : "fcMayFall", { p: show(p) });
  };
  const say = passed.map((h) => t("shSay", { w: t(`shW${h}` as Key), p: show(here!.price * here!.h[h].mid), unit: unitTxt })).join(". ");
  return (
    <Card title={t("shTitle")} sub={t("shSub", { place, date: dayLabel(here!.week, lang, false), p: show(here!.price), unit: unitTxt })}>
      <ul className="sh">
        {passed.map((h) => {
          const it = here!.h[h], c = short.check[h];
          const pct = (it.mid - 1) * 100;
          return (
            <li key={h}>
              <div className="sh-top"><span>{t(`shW${h}` as Key)}</span><b className={pct > 1 ? "pos" : pct < -1 ? "neg" : ""}>{sentence(h)}</b></div>
              <details className="more-sec expert"><summary>{t("forExpertsShort")}</summary>
                <div className="muted tiny">{t("shRange", { lo: show(here!.price * it.lo), hi: show(here!.price * it.hi) })}</div>
                <div className="muted tiny">{t("shTested", { dir: Math.round((c.direction ?? 0) * 100), cover: Math.round((c.cover80 ?? 0) * 100), gain: Math.round((c.gain_vs_nochange ?? 0) * 100) })}</div>
              </details>
            </li>);
        })}
      </ul>
      {hidden.length > 0 && <p className="muted tiny">{t("shHidden", { w: hidden.map((h) => t(`shW${h}` as Key)).join(", ") })}</p>}
      {varietyChosen && <p className="muted tiny">{t("shAllVarieties")}</p>}
      {first.why && Object.keys(first.why).length > 0 && (
        <details className="more-sec expert"><summary>{t("forExpertsShort")}</summary>
          <button type="button" className="link why-btn" aria-expanded={open} onClick={() => setOpen((x) => !x)}>📊 {t("shWhyBtn", { w: t(`shW${passed[0]}` as Key) })} {open ? "▲" : "▼"}</button>
          {open && (
            <ul className="why">
              {Object.entries(first.why).map(([f, v]) => (
                <li key={f} className={v > 0 ? "up" : "down"}>{t(FACTOR_KEY[f] ?? "shDistrict")}: <b>{v > 0 ? "+" : "−"}{Math.abs((Math.exp(v) - 1) * 100).toFixed(1)}%</b></li>))}
              <li className="muted tiny">{t("shWhyNote")}</li>
            </ul>)}
        </details>
      )}
      <Listen text={say} />
    </Card>
  );
}
