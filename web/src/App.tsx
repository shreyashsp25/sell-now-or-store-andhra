import Business from "./pages/Business";
import Stock from "./pages/Stock";
import Alerts from "./pages/Alerts";
import Saved from "./pages/Saved";
import Calc from "./pages/Calc";
import Ask from "./pages/Ask";
import { HashRouter, Navigate, Route, Routes, Link } from "react-router-dom";
import { AuthProvider, useAuth } from "./lib/auth";
import { I18nProvider, useT } from "./lib/i18n";
import { configured } from "./lib/supabase";
import Layout from "./components/Layout";
import { Notice, Spinner } from "./components/ui";
import Today from "./pages/Today";
import Prices from "./pages/Prices";
import Records from "./pages/Records";
import Report from "./pages/Report";
import Profile from "./pages/Profile";
import Admin from "./pages/Admin";
import Auth, { LanguageChoice, ResetPassword } from "./pages/Auth";
import Privacy from "./pages/Privacy";
import DeleteAccount from "./pages/DeleteAccount";

function Public({ children }: { children: React.ReactNode }) {
  return (
    <div className="shell public">
      <header className="appbar"><Link to="/" className="brand"><img src="./icon.svg" alt="" width={30} height={30} /><div><b>Mandi Desk · మండి డెస్క్</b><small>Andhra Pradesh</small></div></Link></header>
      <main className="content">{children}</main>
    </div>
  );
}

function Gate() {
  const { ready, session, recovering, clearRecovery, guest } = useAuth();
  const { chosen } = useT();
  if (!configured) return <div className="content"><Notice kind="err">The app is not connected to its database. · యాప్ డేటాబేస్‌కు కనెక్ట్ కాలేదు.</Notice></div>;
  if (!ready) return <Spinner />;
  if (recovering && session) return <ResetPassword onDone={clearRecovery} />;
  if (!chosen && !location.hash.startsWith("#/privacy") && !location.hash.startsWith("#/delete-account")) return <LanguageChoice />;
  return (
    <Routes>
      <Route path="/privacy" element={<Public><Privacy /></Public>} />
      <Route path="/delete-account" element={<Public><DeleteAccount /></Public>} />
      <Route path="/login" element={session ? <Navigate to="/" replace /> : <Auth />} />
      {(
        <Route element={<Layout />}>
          <Route index element={<Today />} />
          <Route path="prices" element={<Prices />} />
          <Route path="calc" element={<Calc />} />
          <Route path="biz" element={<Business />} />
          <Route path="biz/:section" element={<Business />} />
          <Route path="stock" element={<Stock />} />
          <Route path="alerts" element={<Alerts />} />
          <Route path="saved" element={<Saved />} />
          <Route path="ask" element={<Ask />} />
          <Route path="records" element={<Records />} />
          <Route path="report" element={<Report />} />
          <Route path="profile" element={<Profile />} />
          <Route path="admin" element={guest ? <Navigate to="/" replace /> : <Admin />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      )}
    </Routes>
  );
}

export default function App() {
  return (
    <I18nProvider><AuthProvider><HashRouter><Gate /></HashRouter></AuthProvider></I18nProvider>
  );
}
