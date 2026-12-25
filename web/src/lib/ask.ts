// A small question box that answers from the app's own data only (no AI service, nothing made up).
// It understands: price of a crop (in a district), price conversions between units, bag totals, MSP, and points
// "sell or store" / "which mandi" questions to the screens that work them out. Anything else: says it can't answer.
import { convertPrice, unit } from "./units";
import { convertEntry } from "./quantity";
import type { Index } from "./data";
import { ROMAN } from "./translit";

type U = "kg" | "quintal" | "tonne" | "bag";
import { catalogFor } from "./varieties";
export type Intent =
  | { kind: "convert"; value: number; from: U; to: U; bagKg: number | null; crop: string | null; price: boolean }
  | { kind: "bags"; count: number; bagKg: number; crop: string | null; district: string | null; money: boolean }
  | { kind: "buy"; crop: string | null }
  | { kind: "breakeven"; crop: string | null }
  | { kind: "msp"; crop: string }
  | { kind: "sell"; crop: string | null }
  | { kind: "best"; crop: string | null }
  | { kind: "price"; crop: string; district: string | null; market?: string | null; unknownPlace?: string | null; variety?: string; varietyName?: string }
  | { kind: "cannot"; what: "yield" | "facility"; crop: string | null }
  | { kind: "weather"; district: string | null }
  | { kind: "value"; qty: number; unit: U; bagKg: number | null; crop: string; district: string | null }   // "2 tonnes paddy how much": money
  | { kind: "outlook"; crop: string | null; district: string | null }                                    // "will the price go up next week"
  | { kind: "storage"; crop: string | null }
  | { kind: "unknown"; why: "noCrop" | "notUnderstood" };

const W = {
  kg: ["kg", "kgs", "kilo", "kilos", "kilolu", "kilola", "kilogram", "కిలో", "కేజీ", "కిలోల", "కేజీల"],
  quintal: ["quintal", "quintals", "qtl", "kvintal", "kwintal", "quintalu", "క్వింటాల్", "క్వింటాళ్ల", "క్వింటా"],
  tonne: ["tonne", "tonnes", "ton", "tons", "టన్ను", "టన్నుల", "టన్"],
  bag: ["bag", "bags", "sack", "sacks", "basta", "bastalu", "bastala", "bastaalu", "బస్తా", "బస్తాలు", "బస్తాల", "సంచి", "సంచులు"],
  msp: ["msp", "support price", "మద్దతు ధర", "కనీస మద్దతు"],
  sell: ["sell", "store", "keep", "hold", "wait", "ammala", "ammali", "ammana", "ammochha", "nilva", "dachala", "అమ్మ", "నిల్వ", "దాచ", "ఆగ"],
  buy: ["buy", "purchase", "procure", "konala", "konali", "konuguolu", "kondama", "కొనాలా", "కొనాలి", "కొనుగోలు", "కొనడం", "కొందామా"],
  weather: ["weather", "rain", "raining", "temperature", "humidity", "forecast weather", "varsham", "vaana", "vatavaranam", "endalu", "వర్షం", "వాన", "వాతావరణం", "ఎండలు", "ఎండ ఎక్కువ", "ఉష్ణోగ్రత", "తేమ"],   // not "ఎండ" alone: it is inside "ఎండు మిర్చి" (dry chillies)
  storagecost: ["storage cost", "store cost", "godown", "warehouse", "cold storage", "storage rent", "godown rent", "nilva kharchu", "గోదాం", "నిల్వ ఖర్చు", "కోల్డ్ స్టోరేజ్", "అద్దె"],
  breakeven: ["break-even", "break even", "breakeven", "no loss price", "mill", "nastam leni", "నష్టం లేని", "బ్రేక్ ఈవెన్", "మిల్లు"],
  money: ["receive", "get", "earn", "value", "worth", "how much money", "vastundi", "vastaayi", "dabbu", "వస్తుంది", "వస్తాయి", "డబ్బు", "విలువ"],
  howmuch: ["how much", "entha", "enta", "ఎంత", "worth", "value", "money", "dabbu", "డబ్బు", "vastundi", "వస్తుంది"],
  up: ["go up", "goes up", "going up", "increase", "rise", "come down", "go down", "fall", "next week", "next month", "will the price", "will price",
       "perugutunda", "taggutunda", "పెరుగుతుందా", "తగ్గుతుందా", "పెరుగు", "తగ్గు", "వచ్చే వారం", "వచ్చే నెల"],
  best: ["which mandi", "best mandi", "where to sell", "which market", "after expenses", "e mandi", "ye mandi", "ekkada ammali", "ఏ మండీ", "మంచి మండీ", "ఎక్కడ అమ్మ", "ఖర్చుల తర్వాత"],
  convertHint: ["per", "convert", "in kg", "in quintal", "కు", "లో ఎంత", "మార్చు"],
  acre: ["acre", "acres", "ekaram", "ekaralu", "ekara", "ఎకరం", "ఎకరా", "ఎకరాల", "ఎకరాకు"],
  near: ["near me", "nearby", "nearest", "near my", "where is", "where can i", "dagarlo", "daggara", "దగ్గర", "దగ్గరలో", "ఎక్కడ ఉంది"],
};
const has = (q: string, list: string[]) => list.some((w) => (/^[a-z ]+$/.test(w) ? new RegExp(`(^|[^a-z])${w}([^a-z]|$)`).test(q) : q.includes(w)));
const UNITS: U[] = ["kg", "quintal", "tonne", "bag"];

