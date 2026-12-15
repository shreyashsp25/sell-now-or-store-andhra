// Android integration (only runs inside the Capacitor app): status bar, splash screen, hardware back button.
import { Capacitor } from "@capacitor/core";

export async function setupNative() {
  if (!Capacitor.isNativePlatform()) return;
  const [{ StatusBar, Style }, { SplashScreen }, { App }] = await Promise.all([
    import("@capacitor/status-bar"), import("@capacitor/splash-screen"), import("@capacitor/app")]);
  try {
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: "#1F4D36" });
  } catch { /* older Android: keep the default */ }
  App.addListener("backButton", () => {
    const home = location.hash === "" || location.hash === "#/" || location.hash === "#";
    if (!home) history.back(); else App.exitApp();
  });
  setTimeout(() => SplashScreen.hide(), 300);
}
