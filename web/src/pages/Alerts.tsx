// Price alerts screen (farmer and buyer tabs): the shared AlertCard for the user's current crop, plus any alert hits.
import { useEffect, useState } from "react";
import { useT } from "../lib/i18n";
import { useRole } from "../lib/roles";
import { useSelection } from "../lib/selection";
import { loadIndex, type Index } from "../lib/data";
import { loadMaster, type Master } from "../lib/geo";
import { Card, Spinner } from "../components/ui";
import { CropPicker } from "../components/Pickers";
import { AlertCard, AlertHits } from "../components/Market";

export default function Alerts() {
  const { t, lang } = useT();
  const { role } = useRole();
  const [sel, setSel] = useSelection();
  const [idx, setIdx] = useState<Index | null>(null);
  useEffect(() => { loadIndex().then(setIdx).catch(() => undefined); }, []);
  const bizKey = `biz:${role}:crop`;
  const [crop, setCropState] = useState<string>(() => {
    if (role === "farmer") return sel.crop ?? "Paddy";
    try { return JSON.parse(localStorage.getItem(bizKey) || "null") ?? "Paddy"; } catch { return "Paddy"; }
  });
  const setCrop = (c: string) => { setCropState(c); if (role === "farmer") setSel({ crop: c }); else try { localStorage.setItem(bizKey, JSON.stringify(c)); } catch { /* private mode */ } };
  // the district the user chose (Home or business screens): alerts watch it by default, not "any mandi in Andhra"
  const [master, setMaster] = useState<Master | null>(null);
  useEffect(() => { loadMaster().then(setMaster).catch(() => undefined); }, []);
  const bizPlace = (() => { try { return JSON.parse(localStorage.getItem(`biz:${role}:place`) || "null") as string | null; } catch { return null; } })();
  const lgd = role === "farmer" ? sel.place ?? null : bizPlace ?? sel.place ?? null;
  const place = master && lgd ? master.districts.find((d) => d.lgd === lgd) ?? null : null;
  if (!idx) return <Spinner label={t("loading")} />;
  const meta = idx.crops.find((c) => c.name === crop);
  const name = (c: string) => (lang === "te" ? idx.crops.find((x) => x.name === c)?.te ?? c : c);
  return (
    <div className="stack">
      <AlertHits cropName={name} />
      <Card className="inputs chalk"><h2 className="chalk-h">{t("navAlerts")}</h2><CropPicker crops={idx.crops} value={crop} onChange={setCrop} /></Card>
      {meta && <AlertCard crop={crop} cropName={name(crop)} variety={null} varietyName="" uc={{ u: "quintal" }} unitOk nowQ={null}
        district={place?.lgd ?? null} districtName={place ? (lang === "te" ? place.te || place.name : place.name) : ""} />}
    </div>
  );
}
