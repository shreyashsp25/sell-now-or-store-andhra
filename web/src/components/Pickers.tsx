import { useEffect, useState } from "react";
import { useT, storageLabel } from "../lib/i18n";
import { CROP_ICON, STORAGE_ICON } from "../lib/crops";
import { canSpeak, speak } from "../lib/speak";
import type { CropMeta } from "../lib/data";

/** Crop chooser with pictures: shows the chosen crop; tap "Change" to see all crops as big tiles. */
export function CropPicker({ crops, value, onChange, favourites = [] }: { crops: CropMeta[]; value: string; onChange: (c: string) => void; favourites?: string[] }) {
  const { t, lang } = useT();
  const [open, setOpen] = useState(false);
  const name = (c: CropMeta) => (lang === "te" ? c.te : c.name);
  const cur = crops.find((c) => c.name === value)!;
  const order = [...crops].sort((a, b) => Number(favourites.includes(b.name)) - Number(favourites.includes(a.name)));
  if (!open) return (
    <button type="button" className="crop-current" onClick={() => setOpen(true)} aria-label={`${t("yourCrop")}: ${name(cur)}. ${t("change")}`}>
      <span className="crop-ic big" aria-hidden>{CROP_ICON[cur.name]}</span>
      <span className="crop-nm"><b>{name(cur)}</b>{lang === "te" && <small>{cur.name}</small>}</span>
      <span className="chg">{t("change")}</span>
    </button>
  );
  return (
    <div>
      <div className="tiles" role="listbox" aria-label={t("allCrops")}>
        {order.map((c) => (
          <button type="button" key={c.slug} role="option" aria-selected={c.name === value} className={`tile ${c.name === value ? "on" : ""}`}
                  onClick={() => { onChange(c.name); setOpen(false); }}>
            <span className="crop-ic" aria-hidden>{CROP_ICON[c.name]}</span><span>{name(c)}</span>
          </button>))}
      </div>
      <button type="button" className="btn btn-plain" onClick={() => setOpen(false)}>{t("close")}</button>
    </div>
  );
}

/** Big − / + buttons for quantity. */
export function Stepper({ value, onChange, step = 5, min = 1, max = 100000, unit }: { value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; unit: string }) {
  const clamp = (v: number) => Math.max(min, Math.min(max, Math.round(v)));
  return (
    <div className="stepper">
      <button type="button" aria-label="−" onClick={() => onChange(clamp(value - step))}>−</button>
      <label><input type="number" inputMode="numeric" value={value} onChange={(e) => onChange(clamp(Number(e.target.value) || min))} aria-label={unit} /><span>{unit}</span></label>
      <button type="button" aria-label="+" onClick={() => onChange(clamp(value + step))}>+</button>
    </div>
  );
}

/** Storage choice as a short list with pictures. */
export function StoragePicker({ options, value, onChange }: { options: Record<string, [number, number, number]>; value: string; onChange: (s: string) => void }) {
  const { t } = useT();
  return (
    <div className="choices" role="radiogroup">
      {Object.entries(options).filter(([n]) => !n.startsWith("No costs")).map(([n, [loss, rent]]) => (
        <button type="button" key={n} role="radio" aria-checked={n === value} className={`choice ${n === value ? "on" : ""}`} onClick={() => onChange(n)}>
          <span className="choice-ic" aria-hidden>{STORAGE_ICON[n] ?? "📦"}</span>
          <span><b>{storageLabel(t, n)}</b><small>{t("stLoss", { loss, rent })}</small></span>
        </button>))}
    </div>
  );
}

/** "Listen" button: reads the advice aloud when the phone has a voice for the language. */
export function Listen({ text }: { text: string }) {
  const { t, lang } = useT();
  const [ok, setOk] = useState(false);
  useEffect(() => { canSpeak(lang).then(setOk); }, [lang]);
  if (!ok) return null;
  return <button type="button" className="listen" onClick={() => speak(text, lang).catch(() => setOk(false))}>🔊 {t("listen")}</button>;
}
