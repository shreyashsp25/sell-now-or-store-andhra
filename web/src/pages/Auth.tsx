import { useAuth } from "../lib/auth";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase, errKey } from "../lib/supabase";
import { useT, type Key } from "../lib/i18n";
import { cleanMobile, loginId, validMobile, validPin } from "../lib/format";
import { Button, Field, Input, Notice, PhoneInput, Select, Spinner } from "../components/ui";
import { loadSupport, type Support } from "../lib/support";
import { IosInstallHint } from "../components/IosInstallHint";
import { AP_DISTRICTS } from "./districts";


/** First screen on a new phone: two big buttons. */
export function LanguageChoice() {
  const { setLang } = useT();
  return (
    <div className="auth">
      <div className="auth-hero"><img src="./icon.svg" alt="" width={84} height={84} /><h1>మండి డెస్క్ · Mandi Desk</h1>
        <p>మీ భాషను ఎంచుకోండి · Choose your language</p></div>
      <div className="lang-big card">
        <button onClick={() => setLang("te")}>తెలుగు</button>
        <button onClick={() => setLang("en")}>English</button>
      </div>
    </div>
  );
}

import { CONTACT } from "./Privacy";

/** Forgot PIN: big Call and WhatsApp buttons to the helper an admin set; otherwise who to ask. */
function PinHelp({ mobile }: { mobile: string }) {
  const { t } = useT();
  const [sup, setSup] = useState<Support | null | undefined>(undefined);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { loadSupport().then(setSup); }, []);
  useEffect(() => { if (sup !== undefined) box.current?.scrollIntoView?.({ behavior: "smooth", block: "center" }); }, [sup]);
  if (sup === undefined) return <Spinner />;
  if (!sup) return <div ref={box}><Notice kind="info">{t("forgotPinText", { contact: CONTACT })}</Notice></div>;
  const m = cleanMobile(mobile);
  const text = encodeURIComponent(t("waMsg", { mobile: validMobile(m) ? m : "__________" }));
  return (
    <div className="pin-help" ref={box}>
      <b>{t("pinHelpTitle")}</b>
      <p className="small">{t("pinHelpText", { name: sup.name })}</p>
      <div className="row-btns">
        <a className="btn btn-primary" href={`tel:+91${sup.phone}`}>📞 {t("callBtn")}</a>
        <a className="btn btn-ghost" href={`https://wa.me/91${sup.whatsapp}?text=${text}`} target="_blank" rel="noopener noreferrer">💬 {t("whatsappBtn")}</a>
      </div>
    </div>
  );
}

