// Who is using the app: farmer, mill owner / processor, trader, buyer, FPO. A role only changes what the screens show
// (navigation, words, calculators). It never grants admin, verification or access to anyone else's data:
// admin stays profiles.role (guarded by the protect_profile trigger), and RLS decides what each account can read.
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { useAuth } from "./auth";

export type Role = "farmer" | "mill" | "trader" | "buyer" | "fpo";
export const ROLES: Role[] = ["farmer", "mill", "trader", "buyer", "fpo"];
export const ROLE_ICON: Record<Role, string> = { farmer: "🧑‍🌾", mill: "🏭", trader: "⚖️", buyer: "🛒", fpo: "🤝" };

const P = {
  home: "M12 3l8 6v12h-5v-7H9v7H4V9z", prices: "M4 19h16M6 16l4-5 3 3 5-7", ask: "M4 5h16v11H9l-5 4zM9 10h6",
  me: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0", calc: "M6 3h12v18H6zM9 7h6M9 11h2M13 11h2M9 15h2M13 15h2",
};
export interface NavItem { to: string; key: string; icon: string }
const I = { ...P, bell: "M6 16V11a6 6 0 0112 0v5l2 2H4zM10 20a2 2 0 004 0", box: "M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8",
  people: "M9 11a3 3 0 100-6 3 3 0 000 6zM3 20a6 6 0 0112 0M17 11a3 3 0 100-6M21 20a6 6 0 00-4-5.6", sale: "M4 7h16l-2 10H6zM9 7V5h6v2" };
/** Four or five destinations per role (traders and FPOs also get Alerts / Markets); Ask is the 🎤 on every screen. */
export function navFor(role: Role): NavItem[] {
  const me = { to: "/profile", key: "profile", icon: I.me }, markets = { to: "/prices", key: "navMarkets", icon: I.prices };
  switch (role) {
    case "farmer": return [{ to: "/", key: "navHome", icon: I.home }, { to: "/prices", key: "prices", icon: I.prices }, { to: "/alerts", key: "navAlerts", icon: I.bell }, me];
    case "mill": return [{ to: "/biz", key: "navMill", icon: I.calc }, markets, { to: "/stock", key: "navStock", icon: I.box }, me];
    case "trader": return [{ to: "/biz", key: "navTrade", icon: I.calc }, markets, { to: "/alerts", key: "navAlerts", icon: I.bell }, { to: "/stock", key: "navStock", icon: I.box }, me];
    case "buyer": return [{ to: "/biz", key: "navBuy", icon: I.calc }, markets, { to: "/alerts", key: "navAlerts", icon: I.bell }, me];
    case "fpo": return [{ to: "/biz", key: "navHome", icon: I.home }, { to: "/biz/members", key: "navMembers", icon: I.people }, { to: "/biz/sales", key: "navSales", icon: I.sale }, markets, me];
  }
}

const KEY = "roles";
// Guests are asked for their role every time the app is opened (kept only for this visit); signed-in users keep it on the account.
const SESSION = "roleSession";
const askedThisVisit = () => { try { return sessionStorage.getItem(SESSION) === "1"; } catch { return false; } };
interface Stored { active: Role; list: Role[]; chosen: boolean }
const valid = (r: unknown): r is Role => typeof r === "string" && (ROLES as string[]).includes(r);
export function readRoles(): Stored {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null");
    if (s && valid(s.active)) return { active: s.active, list: (s.list ?? [s.active]).filter(valid), chosen: !!s.chosen };
  } catch { /* fall through */ }
  return { active: "farmer", list: ["farmer"], chosen: false };   // existing users without a role are farmers
}
function write(s: Stored) {
  localStorage.setItem(KEY, JSON.stringify(s));
  if (s.chosen) try { sessionStorage.setItem(SESSION, "1"); } catch { /* private mode */ }
  dispatchEvent(new Event("roles"));
}

/** Current role, all roles of this person, and a setter that also saves to the account when signed in. */
export function useRole() {
  const { profile, session, reloadProfile } = useAuth();
  const [s, setS] = useState<Stored>(readRoles);
  useEffect(() => { const on = () => setS(readRoles()); addEventListener("roles", on); return () => removeEventListener("roles", on); }, []);
  // signed in: the account's roles win the first time this phone sees them
  useEffect(() => {
    const list = (profile?.user_roles ?? []).filter(valid);
    if (!profile || !list.length) return;
    const cur = readRoles();
    const active = valid(profile.prefs?.activeRole) && list.includes(profile.prefs!.activeRole as Role) ? profile.prefs!.activeRole as Role : list.includes(cur.active) ? cur.active : list[0];
    if (cur.active !== active || cur.list.join() !== list.join() || !cur.chosen) write({ active, list, chosen: true });
  }, [profile]);
  const save = async (next: Stored) => {
    write(next);
    if (session && profile) {
      await supabase.from("profiles").update({ user_roles: next.list, prefs: { ...(profile.prefs ?? {}), activeRole: next.active } }).eq("id", profile.id);
      reloadProfile();
    }
  };
  return {
    role: s.active, roles: s.list, chosen: session ? s.chosen : s.chosen && askedThisVisit(),
    choose: (r: Role) => save({ active: r, list: s.list.includes(r) ? s.list : [...s.list, r], chosen: true }),
    toggle: (r: Role) => { const list = s.list.includes(r) ? s.list.filter((x) => x !== r) : [...s.list, r]; if (!list.length) return; save({ active: list.includes(s.active) ? s.active : list[0], list, chosen: true }); },
  };
}
