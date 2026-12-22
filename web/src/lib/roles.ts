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
export interface NavItem { to: string; key: "today" | "prices" | "ask" | "profile" | "bizTab"; icon: string }
/** About four destinations per role; farmers keep the familiar Today screen first. */
export function navFor(role: Role): NavItem[] {
  const tail: NavItem[] = [{ to: "/prices", key: "prices", icon: P.prices }, { to: "/ask", key: "ask", icon: P.ask }, { to: "/profile", key: "profile", icon: P.me }];
  return role === "farmer" ? [{ to: "/", key: "today", icon: P.home }, ...tail] : [{ to: "/biz", key: "bizTab", icon: P.calc }, ...tail];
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
