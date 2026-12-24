// Mandi artwork, as in the research dashboard: painted signboard, LED price board, tarazu (balance scale), jute sack.
import { useEffect, useState, type ReactNode } from "react";
import { useT } from "../lib/i18n";
import { inr } from "../lib/format";
import { cropIcon } from "../lib/crops";
import { tickerPrices, type TickerItem } from "../lib/ticker";

export function Signboard({ slim = false }: { slim?: boolean }) {
  const { t, lang } = useT();
  return (
    <div className={`board ${slim ? "slim" : ""}`} role="banner">
      <div className="board-in">
        <div className="board-top">వ్యవసాయ మార్కెట్ · <b>ANDHRA PRADESH MANDI DESK</b></div>
        <div className="board-title">{lang === "te" ? <>అమ్మాలా <span>లేదా</span> నిల్వా?</> : <>Sell Now <span>or</span> Store?</>}</div>
        <div className="board-kn">{lang === "te" ? "Sell now or store?" : "ఇప్పుడు అమ్మాలా, నిల్వ చేయాలా?"}</div>
        <p className="board-sub">{t("tagline")}</p>
      </div>
    </div>
  );
}

/** Scrolling LED board with the latest mandi price of each crop. */
/** The price strip: only the farmer's own crops (not 45 crops scrolling by), labelled as the last mandi report
 *  (not "LIVE"), changes in rupees, and "no change" instead of "▲ 0.0%". */
export function LedTicker({ crops, mandiName }: { crops?: string[]; mandiName?: (m: string) => string }) {
  const { lang } = useT();
  const [items, setItems] = useState<TickerItem[] | null>(null);
  useEffect(() => { tickerPrices().then(setItems).catch(() => setItems([])); }, []);
  const mine = items && crops?.length ? items.filter((x) => crops.includes(x.crop)) : items;
  if (!mine || !mine.length) return null;
  const run = mine.map((x, i) => {
    const d = x.change != null ? (x.price * x.change) / (100 + x.change) : null;   // rupees moved since the week before
    return (
      <span key={i}>{cropIcon(x.crop)} {lang === "te" ? x.te : x.crop.toUpperCase()} · {mandiName ? mandiName(x.market) : x.market.toUpperCase()} {inr(x.price)}
        {d != null && (Math.abs(d) < 1 ? <b className="flat"> {lang === "te" ? "మార్పు లేదు" : "no change"}</b>
          : <b className={d >= 0 ? "up" : "dn"}> {d >= 0 ? "▲" : "▼"} {inr(Math.abs(d))}</b>)}</span>);
  });
  return (
    <div className="led" aria-label="Mandi prices">
      <div className="led-tag">{lang === "te" ? "చివరి మండీ రిపోర్ట్" : "LAST MANDI REPORT"}</div>
      <div className="led-run" style={{ animationDuration: `${Math.max(20, mine.length * 6)}s` }}>{run}{run}</div>
    </div>
  );
}

