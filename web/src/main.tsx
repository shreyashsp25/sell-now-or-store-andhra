import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/mukta/400.css";
import "@fontsource/mukta/600.css";
import "@fontsource/mukta/800.css";
import "@fontsource/baloo-tammudu-2/500.css";
import "@fontsource/baloo-tammudu-2/700.css";
import "@fontsource/baloo-tammudu-2/800.css";
import "@fontsource/rozha-one/400.css";
import "@fontsource/kalam/400.css";
import "@fontsource/kalam/700.css";
import "@fontsource/vt323/400.css";
import "@fontsource/courier-prime/400.css";
import "@fontsource/courier-prime/700.css";
import "@fontsource/noto-sans-telugu/400.css";
import "./styles.css";
import App from "./App";
import { supabase, configured } from "./lib/supabase";
import { setupNative } from "./native";

// A password-reset link (#access_token=...&type=recovery): remember it, so the app asks for a new password
if (location.hash.includes("type=recovery")) sessionStorage.setItem("recovery", "1");
// Let Supabase read the link (#access_token=...) before the router uses the address
const ready = configured ? supabase.auth.getSession().catch(() => null) : Promise.resolve(null);
ready.finally(() => {
  if (location.hash.includes("access_token=") || location.hash.includes("error_description="))
    history.replaceState(null, "", location.pathname + location.search + "#/");
  const size = localStorage.getItem("textSize");
  if (size === "big") document.documentElement.classList.add("big-text");
  if (size === "huge") document.documentElement.classList.add("huge-text");
  createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
  setupNative();
});
