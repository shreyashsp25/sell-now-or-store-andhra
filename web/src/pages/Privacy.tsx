import { Link } from "react-router-dom";
import { useT } from "../lib/i18n";

export const CONTACTS = [(import.meta.env.VITE_CONTACT as string | undefined) ?? "piriyayash@gmail.com", "reachjananisree@gmail.com"];
export const CONTACT = CONTACTS.join(" / ");
export const UPDATED = "16 December 2026";

export default function Privacy() {
  const { lang, setLang } = useT();
  const te = lang === "te";
  return (
    <article className="doc card">
      <div className="row-btns" style={{ justifyContent: "flex-end", marginTop: 0 }}>
        <button className="chip" onClick={() => setLang(te ? "en" : "te")}>{te ? "English" : "తెలుగు"}</button></div>
      {te ? <>
        <h1>గోప్యతా విధానం</h1>
        <p className="muted">మండి డెస్క్ AP (“అమ్మాలా లేదా నిల్వా?”) · చివరిగా మార్చింది: 16 డిసెంబర్ 2026</p>
        <p>మండి డెస్క్ AP ఉచిత యాప్. ఆంధ్రప్రదేశ్ రైతులు పంటను ఇప్పుడే అమ్మాలా, నిల్వ చేయాలా అని నిర్ణయించడానికి సహాయం చేస్తుంది.
          దీనిని శ్రేయష్ షణ్ముఖ్ పిరియ, జనని శ్రీ ఎం (అమృత విశ్వ విద్యాపీఠం, బెంగళూరు విద్యార్థులు) తయారు చేశారు.</p>
        <h2>మేము ఏమి సేకరిస్తాం</h2>
        <ul>
          <li><b>ఖాతా:</b> మీ మొబైల్ నంబర్, మీ పిన్ (పిన్ రహస్యంగా, మార్చలేని రూపంలో మాత్రమే నిల్వ అవుతుంది).</li>
          <li><b>మీ వివరాలు (ఐచ్ఛికం):</b> పేరు, జిల్లా, గ్రామం/మండలం, మీ పంటలు, పొలం విస్తీర్ణం, భాష.</li>
          <li><b>మీరు సేవ్ చేసేవి:</b> సేవ్ చేసిన సలహాలు (పంట, జిల్లా, తేదీ, ధర, పరిమాణం, నిల్వ, సలహా, మీరు అమ్మిన ధర), మీరు చెప్పిన మండి ధరలు, మీ అభిప్రాయం.</li>
          <li><b>వాడకం:</b> “లాగిన్ అయ్యారు”, “సలహా సేవ్ చేశారు” వంటి చిన్న వివరాలు, ఎంతమంది వాడుతున్నారో లెక్కించడానికి.</li>
        </ul>
        <p>మేము మీ లొకేషన్, కాంటాక్ట్స్, ఫోటోలు, ఫైళ్ళు సేకరించం. యాప్‌లో ప్రకటనలు లేవు, ట్రాకింగ్ లేదు. SMS పంపము.</p>
        <h2>ఎందుకు వాడతాం</h2>
        <p>యాప్ నడపడానికి మాత్రమే: లాగిన్, మీ సేవ్ చేసిన సలహాలు చూపించడం, మీరు చెప్పిన ధరలను (మీ పేరు, నంబర్ లేకుండా) తనిఖీ తర్వాత ఇతర రైతులకు చూపించడం.
          మీ డేటాను ఎవరికీ అమ్మము, ఇవ్వము, ప్రకటనలకు వాడము.</p>
        <h2>ఎక్కడ నిల్వ</h2>
        <p>Supabase లో (ముంబై, భారత్). ఇంటర్నెట్‌లో పంపేటప్పుడు ఎన్‌క్రిప్ట్ అవుతుంది. ప్రతి రైతు తన డేటాను మాత్రమే చూడగలరు; యాప్ అడ్మిన్‌లు మాత్రమే అన్ని ఖాతాలను చూడగలరు.
          మండి ధరలు ప్రభుత్వ అగ్‌మార్క్‌నెట్ (data.gov.in) నుండి వస్తాయి.</p>
        <h2>మీ ఎంపికలు</h2>
        <ul>
          <li>మీ వివరాలు ఎప్పుడైనా <b>నేను</b> లో మార్చవచ్చు.</li>
          <li><b>నా జాబితా</b> లో సేవ్ చేసిన సలహాను తొలగించవచ్చు.</li>
          <li><b>ఖాతా తొలగించడం:</b> <b>నేను → నా ఖాతా తొలగించండి</b>, లేదా వెబ్‌లో <Link to="/delete-account">ఖాతా తొలగించండి</Link>.
            మీ ఖాతా, మీ డేటా అంతా వెంటనే శాశ్వతంగా తొలగిపోతుంది.</li>
        </ul>
        <h2>సలహా గురించి</h2>
        <p>అంచనాలు గత మండి ధరల నుండి వస్తాయి. ఇవి అవకాశాలు మాత్రమే, హామీ కాదు. మీ నిర్ణయం మీదే.</p>
        <h2>సంప్రదించండి</h2>
        <ul className="emails">{CONTACTS.map((c) => <li key={c}><a href={`mailto:${c}`}>{c}</a></li>)}</ul>
      </> : <>
        <h1>Privacy policy</h1>
        <p className="muted">Mandi Desk AP (“Sell Now or Store?”) · last updated {UPDATED}</p>
        <p>Mandi Desk AP is a free app that helps Andhra Pradesh farmers decide whether to sell a crop now or store it. It was made by
          Shreyash Shanmukh Piriya and Janani Sree M, students of Amrita Vishwa Vidyapeetham, Bengaluru.</p>
        <h2>What we collect</h2>
        <ul>
          <li><b>Account:</b> your mobile number and your PIN (the PIN is stored only as a secure one-way hash).</li>
          <li><b>Your details (optional):</b> name, district, village or mandal, your crops, farm size and language.</li>
          <li><b>What you save:</b> advice you save (crop, district, date, price, quantity, storage, the advice, the price you later sold at), mandi prices you report, and feedback.</li>
          <li><b>Use of the app:</b> simple events such as “logged in” and “saved advice”, with the time, to count active users.</li>
        </ul>
        <p>We do <b>not</b> collect your location, contacts, photos or files. The app has no ads and no tracking. We do not send SMS.</p>
        <h2>How we use it</h2>
        <p>Only to run the app: logging in, showing your saved advice, and showing prices you report to other farmers (without your name or number) after a check.
          We never sell or share your data, and never use it for advertising.</p>
        <h2>Where it is stored</h2>
        <p>On Supabase, in Mumbai, India. Data is encrypted in transit. Each farmer can only see their own data; only app administrators can see all accounts.
          Mandi prices come from the government's Agmarknet (data.gov.in).</p>
        <h2>Your choices</h2>
        <ul>
          <li>Change your details any time under <b>Me</b>.</li>
          <li>Delete saved advice under <b>My list</b>.</li>
          <li><b>Delete your account</b> under <b>Me → Delete my account</b>, or on the web at <Link to="/delete-account">Delete account</Link>.
            Your account and all data linked to it are deleted immediately and permanently.</li>
        </ul>
        <h2>About the advice</h2>
        <p>Forecasts come from past mandi prices. They show chances, not promises. The decision is yours.</p>
        <h2>Contact</h2>
        <ul className="emails">{CONTACTS.map((c) => <li key={c}><a href={`mailto:${c}`}>{c}</a></li>)}</ul>
      </>}
    </article>
  );
}