export default function Auth() {
  const { t, lang, setLang } = useT();
  const navigate = useNavigate();
  const { startGuest } = useAuth();
  const [mode, setMode] = useState<"in" | "up">(() => { const m = sessionStorage.getItem("authMode"); sessionStorage.removeItem("authMode"); return m === "up" ? "up" : "in"; });
  const [f, setF] = useState({ mobile: "", pin: "", name: "", district: "", agree: false });
  const [show, setShow] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; keys: Key[] } | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target instanceof HTMLInputElement && e.target.type === "checkbox" ? e.target.checked : e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(null);
    const bad: Key[] = [];
    if (mode === "up" && f.name.trim().length < 2) bad.push("errName");
    if (!validMobile(f.mobile)) bad.push("errMobile");
    if (!validPin(f.pin)) bad.push("errPin");
    if (mode === "up" && !f.agree) bad.push("errAgree");
    if (bad.length) return setMsg({ kind: "err", keys: bad });
    setBusy(true);
    try {
      if (mode === "in") {
        const { error } = await supabase.auth.signInWithPassword({ email: loginId(f.mobile), password: f.pin });
        if (error) setMsg({ kind: "err", keys: [errKey(error)] });
        else if (!location.hash.startsWith("#/delete-account")) navigate("/", { replace: true });
      } else {
        const { error } = await supabase.auth.signUp({ email: loginId(f.mobile), password: f.pin,
          options: { data: { full_name: f.name.trim(), phone: cleanMobile(f.mobile), district: f.district } } });
        if (error) setMsg({ kind: "err", keys: [errKey(error)] });
        else navigate("/", { replace: true });
      }
    } finally { setBusy(false); }
  };
  const go = (m: "in" | "up") => { setMode(m); setMsg(null); setForgot(false); };

  return (
    <div className="auth">
      <div className="auth-hero">
        <button className="lang light" onClick={() => setLang(lang === "en" ? "te" : "en")}>{lang === "en" ? "తెలుగు" : "English"}</button>
        <img src="./icon.svg" alt="" width={64} height={64} />
        <h1>{t("appName")}</h1>
        <p>{t("tagline")}</p>
      </div>
      <IosInstallHint />
      <section className="card try-card">
        <button type="button" className="btn btn-primary try-btn" onClick={() => { startGuest(); navigate("/", { replace: true }); }}>👀 {t("tryFirst")}</button>
        <p className="small">{t("tryFirstSub")}</p>
      </section>
      <div className="or-line"><span>{t("orAccount")}</span></div>
      <form className="card auth-card" onSubmit={submit} noValidate>
        <div className="seg wide" role="tablist">
          <button type="button" role="tab" aria-selected={mode === "in"} className={mode === "in" ? "on" : ""} onClick={() => go("in")}>{t("signIn")}</button>
          <button type="button" role="tab" aria-selected={mode === "up"} className={mode === "up" ? "on" : ""} onClick={() => go("up")}>{t("signUp")}</button>
        </div>
        {mode === "up" && <Field label={t("fullName")}><Input value={f.name} onChange={set("name")} autoComplete="name" maxLength={80} /></Field>}
        <Field label={t("mobileNumber")}>
          <PhoneInput value={f.mobile} onChange={set("mobile")} autoComplete="tel-national" maxLength={14} placeholder="98765 43210" />
        </Field>
        <Field label={t("pin")} hint={mode === "up" ? t("pinHint") : undefined}>
          <Input type={show ? "text" : "password"} inputMode="numeric" pattern="[0-9]*" maxLength={6} value={f.pin}
                 onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, "").slice(0, 6) })} autoComplete={mode === "in" ? "current-password" : "new-password"} className="pin" />
        </Field>
        <button type="button" className="link small show-pw" onClick={() => setShow(!show)}>{show ? t("hidePin") : t("showPin")}</button>
        {mode === "up" && <>
          <Field label={`${t("district")} ${t("optional")}`}><Select value={f.district} onChange={set("district")}><option value="">{t("choose")}</option>
            {AP_DISTRICTS.map((d) => <option key={d}>{d}</option>)}</Select></Field>
          <label className="check"><input type="checkbox" checked={f.agree} onChange={set("agree")} />
            <span>{t("agree")} <Link to="/privacy">{t("privacy")}</Link></span></label>
        </>}
        <Button type="submit" busy={busy}>{mode === "in" ? t("signIn") : t("createAccount")}</Button>
        {msg && <Notice kind={msg.kind}>{msg.keys.map((k) => t(k)).join(" ")}</Notice>}
        <div className="auth-links">
          <button type="button" className="link" onClick={() => setForgot(!forgot)}>{t("forgotPin")}</button>
          <Link to="/privacy">{t("privacy")}</Link>
        </div>
        {forgot && <PinHelp mobile={f.mobile} />}
      </form>
    </div>
  );
}

export function ResetPassword({ onDone }: { onDone: () => void }) {
  const { t } = useT();
  const [a, setA] = useState("");
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<Key | null>(null);
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validPin(a)) return setMsg("errPin");
    setBusy(true); const { error } = await supabase.auth.updateUser({ password: a }); setBusy(false);
    if (error) setMsg(errKey(error)); else onDone();
  };
  return (
    <div className="auth"><div className="auth-hero"><img src="./icon.svg" alt="" width={64} height={64} /></div>
      <form className="card auth-card" onSubmit={go}>
        <h2>{t("setNewPassword")}</h2>
        <Field label={t("newPin")} hint={t("pinHint")}><Input type="text" inputMode="numeric" maxLength={6} autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value.replace(/\D/g, "").slice(0, 6))} /></Field>
        <Button type="submit" busy={busy}>{t("saveNewPassword")}</Button>
        {msg && <Notice kind="err">{t(msg)}</Notice>}
      </form></div>
  );
}
