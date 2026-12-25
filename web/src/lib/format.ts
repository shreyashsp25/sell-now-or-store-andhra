const fmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const fmt2 = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Rupees: whole rupees from Rs 100 up; below Rs 100 paise are kept when there are any (Rs 24.30 per kg, not Rs 24). */
export const inr = (v: number | null | undefined, sign = false) => {
  if (v == null || !Number.isFinite(v)) return "–";
  const a = Math.abs(v), p = Math.round(a * 100) / 100;
  const body = a < 100 && p !== Math.round(p) ? fmt2.format(p) : fmt.format(Math.round(a));
  return `${sign ? (v >= 0 ? "+" : "−") : v < 0 ? "−" : ""}₹${body}`;
};
export const pct = (v: number, sign = true) => `${sign && v >= 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(0)}%`;
export const num = (v: number, d = 0) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: d, minimumFractionDigits: d }).format(v);
/** "23 Dec". The year is left out only when asked AND the date is within the last ~10 months: a 2017 price must
 *  never read like this year's (an old "22 Sept" always shows "22 Sept 2017"). */
export const dayLabel = (iso: string, lang: "en" | "te" = "en", year = true) => {
  const d = new Date(iso.slice(0, 10) + "T00:00:00Z");
  const recent = Math.abs(Date.now() - d.getTime()) < 300 * 86_400_000;
  return d.toLocaleDateString(lang === "te" ? "te-IN" : "en-IN", { day: "numeric", month: "short", ...(year || !recent ? { year: "numeric" } : {}), timeZone: "UTC" });
};
/** A price report older than a year is too old to act on: lists hide it (it may be shown once, with its year, as history). */
export const tooOld = (iso: string, now = Date.now()) => now - Date.parse(iso.slice(0, 10) + "T00:00:00Z") > 365 * 86_400_000;
/** Today's date in India (Asia/Kolkata, UTC+5:30), whatever the phone's clock zone: a stock entry made at 1 am on
 *  25 Dec was dated 24 Dec when UTC was used. */
export const todayIso = (now = Date.now()) => new Date(now + 330 * 60_000).toISOString().slice(0, 10);
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const PHONE_RE = /^(\+91[ -]?)?[6-9]\d{9}$/;
export const validPassword = (p: string) => p.length >= 8 && /[a-zA-Z]/.test(p) && /\d/.test(p);
export const csv = (rows: Record<string, unknown>[]) => {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
};
export function download(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// Mobile + PIN login: the account's internal address is made from the number (a reserved domain: never gets mail)
export const LOGIN_DOMAIN = "farmer.mandidesk.example";
export const cleanMobile = (s: string) => { const d = s.replace(/\D/g, ""); return d.length === 12 && d.startsWith("91") ? d.slice(2) : d; };
export const validMobile = (s: string) => /^[6-9]\d{9}$/.test(cleanMobile(s));
export const loginId = (mobile: string) => `${cleanMobile(mobile)}@${LOGIN_DOMAIN}`;
export const validPin = (p: string) => /^\d{6}$/.test(p);
export const mobileOf = (email: string | null | undefined) => (email ?? "").endsWith("@" + LOGIN_DOMAIN) ? email!.split("@")[0] : null;
