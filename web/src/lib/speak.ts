// Reads text aloud: the phone's own voice in the Android app, or the browser's voice on the web.
import { Capacitor } from "@capacitor/core";

export async function canSpeak(lang: "en" | "te"): Promise<boolean> {
  try {
    if (Capacitor.isNativePlatform()) {
      const { TextToSpeech } = await import("@capacitor-community/text-to-speech");
      const { languages } = await TextToSpeech.getSupportedLanguages();
      return languages.some((l) => l.toLowerCase().startsWith(lang === "te" ? "te" : "en"));
    }
    if (!("speechSynthesis" in window)) return false;
    const voices = speechSynthesis.getVoices();
    return lang === "en" || voices.length === 0 || voices.some((v) => v.lang.toLowerCase().startsWith("te"));
  } catch { return false; }
}

export async function speak(text: string, lang: "en" | "te") {
  const code = lang === "te" ? "te-IN" : "en-IN";
  if (Capacitor.isNativePlatform()) {
    const { TextToSpeech } = await import("@capacitor-community/text-to-speech");
    await TextToSpeech.stop().catch(() => undefined);
    await TextToSpeech.speak({ text, lang: code, rate: 0.9, pitch: 1.0, volume: 1.0 });
    return;
  }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = code; u.rate = 0.9;
  const v = speechSynthesis.getVoices().find((x) => x.lang.toLowerCase().startsWith(lang === "te" ? "te" : "en-in"));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

export const isNative = () => Capacitor.isNativePlatform();

/** Android: opens the phone's screen for installing text-to-speech voices. */
export async function openVoiceInstall() {
  try {
    const { TextToSpeech } = await import("@capacitor-community/text-to-speech");
    await TextToSpeech.openInstall();
  } catch { /* nothing to open on this phone */ }
}

/** Which kind of device the app runs on (for help texts). */
export function platform(): "android" | "ios" | "mac" | "windows" | "other" {
  const p = Capacitor.getPlatform();
  if (p === "android" || p === "ios") return p;
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/.test(ua)) return "android";
  if (/Macintosh/.test(ua)) return "mac";
  if (/Windows/.test(ua)) return "windows";
  return "other";
}

/** iPhone/iPad in Safari, not yet added to the home screen. */
export function iosNotInstalled(): boolean {
  const standalone = (navigator as unknown as { standalone?: boolean }).standalone === true || matchMedia("(display-mode: standalone)").matches;
  return !Capacitor.isNativePlatform() && platform() === "ios" && !standalone;
}
