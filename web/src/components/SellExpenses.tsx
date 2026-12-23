// Farmer: money in hand. Who pays for getting the crop to the buyer decides what is deducted:
// buyer collects (no transport cost for the farmer), I deliver (one optional total), or not decided (transport unknown).
// Buyer deductions the farmer was told about are entered once. Nothing blank is treated as zero; nothing is remembered
// from an earlier day as if confirmed today. Detailed costs only behind "Detailed costs".
import { useState } from "react";
import { useT, type Key } from "../lib/i18n";
import { baseOf, entryValue, type QtyEntry } from "../lib/quantity";
import { sale, r2, type Expense } from "../lib/commerce";
import { inr } from "../lib/format";
import { ExpenseEditor } from "./Expenses";

type Mode = "buyer" | "me" | "undecided";
const num = (s: string) => (s.trim() === "" || !(Number(s) >= 0) ? null : Number(s));

export function SellExpenses({ crop, perQ, entry, edited }: { crop: string; perQ: number; entry: QtyEntry; edited: boolean }) {
  const { t } = useT();
  const [mode, setMode] = useState<Mode | null>(null);
  const [deduct, setDeduct] = useState("");
  const [deliver, setDeliver] = useState("");
  const [detail, setDetail] = useState<Expense[]>([]);
  const [perPiece, setPerPiece] = useState("");
  const b = baseOf(entry);
  const kg = b.kind === "weight" && entry.n > 0 ? b.grams / 1000 : null;
  const pieces = b.kind === "count" && entry.n > 0 ? b.pieces : null;
  const pp = num(perPiece);
  const gross = kg != null ? entryValue(perQ, entry) : pieces != null && pp != null ? pieces * pp : null;
  const bags = entry.u === "bag" ? entry.n : null;
  const det = gross != null && detail.length ? sale(gross, detail, { kg, bags, pieces }) : null;
  const ded = num(deduct);                                         // confirmed buyer deductions (₹)
  const delivery = mode !== "me" ? 0 : det ? det.expenses.total : num(deliver);   // the farmer's own delivery costs
  const unknown: string[] = [];
  if (mode === "undecided" || mode === null) unknown.push(t("unkTransport"));
  if (mode === "me" && delivery == null) unknown.push(t("unkDelivery"));
  if (det) unknown.push(...det.expenses.unknown);
  const net = gross != null ? r2(gross - (ded ?? 0) - (delivery ?? 0)) : null;
  return (
    <details className="more-sec sell-exp">
      <summary>💰 {t("myExpenses")}</summary>
      {pieces != null && (
        <label className="small">{t("pricePerPiece")}
          <input className="inp" type="number" inputMode="decimal" min={0} value={perPiece} onChange={(e) => setPerPiece(e.target.value)} placeholder="₹" />
          <small className="src-tag">{t("srcManual")}</small></label>)}
      <div className="lbl">{t("whoTransports")}</div>
      <div className="seg wide" role="radiogroup" aria-label={t("whoTransports")}>
        {(["buyer", "me", "undecided"] as const).map((m) => (
          <button type="button" key={m} role="radio" aria-checked={mode === m} className={mode === m ? "on" : ""} onClick={() => setMode(m)}>{t(`mode_${m}` as Key)}</button>))}
      </div>
      <label className="small exp-one">{t("buyerDeduct")}
        <input className="inp" type="number" inputMode="decimal" min={0} value={deduct} placeholder="₹" onChange={(e) => setDeduct(e.target.value)} /></label>
      {mode === "me" && !detail.length && (
        <label className="small exp-one">{t("myDeliveryTotal")}
          <input className="inp" type="number" inputMode="decimal" min={0} value={deliver} placeholder="₹ ?" onChange={(e) => setDeliver(e.target.value)} /></label>)}
      {gross == null ? <p className="small">{t(pieces != null ? "needPiecePrice" : "needWeightForNet")}</p> : (
        <div className="rows net-box" aria-live="polite">
          <div className="row"><span>{t("grossValue")}</span><b>{inr(gross)}</b></div>
          <div className="row"><span>{t("confirmedDeduct")}</span><span>{ded != null ? `− ${inr(ded)}` : t("notEntered")}</span></div>
          {mode === "me" && <div className="row"><span>{t("estDelivery")}</span><span>{delivery != null ? `− ${inr(delivery)}` : "?"}</span></div>}
          <div className="row net"><span>{t("netInHand")}</span><b>{net != null ? (unknown.length ? `${t("atMost")} ${inr(net)}` : inr(net)) : "–"}</b></div>
          {unknown.length > 0 && <small className="warn-text block">{t("unknownCosts", { list: unknown.join(", ") })}</small>}
          <small className="muted block">{t(edited ? "srcYourPrice" : "srcMandiPrice")} · {crop}</small>
        </div>)}
      {mode === "me" && (
        <details className="qty-adv"><summary>{t("detailedCosts")}</summary>
          <ExpenseEditor list={detail} onChange={setDetail} total={det?.expenses} />
        </details>)}
    </details>
  );
}
