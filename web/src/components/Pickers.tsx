import { useEffect, useState } from "react";
import { cropMatches } from "../lib/translit";
import { useT, storageLabel, groupLabel } from "../lib/i18n";
import { cropIcon, STORAGE_ICON } from "../lib/crops";
import { canSpeak, isNative, openVoiceInstall, platform, speak } from "../lib/speak";
import type { CropMeta } from "../lib/data";

/** Crop chooser with pictures: shows the chosen crop; tap "Change" to see all crops as big tiles, in groups
 *  (the farmer's own crops first), with a search box for the long list. */
const GROUP_ORDER = ["Cereal", "Pulse", "Oilseed", "Spice", "Fibre", "Sugar", "Plantation", "Bulb and tuber", "Vegetable", "Fruit", "Flower", "Medicinal", "Other"];

export function CropPicker({ crops, value, onChange, favourites = [] }: { crops: CropMeta[]; value: string; onChange: (c: string) => void; favourites?: string[] }) {
  const { t, lang } = useT();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const name = (c: CropMeta) => (lang === "te" ? c.te : c.name);
  const cur = crops.find((c) => c.name === value) ?? crops[0];
  if (!cur) return null;
  if (!open) return (
    <button type="button" className="crop-current" onClick={() => { setQ(""); setOpen(true); }} aria-label={`${t("yourCrop")}: ${name(cur)}. ${t("change")}`}>
      <span className="crop-ic big" aria-hidden>{cropIcon(cur.name)}</span>
      <span className="crop-nm"><b>{name(cur)}</b>{lang === "te" && <small>{cur.name}</small>}</span>
      <span className="chg">{t("change")}</span>
    </button>
  );
  const needle = q.trim().toLowerCase();
  const shown = needle ? crops.filter((c) => cropMatches(q, c.name, c.te)) : crops;
  const mine = shown.filter((c) => favourites.includes(c.name));
  const groups = GROUP_ORDER.map((g) => [g, shown.filter((c) => c.group === g && !mine.includes(c))] as const)
    .concat([["Other", shown.filter((c) => !GROUP_ORDER.includes(c.group) && !mine.includes(c))] as const])
    .filter(([, list]) => list.length);
  const tile = (c: CropMeta) => (
    <button type="button" key={c.slug} role="option" aria-selected={c.name === value} className={`tile ${c.name === value ? "on" : ""}`}
            onClick={() => { onChange(c.name); setOpen(false); }}>
      <span className="crop-ic" aria-hidden>{cropIcon(c.name)}</span><span>{name(c)}</span>
      {c.tier === "prices" && <small className="tile-tag">{t(c.outlook_h?.length ? "outlookTag" : "noForecastTag")}</small>}
    </button>);
  return (
    <div className="picker">
      {crops.length > 12 && (
        <input className="inp crop-search" type="search" value={q} onChange={(e) => setQ(e.target.value)}
               placeholder={`🔍 ${t("searchCrop")}`} aria-label={t("searchCrop")} />
      )}
      <div role="listbox" aria-label={t("allCrops")}>
        {mine.length > 0 && <><div className="tile-h">{t("myCrops")}</div><div className="tiles">{mine.map(tile)}</div></>}
        {groups.map(([g, list], i) => (
          <div key={g + i}><div className="tile-h">{groupLabel(t, g)}</div><div className="tiles">{list.map(tile)}</div></div>))}
        {!shown.length && <p className="muted">{t("noCropMatch")}</p>}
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
const fmtLoss = (x: number) => (x < 0.1 ? x.toFixed(3) : x < 1 ? x.toFixed(2) : x.toFixed(1)).replace(/\.?0+$/, "") || "0";

export function StoragePicker({ options, value, onChange, rentOnly = false }: { options: Record<string, [number, number, number]>; value: string; onChange: (s: string) => void; rentOnly?: boolean }) {
  const { t } = useT();
  return (
    <div className="choices" role="radiogroup">
      {Object.entries(options).filter(([n]) => !n.startsWith("No costs")).map(([n, [loss, rent]]) => (
        <button type="button" key={n} role="radio" aria-checked={n === value} className={`choice ${n === value ? "on" : ""}`} onClick={() => onChange(n)}>
          <span className="choice-ic" aria-hidden>{STORAGE_ICON[n] ?? "📦"}</span>
          <span><b>{storageLabel(t, n)}</b><small>{rentOnly ? t("stRentOnly", { rent }) : t("stLoss", { loss: fmtLoss(loss), rent })}</small></span>
        </button>))}
    </div>
  );
}

/** "Listen" button: reads the advice aloud. If the phone has no voice for the language, the button stays and explains
 *  how to install it (farmers who cannot read depend on it), with a button that opens the voice install screen on Android. */
export function Listen({ text }: { text: string }) {
  const { t, lang } = useT();
  const [help, setHelp] = useState(false);
  useEffect(() => setHelp(false), [lang]);
  const language = t(lang === "te" ? "langTe" : "langEn");
  const tap = async () => {
    if (await canSpeak(lang)) { setHelp(false); speak(text, lang).catch(() => setHelp(true)); }
    else setHelp(true);
  };
  return (
    <div className="listen-wrap">
      <button type="button" className="listen" onClick={tap}>🔊 {t("listen")}</button>
      {help && (
        <div className="voice-help" role="status">
          <b>{t("noVoiceTitle", { language })}</b>
          <p className="small">{t(({ ios: "noVoiceTextIos", mac: "noVoiceTextMac", windows: "noVoiceTextWin" } as const)[platform() as "ios"] ?? "noVoiceText", { language })}</p>
          {isNative() && platform() === "android" && <button type="button" className="btn btn-ghost" onClick={() => openVoiceInstall()}>⬇️ {t("openVoice")}</button>}
        </div>
      )}
    </div>
  );
}
