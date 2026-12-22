// Stock for mills (raw material and finished products) and traders (purchases and sales history). Kept on this phone.
import { useEffect, useState } from "react";
import { useT } from "../lib/i18n";
import { useRole } from "../lib/roles";
import { balances, loadStock, saveStock, type StockEntry } from "../lib/stock";
import { baseOf, type QtyEntry } from "../lib/quantity";
import { inr } from "../lib/format";
import { Button, Card, Field, Input, Notice } from "../components/ui";

const UNITS = ["kg", "quintal", "tonne", "bag"] as const;

export default function Stock() {
  const { t } = useT();
  const { role } = useRole();
  const [list, setList] = useState<StockEntry[]>(() => loadStock(role));
  useEffect(() => setList(loadStock(role)), [role]);
  const [f, setF] = useState({ item: "", kind: "in" as "in" | "out", n: "", u: "quintal" as string, bagKg: "", perQ: "", group: "raw" as "raw" | "finished" });
  const [msg, setMsg] = useState("");
  const lines = balances(list);
  const add = () => {
    const q: QtyEntry = { n: Number(f.n), u: f.u, ...(f.u === "bag" ? { kg: Number(f.bagKg) } : {}) };
    const b = baseOf(q);
    if (!f.item.trim() || !(Number(f.n) > 0) || b.kind !== "weight") return setMsg(t("stockBad"));
    const e: StockEntry = { id: `s${Date.now()}`, date: new Date().toISOString().slice(0, 10), item: f.item.trim(), kind: f.kind, kg: b.grams / 1000,
      perQ: f.perQ.trim() === "" ? null : Number(f.perQ), group: role === "mill" ? f.group : undefined };
    const next = [e, ...list]; setList(next); saveStock(role, next); setMsg(""); setF({ ...f, n: "", perQ: "" });
  };
  const remove = (id: string) => { const next = list.filter((x) => x.id !== id); setList(next); saveStock(role, next); };
  return (
    <div className="stack">
      <Card title={t(role === "mill" ? "stockTitleMill" : "stockTitle")} sub={t("stockSub")}>
        {!lines.length ? <p className="small">{t("stockEmpty")}</p> : (
          <table className="tbl"><thead><tr><th>{t("stockItem")}</th><th>{t("stockBal")}</th><th>{t("stockAvg")}</th></tr></thead>
            <tbody>{lines.map((l) => <tr key={l.item}><td>{l.item}{l.group ? <small className="muted"> · {t(l.group === "raw" ? "stockRaw" : "stockFinished")}</small> : null}</td>
              <td className={l.kg < 0 ? "neg" : ""}><b>{(l.kg / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })} q</b></td>
              <td>{l.avgCostQ != null ? inr(l.avgCostQ) : "–"}{l.salesQ != null ? ` / ${inr(l.salesQ)}` : ""}</td></tr>)}</tbody></table>)}
        {lines.some((l) => l.kg < 0) && <Notice kind="warn">{t("stockNeg")}</Notice>}
      </Card>
      <Card title={t("stockAdd")}>
        <div className="seg wide" role="radiogroup">
          {(["in", "out"] as const).map((k) => <button type="button" key={k} role="radio" aria-checked={f.kind === k} className={f.kind === k ? "on" : ""} onClick={() => setF({ ...f, kind: k })}>{t(k === "in" ? (role === "mill" ? "stockInMill" : "stockIn") : (role === "mill" ? "stockOutMill" : "stockOut"))}</button>)}
        </div>
        {role === "mill" && <div className="seg wide" role="radiogroup">
          {(["raw", "finished"] as const).map((g) => <button type="button" key={g} role="radio" aria-checked={f.group === g} className={f.group === g ? "on" : ""} onClick={() => setF({ ...f, group: g })}>{t(g === "raw" ? "stockRaw" : "stockFinished")}</button>)}
        </div>}
        <Field label={t("stockItem")}><Input value={f.item} onChange={(e) => setF({ ...f, item: e.target.value })} /></Field>
        <div className="grid2">
          <Field label={t("stockQty")}><Input type="number" inputMode="decimal" min={0} value={f.n} onChange={(e) => setF({ ...f, n: e.target.value })} /></Field>
          <Field label={t("qtyUnit")}><select className="inp" value={f.u} onChange={(e) => setF({ ...f, u: e.target.value })}>{UNITS.map((u) => <option key={u} value={u}>{t(`unit_${u}` as never)}</option>)}</select></Field>
          {f.u === "bag" && <Field label={t("unitOtherKg")}><Input type="number" inputMode="decimal" min={0} value={f.bagKg} onChange={(e) => setF({ ...f, bagKg: e.target.value })} /></Field>}
          <Field label={t("stockPrice")}><Input type="number" inputMode="decimal" min={0} value={f.perQ} placeholder="₹" onChange={(e) => setF({ ...f, perQ: e.target.value })} /></Field>
        </div>
        <Button onClick={add}>{t("stockSave")}</Button>{msg && <Notice kind="warn">{msg}</Notice>}
      </Card>
      {list.length > 0 && <details className="more-sec"><summary>{t("stockHistory")} ({list.length})</summary>
        <div className="rows">{list.slice(0, 100).map((e) => <div className="row" key={e.id}><span>{e.date} · {e.kind === "in" ? "＋" : "−"} {e.item}</span>
          <span>{(e.kg / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })} q{e.perQ != null ? ` @ ${inr(e.perQ)}` : ""}</span>
          <button type="button" className="btn btn-plain x" aria-label={t("remove")} onClick={() => remove(e.id)}>✕</button></div>)}</div></details>}
      <p className="muted tiny">{t("stockLocal")}</p>
    </div>
  );
}
