// "My expenses": one editor for every role. Blank amount = unknown (never treated as zero).
import { BASES, COMMON_COSTS, COUNTED, localName, type Basis, type Expense, type ExpenseTotal } from "../lib/commerce";
import { useT, type Key } from "../lib/i18n";
import { inr } from "../lib/format";

let n = 0;
export const newExpense = (label = "", basis: Basis = "fixed", amount: number | null = null): Expense => ({ id: `e${Date.now()}${n++}`, label, basis, amount });

export function ExpenseEditor({ list, onChange, total }: { list: Expense[]; onChange: (l: Expense[]) => void; total?: ExpenseTotal }) {
  const { t, lang } = useT();
  const set = (i: number, p: Partial<Expense>) => onChange(list.map((e, j) => (j === i ? { ...e, ...p } : e)));
  const unused = COMMON_COSTS.filter((c) => !list.some((e) => e.label === c.te || e.label === c.en));
  return (
    <div className="exp-ed">
      {list.map((e, i) => {
        const line = total?.lines.find((l) => l.id === e.id);
        return (
          <div className="exp-row" key={e.id}>
            <input className="inp" aria-label={t("expName")} value={localName(e.label, lang)} placeholder={t("expName")} onChange={(x) => set(i, { label: x.target.value })} />
            <input className="inp num" aria-label={t("expAmount")} type="number" inputMode="decimal" min={0} value={e.amount ?? ""} placeholder="₹ ?"
                   onChange={(x) => set(i, { amount: x.target.value === "" ? null : Math.max(0, Number(x.target.value)) })} />
            <select className="inp" aria-label={t("expPer")} value={e.basis} onChange={(x) => set(i, { basis: x.target.value as Basis })}>
              {BASES.map((b) => <option key={b} value={b}>{t(`basis_${b}` as Key)}</option>)}
            </select>
            <button type="button" className="btn btn-plain x" aria-label={t("remove")} onClick={() => onChange(list.filter((_, j) => j !== i))}>✕</button>
            {COUNTED.includes(e.basis) && (e.n != null || (line && line.cost == null && e.amount != null)) && (
              <label className="exp-n">{t(`expN_${e.basis}` as Key)}
                <input className="inp num" type="number" inputMode="numeric" min={0} value={e.n ?? ""} aria-label={t(`expN_${e.basis}` as Key)}
                       onChange={(x) => set(i, { n: x.target.value === "" ? null : Math.max(0, Number(x.target.value)) })} /></label>)}
            {line && <small className={`exp-cost ${line.cost == null ? "warn" : ""}`}>{line.cost == null ? t("expUnknown") : `= ${inr(line.cost)}`}</small>}
          </div>);
      })}
      <div className="chips">
        {unused.map((c) => <button type="button" key={c.en} className="chip" onClick={() => onChange([...list, newExpense(lang === "te" ? c.te : c.en, c.basis)])}>+ {lang === "te" ? c.te : c.en}</button>)}
        <button type="button" className="chip" onClick={() => onChange([...list, newExpense()])}>+ {t("expOther")}</button>
      </div>
      {total && (total.unknown.length > 0 || total.duplicates.length > 0) && (
        <p className="small warn-text">{total.duplicates.length ? t("expDup", { list: total.duplicates.map((x) => localName(x, lang)).join(", ") }) + " " : ""}{total.unknown.length ? t("expMissing", { list: total.unknown.map((x) => localName(x, lang)).join(", ") }) : ""}</p>)}
    </div>
  );
}

/** Remembered expense lists per role (on this phone). */
export function loadExpenses(key: string): Expense[] { try { return JSON.parse(localStorage.getItem(`exp:${key}`) || "[]"); } catch { return []; } }
export function saveExpenses(key: string, l: Expense[]) { try { localStorage.setItem(`exp:${key}`, JSON.stringify(l)); } catch { /* private mode */ } }
