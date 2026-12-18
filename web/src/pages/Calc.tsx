// Earnings calculator: how much money the farmer's bags (or crates, or loose kilos) bring after every cost.
// Pure arithmetic from lib/units.ts; the price comes from the Today screen (?p = Rs per quintal) or is typed.
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { loadIndex, type Index } from "../lib/data";
import { useSelection } from "../lib/selection";
import { useT, type Key } from "../lib/i18n";
import { inr } from "../lib/format";
import { Button, Card, Field, Input, Notice } from "../components/ui";
import { UnitPicker, unitLabel, type UnitChoice } from "../components/UnitPicker";
import { Listen } from "../components/Pickers";
import { convertPrice, cropUnits, earnings, isPackage, packageNet, rupees, totalKg, unit as mkUnit, type Earnings } from "../lib/units";
import { entryFor, qtyKg } from "../lib/quantity";

interface Line { count: string; netKg: string; gross: string; tare: string; ded: string; weigh: boolean }
const blank = (kg?: number): Line => ({ count: "", netKg: kg ? String(kg) : "", gross: "", tare: "", ded: "", weigh: false });
const COSTS = ["transport", "labour", "loading", "unloading", "packaging", "storage", "other"] as const;
const n = (s: string) => (s.trim() === "" ? 0 : Number(s));

