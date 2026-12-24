import { JoinCard } from "../components/JoinCard";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase, errKey } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useT, type Key } from "../lib/i18n";
import { loadIndex, type Index } from "../lib/data";
import { cropIcon } from "../lib/crops";
import { PHONE_RE, validPin, mobileOf } from "../lib/format";
import { Button, Card, Field, Input, Notice, Select } from "../components/ui";
import { AP_DISTRICTS } from "./districts";
import { BusinessCard } from "../components/BusinessCard";
import { RolePicker } from "../components/RolePicker";
import { IosInstallHint } from "../components/IosInstallHint";
import { useRole } from "../lib/roles";

type Msg = { kind: "ok" | "err"; key: Key } | null;

export default function Profile() {
  const { t, lang, setLang } = useT();
  const [size, setSizeState] = useState(() => localStorage.getItem("textSize") ?? "normal");
  const setSize = (v: string) => { localStorage.setItem("textSize", v); document.documentElement.classList.toggle("big-text", v === "big"); document.documentElement.classList.toggle("huge-text", v === "huge"); setSizeState(v); };
  const { profile, session, reloadProfile, signOut, guest } = useAuth();
  const [idx, setIdx] = useState<Index | null>(null);
  const [f, setF] = useState({ full_name: "", phone: "", district: "", village: "", farm_acres: "", main_crops: [] as string[] });
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { loadIndex().then(setIdx); }, []);
  useEffect(() => {
    if (profile) setF({ full_name: profile.full_name ?? "", phone: profile.phone ?? "", district: profile.district ?? "", village: profile.village ?? "",
      farm_acres: profile.farm_acres == null ? "" : String(profile.farm_acres), main_crops: profile.main_crops ?? [] });
  }, [profile]);
  const save = async () => {
    setMsg(null);
    const phone = f.phone.replace(/[ -]/g, "");
    if (phone && !PHONE_RE.test(phone)) return setMsg({ kind: "err", key: "errPhone" });
    const acres = f.farm_acres === "" ? null : Number(f.farm_acres);
    setBusy(true);
    const { error } = await supabase.from("profiles").update({ full_name: f.full_name.trim() || null, phone: phone || null, district: f.district || null,
      village: f.village.trim() || null, farm_acres: acres != null && acres >= 0 && acres <= 10000 ? acres : null, main_crops: f.main_crops,
      language: lang === "te" ? "Telugu" : "English" }).eq("id", session!.user.id);
    setBusy(false);
    if (error) setMsg({ kind: "err", key: errKey(error) }); else { setMsg({ kind: "ok", key: "savedOk" }); reloadProfile(); }
  };
  const toggle = (c: string) => setF((x) => ({ ...x, main_crops: x.main_crops.includes(c) ? x.main_crops.filter((y) => y !== c) : [...x.main_crops, c].slice(0, 8) }));
  const { role } = useRole();
  return (
    <div className="stack">
      <Card title={t("language")}>
        <div className="lang-big">
          <button className={lang === "te" ? "on" : ""} onClick={() => setLang("te")}>తెలుగు</button>
          <button className={lang === "en" ? "on" : ""} onClick={() => setLang("en")}>English</button>
        </div>
      </Card>
      <RolePicker mode="profile" />
      <IosInstallHint />
      <Card title={t("moreTools")}>
        <div className="row-btns wrap">
          <Link className="btn btn-ghost" to="/">🏠 {t("navHome")}</Link>
          {role !== "farmer" && <Link className="btn btn-ghost" to="/biz">🧮 {t("bizTab")}</Link>}
          <Link className="btn btn-ghost" to="/records">📋 {t("records")}</Link>
          <Link className="btn btn-ghost" to="/saved">📂 {t("savedTitle")}</Link>
          <Link className="btn btn-ghost" to="/report">📣 {t("report")}</Link>
          <Link className="btn btn-ghost" to="/calc">➗ {t("calcOpen")}</Link>
        </div>
      </Card>
      <Card title={t("textSize")}>
        <div className="seg wide">
          <button className={size === "normal" ? "on" : ""} onClick={() => setSize("normal")}>{t("normalText")}</button>
          <button className={size === "big" ? "on" : ""} onClick={() => setSize("big")}><b>అ A</b> {t("bigText")}</button>
          <button className={size === "huge" ? "on" : ""} onClick={() => setSize("huge")}><b style={{ fontSize: "1.25em" }}>అ A</b> {t("hugeText")}</button>
        </div>
      </Card>
      {guest ? <>
        <JoinCard why="joinWhyProfile" />
        <Card><div className="row-btns"><Link className="btn btn-plain" to="/privacy">{t("privacy")}</Link></div></Card>
      </> : <>
      <Card title={t("myDetails")} sub={mobileOf(session?.user.email) ? `📱 +91 ${mobileOf(session?.user.email)}` : session?.user.email}>
        <div className="grid2">
          <Field label={t("fullName")}><Input value={f.full_name} maxLength={80} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
          {!mobileOf(session?.user.email) && <Field label={t("mobile")}><Input type="tel" inputMode="tel" value={f.phone} maxLength={16} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>}
          <Field label={t("district")}><Select value={f.district} onChange={(e) => setF({ ...f, district: e.target.value })}>
            <option value="">{t("choose")}</option>{AP_DISTRICTS.map((d) => <option key={d}>{d}</option>)}</Select></Field>
          <Field label={t("village")}><Input value={f.village} maxLength={80} onChange={(e) => setF({ ...f, village: e.target.value })} /></Field>
          <Field label={t("farmSize")}><Input type="number" inputMode="decimal" value={f.farm_acres} onChange={(e) => setF({ ...f, farm_acres: e.target.value })} /></Field>
        </div>
        <Field label={t("myCrops")} hint={t("myCropsHint")}>
          <div className="chips">{(idx?.crops ?? []).map((c) => (
            <button key={c.slug} type="button" className={`chip ${f.main_crops.includes(c.name) ? "on" : ""}`} onClick={() => toggle(c.name)} aria-pressed={f.main_crops.includes(c.name)}>
              {cropIcon(c.name)} {lang === "te" ? c.te : c.name}</button>))}</div>
        </Field>
        <Button onClick={save} busy={busy}>{t("save")}</Button>
        {msg && <Notice kind={msg.kind}>{t(msg.key)}</Notice>}
      </Card>
      <PasswordCard />
      <div id="business" />{session && idx && <BusinessCard userId={session.user.id} crops={idx.crops} />}
      {!session && <p className="small muted">{t("offersSignIn")}</p>}
      <FeedbackCard />
      <Card>
        <div className="row-btns">
          <Button variant="ghost" onClick={signOut}>🚪 {t("signOut")}</Button>
          <Link className="btn btn-plain" to="/privacy">{t("privacy")}</Link>
        </div>
        <DeleteAccountBox />
      </Card>
      </>}
      <p className="muted tiny center">Mandi Desk AP 3.0 · {t("about")}</p>
    </div>
  );
}

