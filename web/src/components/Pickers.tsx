import { useEffect, useState } from "react";
import { cropMatches } from "../lib/translit";
import { useT, storageLabel, groupLabel } from "../lib/i18n";
import { cropIcon, STORAGE_ICON } from "../lib/crops";
import { canSpeak, isNative, openVoiceInstall, platform, speak } from "../lib/speak";
import type { CropMeta } from "../lib/data";
import { inr } from "../lib/format";

/** Crop chooser with pictures: shows the chosen crop; tap "Change" to see all crops as big tiles, in groups
 *  (the farmer's own crops first), with a search box for the long list. */
const GROUP_ORDER = ["Cereal", "Pulse", "Oilseed", "Spice", "Fibre", "Sugar", "Plantation", "Bulb and tuber", "Vegetable", "Fruit", "Flower", "Medicinal", "Other"];

const AP_COMMON = ["Paddy", "Cotton", "Groundnut", "Dry Chillies", "Maize", "Turmeric", "Black Gram", "Green Gram", "Bengal Gram", "Red Gram", "Tomato", "Onion", "Banana"];
const RECENT = "recentCrops";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const SRC: any = typeof window !== "undefined" ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;
const recentCrops = (): string[] => { try { return JSON.parse(localStorage.getItem(RECENT) || "[]"); } catch { return []; } };

/** Compact crop chooser: search first, then recent, my crops, common in Andhra, and every crop by category (all 146 stay searchable). */
export function CropPicker({ crops, value, onChange, favourites = [], local }: { crops: CropMeta[]; value: string; onChange: (c: string) => void; favourites?: string[]; local?: { place: string; crops: string[] } }) {
  const { t, lang } = useT();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [grp, setGrp] = useState<string>("");
  const [all, setAll] = useState(false);
  const name = (c: CropMeta) => (lang === "te" ? c.te : c.name);
  const cur = crops.find((c) => c.name === value) ?? crops[0];
  if (!cur) return null;
  if (!open) return (
    <button type="button" className="crop-current" onClick={() => { setQ(""); setGrp(""); setOpen(true); }} aria-label={`${t("yourCrop")}: ${name(cur)}. ${t("change")}`}>
      <span className="crop-ic big" aria-hidden>{cropIcon(cur.name)}</span>
      <span className="crop-nm"><b>{name(cur)}</b>{lang === "te" && <small>{cur.name}</small>}</span>
      <span className="chg">{t("change")}</span>
    </button>
  );
  const pick = (c: CropMeta) => {
    try { localStorage.setItem(RECENT, JSON.stringify([c.name, ...recentCrops().filter((x) => x !== c.name)].slice(0, 6))); } catch { /* private mode */ }
    onChange(c.name); setOpen(false); setAll(false);
  };
  const byName = (n: string) => crops.find((c) => c.name === n);
  const needle = q.trim();
  const tile = (c: CropMeta) => (
    <button type="button" key={c.slug} role="option" aria-selected={c.name === value} className={`tile ${c.name === value ? "on" : ""} ${isOld(c) ? "old" : ""}`} onClick={() => pick(c)}>
      <span className="crop-ic" aria-hidden>{cropIcon(c.name)}</span><span>{name(c)}{TWIN[c.name] && <small className="twin">{t("twinNote", { other: name(byName(TWIN[c.name]) ?? c) })}</small>}</span>
    </button>);
  const section = (title: string, list: (CropMeta | undefined)[], max: number) => {
    const l = [...new Map(list.filter((c): c is CropMeta => !!c).map((c) => [c.name, c])).values()].slice(0, max);
    return l.length ? <div key={title}><div className="tile-h">{title}</div><div className="tiles">{l.map(tile)}</div></div> : null;
  };
  const groups = GROUP_ORDER.filter((g) => crops.some((c) => c.group === g));
  const shown = needle ? crops.filter((c) => cropMatches(q, c.name, c.te)) : crops.filter((c) => !grp || c.group === grp || (grp === "Other" && !GROUP_ORDER.includes(c.group)));
  const voice = () => {
    if (!SRC) return;
    const r = new SRC(); r.lang = lang === "te" ? "te-IN" : "en-IN"; r.interimResults = false;
    r.onresult = (e: { results: { 0: { transcript: string } }[] }) => setQ(e.results[0][0].transcript.trim());
    r.start();
  };
  // a bottom sheet over the page: the page itself does not grow, all 146 crops stay one tap ("All crops") away
  return (
    <div className="sheet-wrap" role="dialog" aria-modal="true" aria-label={t("allCrops")}>
      <div className="sheet-back" onClick={() => setOpen(false)} />
      <div className="sheet picker compact">
        <div className="sheet-top">
          <input className="inp crop-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} autoFocus
                 placeholder={`🔍 ${t("searchCrop")}`} aria-label={t("searchCrop")} />
          {SRC && <button type="button" className="btn btn-ghost mic" onClick={voice} aria-label={t("askSpeak")}>🎤</button>}
          <button type="button" className="btn btn-plain x" onClick={() => setOpen(false)} aria-label={t("close")}>✕</button>
        </div>
        <div role="listbox" aria-label={t("allCrops")}>
          {!needle && !all && <>
            {section(t("myCrops"), favourites.map(byName), 3)}
            {section(t("recentCrops"), recentCrops().map(byName), 6)}
            {local && local.crops.length >= 3 ? section(t("commonIn", { place: local.place }), local.crops.map(byName), 6) : section(t("commonAp"), AP_COMMON.map(byName), 6)}
            <button type="button" className="btn btn-ghost all-crops" onClick={() => setAll(true)}>{t("viewAllCrops", { n: crops.length })}</button>
          </>}
          {(needle || all) && <>
            {!needle && <div className="chips grp-chips">
              <button type="button" className={`chip ${grp === "" ? "on" : ""}`} onClick={() => setGrp("")}>{t("allWord")}</button>
              {groups.map((g) => <button type="button" key={g} className={`chip ${grp === g ? "on" : ""}`} onClick={() => setGrp(g)}>{groupLabel(t, g)}</button>)}
            </div>}
            {/* crops with a mandi price in the last year first; the rest (no report for a year or more) folded away */}
            <div className="tiles">{shown.filter((c) => !isOld(c)).map(tile)}</div>
            {shown.some(isOld) && (needle ? <><div className="tile-h">{t("oldPricesHead", { n: shown.filter(isOld).length })}</div><div className="tiles">{shown.filter(isOld).map(tile)}</div></>
              : <details className="more-sec old-crops"><summary>{t("oldPricesHead", { n: shown.filter(isOld).length })}</summary><div className="tiles">{shown.filter(isOld).map(tile)}</div></details>)}
            {!shown.length && <p className="muted">{t("noCropMatch")}</p>}
          </>}
        </div>
      </div>
    </div>
  );
}

