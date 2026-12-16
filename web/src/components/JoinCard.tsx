// Shown to guests (trying the app without an account) where something must be saved on the server.
import { useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { useT, type Key } from "../lib/i18n";
import { Button, Card } from "./ui";

export function JoinCard({ why, compact = false }: { why: Key; compact?: boolean }) {
  const { t } = useT();
  const { endGuest } = useAuth();
  const nav = useNavigate();
  const go = (m: "in" | "up") => { endGuest(m); nav("/", { replace: true }); };
  return (
    <Card className="join-card">
      <p className="join-why">🔒 {t(why)}</p>
      {!compact && <ul className="join-list"><li>{t("joinSave")}</li><li>{t("joinTell")}</li><li>{t("joinFree")}</li></ul>}
      <div className="row-btns">
        <Button onClick={() => go("up")}>✅ {t("joinCreate")}</Button>
        <Button variant="ghost" onClick={() => go("in")}>{t("joinLogin")}</Button>
      </div>
    </Card>
  );
}

/** Thin line at the top for guests: they are trying the app, nothing is saved, one tap to join. */
export function GuestBar() {
  const { t } = useT();
  const { guest, endGuest } = useAuth();
  const nav = useNavigate();
  if (!guest) return null;
  return (
    <div className="guest-bar" role="status">
      <span>👀 {t("guestBar")}</span>
      <button type="button" className="link" onClick={() => { endGuest("up"); nav("/", { replace: true }); }}>{t("joinCreate")}</button>
    </div>
  );
}
