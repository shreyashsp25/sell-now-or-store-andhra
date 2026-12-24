// Saved calculations and history: view, reopen, rename, duplicate, delete. Guests' saves stay on this phone.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useT, type Key } from "../lib/i18n";
import { useAuth } from "../lib/auth";
import { useRole, ROLE_ICON, type Role } from "../lib/roles";
import { listSaved, renameSaved, deleteSaved, duplicateSaved, restore, syncLocal, loadLocal, type SavedCalc } from "../lib/saved";
import { inr } from "../lib/format";
import { Button, Card, Notice, Spinner } from "../components/ui";

export default function Saved() {
  const { t, lang } = useT();
  const { session } = useAuth();
  const { choose } = useRole();
  const nav = useNavigate();
  const [list, setList] = useState<SavedCalc[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  const reload = () => listSaved(!!session).then(setList).catch(() => setList([]));
  useEffect(() => { reload(); }, [session]);  // eslint-disable-line react-hooks/exhaustive-deps
  if (!list) return <Spinner label={t("loading")} />;
  const when = (d: string) => new Date(d).toLocaleString(lang === "te" ? "te-IN" : "en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const sum = (s: SavedCalc) => {
    const x = s.data.summary ?? {};
    return Object.entries(x).filter(([, v]) => typeof v === "number").map(([k, v]) => `${t(`sum_${k}` as Key)} ${inr(v as number)}`).join(" · ");
  };
  return (
    <div className="stack">
      <Card title={t("savedTitle")} sub={t(session ? "savedSubAcc" : "savedSubLocal")}>
        {!list.length && <p className="small">{t("savedEmpty")}</p>}
        {session && loadLocal().length > 0 && (
          <Notice kind="info">{t("savedSyncAsk", { n: loadLocal().length })} <Button variant="ghost" onClick={async () => { const n = await syncLocal(); setMsg(t("savedSynced", { n })); reload(); }}>{t("savedSync")}</Button></Notice>)}
        {msg && <Notice kind="ok">{msg}</Notice>}
        <div className="saved-list">{list.map((s) => (
          <div className="saved-row" key={s.id}>
            {editing === s.id ? (
              <div className="row-btns"><input className="inp" value={name} onChange={(e) => setName(e.target.value)} aria-label={t("savedRename")} />
                <Button onClick={async () => { await renameSaved(s, name.trim() || s.title); setEditing(null); reload(); }}>{t("stockSave")}</Button></div>
            ) : (
              <div className="saved-top"><span className="role-ic">{ROLE_ICON[s.kind as Role] ?? "🧮"}</span><b>{s.title}</b></div>)}
            <div className="muted small">{when(s.created_at)} · {s.local ? t("savedOnPhone") : t("savedInAccount")}{sum(s) ? ` · ${sum(s)}` : ""}</div>
            <div className="saved-acts">
              <Button variant="ghost" onClick={() => { restore(s); if (["mill", "trader", "buyer", "fpo"].includes(s.kind)) { choose(s.kind as Role); nav("/biz"); } else if (s.kind === "farmer") { choose("farmer" as Role); location.hash = "#/"; location.reload(); } }}>📂 {t("savedOpen")}</Button>
              <Button variant="ghost" onClick={() => { setEditing(s.id); setName(s.title); }}>✏️ {t("savedRename")}</Button>
              <Button variant="ghost" onClick={async () => { await duplicateSaved(!!session, s, t("savedCopy")); reload(); }}>⧉ {t("savedDuplicate")}</Button>
              <Button variant="ghost" onClick={async () => { if (confirm(t("savedDeleteAsk"))) { await deleteSaved(s); reload(); } }}>🗑 {t("remove")}</Button>
            </div>
          </div>))}</div>
      </Card>
    </div>
  );
}
