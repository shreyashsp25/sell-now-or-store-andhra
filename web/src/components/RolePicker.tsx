// First-launch "Who are you?" chooser (also used on the profile to switch or add roles). Choosing a role changes only
// the screens shown; it never grants admin, verification or access to other people's data.
import { useNavigate } from "react-router-dom";
import { useT, type Key } from "../lib/i18n";
import { ROLES, ROLE_ICON, useRole, type Role } from "../lib/roles";
import { Card } from "./ui";

export function RolePicker({ mode = "first" }: { mode?: "first" | "profile" }) {
  const { t } = useT();
  const { role, roles, chosen, choose, toggle } = useRole();
  const nav = useNavigate();
  if (mode === "first" && chosen) return null;
  const pick = (r: Role) => { choose(r); nav(r === "farmer" ? "/" : "/biz"); };
  return (
    <Card className="role-picker" title={t(mode === "first" ? "roleWho" : "roleMine")} sub={t(mode === "first" ? "roleWhoSub" : "roleMineSub")}>
      <div className="role-grid" role="radiogroup" aria-label={t("roleWho")}>
        {ROLES.map((r) => (
          <button type="button" key={r} role="radio" aria-checked={role === r} className={`role-btn ${role === r ? "on" : ""}`} onClick={() => pick(r)}>
            <span className="role-ic" aria-hidden>{ROLE_ICON[r]}</span><span><b>{t(`ur_${r}` as Key)}</b><small className="role-desc">{t(`urDesc_${r}` as Key)}</small></span>
          </button>))}
      </div>
      {mode === "profile" && (
        <details className="more-sec roles-more"><summary>{t("rolesMore")}</summary><div className="chips" aria-label={t("roleAlso")}>
          {ROLES.map((r) => <label key={r} className="chip"><input type="checkbox" checked={roles.includes(r)} disabled={roles.length === 1 && roles.includes(r)} onChange={() => toggle(r)} /> {t(`ur_${r}` as Key)}</label>)}
        </div></details>)}
      {mode === "first" && <p className="muted tiny">{t("roleLater")}</p>}
    </Card>
  );
}