export default function Calc() {
  const { t, lang } = useT();
  const [sel, setSel] = useSelection();
  const loc = useLocation();
  const [idx, setIdx] = useState<Index | null>(null);
  useEffect(() => { loadIndex().then(setIdx).catch(() => undefined); }, []);
  const crop = idx?.crops.find((c) => c.name === sel.crop) ?? idx?.crops.find((c) => c.name === "Paddy") ?? null;
  const cropName = crop ? (lang === "te" ? crop.te : crop.name) : "";
  const uc: UnitChoice = (crop && sel.units?.[crop.name]) || { u: "quintal" };
  const setUnit = (c: UnitChoice) => { if (crop) setSel({ units: { ...(sel.units ?? {}), [crop.name]: c } }); };
  const target = mkUnit(uc.u, uc.kg);
  const pQ = Number(new URLSearchParams(loc.search).get("p")) || 0;
  const [price, setPrice] = useState("");
  useEffect(() => { if (pQ > 0 && target) setPrice(String(rupees(convertPrice(pQ, mkUnit("quintal"), target)!))); }, [pQ, uc.u, uc.kg]); // eslint-disable-line react-hooks/exhaustive-deps
  // the quantity starts from what the farmer entered on Today (their own unit, per crop), never from the price unit
  const [lines, setLines] = useState<Line[]>([blank()]);
  const [loose, setLoose] = useState("");
  const [filled, setFilled] = useState("");
  useEffect(() => {
    if (!crop || filled === crop.name) return;
    if (!sel.qtyBy?.[crop.name]) {
      // nothing entered on Today yet: no amount is assumed; an empty bag line takes the bag size the farmer already
      // told us (remembered bag weight, or the bag chosen for showing prices), and the count stays empty
      const kg = sel.packKg?.[crop.name]?.bag ?? (isPackage(uc.u) ? uc.kg : undefined);
      setLines([blank(kg)]); setLoose(""); if (kg != null || !isPackage(uc.u)) setFilled(crop.name);
      return;
    }
    const q = entryFor(sel, crop.name);
    if (isPackage(q.u)) {
      const first: Line = q.tareKg ? { ...blank(), count: String(q.n), weigh: true, gross: q.kg != null ? String(q.kg) : "", tare: String(q.tareKg) }
        : { ...blank(q.kg), count: String(q.n) };
      setLines([first, ...(q.lots ?? []).map((l) => ({ ...blank(l.kg), count: String(l.n) }))]);
      setLoose(q.looseKg ? String(q.looseKg) : "");
    } else {
      const kg = qtyKg(q);
      setLines([blank()]); setLoose(kg != null && kg > 0 ? String(kg) : "");
    }
    setFilled(crop.name);
  }, [crop, filled, sel, uc.u, uc.kg]);
  const [costs, setCosts] = useState<Record<string, string>>({});
  const [cut, setCut] = useState("");
  const [copied, setCopied] = useState(false);

  // every input checked; a wrong one names itself instead of giving a wrong total
  const calc = useMemo((): { e?: Earnings; err?: Key } => {
    try {
      if (!target) return { err: "unitNeedKg" };
      const pr = n(price); if (!(pr > 0)) return { err: "calcNeedPrice" };
      const used = lines.filter((l) => l.count.trim() !== "");
      if (used.some((l) => (l.weigh ? l.gross.trim() === "" || l.tare.trim() === "" : l.netKg.trim() === ""))) return { err: "calcNeedNetKg" };
      const lots = used.map((l) => ({
        count: n(l.count), netKg: l.weigh ? packageNet(n(l.gross), n(l.tare), n(l.ded)) : n(l.netKg) }));
      const kgTotal = totalKg(lots, n(loose));
      if (!(kgTotal > 0)) return { err: "calcNeedQty" };
      const perKg = convertPrice(pr, target, mkUnit("kg")!)!;
      const c: Record<string, number> = {};
      for (const k of COSTS) c[k] = n(costs[k] ?? "");
      return { e: earnings(perKg, kgTotal, { ...c, commissionPct: n(costs.commissionPct ?? ""), mandiFeePct: n(costs.mandiFeePct ?? ""), qualityCutKg: n(cut) }) };
    } catch { return { err: "calcBadInput" }; }
  }, [price, lines, loose, costs, cut, target]);

  const e = calc.e;
  const lineKg = (l: Line) => { try { return l.weigh ? packageNet(n(l.gross), n(l.tare), n(l.ded)) : n(l.netKg); } catch { return null; } };
  const summary = e ? [
    `${cropName} · ${t("calcTitle")}`,
    `${t("calcWeight")}: ${e.saleKg.toLocaleString("en-IN")} kg = ${(e.saleKg / 100).toLocaleString("en-IN")} ${t("quintals")}`,
    `${t("calcPrice")}: ${inr(n(price))} / ${unitLabel(uc, lang)} (= ${inr(rupees(e.perKg))}/kg)`,
    `${t("calcGross")}: ${inr(rupees(e.gross))}`,
    ...(e.commission ? [`${t("calcCommission")}: −${inr(rupees(e.commission))}`] : []),
    ...(e.mandiFee ? [`${t("calcMandiFee")}: −${inr(rupees(e.mandiFee))}`] : []),
    ...e.items.map(([k, v]) => `${t(`cost_${k}` as Key)}: −${inr(rupees(v))}`),
    `${t("calcNet")}: ${inr(rupees(e.net))}`,
  ].join("\n") : "";
  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: t("calcTitle"), text: summary });
      else { await navigator.clipboard.writeText(summary); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    } catch { /* closed by the farmer */ }
  }
  if (crop && cropUnits(crop.name).report !== "quintal") return (
    <div className="stack"><Notice kind="warn">{t("unitUnverified")}</Notice><Link className="btn btn-ghost" to="/">{t("back")}</Link></div>);

  return (
    <div className="stack calc">
      <Card title={t("calcTitle")} sub={t("calcSub", { crop: cropName })}>
        {crop && <UnitPicker crop={crop.name} value={uc} onChange={setUnit} />}
        <Field label={t("calcPriceIn", { unit: unitLabel(uc, lang) })} hint={pQ ? t("calcPriceFrom", { price: inr(pQ) }) : t("calcPriceType")}>
          <Input type="number" inputMode="decimal" value={price} onChange={(ev) => setPrice(ev.target.value)} />
        </Field>
      </Card>

      <Card title={t("calcQty")}>
        {lines.map((l, i) => (
          <div key={i} className="calc-line">
            <div className="grid2">
              <Field label={t("calcBags")}><Input type="number" inputMode="numeric" min={0} value={l.count}
                onChange={(ev) => setLines(lines.map((x, j) => (j === i ? { ...x, count: ev.target.value } : x)))} /></Field>
              {!l.weigh ? (
                <Field label={t("calcNetPer")}><Input type="number" inputMode="decimal" value={l.netKg}
                  onChange={(ev) => setLines(lines.map((x, j) => (j === i ? { ...x, netKg: ev.target.value } : x)))} /></Field>
              ) : (
                <div className="grid2">
                  <Field label={t("calcGrossPer")}><Input type="number" inputMode="decimal" value={l.gross}
                    onChange={(ev) => setLines(lines.map((x, j) => (j === i ? { ...x, gross: ev.target.value } : x)))} /></Field>
                  <Field label={t("calcTarePer")}><Input type="number" inputMode="decimal" value={l.tare}
                    onChange={(ev) => setLines(lines.map((x, j) => (j === i ? { ...x, tare: ev.target.value } : x)))} /></Field>
                  <Field label={t("calcDedPer")} hint={t("calcDedHint")}><Input type="number" inputMode="decimal" value={l.ded}
                    onChange={(ev) => setLines(lines.map((x, j) => (j === i ? { ...x, ded: ev.target.value } : x)))} /></Field>
                </div>
              )}
            </div>
            <div className="row-btns">
              <button type="button" className="link" onClick={() => setLines(lines.map((x, j) => (j === i ? { ...x, weigh: !x.weigh } : x)))}>
                {l.weigh ? t("calcUseNet") : t("calcUseGross")}</button>
              {l.weigh && lineKg(l) != null && <span className="muted small">= {lineKg(l)} kg {t("calcNetEach")}</span>}
              {lines.length > 1 && <button type="button" className="link" onClick={() => setLines(lines.filter((_, j) => j !== i))}>{t("calcRemove")}</button>}
            </div>
          </div>
        ))}
        <Button variant="ghost" onClick={() => setLines([...lines, blank()])}>➕ {t("calcAddLine")}</Button>
        <Field label={t("calcLoose")}><Input type="number" inputMode="decimal" value={loose} onChange={(ev) => setLoose(ev.target.value)} /></Field>
        <Field label={t("calcCut")} hint={t("calcCutHint")}><Input type="number" inputMode="decimal" value={cut} onChange={(ev) => setCut(ev.target.value)} /></Field>
      </Card>

      <Card title={t("calcCosts")} sub={t("calcCostsSub")}>
        <div className="grid2">
          {COSTS.map((k) => (
            <Field key={k} label={`${t(`cost_${k}` as Key)} (₹)`}><Input type="number" inputMode="decimal" value={costs[k] ?? ""}
              onChange={(ev) => setCosts({ ...costs, [k]: ev.target.value })} /></Field>))}
          <Field label={t("calcCommissionPct")}><Input type="number" inputMode="decimal" value={costs.commissionPct ?? ""} onChange={(ev) => setCosts({ ...costs, commissionPct: ev.target.value })} /></Field>
          <Field label={t("calcMandiFeePct")}><Input type="number" inputMode="decimal" value={costs.mandiFeePct ?? ""} onChange={(ev) => setCosts({ ...costs, mandiFeePct: ev.target.value })} /></Field>
        </div>
      </Card>

      <section className="patti calc-result" aria-live="polite">
        {calc.err ? <p className="muted">{t(calc.err)}</p> : e && (<>
          <div className="rows">
            <div className="row"><span>{t("calcWeight")}</span><b>{e.saleKg.toLocaleString("en-IN")} kg</b>
              <span className="muted small">= {(e.saleKg / 100).toLocaleString("en-IN")} {t("quintals")} = {(e.saleKg / 1000).toLocaleString("en-IN")} {t("tonnes")}</span></div>
            <div className="row"><span>{t("calcPrice")}</span><b>{inr(rupees(e.perKg))} / kg</b><span className="muted small">{t("calcConverted")}</span></div>
            <div className="row big"><span>{t("calcGross")}</span><b>{inr(rupees(e.gross))}</b></div>
            {e.commission > 0 && <div className="row"><span>{t("calcCommission")}</span><b>− {inr(rupees(e.commission))}</b></div>}
            {e.mandiFee > 0 && <div className="row"><span>{t("calcMandiFee")}</span><b>− {inr(rupees(e.mandiFee))}</b></div>}
            {e.items.map(([k, v]) => <div key={k} className="row"><span>{t(`cost_${k}` as Key)}</span><b>− {inr(rupees(v))}</b></div>)}
            <div className="row big net"><span>{t("calcNet")}</span><b>{inr(rupees(e.net))}</b></div>
          </div>
          <p className="muted tiny">{t("calcNotProfit")}</p>
          <div className="row-btns">
            <Button onClick={share}>📤 {t("calcShare")}</Button>
            {copied && <span className="muted small">{t("calcCopied")}</span>}
          </div>
          <Listen text={t("calcSay", { crop: cropName, gross: inr(rupees(e.gross)), costs: inr(rupees(e.totalCosts)), net: inr(rupees(e.net)) })} />
        </>)}
      </section>
      <Link className="btn btn-ghost" to="/">{t("back")}</Link>
    </div>
  );
}