/** Balance scale: the pan with more money goes down. */
export function Tarazu({ sell, store, storeLabel, sellLabel }: { sell: number; store: number; storeLabel: string; sellLabel: string }) {
  const diff = ((store - sell) / sell) * 100;
  const ang = Math.max(-13, Math.min(13, diff * 1.2));
  const a = (ang * Math.PI) / 180, L = 120, cx = 180, cy = 62;
  const dl = [L - L * Math.cos(a), -L * Math.sin(a)], dr = [-(L - L * Math.cos(a)), L * Math.sin(a)];
  const pan = (x: number, contents: ReactNode, d: number[]) => (
    <g style={{ transform: `translate(${d[0].toFixed(2)}px, ${d[1].toFixed(2)}px)`, transition: "transform 1.4s cubic-bezier(.25,.1,.25,1) .2s" }} className="pan">
      <path d={`M${x} ${cy} L${x - 40} 156 M${x} ${cy} L${x + 40} 156`} stroke="#6B5434" strokeWidth="1.6" />
      {contents}
      <path d={`M${x - 48} 154 Q${x} 186 ${x + 48} 154 Z`} fill="#B7873A" stroke="#7A5420" strokeWidth="2" />
    </g>);
  const coins = <>{[0, 1, 2, 3, 4].map((i) => <ellipse key={i} cx="60" cy={148 - 5 * i} rx="17" ry="5" fill="#E8B83A" stroke="#9C7414" strokeWidth="1.2" />)}
    <text x="60" y="131" textAnchor="middle" fontFamily="'Rozha One', serif" fontSize="15" fill="#7a5a10">₹</text></>;
  const sack = <><path d="M282 152 Q276 132 284 116 Q300 120 316 116 Q324 132 318 152 Q300 157 282 152Z" fill="#C8A96B" stroke="#8C6B3A" strokeWidth="1.5" />
    <path d="M290 116 L286 106 Q300 110 314 106 L310 116" fill="#C8A96B" stroke="#8C6B3A" strokeWidth="1.5" />
    <ellipse cx="300" cy="115" rx="11" ry="2.5" fill="none" stroke="#6B4A22" strokeWidth="2" /></>;
  const [on, setOn] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setOn(true)); return () => cancelAnimationFrame(id); }, []);
  const z = [0, 0];
  return (
    <svg viewBox="0 0 360 262" className="tarazu" role="img" aria-label={`${sellLabel} ${inr(sell)} · ${storeLabel} ${inr(store)}`}>
      <path d="M130 240 L230 240 L210 222 L150 222 Z" fill="#7A4E2D" />
      <rect x="175" y="58" width="10" height="166" fill="#8C5F35" />
      <path d="M180 30 L170 52 L190 52 Z" fill="#B7873A" />
      {pan(60, coins, on ? dl : z)}
      {pan(300, sack, on ? dr : z)}
      <g style={{ transform: `rotate(${on ? ang : 0}deg)`, transformOrigin: `${cx}px ${cy}px`, transition: "transform 1.4s cubic-bezier(.25,.1,.25,1) .2s" }}>
        <rect x={cx - L - 6} y={cy - 5} width={2 * L + 12} height="10" rx="5" fill="#9C6B3A" stroke="#6B4A22" strokeWidth="1.5" />
        <circle cx={cx} cy={cy} r="9" fill="#E0A526" stroke="#6B4A22" strokeWidth="2" />
        <path d={`M${cx} ${cy - 6} L${cx} ${cy + 26}`} stroke="#4A2E1E" strokeWidth="3" />
      </g>
      <text x="70" y="206" textAnchor="middle" className="tz-l">{sellLabel}</text>
      <text x="70" y="240" textAnchor="middle" className="tz-v">{inr(sell)}</text>
      <text x="290" y="206" textAnchor="middle" className="tz-l">{storeLabel}</text>
      <text x="290" y="240" textAnchor="middle" className="tz-v">{inr(store)}</text>
    </svg>
  );
}

/** Jute sack; the darker level shows how much crop is left after storage loss. */
export function Sack({ weeks, keep, label }: { weeks: number; keep: number; label: string }) {
  const body = "M28 52 Q14 120 24 176 Q80 192 136 176 Q146 120 132 52 Q80 62 28 52 Z";
  const top = 186 - 128 * keep;
  const id = `w${weeks}`;
  return (
    <svg viewBox="0 0 160 196" className="sack" aria-hidden>
      <defs>
        <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#C8A96B" />
          <path d="M0 3 H6 M3 0 V6" stroke="rgba(90,60,20,.22)" strokeWidth="1.2" /></pattern>
        <clipPath id={`c${id}`}><path d={body} /></clipPath>
      </defs>
      <path d={body} fill={`url(#${id})`} stroke="#8C6B3A" strokeWidth="2" />
      <rect x="0" y={top} width="160" height="200" fill="rgba(110,70,25,.30)" clipPath={`url(#c${id})`} className="grain" />
      <path d="M50 52 Q80 34 110 52" fill="none" stroke="#8C6B3A" strokeWidth="2" />
      <path d="M56 46 L46 16 Q80 28 114 16 L104 46 Z" fill={`url(#${id})`} stroke="#8C6B3A" strokeWidth="2" />
      <ellipse cx="80" cy="47" rx="27" ry="5" fill="none" stroke="#6B4A22" strokeWidth="4" />
      <text x="80" y="112" textAnchor="middle" className="sack-n">{weeks}</text>
      <text x="80" y="160" textAnchor="middle" className="sack-k">{label}</text>
    </svg>
  );
}
