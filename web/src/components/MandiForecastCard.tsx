import { useEffect, useState } from "react";
import { Card } from "./ui";
import { useT } from "../lib/i18n";
import { inr } from "../lib/format";
import { loadMandiForecasts } from "../lib/data";
import { pickMandiForecast, type MandiForecasts } from "../lib/mandiForecast";

/** One short card: the tested forecast for the farmer's own mandi (or mandi + variety). Shown only when that series
 *  passed its own test; it is an estimate, labelled as such, never the current quote. */
export function MandiForecastCard({ crop, market, spellings, varietyLabel, marketLabel }: { crop: string; market?: string; spellings?: string[] | null; varietyLabel?: string; marketLabel?: string }) {
  const { t } = useT();
  const [all, setAll] = useState<MandiForecasts | null>(null);
  useEffect(() => { let on = true; loadMandiForecasts().then((x) => on && setAll(x)); return () => { on = false; }; }, []);
  const s = pickMandiForecast(all, crop, market, spellings);
  if (!s) return null;
  const hs = Object.keys(s.fc).map(Number).sort((a, b) => a - b);
  const m = marketLabel || s.market;
  // one sentence in rupees ("may stay near ₹22,000"); the ranges and test notes are for experts
  const f0 = s.fc[String(hs[0])];
  const move = f0.mid - s.last_price;
  const lead = Math.abs(move) < Math.max(20, 0.01 * s.last_price) ? t("fcStayNear", { p: inr(f0.mid) })
    : t(move > 0 ? "fcMayRise" : "fcMayFall", { p: inr(f0.mid) });
  return (
    <Card className="mandi-fc" title={s.level === "variety" ? t("mfTitleVar", { m, v: varietyLabel || s.variety || "" }) : t("mfTitle", { m })}>
      <div className="mv-lead"><b className="blk">{lead}</b><span className="muted small blk">{t(hs[0] <= 7 ? "mfWeek" : "mfMonth")}</span></div>
      <details className="more-sec expert"><summary>{t("forExpertsShort")}</summary>
      <ul className="list">{hs.map((h) => { const f = s.fc[String(h)]; return (
        <li key={h} className="item price-row"><div><b>{t(h <= 7 ? "mfWeek" : "mfMonth")}</b></div>
          <div className="right"><b>{inr(f.lo)} – {inr(f.hi)}</b><div className="muted tiny">{t("mfMid", { p: inr(f.mid) })} · {t("perQuintal")}</div></div></li>); })}</ul>
      <p className="muted tiny">{t("mfNote", { d: s.last_date, p: inr(s.last_price) })}</p>
      </details>
    </Card>
  );
}
