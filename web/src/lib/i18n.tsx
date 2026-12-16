// Every word the app shows, in English and Telugu. Simple words for farmers; no technical terms.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Lang = "en" | "te";

const T = {
  // app and navigation
  appName: ["Mandi Desk", "మండి డెస్క్"],
  appSub: ["Andhra Pradesh", "ఆంధ్రప్రదేశ్"],
  tagline: ["Sell now, or store and sell later? We tell you, from mandi prices.", "ఇప్పుడే అమ్మాలా, నిల్వ చేసి తర్వాత అమ్మాలా? మండి ధరల ఆధారంగా మేము చెబుతాం."],
  chooseLanguage: ["Choose your language", "మీ భాషను ఎంచుకోండి"],
  today: ["Today", "నేడు"], prices: ["Prices", "ధరలు"], records: ["My list", "నా జాబితా"],
  report: ["Tell price", "ధర చెప్పండి"], profile: ["Me", "నేను"], admin: ["Admin", "అడ్మిన్"],
  loading: ["Please wait…", "దయచేసి వేచి ఉండండి…"],
  offline: ["No internet. The advice still works; saving needs internet.", "ఇంటర్నెట్ లేదు. సలహా పనిచేస్తుంది; సేవ్ చేయడానికి ఇంటర్నెట్ కావాలి."],
  retry: ["Try again", "మళ్ళీ ప్రయత్నించండి"], back: ["Back", "వెనుకకు"], cancel: ["Cancel", "రద్దు"], change: ["Change", "మార్చండి"],
  choose: ["Choose…", "ఎంచుకోండి…"], optional: ["(optional)", "(ఐచ్ఛికం)"], close: ["Close", "మూసివేయండి"],
  // sign in
  signIn: ["Sign in", "లాగిన్"], signUp: ["New account", "కొత్త ఖాతా"], createAccount: ["Create my account", "నా ఖాతా తెరవండి"],
  forgot: ["Forgot password?", "పాస్‌వర్డ్ మర్చిపోయారా?"], sendReset: ["Send me a reset link", "రీసెట్ లింక్ పంపండి"],
  email: ["Email", "ఇమెయిల్"], password: ["Password", "పాస్‌వర్డ్"], newPassword: ["New password", "కొత్త పాస్‌వర్డ్"],
  showPassword: ["Show", "చూపించు"], hidePassword: ["Hide", "దాచు"], showPin: ["Show PIN", "పిన్ చూపించు"], hidePin: ["Hide PIN", "పిన్ దాచు"],
  passwordHint: ["At least 8 letters and numbers, e.g. kisan2026", "కనీసం 8 అక్షరాలు, అంకెలు. ఉదా: kisan2026"],
  fullName: ["Your name", "మీ పేరు"], mobile: ["Mobile number", "మొబైల్ నంబర్"],
  district: ["District", "జిల్లా"], village: ["Village / mandal", "గ్రామం / మండలం"],
  moreDetails: ["More details (optional)", "మరిన్ని వివరాలు (ఐచ్ఛికం)"],
  agree: ["I agree to the", "నేను అంగీకరిస్తున్నాను:"], privacy: ["Privacy policy", "గోప్యతా విధానం"],
  setNewPassword: ["Set a new password", "కొత్త పాస్‌వర్డ్ పెట్టండి"], saveNewPassword: ["Save new password", "కొత్త పాస్‌వర్డ్ సేవ్ చేయండి"],
  resetSent: ["If this email has an account, we sent a link. Open it on this phone. Check spam too.", "ఈ ఇమెయిల్‌కు ఖాతా ఉంటే, లింక్ పంపాము. ఈ ఫోన్‌లో తెరవండి. స్పామ్‌లో కూడా చూడండి."],
  checkEmail: ["Account created. Check your email to confirm, then sign in.", "ఖాతా తెరిచాము. ఇమెయిల్‌లో నిర్ధారించి, లాగిన్ అవ్వండి."],
  // mobile + PIN login
  mobileNumber: ["Mobile number", "మొబైల్ నంబర్"], pin: ["PIN (6 numbers)", "పిన్ (6 అంకెలు)"],
  pinHint: ["Choose 6 numbers you will remember. Do not share it.", "గుర్తుండే 6 అంకెలు ఎంచుకోండి. ఎవరికీ చెప్పకండి."],
  newPin: ["New PIN (6 numbers)", "కొత్త పిన్ (6 అంకెలు)"], changePin: ["Change PIN", "పిన్ మార్చండి"], pinChanged: ["PIN changed.", "పిన్ మారింది."],
  errPin: ["PIN must be exactly 6 numbers.", "పిన్ సరిగ్గా 6 అంకెలు ఉండాలి."],
  errMobile: ["Enter your 10-digit mobile number.", "మీ 10 అంకెల మొబైల్ నంబర్ ఇవ్వండి."],
  errLoginPin: ["Wrong mobile number or PIN.", "మొబైల్ నంబర్ లేదా పిన్ తప్పు."],
  errExistsMobile: ["This mobile number already has an account. Please log in.", "ఈ నంబర్‌కు ఇప్పటికే ఖాతా ఉంది. లాగిన్ అవ్వండి."],
  forgotPin: ["Forgot PIN?", "పిన్ మర్చిపోయారా?"],
  forgotPinText: ["Ask the person who gave you this app, or the Mandi Desk team ({contact}), to set a new PIN. Tell them your mobile number.", "ఈ యాప్ ఇచ్చిన వారిని, లేదా మండి డెస్క్ టీమ్‌ను ({contact}) కొత్త పిన్ పెట్టమని అడగండి. మీ మొబైల్ నంబర్ చెప్పండి."],
  setPin: ["Set new PIN", "కొత్త పిన్ పెట్టు"], pinSetFor: ["New PIN set for {who}. Tell them the PIN.", "{who} కు కొత్త పిన్ పెట్టాం. వారికి పిన్ చెప్పండి."],
  loginWith: ["Log in with your mobile number", "మీ మొబైల్ నంబర్‌తో లాగిన్ అవ్వండి"],
  // errors
  errEmail: ["Enter a correct email, e.g. name@gmail.com", "సరైన ఇమెయిల్ ఇవ్వండి. ఉదా: name@gmail.com"],
  errPassword: ["Enter your password.", "పాస్‌వర్డ్ ఇవ్వండి."],
  errWeakPassword: ["Password needs at least 8 letters and numbers.", "పాస్‌వర్డ్‌లో కనీసం 8 అక్షరాలు, అంకెలు ఉండాలి."],
  errName: ["Enter your name.", "మీ పేరు ఇవ్వండి."],
  errPhone: ["Mobile number should be 10 digits.", "మొబైల్ నంబర్ 10 అంకెలు ఉండాలి."],
  errAgree: ["Please tick the box to agree.", "అంగీకరించడానికి బాక్స్‌ను టిక్ చేయండి."],
  errLogin: ["Wrong email or password.", "ఇమెయిల్ లేదా పాస్‌వర్డ్ తప్పు."],
  errExists: ["This email already has an account. Please sign in.", "ఈ ఇమెయిల్‌కు ఇప్పటికే ఖాతా ఉంది. లాగిన్ అవ్వండి."],
  errTooMany: ["Too many tries. Wait one minute and try again.", "చాలా సార్లు ప్రయత్నించారు. ఒక నిమిషం ఆగి మళ్ళీ ప్రయత్నించండి."],
  errSession: ["Please sign in again.", "దయచేసి మళ్ళీ లాగిన్ అవ్వండి."],
  errNotAllowed: ["You are not allowed to do that.", "మీకు ఈ అనుమతి లేదు."],
  errNetwork: ["No internet. Please try again.", "ఇంటర్నెట్ లేదు. మళ్ళీ ప్రయత్నించండి."],
  errGeneric: ["Something went wrong. Please try again.", "ఏదో సమస్య వచ్చింది. మళ్ళీ ప్రయత్నించండి."],
  errPrice: ["Enter a price between ₹100 and ₹1,00,000.", "₹100 నుండి ₹1,00,000 మధ్య ధర ఇవ్వండి."],
  errLoadCrop: ["Could not load this crop. Check internet and try again.", "ఈ పంట వివరాలు రాలేదు. ఇంటర్నెట్ చూసి మళ్ళీ ప్రయత్నించండి."],
  // today
  yourCrop: ["Your crop", "మీ పంట"], allCrops: ["All crops", "అన్ని పంటలు"], yourDistrict: ["Your district", "మీ జిల్లా"],
  howMuch: ["How much crop?", "ఎంత పంట?"], quintals: ["quintals", "క్వింటాళ్లు"], quintalShort: ["q", "క్విం"],
  whereStore: ["Where will you store it?", "ఎక్కడ నిల్వ చేస్తారు?"],
  todayPrice: ["Today's price", "నేటి ధర"], perQuintal: ["per quintal", "క్వింటాల్‌కు"],
  priceFromMandi: ["Mandi price on {date}, {market}", "{date} మండి ధర, {market}"],
  priceUsual: ["Usual price for this time of year", "ఈ సమయంలో సాధారణ ధర"],
  editPrice: ["My price is different", "నా ధర వేరే"], yourPrice: ["Price you were offered (₹ per quintal)", "మీకు చెప్పిన ధర (క్వింటాల్‌కు ₹)"],
  date: ["Date", "తేదీ"], otherDate: ["Another date", "వేరే తేదీ"],
  answer: ["Our advice", "మా సలహా"],
  sellNow: ["Sell now", "ఇప్పుడే అమ్మండి"], storeFor: ["Store {h} weeks", "{h} వారాలు నిల్వ చేయండి"],
  sellReason: ["Keeping it will not pay more than selling today, after storage loss and costs.", "నిల్వ నష్టం, ఖర్చుల తర్వాత, ఇప్పుడు అమ్మడమే మంచిది."],
  storeReason: ["You may get about {gain} more than selling today.", "ఇప్పుడు అమ్మడం కంటే సుమారు {gain} ఎక్కువ రావచ్చు."],
  chanceWords: ["Profit in about {n} out of 10 cases.", "సుమారు 10 లో {n} సార్లు లాభం."],
  listen: ["Listen", "వినండి"],
  outlookTitle: ["Price in the coming weeks", "రాబోయే వారాల్లో ధర"],
  perishableNote: ["{crop} does not keep long, so we only show where the price may go.", "{crop} ఎక్కువ రోజులు నిల్వ ఉండదు, కాబట్టి ధర ఎటు వెళ్ళవచ్చో మాత్రమే చూపిస్తాం."],
  inWeeks: ["In {h} weeks", "{h} వారాల్లో"], between: ["between {a} and {b}", "{a} – {b} మధ్య"],
  mayRise: ["may go up", "పెరగవచ్చు"], mayFall: ["may go down", "తగ్గవచ్చు"], mayStay: ["about the same", "దాదాపు ఇంతే"],
  showDetails: ["Show more details", "మరిన్ని వివరాలు చూపించు"], hideDetails: ["Hide details", "వివరాలు దాచు"],
  threeWays: ["If you store", "నిల్వ చేస్తే"], weeksN: ["{h} weeks", "{h} వారాలు"],
  priceChange: ["Price change", "ధర మార్పు"], moneyVsNow: ["Money vs selling now", "ఇప్పుడు అమ్మడంతో పోలిస్తే"],
  storeWord: ["Store", "నిల్వ"], best: ["Best", "మంచిది"], cropLeft: ["{p}% crop left", "{p}% పంట మిగులు"],
  bill: ["Money calculation", "డబ్బు లెక్క"], billSellNow: ["Sell now", "ఇప్పుడే అమ్మితే"],
  billStore: ["Store {h} weeks", "{h} వారాలు నిల్వ చేస్తే"], billRate: ["Expected price", "అంచనా ధర"],
  billLeft: ["Crop left after loss", "నష్టం తర్వాత మిగిలే పంట"], billCosts: ["Rent and interest", "అద్దె, వడ్డీ"],
  billNet: ["You get", "మీకు వచ్చేది"], billDiff: ["Difference", "తేడా"],
  chartTitle: ["Price before and after today", "ఈరోజుకు ముందు, తర్వాత ధర"],
  chartPast: ["Past price", "గత ధర"], chartLive: ["Mandi price now", "ప్రస్తుత మండి ధర"],
  chartRange: ["Likely price", "అంచనా ధర"], chartBreakEven: ["Storing pays above this", "దీని పైన ఉంటే నిల్వ లాభం"],
  reliable: ["Can I trust this?", "దీన్ని నమ్మవచ్చా?"],
  reliableText: ["We checked this advice on past years it did not learn from. It was {better} than just going by the season. The price stayed in the shown range about {cov} out of 10 times. It is updated every day with new mandi prices (up to {date}). It is advice, not a promise.",
                 "నేర్చుకోని గత సంవత్సరాలపై ఈ సలహాను పరీక్షించాం. సీజన్‌ను మాత్రమే చూడడం కంటే ఇది {better}. చూపిన పరిధిలో ధర సుమారు 10 లో {cov} సార్లు ఉంది. కొత్త మండి ధరలతో ప్రతిరోజు అప్‌డేట్ అవుతుంది ({date} వరకు). ఇది సలహా మాత్రమే, హామీ కాదు."],
  better: ["better", "మెరుగ్గా ఉంది"], notBetter: ["not better", "మెరుగ్గా లేదు"],
  oldData: ["The last price from {district} is {months} months old, so this is only a rough guide.", "{district} నుండి చివరి ధర {months} నెలల క్రితంది, కాబట్టి ఇది సుమారు అంచనా మాత్రమే."],
  saveDecision: ["Save this advice", "ఈ సలహాను సేవ్ చేయండి"], saved: ["Saved in My list", "నా జాబితాలో సేవ్ అయింది"],
  note: ["Note", "గమనిక"],
  // storage names
  "st:Home storage in bags": ["At home, in bags", "ఇంట్లో, బస్తాల్లో"], "st:Warehouse": ["Warehouse", "గోడౌన్"],
  "st:Poor home storage": ["At home, not well covered", "ఇంట్లో, సరిగా కప్పకుండా"], "st:Cold storage": ["Cold storage", "కోల్డ్ స్టోరేజ్"],
  "st:Farm storage": ["On the farm", "పొలంలో"], "st:Farm ventilated storage": ["Farm shed with air", "గాలి వచ్చే పొలం షెడ్"],
  "st:Well-managed storage": ["Good storage shed", "మంచి నిల్వ షెడ్"], "st:Farm heap": ["Heap on the farm", "పొలంలో కుప్ప"],
  "st:No costs (price effect only)": ["No costs (price only)", "ఖర్చులు లేకుండా (ధర మాత్రమే)"],
  stLoss: ["loses {loss}% a month · rent ₹{rent} a month", "నెలకు {loss}% నష్టం · నెలకు అద్దె ₹{rent}"],
  // money, MSP, safer advice
  moneyWhen: ["When do you need the money?", "డబ్బు ఎప్పుడు కావాలి?"],
  money0: ["This week", "ఈ వారమే"], money4: ["In 1 month", "1 నెలలో"], money8: ["In 2 months", "2 నెలల్లో"], money12: ["Can wait 3 months", "3 నెలలు ఆగగలను"],
  reasonRisky: ["Storing might pay a little, but only in about {n} out of 10 cases. That is too risky, so sell now.", "నిల్వ చేస్తే కొంచెం లాభం రావచ్చు, కానీ 10 లో సుమారు {n} సార్లు మాత్రమే. ఇది రిస్క్, కాబట్టి ఇప్పుడే అమ్మండి."],
  reasonNeedMoney: ["Storing {h} weeks may give about {gain} more, but you need the money sooner. Sell now, or ask your bank about a loan on crop kept in a registered warehouse.", "{h} వారాలు నిల్వ చేస్తే సుమారు {gain} ఎక్కువ రావచ్చు, కానీ మీకు డబ్బు ముందే కావాలి. ఇప్పుడే అమ్మండి, లేదా గుర్తింపు పొందిన గోడౌన్‌లో పెట్టిన పంటపై రుణం గురించి మీ బ్యాంకును అడగండి."],
  reasonPastLoss: ["In past years, storing {crop} lost money on average, so we advise selling.", "గత సంవత్సరాల్లో {crop} నిల్వ చేస్తే సగటున నష్టమే వచ్చింది, కాబట్టి అమ్మమని సలహా ఇస్తున్నాం."],
  mspTitle: ["Government support price (MSP)", "ప్రభుత్వ కనీస మద్దతు ధర (MSP)"],
  mspValue: ["{season}: {msp} per quintal", "{season}: క్వింటాల్‌కు {msp}"],
  mspBelow: ["The mandi price is {diff} below MSP. The government buys {crop} at MSP when its purchase centres are open. Ask at your Rythu Seva Kendram (RSK).", "మండి ధర MSP కంటే {diff} తక్కువ. కొనుగోలు కేంద్రాలు తెరిచి ఉన్నప్పుడు ప్రభుత్వం {crop} ను MSP కి కొంటుంది. మీ రైతు సేవా కేంద్రం (RSK) లో అడగండి."],
  mspAbove: ["The mandi price is {diff} above MSP.", "మండి ధర MSP కంటే {diff} ఎక్కువ."],
  mspPaddy: ["Paddy purchase helpline: 1967 (free call).", "ధాన్యం కొనుగోలు సహాయ నంబర్: 1967 (ఉచితం)."],
  bestNearby: ["Better price this week in your district: {market} pays {price} ({diff} more per quintal).", "ఈ వారం మీ జిల్లాలో ఎక్కువ ధర: {market} లో {price} (క్వింటాల్‌కు {diff} ఎక్కువ)."],
  priceSay: ["Today's price is {price} per quintal.", "నేటి ధర క్వింటాల్‌కు {price}."],
  trustBacktest: ["If farmers had followed this advice in {from}–{to} (years the app did not learn from), they would have stored in {stored}% of cases and lost money in {lost}% of cases. On average they got {gain} per quintal compared with selling at harvest.", "{from}–{to} సంవత్సరాల్లో (యాప్ నేర్చుకోని సంవత్సరాలు) ఈ సలహా పాటించి ఉంటే, {stored}% సార్లు నిల్వ చేసేవారు, {lost}% సార్లు నష్టం వచ్చేది. కోత సమయంలో అమ్మడంతో పోలిస్తే సగటున క్వింటాల్‌కు {gain}."],
  useful: ["Was this advice useful?", "ఈ సలహా ఉపయోగపడిందా?"], yes: ["Yes", "అవును"], no: ["No", "లేదు"],
  guideTitle: ["How it works", "ఇది ఎలా పనిచేస్తుంది"],
  guide1: ["Choose your crop and district.", "మీ పంట, జిల్లా ఎంచుకోండి."],
  guide2: ["We show today's mandi price.", "నేటి మండి ధర చూపిస్తాం."],
  guide3: ["We tell you: sell now, or store and sell later. Tap 🔊 to hear it.", "ఇప్పుడే అమ్మాలా, నిల్వ చేసి తర్వాత అమ్మాలా చెబుతాం. వినడానికి 🔊 నొక్కండి."],
  gotIt: ["OK, got it", "సరే, అర్థమైంది"],
  textSize: ["Letter size", "అక్షరాల పరిమాణం"], normalText: ["Normal", "సాధారణం"], bigText: ["Bigger", "పెద్దవి"],
  // help when a PIN is forgotten
  pinHelpTitle: ["Get a new PIN", "కొత్త పిన్ పొందండి"],
  pinHelpText: ["Call or WhatsApp {name}. Tell them your mobile number. They will set a new PIN and tell you.", "{name} కి ఫోన్ లేదా వాట్సాప్ చేయండి. మీ మొబైల్ నంబర్ చెప్పండి. వారు కొత్త పిన్ పెట్టి మీకు చెబుతారు."],
  callBtn: ["Call", "ఫోన్ చేయండి"], whatsappBtn: ["WhatsApp", "వాట్సాప్"],
  waMsg: ["Mandi Desk: please set a new PIN for my mobile number {mobile}.", "మండి డెస్క్: నా మొబైల్ నంబర్ {mobile} కి కొత్త పిన్ పెట్టండి."],
  helpForFarmers: ["Help for farmers", "రైతులకు సహాయం"],
  helpForFarmersHint: ["Shown on the sign-in screen under “Forgot PIN?”. Use a number that someone answers.", "లాగిన్ స్క్రీన్‌లో ‘పిన్ మర్చిపోయారా?’ కింద చూపిస్తాం. ఎవరైనా ఎత్తే నంబర్ ఇవ్వండి."],
  helperName: ["Name to show (e.g. Mandi Desk team)", "చూపించే పేరు (ఉదా: మండి డెస్క్ టీమ్)"], helperPhone: ["Phone number", "ఫోన్ నంబర్"],
  helperWa: ["WhatsApp number (if different)", "వాట్సాప్ నంబర్ (వేరైతే)"],
  // voice
  noVoiceTitle: ["Your phone has no {language} voice yet", "మీ ఫోన్‌లో ఇంకా {language} గొంతు లేదు"],
  noVoiceText: ["To hear the advice, install the voice once: open Settings, search “Text-to-speech”, open the settings of Google's speech engine, tap “Install voice data” and choose {language}. (Phones differ a little.) Then tap 🔊 again.", "సలహా వినడానికి ఒక్కసారి గొంతు ఇన్‌స్టాల్ చేయండి: సెట్టింగ్స్ తెరిచి “Text-to-speech” అని వెతకండి, Google స్పీచ్ ఇంజిన్ సెట్టింగ్స్ తెరవండి, “Install voice data” నొక్కి {language} ఎంచుకోండి. (ఫోన్‌ను బట్టి కొంచెం మారవచ్చు.) తర్వాత మళ్ళీ 🔊 నొక్కండి."],
  openVoice: ["Install the voice", "గొంతు ఇన్‌స్టాల్ చేయండి"], langTe: ["Telugu", "తెలుగు"], langEn: ["English", "ఇంగ్లీష్"],
  noVoiceTextIos: ["To hear the advice: open Settings → Accessibility → Spoken Content → Voices, and download a {language} voice if it is in the list. Then tap 🔊 again.", "సలహా వినడానికి: సెట్టింగ్స్ → Accessibility → Spoken Content → Voices తెరిచి, జాబితాలో {language} ఉంటే ఆ గొంతు డౌన్‌లోడ్ చేయండి. తర్వాత మళ్ళీ 🔊 నొక్కండి."],
  noVoiceTextMac: ["To hear the advice: open System Settings → Accessibility → Spoken Content → System voice → Manage Voices, and add a {language} voice if it is in the list. Then tap 🔊 again.", "సలహా వినడానికి: System Settings → Accessibility → Spoken Content → System voice → Manage Voices తెరిచి, జాబితాలో {language} ఉంటే ఆ గొంతు చేర్చండి. తర్వాత మళ్ళీ 🔊 నొక్కండి."],
  noVoiceTextWin: ["To hear the advice: open Settings → Time & language → Speech → Add voices, and add {language} if it is offered. Then click 🔊 again.", "సలహా వినడానికి: Settings → Time & language → Speech → Add voices తెరిచి, {language} ఉంటే చేర్చండి. తర్వాత మళ్ళీ 🔊 నొక్కండి."],
  iosInstall: ["Keep this app on your iPhone: tap Share (⬆️) at the bottom of Safari, then “Add to Home Screen”.", "ఈ యాప్‌ను మీ ఐఫోన్‌లో పెట్టుకోండి: Safari కింద ఉన్న షేర్ (⬆️) నొక్కి, “Add to Home Screen” ఎంచుకోండి."],
  // travel to a better mandi
  travelNote: ["For your {qty} quintals that is about {total} more, before travel cost. Count the lorry or auto cost before you go.", "మీ {qty} క్వింటాళ్లకు ప్రయాణ ఖర్చుకు ముందు సుమారు {total} ఎక్కువ. వెళ్ళే ముందు లారీ లేదా ఆటో ఖర్చు లెక్క వేసుకోండి."],
  // crops beyond the first 25
  searchCrop: ["Find your crop", "మీ పంట వెతకండి"], noCropMatch: ["No crop with that name.", "ఆ పేరుతో పంట లేదు."],
  pricesOnlyTag: ["Prices only", "ధరలు మాత్రమే"],
  pricesOnlyTitle: ["Mandi prices for {crop}", "{crop} మండి ధరలు"],
  pricesOnlyText: ["We do not have enough past prices of {crop} to say whether to sell now or store. Here are the latest prices at each mandi, so you can choose where to sell.", "{crop} కి గత ధరలు సరిపడా లేవు, కాబట్టి ఇప్పుడే అమ్మాలా నిల్వ చేయాలా అని చెప్పలేము. ఏ మండిలో అమ్మాలో ఎంచుకోవడానికి, ప్రతి మండిలో తాజా ధరలు ఇవి."],
  lessSure: ["There are fewer recent prices for {crop}, so this advice is less sure. Check the mandi price before you decide.", "{crop} కి ఇటీవలి ధరలు తక్కువ, కాబట్టి ఈ సలహా అంత ఖచ్చితం కాదు. నిర్ణయించే ముందు మండి ధర చూసుకోండి."],
  highestMandi: ["Highest price", "ఎక్కువ ధర"], seeAllPrices: ["See all prices", "అన్ని ధరలు చూడండి"],
  noPriceHere: ["No mandi has reported a price for {crop} in the last 3 weeks.", "గత 3 వారాల్లో ఏ మండీ {crop} ధర చెప్పలేదు."],
  "grp:Cereal": ["Grains", "ధాన్యాలు"], "grp:Pulse": ["Pulses", "పప్పు ధాన్యాలు"], "grp:Oilseed": ["Oilseeds", "నూనె గింజలు"],
  "grp:Fibre": ["Fibre crops", "నార పంటలు"], "grp:Spice": ["Spices", "మసాలా పంటలు"], "grp:Sugar": ["Jaggery", "బెల్లం"],
  "grp:Bulb and tuber": ["Onion, potato and roots", "ఉల్లి, దుంపలు"], "grp:Vegetable": ["Vegetables", "కూరగాయలు"],
  "grp:Fruit": ["Fruits", "పండ్లు"], "grp:Plantation": ["Plantation crops", "తోట పంటలు"], "grp:Flower": ["Flowers", "పూలు"],
  "grp:Other": ["Other crops", "ఇతర పంటలు"],
  // prices
  mandiPrices: ["Mandi prices now", "ప్రస్తుత మండి ధరలు"], updatedTwice: ["From the government (Agmarknet), updated twice a day", "ప్రభుత్వం (అగ్‌మార్క్‌నెట్) నుండి, రోజుకు రెండుసార్లు అప్‌డేట్"],
  noPricesRecent: ["No prices for this crop in the last 3 weeks.", "గత 3 వారాల్లో ఈ పంటకు ధరలు లేవు."],
  mandi: ["Mandi", "మండి"], price: ["Price", "ధర"], priceHistory: ["Price over the years", "సంవత్సరాలుగా ధర"],
  year1: ["1 year", "1 సం"], year3: ["3 years", "3 సం"], year10: ["10 years", "10 సం"], allYears: ["All", "అన్నీ"],
  calendar: ["Best months to sell", "అమ్మడానికి మంచి నెలలు"],
  calendarHelp: ["Tall yellow = price higher than usual (good to sell). Green = cheaper (harvest time).", "పసుపు పొడవు = ధర ఎక్కువ (అమ్మడానికి మంచిది). పచ్చ = ధర తక్కువ (కోత సమయం)."],
  noChart: ["No prices to show.", "చూపించడానికి ధరలు లేవు."],
  // my list
  mySaved: ["Advice I saved", "నేను సేవ్ చేసిన సలహాలు"],
  noneSaved: ["Nothing saved yet. On Today, tap “Save this advice”.", "ఇంకా ఏమీ సేవ్ చేయలేదు. ‘నేడు’ లో ‘ఈ సలహాను సేవ్ చేయండి’ నొక్కండి."],
  soldAt: ["Price I sold at (₹ per quintal)", "నేను అమ్మిన ధర (క్వింటాల్‌కు ₹)"], soldOn: ["Date I sold", "అమ్మిన తేదీ"],
  iSold: ["Save what I sold for", "అమ్మిన ధర సేవ్ చేయండి"], sold: ["Sold", "అమ్మాను"], gained: ["Gain", "లాభం"], lost: ["Loss", "నష్టం"],
  delete: ["Delete", "తొలగించు"], yesDelete: ["Yes, delete", "అవును, తొలగించు"],
  myPricesSent: ["Prices I told", "నేను చెప్పిన ధరలు"], noneSent: ["You have not told a price yet.", "మీరు ఇంకా ధర చెప్పలేదు."],
  waiting: ["Being checked", "తనిఖీ అవుతోంది"], approved: ["Shown to all", "అందరికీ చూపిస్తున్నాం"], rejected: ["Not accepted", "అంగీకరించలేదు"],
  withdraw: ["Take back", "వెనక్కి తీసుకోండి"],
  // tell price
  tellTitle: ["Tell today's mandi price", "నేటి మండి ధర చెప్పండి"],
  tellSub: ["Help other farmers. We check it before showing it.", "ఇతర రైతులకు సహాయం చేయండి. చూపించే ముందు తనిఖీ చేస్తాం."],
  crop: ["Crop", "పంట"], market: ["Mandi (market yard)", "మండి (మార్కెట్ యార్డ్)"], marketHint: ["Pick or type the name", "ఎంచుకోండి లేదా పేరు రాయండి"],
  priceQ: ["Price (₹ per quintal)", "ధర (క్వింటాల్‌కు ₹)"], usualNow: ["Usual price lately: about {p}", "ఇటీవల సాధారణ ధర: సుమారు {p}"],
  unusual: ["{p} is very different from the usual price. Is it per quintal (not per kg)? Tick if it is correct.", "{p} సాధారణ ధర కంటే చాలా వేరు. ఇది క్వింటాల్‌కా (కిలోకి కాదు)? సరైతే టిక్ చేయండి."],
  send: ["Send", "పంపండి"], sentThanks: ["Thank you! We will check it and show it to other farmers.", "ధన్యవాదాలు! తనిఖీ చేసి ఇతర రైతులకు చూపిస్తాం."],
  needMarket: ["Choose the district and the mandi.", "జిల్లా, మండి ఎంచుకోండి."],
  othersTold: ["Prices told by farmers", "రైతులు చెప్పిన ధరలు"], last30: ["last 30 days", "గత 30 రోజులు"],
  noneOthers: ["No prices from farmers yet.", "రైతుల నుండి ఇంకా ధరలు లేవు."],
  // me
  myDetails: ["My details", "నా వివరాలు"], myCrops: ["My crops", "నా పంటలు"], myCropsHint: ["The first one opens first", "మొదటిది ముందు తెరుచుకుంటుంది"],
  farmSize: ["Farm size (acres)", "పొలం (ఎకరాలు)"], language: ["Language", "భాష"], save: ["Save", "సేవ్ చేయండి"], savedOk: ["Saved.", "సేవ్ అయింది."],
  changePassword: ["Change password", "పాస్‌వర్డ్ మార్చండి"], passwordChanged: ["Password changed.", "పాస్‌వర్డ్ మారింది."],
  feedback: ["Tell us what you think", "మీ అభిప్రాయం చెప్పండి"], feedbackThanks: ["Thank you!", "ధన్యవాదాలు!"], message: ["Message", "సందేశం"],
  errMessage: ["Write a short message.", "చిన్న సందేశం రాయండి."],
  signOut: ["Sign out", "లాగ్ అవుట్"], deleteAccount: ["Delete my account", "నా ఖాతా తొలగించండి"],
  deleteWarn: ["This deletes your account and everything you saved, forever. Type DELETE to confirm.", "ఇది మీ ఖాతాను, మీరు సేవ్ చేసినవన్నీ శాశ్వతంగా తొలగిస్తుంది. నిర్ధారించడానికి DELETE అని టైప్ చేయండి."],
  deletePermanently: ["Delete forever", "శాశ్వతంగా తొలగించు"], deletedOk: ["Your account and all your data are deleted.", "మీ ఖాతా, మీ డేటా అంతా తొలగించబడింది."],
  about: ["Made by Janani Sree M and Shreyash Shanmukh Piriya (Amrita Vishwa Vidyapeetham, Bengaluru)", "జనని శ్రీ ఎం, శ్రేయష్ షణ్ముఖ్ పిరియ (అమృత విశ్వ విద్యాపీఠం, బెంగళూరు) తయారు చేశారు"],
  // admin
  adminTitle: ["Admin", "అడ్మిన్"], farmers: ["Farmers", "రైతులు"], newWeek: ["New this week", "ఈ వారం కొత్తవారు"],
  activeWeek: ["Active this week", "ఈ వారం వాడినవారు"], savedAdvice: ["Saved advice", "సేవ్ చేసిన సలహాలు"],
  pricesTold: ["Prices told", "చెప్పిన ధరలు"], toCheck: ["To check", "తనిఖీ చేయాలి"], feedbackN: ["Feedback", "అభిప్రాయాలు"],
  livePricesStatus: ["Mandi prices: latest {day} · {week} prices this week · {total} in all", "మండి ధరలు: తాజా {day} · ఈ వారం {week} ధరలు · మొత్తం {total}"],
  approve: ["Approve", "ఆమోదించు"], reject: ["Reject", "తిరస్కరించు"], approveAll: ["Approve all {n}", "అన్నీ ఆమోదించు ({n})"],
  makeAdmin: ["Make admin", "అడ్మిన్ చేయి"], makeFarmer: ["Make farmer", "రైతుగా మార్చు"], download: ["Download (Excel)", "డౌన్‌లోడ్ (ఎక్సెల్)"],
  nothingHere: ["Nothing here.", "ఇక్కడ ఏమీ లేదు."], activity: ["Activity", "కార్యకలాపం"], adminOnly: ["Only for admins.", "అడ్మిన్‌లకు మాత్రమే."],
  status: ["Status", "స్థితి"], all: ["All", "అన్నీ"],
} as const;

export type Key = keyof typeof T;
type TFn = (k: Key, vars?: Record<string, string | number>) => string;
const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: TFn; chosen: boolean }>(null!);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem("lang") as Lang) || "te");
  const [chosen, setChosen] = useState(() => Boolean(localStorage.getItem("lang")));
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const setLang = (l: Lang) => { localStorage.setItem("lang", l); setLangState(l); setChosen(true); };
  const t: TFn = (k, vars) => {
    let s: string = (T[k] ?? [k, k])[lang === "te" ? 1 : 0];
    if (vars) for (const [a, b] of Object.entries(vars)) s = s.split(`{${a}}`).join(String(b));
    return s;
  };
  return <Ctx.Provider value={{ lang, setLang, t, chosen }}>{children}</Ctx.Provider>;
}
export const useT = () => useContext(Ctx);

/** Storage option name in the farmer's language. */
/** Crop group name in the farmer's language. */
export const groupLabel = (t: TFn, g: string) => t(`grp:${g}` as Key);

export const storageLabel = (t: TFn, name: string) => t(`st:${name}` as Key);
