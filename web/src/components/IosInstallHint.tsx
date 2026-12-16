import { useState } from "react";
import { useT } from "../lib/i18n";
import { iosNotInstalled } from "../lib/speak";

/** On an iPhone in Safari: how to keep the app on the home screen (works like an app, offline too). */
export function IosInstallHint() {
  const { t } = useT();
  const [hide, setHide] = useState(() => localStorage.getItem("iosHintClosed") === "1");
  if (hide || !iosNotInstalled()) return null;
  return (
    <div className="ios-hint" role="note">
      <span aria-hidden>📲</span>
      <span>{t("iosInstall")}</span>
      <button type="button" className="link" aria-label={t("close")} onClick={() => { localStorage.setItem("iosHintClosed", "1"); setHide(true); }}>✕</button>
    </div>
  );
}
