// Shown where something must be saved on the server and the farmer has no account yet.
import { useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { useT, type Key } from "../lib/i18n";
import { Button, Card } from "./ui";

export function JoinCard({ why, compact = false }: { why: Key; compact?: boolean }) {
  const { t } = useT();
  const { authMode } = useAuth();
  const nav = useNavigate();
  const go = (m: "in" | "up") => { authMode(m); nav("/login"); };
  return (
    <Card className="join-card">
      <p className="join-why">{t(why)}</p>
      {!compact && <ul className="join-list"><li>{t("joinSave")}</li><li>{t("joinTell")}</li><li>{t("joinFree")}</li></ul>}
      <div className="row-btns">
        <Button onClick={() => go("up")}>{t("joinCreate")}</Button>
        <Button variant="ghost" onClick={() => go("in")}>{t("joinLogin")}</Button>
      </div>
    </Card>
  );
}

/** Top-right button for visitors without an account. */
export function LoginButton() {
  const { t } = useT();
  const { guest, authMode } = useAuth();
  const nav = useNavigate();
  if (!guest) return null;
  return <button type="button" className="login-top" onClick={() => { authMode("in"); nav("/login"); }}>{t("loginTop")}</button>;
}
