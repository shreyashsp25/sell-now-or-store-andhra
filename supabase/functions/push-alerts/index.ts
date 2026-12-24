// Background price alerts by Web Push. Called every 2 hours by pg_cron (header x-push-token) and by a signed-in farmer
// for a test message ({ "action": "test" } with their session). VAPID keys come from private.config via push_config().
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, apikey, content-type, x-push-token" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "content-type": "application/json" } });

const TXT = {
  en: { above: (c: string, p: number) => `${c}: price reached ₹${p} per quintal`, below: (c: string, p: number) => `${c}: price fell to ₹${p} per quintal`,
        jump: (c: string, p: number, x: number) => `${c}: price moved ${x > 0 ? "+" : ""}${x}% in about a week (now ₹${p} per quintal)`,
        body: "Mandi median of the latest report day. Open the app for details.", test: "Test message: background alerts work on this phone." },
  te: { above: (c: string, p: number) => `${c}: ధర క్వింటాల్‌కు ₹${p} చేరింది`, below: (c: string, p: number) => `${c}: ధర క్వింటాల్‌కు ₹${p}కి తగ్గింది`,
        jump: (c: string, p: number, x: number) => `${c}: సుమారు వారంలో ధర ${x > 0 ? "+" : ""}${x}% మారింది (ఇప్పుడు ₹${p})`,
        body: "తాజా రిపోర్ట్ రోజు మండీ మధ్య ధర. వివరాలకు యాప్ తెరవండి.", test: "పరీక్ష సందేశం: ఈ ఫోన్‌లో బ్యాక్‌గ్రౌండ్ హెచ్చరికలు పనిచేస్తున్నాయి." },
};

async function send(subs: any[], payload: object) {
  let ok = 0, bad = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 6 * 3600 });
      ok++; await admin.from("push_subscriptions").update({ last_ok_at: new Date().toISOString(), failures: 0 }).eq("id", s.id);
    } catch (e) {
      bad++;
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await admin.from("push_subscriptions").delete().eq("id", s.id);   // the phone unsubscribed
      else await admin.from("push_subscriptions").update({ failures: (s.failures ?? 0) + 1 }).eq("id", s.id);
    }
  }
  return { ok, bad };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const { data: cfg } = await admin.rpc("push_config");
  if (!cfg?.vapid_private) return json({ error: "push not configured" }, 500);
  webpush.setVapidDetails("mailto:shreyashsp25@users.noreply.github.com", cfg.vapid_public, cfg.vapid_private);
  const body = await req.json().catch(() => ({}));
  if (body.action === "test") {
    const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
    const { data: u } = await admin.auth.getUser(jwt);
    if (!u?.user) return json({ error: "sign in first" }, 401);
    const { data: subs } = await admin.from("push_subscriptions").select("*").eq("user_id", u.user.id);
    if (!subs?.length) return json({ error: "no subscription" }, 404);
    const r = await send(subs, { title: "Mandi Desk", body: TXT[(subs[0].lang as "en" | "te") ?? "en"].test, tag: "test" });
    return json(r);
  }
  if (req.headers.get("x-push-token") !== cfg.push_cron_token) return json({ error: "not allowed" }, 401);
  const { data: due, error } = await admin.rpc("push_due");
  if (error) return json({ error: error.message }, 500);
  let sent = 0, failed = 0;
  for (const a of due ?? []) {
    // only phones that asked for this kind of message (Settings: target price / sudden change)
    const kind = a.direction === "jump" ? "sudden" : "target";
    const { data: all } = await admin.from("push_subscriptions").select("*").eq("user_id", a.user_id);
    const subs = (all ?? []).filter((s: { categories?: string[] }) => (s.categories ?? ["target", "sudden"]).includes(kind));
    if (!subs.length) continue;
    const L = TXT[(subs[0].lang as "en" | "te") ?? "en"];
    // the alert names its place: "Paddy · Tenali" when it watches one mandi, the crop alone for all of Andhra
    const what = a.market ? `${a.crop} · ${a.market}` : a.crop;
    const title = a.direction === "jump" ? L.jump(what, a.now, a.pct) : a.direction === "above" ? L.above(what, a.now) : L.below(what, a.now);
    const r = await send(subs, { title, body: L.body, tag: `alert-${a.alert_id}`, url: "./" });
    sent += r.ok; failed += r.bad;
    await admin.rpc("push_record", { p_alert: a.alert_id, p_user: a.user_id, p_price: a.now, p_sent: r.ok, p_failed: r.bad, p_detail: title });
  }
  return json({ due: (due ?? []).length, sent, failed });
});
