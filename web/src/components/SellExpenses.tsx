// Farmer: "My selling expenses" — gross value vs estimated money in hand. Optional and folded away;
// a cost left blank is shown as unknown, never as zero.
import { useEffect, useState } from "react";
import { useT } from "../lib/i18n";
import { baseOf, entryValue, type QtyEntry } from "../lib/quantity";
import { sale, type Expense } from "../lib/commerce";
import { inr } from "../lib/format";
import { ExpenseEditor, loadExpenses, saveExpenses } from "./Expenses";
import { Listen } from "./Pickers";

export function SellExpenses({ crop, perQ, entry, edited }: { crop: string; perQ: number; entry: QtyEntry; edited: boolean }) {
  const { t } = useT();
  const [list, setList] = useState<Expense[]>(() => loadExpenses("farmer"));
  const [perPiece, setPerPiece] = useState("");
  useEffect(() => saveExpenses("farmer", list), [list]);
  const b = baseOf(entry);
  const kg = b.kind === "weight" ? b.grams / 1000 : null;
  const pieces = b.kind === "count" ? b.pieces : null;
  const pp = perPiece.trim() === "" ? null : Number(perPiece);
  const gross = kg != null ? entryValue(perQ, entry) : pieces != null && pp != null && pp >= 0 ? pieces * pp : null;
  const bags = entry.u === "bag" || entry.lots ? (entry.lots ? entry.lots.reduce((s, l) => s + l.n, 0) : entry.n) : null;
  const r = gross != null ? sale(gross, list, { kg, bags, pieces }) : null;
  return (
    <details className="more-sec sell-exp" open={list.length > 0 || undefined}>
      <summary>💰 {t("myExpenses")}</summary>
      {pieces != null && (
        <label className="small">{t("pricePerPiece")}
          <input className="inp" type="number" inputMode="decimal" min={0} value={perPiece} onChange={(e) => setPerPiece(e.target.value)} placeholder="₹" />
          <small className="src-tag">{t("srcManual")}</small></label>)}
      {gross == null ? <p className="small">{t(pieces != null ? "needPiecePrice" : "needWeightForNet")}</p> : (
        <div className="rows net-box" aria-live="polite">
          <div className="row"><span>{t("grossValue")}</span><b>{inr(gross)}</b></div>
          <div className="row"><span>{t("yourCosts")}</span><span>{list.length ? `− ${inr(r!.expenses.total)}${r!.expenses.unknown.length ? " + ?" : ""}` : t("notEntered")}</span></div>
          <div className="row net"><span>{t("netInHand")}</span><b>{r!.net != null ? inr(r!.net) : list.length ? `${t("atMost")} ${inr(r!.netPartial)}` : "–"}</b></div>
          <small className="muted">{t(edited ? "srcYourPrice" : "srcMandiPrice")} · {crop}</small>
        </div>)}
      <ExpenseEditor list={list} onChange={setList} total={r?.expenses} />
      {r && r.net != null && <Listen text={t("netSay", { gross: inr(gross), net: inr(r.net) })} />}
    </details>
  );
}
