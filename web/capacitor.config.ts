import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.team10.sellnoworstore.andhra",
  appName: "Mandi Desk AP",
  webDir: "dist",
  android: { backgroundColor: "#EFE2C4" },
  plugins: {
    SplashScreen: { launchShowDuration: 1200, launchAutoHide: false, backgroundColor: "#1F4D36", showSpinner: false },
    StatusBar: { backgroundColor: "#7A4E2D", style: "DARK", overlaysWebView: false },
  },
};
export default config;
