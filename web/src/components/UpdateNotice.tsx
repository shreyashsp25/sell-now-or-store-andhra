// Installed apps (Android .apk, Windows, Mac) carry the web code from the day they were built and never update
// themselves. When GitHub has a newer release, show one small notice with a download link. The website and the
// home-screen web app update automatically, so nothing is shown there.
import { useEffect, useState } from "react";
import { useT } from "../lib/i18n";

const BUILD = Number(import.meta.env.VITE_BUILD || 0);
const isInstalledApp = () => {
  const w = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } };
  return !!w.Capacitor?.isNativePlatform?.() || location.protocol === "app:" || /Electron/i.test(navigator.userAgent);
};
/** owner/repo from the public site address (https://<owner>.github.io/<repo>/). */
const repo = () => {
  const m = String(import.meta.env.VITE_APP_URL || "").match(/^https:\/\/([^.]+)\.github\.io\/([^/]+)/);
  return m ? `${m[1]}/${m[2]}` : null;
};

export function UpdateNotice() {
  const { t } = useT();
  const [rel, setRel] = useState<{ n: number; url: string } | null>(null);
  const [hidden, setHidden] = useState(() => sessionStorage.getItem("updHidden") === "1");
  useEffect(() => {
    const r = repo();
    if (!BUILD || !r || !isInstalledApp()) return;
    const KEY = "updCheck";
    try {
      const c = JSON.parse(localStorage.getItem(KEY) || "null");
      if (c && Date.now() - c.at < 12 * 3600e3) { if (c.n > BUILD) setRel({ n: c.n, url: c.url }); return; }
    } catch { /* ignore */ }
    fetch(`https://api.github.com/repos/${r}/releases/latest`, { headers: { Accept: "application/vnd.github+json" } })
      .then((x) => (x.ok ? x.json() : null))
      .then((j: { tag_name?: string; html_url?: string } | null) => {
        const n = Number(j?.tag_name?.match(/app-v\d+\.(\d+)/)?.[1] || 0);
        if (!n || !j?.html_url) return;
        try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), n, url: j.html_url })); } catch { /* private mode */ }
        if (n > BUILD) setRel({ n, url: j.html_url });
      })
      .catch(() => undefined);   // offline: try again next time
  }, []);
  if (!rel || hidden) return null;
  return (
    <div className="update-notice" role="status">
      <span>⬆️ {t("updAvailable", { v: `3.${rel.n}` })}</span>
      <a className="btn btn-primary" href={rel.url} target="_blank" rel="noopener noreferrer">{t("updDownload")}</a>
      <button type="button" className="btn btn-plain x" aria-label={t("close")} onClick={() => { sessionStorage.setItem("updHidden", "1"); setHidden(true); }}>✕</button>
    </div>
  );
}
