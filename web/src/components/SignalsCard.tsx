// "What is moving this crop": up to three verified signals (weather in the farmer's own district, international prices,
// production estimates, official policy, the rupee). One plain sentence each; source and date behind "Details".
// Nothing is shown when there is no verified signal.
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useT } from "../lib/i18n";
import { fill, pick, type Signal } from "../lib/signals";
import { Card } from "./ui";

export function SignalsCard({ crop, district, lgd, cropLabel, placeLabel }: { crop: string; district: string | null; lgd: string | null; cropLabel: string; placeLabel: string }) {
  const { t } = useT();
  const [list, setList] = useState<Signal[]>([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    supabase.rpc("market_signals", { p_crop: crop, p_district: district, p_lgd: lgd }).then(({ data, error }) => {
      if (live && !error && Array.isArray(data)) setList(pick(data as Signal[]));
    }, () => undefined);
    return () => { live = false; };
  }, [crop, district, lgd]);
  if (!list.length) return null;
  return (
    <Card title={t("sigTitle")}>
      <ul className="sig-list">
        {list.map((s, i) => (
          <li key={i} className={`sig sig-${s.key}`} data-key={s.key}>
            {fill(t(s.key as never), { ...s.params, crop: cropLabel, district: placeLabel, series: s.params.series === crop ? cropLabel : s.params.series ?? null })}
          </li>
        ))}
      </ul>
      <button type="button" className="link sig-more" onClick={() => setOpen(!open)} aria-expanded={open}>{t(open ? "sigLess" : "sigMore")}</button>
      {open && (
        <ul className="sig-src">
          {list.map((s, i) => <li key={i}>{s.source} · {s.as_of}{s.url ? <> · <a href={s.url} target="_blank" rel="noreferrer">{t("sigOpen")}</a></> : null}</li>)}
        </ul>
      )}
    </Card>
  );
}