/** Each unit word mentioned, with its position in the text. */
function unitsIn(q: string): { u: U; at: number }[] {
  const out: { u: U; at: number }[] = [];
  for (const u of UNITS) for (const w of W[u]) {
    const re = /^[a-z]+$/.test(w) ? new RegExp(`(^|[^a-z])${w}(?![a-z])`, "g") : new RegExp(w, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(q))) out.push({ u, at: m.index + (m[1]?.length ?? 0) });
  }
  return out.sort((a, b) => a.at - b.at).filter((x, i, a) => !i || a[i - 1].at !== x.at);
}
function numbersIn(q: string): { v: number; at: number; end: number }[] {
  const out: { v: number; at: number; end: number }[] = [];
  const re = /(\d[\d,]*(?:\.\d+)?)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(q))) out.push({ v: Number(m[1].replace(/,/g, "")), at: m.index, end: m.index + m[1].length });
  return out.filter((n) => Number.isFinite(n.v));
}

export function findCrop(q: string, idx: Index): string | null {
  const names = idx.crops.flatMap((c) => [[c.name.toLowerCase(), c.name], [c.te, c.name]] as [string, string][])
    .concat([["groundnut", "Groundnut"], ["chilli", "Dry Chillies"], ["chillies", "Dry Chillies"], ["mirchi", "Dry Chillies"], ["మిర్చి", "Dry Chillies"],
      ["rice", "Rice"], ["vari", "Paddy"], ["paddy", "Paddy"], ["dhan", "Paddy"], ["cotton", "Cotton"], ["patti", "Cotton"], ["onion", "Onion"], ["ఉల్లి", "Onion"],
      ["tomato", "Tomato"], ["టమోటా", "Tomato"], ["turmeric", "Turmeric"], ["pasupu", "Turmeric"], ["maize", "Maize"], ["corn", "Maize"], ["మొక్కజొన్నలు", "Maize"]])
    .concat(Object.entries(ROMAN).flatMap(([c, rs]) => rs.filter(() => idx.crops.some((x) => x.name === c)).map((r) => [r, c] as [string, string])))
    .sort((a, b) => b[0].length - a[0].length);                       // longest first: "groundnut kernels" before "groundnut"
  for (const [w, c] of names) if (w && (/^[a-z ()]+$/.test(w) ? new RegExp(`(^|[^a-z])${w.replace(/[()]/g, "\\$&")}(?![a-z])`).test(q) : q.includes(w))) return c;
  return null;
}
export function findDistrict(q: string, idx: Index): string | null {
  const pairs: [string, string][] = Object.entries(idx.district_te).flatMap(([en, te]) => [[en.toLowerCase(), en], [te, en]] as [string, string][]);
  Object.entries(idx.new_to_old ?? {}).forEach(([nw, old]) => pairs.push([nw.toLowerCase(), old]));
  pairs.push(["chittoor", "Chittor"], ["kadapa", "Cuddapah"], ["vizag", "Visakhapatnam"], ["vizianagaram", "Vijayanagaram"], ["anantapuram", "Anantapur"]);
  pairs.sort((a, b) => b[0].length - a[0].length);
  for (const [w, d] of pairs) if (w && q.includes(w)) return d;
  return fuzzyDistrict(q, pairs);
}

/** Speech often splits or mishears a district name ("srika column" for Srikakulam). Compare by sound:
 *  consonant skeleton (c/q→k, v→w, z→j, no vowels or h after the first letter, no doubled letters) of 1–3 words joined,
 *  at most one letter different, same first letter, and only for names of 5+ skeleton letters. Latin text only. */
