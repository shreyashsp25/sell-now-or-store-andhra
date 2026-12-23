import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { useT, type Key } from "../lib/i18n";
import { useAuth } from "../lib/auth";
import { Notice } from "./ui";
import { LoginButton } from "./JoinCard";
import { navFor, useRole, ROLE_ICON } from "../lib/roles";
import { RolePicker } from "./RolePicker";
import { UpdateNotice } from "./UpdateNotice";
import { Signboard } from "./Art";


export default function Layout() {
  // keep the page's bottom space equal to the real tab bar height (it grows with bigger letters or Telugu text)
  const barRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = barRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const set = () => document.documentElement.style.setProperty("--tabbar-h", `${Math.ceil(el.getBoundingClientRect().height)}px`);
    const ro = new ResizeObserver(set); ro.observe(el); set();
    return () => ro.disconnect();
  }, []);

  const { t, lang, setLang } = useT();
  const { isAdmin } = useAuth();
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    addEventListener("online", on); addEventListener("offline", off);
    return () => { removeEventListener("online", on); removeEventListener("offline", off); };
  }, []);
  const { role, chosen } = useRole();
  // returning users open straight into their remembered workspace (once per app start)
  const loc = useLocation(), go = useNavigate();
  useEffect(() => { if (chosen && role !== "farmer" && loc.pathname === "/") go("/biz", { replace: true }); }, []);  // eslint-disable-line react-hooks/exhaustive-deps
  const tabs = navFor(role);
  // admin comes only from the account (profiles.role), never from the role chooser
  const items: { to: string; key: string; icon: string }[] = isAdmin ? [...tabs, { to: "/admin", key: "admin", icon: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" }] : tabs;
  return (
    <div className="shell">
      <header className="appbar">
        <div className="brand"><img src="./icon.svg" alt="" width={30} height={30} /><div><b>{t("appName")}</b><small><span className="app-sub">{t("appSub")} · </span><span className="role-tag">{ROLE_ICON[role]} {t(`ur_${role}` as Key)}</span></small></div></div>
        <div className="appbar-right">
          <button className={`lang ${lang === "en" ? "te-text" : ""}`} onClick={() => setLang(lang === "en" ? "te" : "en")} aria-label="Change language">{lang === "en" ? "తెలుగు" : "English"}</button>
          {(chosen || isAdmin) && <NavLink to="/ask" className="mic-top" aria-label={t("askOpen")}>🎤</NavLink>}
          <LoginButton />
        </div>
      </header>
      {!online && <div className="offline"><Notice kind="warn">{t("offline")}</Notice></div>}
      <main className="content"><UpdateNotice />{chosen || isAdmin ? <Outlet /> : <div className="stack"><Signboard /><RolePicker /></div>}</main>
      <nav className="tabbar" aria-label="Main" ref={barRef} hidden={!chosen && !isAdmin}>
        {items.map((it) => (
          <NavLink key={it.to} to={it.to} end={it.to === "/" || it.to === "/biz"} className={({ isActive }) => `tab ${isActive ? "on" : ""}`}>
            <svg viewBox="0 0 24 24" aria-hidden><path d={it.icon} /></svg><span>{t(it.key as Key)}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
