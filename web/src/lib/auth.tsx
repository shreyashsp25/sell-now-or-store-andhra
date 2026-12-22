import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, configured } from "./supabase";

export interface Profile {
  id: string; email: string | null; full_name: string | null; phone: string | null; district: string | null;
  village: string | null; main_crops: string[] | null; farm_acres: number | null; language: string | null;
  role: "farmer" | "admin"; created_at: string;
  user_roles?: string[] | null; prefs?: Record<string, unknown> | null;
}
interface AuthState {
  ready: boolean; session: Session | null; profile: Profile | null; isAdmin: boolean; recovering: boolean;
  reloadProfile: () => Promise<void>; signOut: () => Promise<void>; clearRecovery: () => void;
  /** Not signed in: the app opens anyway (landing page) and everything that needs no saving works; nothing is stored. */
  guest: boolean; authMode: (mode?: "in" | "up") => void;
}
let guestNow = false;
const Ctx = createContext<AuthState>(null!);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!configured);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [recovering, setRecovering] = useState(() => sessionStorage.getItem("recovery") === "1");
  guestNow = ready && !session;
  useEffect(() => {                                     // count each device's first visit without an account, once
    if (!ready || session) return;
    if (navigator.webdriver) return;                               // automated test browsers are not visitors
    try { if (localStorage.getItem("guestCounted") === "1") return; localStorage.setItem("guestCounted", "1"); } catch { return; }
    logGuest("guest_start");
  }, [ready, session]);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) { setProfile(null); return; }
    const { data } = await supabase.from("profiles").select("*").eq("id", s.user.id).maybeSingle();
    setProfile((data as Profile) ?? null);
  }, []);

  useEffect(() => {
    if (!configured) return;
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session); await loadProfile(data.session); setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === "PASSWORD_RECOVERY") setRecovering(true);
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED" || event === "PASSWORD_RECOVERY")
        setTimeout(() => loadProfile(s), 0);
      if (event === "SIGNED_IN") supabase.from("app_events").insert({ event: "sign_in" }).then(() => undefined);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  const value: AuthState = {
    ready, session, profile, isAdmin: profile?.role === "admin", recovering,
    guest: !session,
    authMode: (mode = "in") => { try { sessionStorage.setItem("authMode", mode); } catch { /* ignore */ } },
    reloadProfile: () => loadProfile(session),
    signOut: async () => { await supabase.auth.signOut(); setProfile(null); },
    clearRecovery: () => { sessionStorage.removeItem("recovery"); setRecovering(false); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);

/** Records an action for the admin's activity view; never interrupts the farmer. */
export function logEvent(event: string, detail: Record<string, unknown> = {}) {
  if (!configured || guestNow) return;            // guests: nothing is stored
  supabase.from("app_events").insert({ event, detail }).then(() => undefined, () => undefined);
}

/** Counts guest visits without any personal data (only the event name), so the team knows if trying first helps. */
function logGuest(event: string) {
  if (!configured) return;
  supabase.rpc("guest_event", { e: event }).then(() => undefined, () => undefined);
}