function PasswordCard() {
  const { t } = useT();
  const [a, setA] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const go = async () => {
    if (!validPin(a)) return setMsg({ kind: "err", key: "errPin" });
    setBusy(true); const { error } = await supabase.auth.updateUser({ password: a }); setBusy(false);
    if (error) setMsg({ kind: "err", key: errKey(error) }); else { setMsg({ kind: "ok", key: "pinChanged" }); setA(""); }
  };
  return (
    <Card title={t("changePin")}>
      <Field label={t("newPin")} hint={t("pinHint")}>
        <Input type={show ? "text" : "password"} inputMode="numeric" maxLength={6} autoComplete="new-password" value={a} className="pin"
               onChange={(e) => setA(e.target.value.replace(/\D/g, "").slice(0, 6))} /></Field>
      <div className="row-btns"><Button variant="ghost" onClick={go} busy={busy}>{t("changePin")}</Button>
        <Button variant="plain" onClick={() => setShow(!show)}>{show ? t("hidePin") : t("showPin")}</Button></div>
      {msg && <Notice kind={msg.kind}>{t(msg.key)}</Notice>}
    </Card>
  );
}

function FeedbackCard() {
  const { t } = useT();
  const [stars, setStars] = useState(4); const [text, setText] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const go = async () => {
    if (!text.trim()) return setMsg({ kind: "err", key: "errMessage" });
    const { error } = await supabase.from("feedback").insert({ rating: stars, message: text.trim().slice(0, 2000) });
    if (error) setMsg({ kind: "err", key: errKey(error) }); else { setMsg({ kind: "ok", key: "feedbackThanks" }); setText(""); }
  };
  return (
    <Card title={t("feedback")}>
      <div className="stars" role="radiogroup" aria-label="★">{[1, 2, 3, 4, 5].map((s) => (
        <button key={s} role="radio" aria-checked={stars === s} aria-label={`${s}`} className={s <= stars ? "on" : ""} onClick={() => setStars(s)}>★</button>))}</div>
      <textarea className="inp" rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} aria-label={t("message")} placeholder={t("message")} />
      <Button variant="ghost" onClick={go}>{t("send")}</Button>
      {msg && <Notice kind={msg.kind}>{t(msg.key)}</Notice>}
    </Card>
  );
}

export function DeleteAccountBox() {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const go = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("delete_my_account");
    setBusy(false);
    if (error) return setMsg({ kind: "err", key: errKey(error) });
    setMsg({ kind: "ok", key: "deletedOk" });
    // the account is gone on the server: only clear this phone's session
    setTimeout(() => {
      Object.keys(localStorage).filter((k) => k.startsWith("sb-") && k.endsWith("-auth-token")).forEach((k) => localStorage.removeItem(k));
      location.replace(location.pathname + "#/"); location.reload();
    }, 1500);
  };
  return (
    <div className="danger-zone">
      {!open ? <Button variant="plain" className="neg" onClick={() => setOpen(true)}>🗑️ {t("deleteAccount")}</Button> : (
        <>
          <p className="small">{t("deleteWarn")}</p>
          <Input value={word} onChange={(e) => setWord(e.target.value)} aria-label="DELETE" autoCapitalize="characters" placeholder="DELETE" />
          <div className="row-btns">
            <Button variant="danger" disabled={word.trim().toUpperCase() !== "DELETE"} busy={busy} onClick={go}>{t("deletePermanently")}</Button>
            <Button variant="plain" onClick={() => { setOpen(false); setWord(""); }}>{t("cancel")}</Button>
          </div>
        </>
      )}
      {msg && <Notice kind={msg.kind}>{t(msg.key)}</Notice>}
    </div>
  );
}
