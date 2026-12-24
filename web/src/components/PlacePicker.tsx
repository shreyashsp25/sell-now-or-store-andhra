// "My district ▼" and "My mandi ▼": searchable sheets built on the master directory (lib/geo.ts).
// All 28 districts are always offered, whatever the crop; every known mandi of a district is offered, the ones
// reporting the chosen crop first. Telugu and English search, recent districts, favourite mandis.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useT, type Key } from "../lib/i18n";
import { dayLabel } from "../lib/format";
import { cropMatches } from "../lib/translit";
import type { GeoDistrict, GeoMarket, CropStatus } from "../lib/geo";

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { t } = useT();
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", esc); document.body.classList.add("sheet-open");
    return () => { removeEventListener("keydown", esc); document.body.classList.remove("sheet-open"); };
  }, [onClose]);
  return createPortal(
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-h"><b>{title}</b><button type="button" className="link" onClick={onClose}>{t("close")}</button></div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>, document.body);
}

export function DistrictPicker({ districts, value, onChange, recent }: { districts: GeoDistrict[]; value: GeoDistrict | null; onChange: (lgd: string) => void; recent: string[] }) {
  const { t, lang } = useT();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const name = (d: GeoDistrict) => (lang === "te" ? d.te : d.name);
  const list = useMemo(() => districts.filter((d) => !q.trim() || cropMatches(q.trim(), d.name, d.te) || d.hq.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => name(a).localeCompare(name(b), lang === "te" ? "te" : "en")), [districts, q, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const rec = recent.map((c) => districts.find((d) => d.lgd === c)).filter((d): d is GeoDistrict => !!d && d.lgd !== value?.lgd).slice(0, 3);
  const pick = (lgd: string) => { onChange(lgd); setOpen(false); setQ(""); };
  const row = (d: GeoDistrict, p = "") => (
    <button key={p + d.lgd} type="button" role="radio" aria-checked={value?.lgd === d.lgd} className={`vp-row vp-main pp-row ${value?.lgd === d.lgd ? "on" : ""}`} onClick={() => pick(d.lgd)}>
      <b>{name(d)}</b><span className="muted tiny">{lang === "te" ? d.name : d.te}</span>
    </button>);
  return (
    <div className="vp">
      <button type="button" className="pp-current" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className="muted small">{t("myDistrict")}</span><b>{value ? name(value) : t("choose")}</b><span aria-hidden>▼</span>
      </button>
      {open && (
        <Sheet title={t("myDistrict")} onClose={() => setOpen(false)}>
          <input className="var-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ppSearchDistrict")} aria-label={t("ppSearchDistrict")} />
          {!q && rec.length > 0 && <><div className="vp-h">{t("varRecent")}</div>{rec.map((d) => row(d, "r"))}</>}
          <div className="vp-h">{t("ppAllDistricts", { n: list.length })}</div>
          <div role="radiogroup">{list.map((d) => row(d))}</div>
          {!list.length && <p className="muted small">{t("varNone")}</p>}
        </Sheet>)}
    </div>);
}

export type MarketRow = GeoMarket & { status: CropStatus; lastCrop: string | null };
export function MarketPicker({ markets, all, value, onChange, cropName, districtName, fav, onFav }: {
  markets: MarketRow[]; all: MarketRow[]; value: string; onChange: (id: string) => void; cropName: string; districtName: string;
  fav: string[]; onFav: (id: string) => void;
}) {
  const { t, lang } = useT();
  const mn = (m: { name: string; te?: string }) => (lang === "te" && m.te ? m.te : m.name);   // the mandi's Telugu name when known
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [wide, setWide] = useState(false);
  const cur = [...markets, ...all].find((m) => m.id === value);
  const pool = wide || q.trim() ? (wide ? all : markets) : markets;
  const ql = q.trim().toLowerCase();
  const list = pool.filter((m) => !ql || m.name.toLowerCase().includes(ql) || cropMatches(ql, m.name, m.name));
  const groups: [CropStatus, Key][] = [["now", "ppNow"], ["before", "ppBefore"], ["none", "ppOther"]];
  const pick = (id: string) => { onChange(id); setOpen(false); setQ(""); setWide(false); };
  const kindKey = (k: GeoMarket["kind"]) => (`mk_${k}` as Key);
  const row = (m: MarketRow) => (
    <div key={m.id} className={`vp-row ${value === m.id ? "on" : ""}`}>
      <button type="button" className="vp-main" role="radio" aria-checked={value === m.id} onClick={() => pick(m.id)}>
        <b>{mn(m)}</b>
        <span className="muted tiny">{t(kindKey(m.kind))}{m.status === "now" ? ` · ${t("ppReportsNow", { crop: cropName })}` : m.lastCrop ? ` · ${t("ppLastCrop", { crop: cropName, date: dayLabel(m.lastCrop, lang) })}` : ""}</span>
      </button>
      <button type="button" className={`vp-fav ${fav.includes(m.id) ? "on" : ""}`} aria-pressed={fav.includes(m.id)} aria-label={t(fav.includes(m.id) ? "varUnfav" : "varFav")} onClick={() => onFav(m.id)}>{fav.includes(m.id) ? "★" : "☆"}</button>
    </div>);
  const favs = markets.filter((m) => fav.includes(m.id));
  return (
    <div className="vp">
      <button type="button" className="pp-current" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className="muted small">{t("myMarket")}</span><b>{cur ? mn(cur) : <><span className="lbl-long">{t("ppAnyMarket")}</span><span className="lbl-short">{t("ppAnyShort")}</span></>}</b><span aria-hidden>▼</span>
      </button>
      {open && (
        <Sheet title={t("myMarket")} onClose={() => { setOpen(false); setWide(false); }}>
          <input className="var-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ppSearchMarket")} aria-label={t("ppSearchMarket")} />
          <button type="button" className={`vp-dk ${!value ? "on" : ""}`} onClick={() => pick("")}>
            <b>{t("ppAnyMarket")}</b><span className="muted tiny">{t("ppAnyMarketSub", { district: districtName })}</span>
          </button>
          {!q && !wide && favs.length > 0 && <><div className="vp-h">★ {t("varFavs")}</div>{favs.map(row)}</>}
          {groups.map(([g, label]) => {
            const rows = list.filter((m) => m.status === g);
            return rows.length ? <div key={g}><div className="vp-h">{t(label, { crop: cropName, n: rows.length })}</div>{rows.map(row)}</div> : null;
          })}
          {!list.length && <p className="muted small">{t(wide ? "varNone" : "ppNoneHere")}</p>}
          {!wide && <button type="button" className="btn btn-ghost" onClick={() => setWide(true)}>{t("ppSearchAll")}</button>}
          <p className="muted tiny">{t("ppSourceNote")}</p>
        </Sheet>)}
    </div>);
}