/** A crop has "old prices" when its newest mandi report is more than a year old. */
const isOld = (c: CropMeta) => !c.data_through || Date.now() - Date.parse(c.data_through) > 365 * 86_400_000;
/** Crops mandis report under two names (both kept: the feed reports them separately). */
export const TWIN: Record<string, string> = { "Dry Chillies": "Red Chilli", "Red Chilli": "Dry Chillies", Lemon: "Lime", Lime: "Lemon", Sunflower: "Sunflower Seed", "Sunflower Seed": "Sunflower" };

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
void fmtLoss;
/** Kilos lost in a month, said plainly ("less than 1 kg" for tiny amounts). */
const kgLoss = (kg: number) => (kg < 1 ? "<1" : Math.round(kg).toLocaleString("en-IN"));

export function StoragePicker({ options, value, onChange, rentOnly = false, qtyQ = null }: { options: Record<string, [number, number, number]>; value: string; onChange: (s: string) => void; rentOnly?: boolean; qtyQ?: number | null }) {
  const { t } = useT();
  return (
    <div className="choices" role="radiogroup">
      {Object.entries(options).filter(([n]) => !n.startsWith("No costs")).map(([n, [loss, rent]]) => (
        <button type="button" key={n} role="radio" aria-checked={n === value} className={`choice ${n === value ? "on" : ""}`} onClick={() => onChange(n)}>
          <span className="choice-ic" aria-hidden>{STORAGE_ICON[n] ?? "📦"}</span>
          <span><b>{storageLabel(t, n)}</b><small>{rentOnly ? t("stRentOnly", { rent }) : qtyQ != null
            ? t("stLossYours", { kg: kgLoss(loss * qtyQ), rent: inr(rent * qtyQ) })      /* loss is % a month: qtyQ x 100 kg x loss / 100 */
            : t("stLoss100", { kg: kgLoss(loss * 100), rent })}</small></span>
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
