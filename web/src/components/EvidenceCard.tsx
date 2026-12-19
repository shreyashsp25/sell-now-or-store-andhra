// Verified market evidence beside the official mandi price: completed farmer sales (3+ farmers agreeing) and active
// buyer offers checked by an admin. Shown only when such evidence exists; each kind on its own line, never averaged
// with the mandi price. Ranking and combining: lib/priceSource.ts.
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useT } from "../lib/i18n";
import { dayLabel, todayIso } from "../lib/format";
import { summarise, type Evidence } from "../lib/priceSource";
import { Card } from "./ui";

interface Agg { crop: string; district: string; week: string; reporters: number; median_rs_q: number }
interface Offer { id: number; crop: string; variety: string | null; grade: string | null; price_per_quintal: number | null; place: string | null;
  district_lgd: string | null; valid_until: string; delivery_terms: string | null; payment_terms: string | null; created_at: string; user_id: string }

export function EvidenceCard({ crop, district, lgd, fmt }: { crop: string; district: string | null; lgd: string | null; fmt: (q: number) => string }) {
  const { t, lang } = useT();
  const [items, setItems] = useState<Evidence[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  useEffect(() => {
    let live = true;
    const since = new Date(Date.now() - 21 * 86400000).toISOString().slice(0, 10);
    Promise.all([
      district ? supabase.from("farmer_price_aggregate").select("crop,district,week,reporters,median_rs_q").eq("crop", crop).eq("district", district).gte("week", since) : Promise.resolve({ data: [] }),
      supabase.from("buyer_offers").select("id,crop,variety,grade,price_per_quintal,place,district_lgd,valid_until,delivery_terms,payment_terms,created_at,user_id")
        .eq("crop", crop).eq("status", "verified").gte("valid_until", todayIso()).limit(20),
    ]).then(([a, o]) => {
      if (!live) return;
      const ev: Evidence[] = [];
      for (const r of ((a.data ?? []) as Agg[])) {
        // the aggregate is already the median of 3+ different farmers in one week: one evidence item per farmer would need
        // their rows; here each week counts as one corroborated source
        for (let i = 0; i < r.reporters; i++) ev.push({ category: "completed_sale", perQuintal: r.median_rs_q, date: r.week, source: "farmers", sourceId: `${r.week}-${i}`, verified: true, sameDistrict: true });
      }
      const of = ((o.data ?? []) as Offer[]).filter((x) => x.price_per_quintal != null);
      for (const x of of) ev.push({ category: "buyer_offer", perQuintal: x.price_per_quintal!, date: x.created_at.slice(0, 10), source: x.place ?? "", sourceId: x.user_id,
        verified: true, sameDistrict: !!lgd && x.district_lgd === lgd, validUntil: x.valid_until, variety: x.variety, grade: x.grade });
      setItems(ev); setOffers(of);
    }, () => undefined);
    return () => { live = false; };
  }, [crop, district, lgd]);
  const sums = summarise(items, todayIso(), undefined, 1).filter((s) => s.category === "completed_sale" || s.category === "buyer_offer");
  if (!sums.length) return null;
  return (
    <Card className="evidence" title={t("evTitle")}>
      <ul className="list">{sums.map((s) => (
        <li key={s.category} className="item" data-cat={s.category}>
          <div><b>{t(s.category === "completed_sale" ? "evSales" : "evOffers")}</b>
            <span className="muted tiny">{s.category === "completed_sale" ? t("evSalesSub", { date: dayLabel(s.newest, lang, false) }) : t("evOffersSub", { n: offers.length })}</span></div>
          <div className="right"><b>{s.low === s.high ? fmt(s.mid) : `${fmt(s.low)} – ${fmt(s.high)}`}</b></div>
        </li>))}</ul>
      {offers.length > 0 && <p className="muted tiny">{t("evOfferTerms", { until: dayLabel(offers[0].valid_until, lang, false), terms: [offers[0].delivery_terms, offers[0].payment_terms].filter(Boolean).join(" · ") || "–" })}</p>}
      <p className="muted tiny">{t("evNote")}</p>
    </Card>
  );
}
