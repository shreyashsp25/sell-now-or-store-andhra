import { NavLink, Outlet } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { useT } from "../lib/i18n";
import { useAuth } from "../lib/auth";
import { Notice } from "./ui";
import { LoginButton } from "./JoinCard";

const tabs = [
  { to: "/", key: "today", icon: "M12 3l8 6v12h-5v-7H9v7H4V9z" },
  { to: "/prices", key: "prices", icon: "M4 19h16M6 16l4-5 3 3 5-7" },
  { to: "/records", key: "records", icon: "M6 3h9l3 3v15H6zM9 9h6M9 13h6M9 17h4" },
  { to: "/report", key: "report", icon: "M4 10v4l11 5V5zM15 8a4 4 0 010 8" },
  { to: "/profile", key: "profile", icon: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0" },
] as const;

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
  const items = isAdmin ? [...tabs, { to: "/admin", key: "admin", icon: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" } as const] : tabs;
  return (
    <div className="shell">
      <header className="appbar">
        <div className="brand"><img src="./icon.svg" alt="" width={30} height={30} /><div><b>{t("appName")}</b><small>{t("appSub")}</small></div></div>
        <div className="appbar-right">
          <button className={`lang ${lang === "en" ? "te-text" : ""}`} onClick={() => setLang(lang === "en" ? "te" : "en")} aria-label="Change language">{lang === "en" ? "తెలుగు" : "English"}</button>
          <LoginButton />
        </div>
      </header>
      {!online && <div className="offline"><Notice kind="warn">{t("offline")}</Notice></div>}
      <main className="content"><Outlet /></main>
      <nav className="tabbar" aria-label="Main" ref={barRef}>
        {items.map((it) => (
          <NavLink key={it.to} to={it.to} end={it.to === "/"} className={({ isActive }) => `tab ${isActive ? "on" : ""}`}>
            <svg viewBox="0 0 24 24" aria-hidden><path d={it.icon} /></svg><span>{t(it.key)}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
