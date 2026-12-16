// Public page for Google Play's account-deletion requirement: works without installing the app.
import { useAuth } from "../lib/auth";
import { useT } from "../lib/i18n";
import Auth from "./Auth";
import { DeleteAccountBox } from "./Profile";
import { CONTACTS } from "./Privacy";
import { mobileOf } from "../lib/format";

export default function DeleteAccount() {
  const { session } = useAuth();
  const { lang } = useT();
  const te = lang === "te";
  return (
    <div className="stack">
      <article className="doc card">
        <h1>{te ? "మండి డెస్క్ AP ఖాతాను తొలగించండి" : "Delete your Mandi Desk AP account"}</h1>
        <ol>
          <li>{te ? "కింద మీ మొబైల్ నంబర్, పిన్‌తో లాగిన్ అవ్వండి (లేదా యాప్‌లో నేను → నా ఖాతా తొలగించండి)." : "Log in below with your mobile number and PIN (or in the app: Me → Delete my account)."}</li>
          <li>{te ? "‘నా ఖాతా తొలగించండి’ నొక్కి, DELETE అని టైప్ చేసి నిర్ధారించండి." : "Tap “Delete my account”, type DELETE and confirm."}</li>
        </ol>
        <p><b>{te ? "వెంటనే, శాశ్వతంగా తొలగించేవి:" : "Deleted immediately and permanently:"}</b>{" "}
          {te ? "మీ ఖాతా (మొబైల్ నంబర్, పిన్), మీ వివరాలు, సేవ్ చేసిన సలహాలు, మీరు చెప్పిన ధరలు, అభిప్రాయాలు, వాడకం వివరాలు. ఏమీ ఉంచము."
              : "your account (mobile number and PIN), your details, saved advice, prices you reported, feedback and usage records. Nothing is kept."}</p>
        <p>{te ? "లాగిన్ అవ్వలేకపోతే, మీ మొబైల్ నంబర్‌తో ఇక్కడ ఇమెయిల్ చేయండి; 7 రోజుల్లో తొలగిస్తాం: " : "If you cannot log in, email us your mobile number and we will delete the account within 7 days: "}
        </p>
        <ul className="emails">{CONTACTS.map((c) => <li key={c}><a href={`mailto:${c}?subject=Delete%20my%20Mandi%20Desk%20account`}>{c}</a></li>)}</ul>
      </article>
      {session ? <div className="card"><p>📱 {mobileOf(session.user.email) ?? session.user.email}</p><DeleteAccountBox /></div> : <Auth />}
    </div>
  );
}