export function soundKey(s: string): string {
  const x = s.toLowerCase().replace(/[^a-z]/g, "").replace(/ph/g, "f").replace(/[cq]/g, "k").replace(/v/g, "w").replace(/z/g, "j").replace(/x/g, "ks");
  return (x[0] ?? "") + x.slice(1).replace(/[aeiouhy]/g, "").replace(/(.)\1+/g, "$1");
}
function lev(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
function fuzzyDistrict(q: string, pairs: [string, string][]): string | null {
  const words = q.trim().split(" ").filter((w) => /^[a-z]+$/.test(w));
  const keys = pairs.filter(([w]) => /^[a-z ]+$/.test(w)).map(([w, d]) => [soundKey(w), d] as [string, string]).filter(([k]) => k.length >= 5);
  let best: [number, string] | null = null;
  for (let n = 1; n <= 3; n++) for (let i = 0; i + n <= words.length; i++) {
    const k = soundKey(words.slice(i, i + n).join(""));
    if (k.length < 5) continue;
    for (const [dk, d] of keys) if (dk[0] === k[0]) { const e = lev(k, dk); if (e <= 1 && (!best || e < best[0])) best = [e, d]; }
  }
  return best ? best[1] : null;
}

/** A mandi named in the question ("cotton price in Adoni"): the feed's market names, matched as whole words. */
export function findMarket(q: string, idx: Index): string | null {
  const w = ` ${q.replace(/[^a-z0-9]+/g, " ").trim()} `;
  const keys = Object.keys(idx.market_district ?? {}).filter((k) => k.length >= 4).sort((a, b) => b.length - a.length);
  for (const k of keys) if (w.includes(` ${k} `)) return k;                          // "adoni", "tenali"
  const squashed = w.replace(/ /g, "");
  for (const k of keys) if (k.length >= 7 && squashed.includes(k)) return k;       // "b n kandriga" → bnkandriga
  return null;
}

/** A variety named in the question ("Teja", "BPT 5204"): distinctive names only (not "red", "local" or bare numbers).
 *  With no crop named, a variety that belongs to one crop names the crop too. */
const VSTOP = new Set(["local", "red", "white", "hybrid", "other", "others", "common", "new", "old", "fine", "medium", "bold", "super", "best", "good",
  "desi", "guntur", "grade", "quality", "sort", "ginned", "unginned"]);
export function findVariety(q: string, crops: string[]): { crop: string; key: string; name: string } | null {
  const w = ` ${q.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
  let best: { crop: string; key: string; name: string; len: number } | null = null, tie = false;
  for (const crop of crops) for (const d of catalogFor(crop)) for (const a of [d.name_en, ...d.aliases]) {
    const k = a.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (k.length < 4 || /^[\d ]+$/.test(k) || VSTOP.has(k) || !w.includes(` ${k} `)) continue;
    if (!best || k.length > best.len) { best = { crop, key: d.key, name: d.name_en, len: k.length }; tie = false; }
    else if (k.length === best.len && best.crop !== crop) tie = true;
  }
  return best && !tie ? { crop: best.crop, key: best.key, name: best.name } : null;
}

export function parse(text: string, idx: Index): Intent {
  const q = " " + text.toLowerCase().replace(/[?？!।]/g, " ").replace(/\s+/g, " ") + " ";
  const named = findCrop(q, idx), district = findDistrict(q, idx);
  const v = named ? findVariety(q, [named]) : findVariety(q, idx.crops.map((c) => c.name));
  const crop = named ?? v?.crop ?? null;
  // what the box cannot do, said plainly with the closest help: yield per acre; a list of storages / places near you
  if (has(q, W.acre)) return { kind: "cannot", what: "yield", crop };
  if (has(q, W.near) && (has(q, W.storagecost) || /storage|godown|గోదాం|స్టోరేజ్/.test(q))) return { kind: "cannot", what: "facility", crop };
  const nums = numbersIn(q), units = unitsIn(q);
  // "25 bags of 80 kg"
  const bagWord = units.find((u) => u.u === "bag");
  if (bagWord && nums.length >= 2) {
    const kgWord = units.find((u) => u.u === "kg");
    const kg = kgWord ? [...nums].reverse().find((n) => n.at < kgWord.at) : nums[1];
    const count = [...nums].reverse().find((n) => n !== kg && n.at < bagWord.at) ?? nums.find((n) => n !== kg) ?? nums[0];
    if (kg && kg.v > 0 && kg.v <= 500 && count.v > 0 && !has(q, ["₹", "rs", "rupees", "రూపాయ", "ధర", "price"]))
      return { kind: "bags", count: count.v, bagKg: kg.v, crop, district, money: has(q, W.money) };
  }
  // "2 tonnes paddy how much": a quantity of a named crop and a money word, with no second unit to convert to
  if (crop && nums.length && units.length === 1 && units[0].u !== "bag" && has(q, W.howmuch) && !has(q, ["per ", " in kg", " to kg", " in quintal"])) {
    return { kind: "value", qty: nums[0].v, unit: units[0].u, bagKg: null, crop, district };
  }
  if (nums.length && units.length) {
    const n = nums[0];
    const after = units.find((u) => u.at >= n.end) ?? units[0];
    const other = units.find((u) => u.u !== after.u && u.u !== "bag") ?? units.find((u) => u.u !== after.u);
    const bagKg = nums.find((x) => x !== n && x.v > 0 && x.v <= 500)?.v ?? null;
    const to: U = other ? other.u : after.u === "quintal" ? "kg" : "quintal";
    const price = has(q, ["₹", "rs", "rupees", "rupee", "per", "price", "rate", "రూపాయ", "ధర", "రేటు"]) || /₹|rs\.?\s*\d/.test(q);
    if (to !== after.u) return { kind: "convert", value: n.v, from: after.u, to, bagKg, crop, price };
  }
  // a named crop with a price word is a price question even if a weather-like word appears ("rain-fed paddy price")
  if (has(q, W.weather) && !(crop && has(q, ["price", "rate", "ధర", "రేటు", "dhara", "rate enta"]))) return { kind: "weather", district };
  if (has(q, W.storagecost)) return { kind: "storage", crop };
  if (has(q, W.msp)) return crop ? { kind: "msp", crop } : { kind: "unknown", why: "noCrop" };
  if (has(q, W.breakeven)) return { kind: "breakeven", crop };
  if (has(q, W.buy)) return { kind: "buy", crop };
  if (has(q, W.best)) return { kind: "best", crop };
  if (has(q, W.up)) return { kind: "outlook", crop, district };
  if (has(q, W.sell)) return { kind: "sell", crop };
  if (crop) {
    const m0 = findMarket(q, idx);
    // "in Guntur" names the district when a district has that name (the Guntur mandi is one of its mandis)
    const market = m0 && district && (m0 === district.toLowerCase().replace(/[^a-z0-9]/g, "") || q.includes(district.toLowerCase())) && idx.market_district[m0] === district && !/mandi|market|yard|మండీ/.test(q) ? null : m0;
    // "in <place>" that is neither a known district nor a mandi: say so instead of answering for all of Andhra quietly
    const m = !district && !market ? / in ([a-z]{4,})(?: |$)/.exec(q) : null;
    const unknownPlace = m && !findCrop(` ${m[1]} `, idx) ? m[1] : null;
    return { kind: "price", crop, district: district ?? (market ? idx.market_district[market] ?? null : null), ...(market ? { market } : {}), ...(unknownPlace ? { unknownPlace } : {}),
      ...(v ? { variety: v.key, varietyName: v.name } : {}) };
  }
  return { kind: "unknown", why: "notUnderstood" };
}

/** Follow-up questions: "and in Guntur?", "what about the price there?" reuse the crop (and place) of the last question;
 *  a question that names only a district becomes that crop's price there. Nothing is filled in that the user did not say before. */
export function parseFollowUp(text: string, idx: Index, last: { crop: string | null; district: string | null }): Intent {
  const i = parse(text, idx);
  const q = " " + text.toLowerCase() + " ";
  if (i.kind === "unknown" && last.crop) {
    const d = findDistrict(q, idx);
    if (d || /\b(there|again|now|today|ippudu|akkada|ఇప్పుడు|అక్కడ)\b/.test(q)) return { kind: "price", crop: last.crop, district: d ?? last.district };
  }
  if ((i.kind === "sell" || i.kind === "best" || i.kind === "buy" || i.kind === "storage" || i.kind === "breakeven" || i.kind === "outlook") && !i.crop && last.crop) return { ...i, crop: last.crop };
  if (i.kind === "msp" || (i.kind === "unknown" && i.why === "noCrop")) return i;
  // weather follows the user's own district, not the place of the last question ("weather tomorrow" after a Madanapalle
  // question answered for Chittor); only "there" carries the last place over
  if (i.kind === "weather" && !i.district && last.district && /\b(there|akkada|అక్కడ)\b/.test(q)) return { ...i, district: last.district };
  return i;
}

/** Rupees per `from` unit → rupees per `to` unit (bag needs its weight). null when it cannot be done honestly.
 *  Uses the app's one conversion engine (lib/units.ts), like every other screen. */
export function convertRate(value: number, from: U, to: U, bagKg: number | null): number | null {
  if (!(value >= 0)) return null;
  return convertPrice(value, unit(from, bagKg), unit(to, bagKg));
}
/** Quantity: `value` of `from` units → how many `to` units (lib/quantity.ts keeps the physical amount). */
export function convertQty(value: number, from: U, to: U, bagKg: number | null): number | null {
  if (!(value >= 0)) return null;
  if ((from === "bag" || to === "bag") && !(bagKg != null && bagKg > 0)) return null;
  const e = convertEntry({ n: value, u: from, ...(from === "bag" ? { kg: bagKg! } : {}) }, to, to === "bag" ? bagKg! : undefined);
  return e ? e.n : null;
}
