"""
Account pages of the app: login / sign-up / password reset, saved decisions, price reports,
profile and the admin desk. All database calls go through db.py.
"""
from __future__ import annotations

import json
from datetime import date, timedelta

import pandas as pd
import streamlit as st
import streamlit.components.v1 as components

import db

COOKIE = "snos_rt"          # keeps a farmer signed in after the page is reloaded (30 days)

# Andhra Pradesh districts (2022 reorganisation) for the profile
AP_DISTRICTS = ["Alluri Sitharama Raju", "Anakapalli", "Anantapuramu", "Annamayya", "Bapatla", "Chittoor",
                "Dr. B.R. Ambedkar Konaseema", "East Godavari", "Eluru", "Guntur", "Kakinada", "Krishna", "Kurnool",
                "Nandyal", "NTR", "Palnadu", "Parvathipuram Manyam", "Prakasam", "Sri Potti Sriramulu Nellore",
                "Sri Sathya Sai", "Srikakulam", "Tirupati", "Visakhapatnam", "Vizianagaram", "West Godavari",
                "YSR Kadapa", "Other"]
STATUS_TE = {"pending": "⏳ pending", "approved": "✅ approved", "rejected": "❌ rejected"}


def inr(v, sign=False):
    if v is None or pd.isna(v):
        return "-"
    s = f"{abs(v):,.0f}"
    return (("+" if v >= 0 else "-") if sign else ("-" if v < 0 else "")) + "Rs " + s


def valid_password(pw):
    return len(pw) >= 8 and any(c.isalpha() for c in pw) and any(c.isdigit() for c in pw)


def head(en, te, sub=""):
    st.markdown(f'<div class="plank"><span class="en">{en}</span><span class="kn">{te}</span>'
                f'<span class="sub">{sub}</span></div>', unsafe_allow_html=True)


# ------------------------------------------------------------------ stay signed in (cookie)
def cookie_sync():
    """Write the current refresh token to a cookie (or clear it) when it has changed."""
    want = st.session_state.get("sb_refresh") if db.user() else None
    if st.session_state.get("_cookie_written", None) == want:
        return
    if want:
        js = (f"document.cookie = '{COOKIE}=' + {json.dumps(want)} + "
              "'; path=/; max-age=2592000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');")
    else:
        js = f"document.cookie = '{COOKIE}=; path=/; max-age=0; SameSite=Lax';"
    html = (f"<script>try {{ const d = window.parent.document; "
            f"(function(document, location) {{ {js} }})(d, window.parent.location); }} catch (e) {{}}</script>")
    if hasattr(st, "iframe"):
        with st.container(key="cookiejar"):
            st.iframe(html, height=1)
    else:
        components.html(html, height=0)
    st.session_state._cookie_written = want


def try_restore():
    if st.session_state.get("_restore_tried"):
        return
    st.session_state._restore_tried = True
    try:
        tok = st.context.cookies.get(COOKIE)
    except Exception:
        tok = None
    if tok:
        if not db.restore(tok):
            st.session_state._cookie_written = "stale"     # makes cookie_sync clear the old cookie


# ------------------------------------------------------------------ login page
def login_page():
    st.markdown('<div class="auth-note">Sign in to save your decisions, report mandi prices and see prices other '
                'farmers reported. <span>మీ ఖాతాలోకి ప్రవేశించండి</span></div>', unsafe_allow_html=True)
    _, mid, _ = st.columns([1, 2.2, 1])
    with mid:
        t_in, t_up, t_reset = st.tabs(["🔑 Sign in", "📝 Sign up", "❓ Forgot?"])
        with t_in:
            with st.form("signin", border=False):
                email = st.text_input("Email", placeholder="you@example.com", autocomplete="email")
                pw = st.text_input("Password", type="password", autocomplete="current-password")
                go = st.form_submit_button("Sign in · ప్రవేశించండి", type="primary", width="stretch")
            if go:
                if not db.EMAIL_RE.match(email.strip()) or not pw:
                    st.error("Enter your email and password.")
                else:
                    try:
                        with st.spinner("Signing in..."):
                            ok = db.sign_in(email, pw)
                        if ok:
                            st.rerun()
                        st.error("Could not sign in. Please try again.")
                    except Exception as e:
                        st.error(db.friendly(e))
        with t_up:
            with st.form("signup", border=False):
                name = st.text_input("Full name *")
                email2 = st.text_input("Email *", placeholder="you@example.com", autocomplete="email")
                phone = st.text_input("Mobile number", placeholder="98765 43210", help="Optional. 10-digit Indian number.")
                district = st.selectbox("District", AP_DISTRICTS, index=None, placeholder="Choose your district")
                pw1 = st.text_input("Password *", type="password", help="At least 8 characters, with letters and numbers.",
                                    autocomplete="new-password")
                pw2 = st.text_input("Repeat password *", type="password", autocomplete="new-password")
                agree = st.checkbox("I agree that my details and the decisions I save are stored to run this app.")
                go2 = st.form_submit_button("Create account · ఖాతా తెరవండి", type="primary", width="stretch")
            if go2:
                phone_c = phone.replace(" ", "").replace("-", "")
                errs = []
                if len(name.strip()) < 2:
                    errs.append("Enter your name.")
                if not db.EMAIL_RE.match(email2.strip()):
                    errs.append("Enter a valid email.")
                if phone_c and not db.PHONE_RE.match(phone_c):
                    errs.append("Mobile number should be 10 digits starting with 6, 7, 8 or 9.")
                if not valid_password(pw1):
                    errs.append("Password needs at least 8 characters, with letters and numbers.")
                elif pw1 != pw2:
                    errs.append("The two passwords do not match.")
                if not agree:
                    errs.append("Please tick the box to agree.")
                if errs:
                    for e in errs:
                        st.error(e)
                else:
                    try:
                        with st.spinner("Creating your account..."):
                            res = db.sign_up(email2, pw1, name, phone_c, district or "")
                        if res == "signed_in":
                            st.session_state._welcome = True
                            st.rerun()
                        st.success("Account created. We sent you an email: open it to confirm, then sign in here.")
                    except Exception as e:
                        st.error(db.friendly(e))
        with t_reset:
            st.caption("We email you a link. Open it on this phone or computer and set a new password.")
            with st.form("reset", border=False):
                email3 = st.text_input("Email", key="reset_email", placeholder="you@example.com")
                go3 = st.form_submit_button("Email me a reset link", width="stretch")
            if go3:
                if not db.EMAIL_RE.match(email3.strip()):
                    st.error("Enter a valid email.")
                else:
                    try:
                        db.send_reset_link(email3)
                        st.success(f"If {email3.strip().lower()} has an account, a reset link is on its way. "
                                   "Check spam too. The link works once, for 1 hour.")
                    except Exception as e:
                        st.error(db.friendly(e))


def hash_to_query():
    """Runs in the browser on the login page.
    1. Email links put the login tokens after '#', which the server cannot see: move them to '?' and reload.
    2. Some hosts (Streamlit Cloud) do not pass cookies to the app: if this browser has a saved login,
       hand it to the app once as ?rt=... (the token is used at once and replaced, so it is then worthless)."""
    page_js = r"""
      (function () {
        var w = window;
        var h = w.location.hash || "";
        if (h.indexOf("access_token=") > -1 || h.indexOf("error_description=") > -1) {
          w.location.replace(w.location.pathname + "?" + h.slice(1));
          return;
        }
        if (/[?&]rt=/.test(w.location.search)) return;
        var m = document.cookie.match(/(?:^|; )%s=([^;]+)/);
        if (!m) return;
        var tok = decodeURIComponent(m[1]);
        try { if (w.sessionStorage.getItem("snos_tried") === tok) return; w.sessionStorage.setItem("snos_tried", tok); }
        catch (e) { return; }
        w.location.replace(w.location.pathname + "?rt=" + encodeURIComponent(tok));
      })();""" % COOKIE
    # this frame is sandboxed and may not reload the page itself, so it places the script into the page
    js = """
    <script>
    (function () {
      var code = %s;
      function plant(w) {
        try {
          var d = w.document;
          if (d.getElementById("snos-bridge")) return true;
          var s = d.createElement("script"); s.id = "snos-bridge"; s.text = code;
          d.head.appendChild(s);
          return true;
        } catch (e) { return false; }
      }
      plant(window.top) || plant(window.parent);
    })();
    </script>""" % json.dumps(page_js)
    if hasattr(st, "iframe"):
        with st.container(key="cookiejar2"):
            st.iframe(js, height=1)
    else:
        components.html(js, height=0)


def handle_email_link():
    """Sign in from a password-reset link (?access_token=...&type=recovery). Returns True if handled."""
    q = st.query_params
    if "rt" in q:
        tok = q.get("rt")
        st.query_params.clear()
        st.session_state._restore_tried = True
        if db.restore(tok):
            return True
        st.session_state._cookie_written = "stale"         # old login: cookie_sync clears it
        return False
    if "error_description" in q:
        msg = q.get("error_description", "").replace("+", " ")
        st.query_params.clear()
        st.error(f"That link did not work: {msg}. Ask for a new reset link.")
        return False
    if "access_token" in q and "refresh_token" in q:
        at, rt, kind = q.get("access_token"), q.get("refresh_token"), q.get("type", "")
        st.query_params.clear()
        try:
            if db.sign_in_from_link(at, rt):
                if kind == "recovery":
                    st.session_state._must_set_password = True
                return True
        except Exception as e:
            st.error(db.friendly(e))
    return False


def set_password_page():
    head("Set a new password", "కొత్త పాస్‌వర్డ్")
    with st.form("newpw"):
        a = st.text_input("New password", type="password", autocomplete="new-password",
                          help="At least 8 characters, with letters and numbers.")
        b = st.text_input("Repeat new password", type="password", autocomplete="new-password")
        go = st.form_submit_button("Save new password", type="primary", width="stretch")
    if go:
        if not valid_password(a):
            st.error("Password needs at least 8 characters, with letters and numbers.")
        elif a != b:
            st.error("The two passwords do not match.")
        else:
            try:
                db.set_new_password(a)
                st.session_state.pop("_must_set_password", None)
                st.success("Password saved. You are signed in.")
                st.rerun()
            except Exception as e:
                st.error(db.friendly(e))


def account_sidebar():
    p = st.session_state.get("sb_profile") or {}
    u = db.user() or {}
    name = p.get("full_name") or u.get("email", "")
    st.markdown(f'<div class="chalk-h">Namaste 🙏 <small>నమస్తే</small></div>'
                f'<div class="chalk-note"><b>{name}</b><br>{u.get("email", "")}'
                + (' · <b>admin</b>' if db.is_admin() else '') + '</div>', unsafe_allow_html=True)
    if st.button("Sign out", width="stretch", key="side_signout"):
        db.sign_out()
        st.rerun()


# ------------------------------------------------------------------ save a decision (Mandi desk)
def save_decision_box(crop, district, when, price, quintals, storage, summary):
    with st.popover("💾 Save this decision · సేవ్", width="stretch"):
        st.caption(f"{crop} · {district} · {pd.Timestamp(when):%d %b %Y} · {inr(price)}/q · {quintals} q")
        st.write(f"Advice: **{summary['recommendation']}**"
                 + (f" (expected {inr(summary['expected_gain_rs'], sign=True)} vs selling now)"
                    if summary.get("expected_gain_rs") is not None else ""))
        note = st.text_input("Note (optional)", max_chars=300, key=f"note-{crop}-{district}-{when}-{price}")
        if st.button("Save", type="primary", width="stretch", key=f"save-{crop}-{district}-{when}-{price}"):
            try:
                db.save_decision(crop=crop, district=district, decision_date=pd.Timestamp(when).date(),
                                 price_rs_q=float(price), quantity_q=float(quintals), storage_type=storage,
                                 recommendation=summary["recommendation"],
                                 expected_gain_rs=summary.get("expected_gain_rs"),
                                 forecast=summary.get("forecast"), note=note.strip() or None)
                db.log_event("save_decision", {"crop": crop})
                st.success("Saved. See it under 📒 My records.")
            except Exception as e:
                st.error(db.friendly(e))


# ------------------------------------------------------------------ my records
def records_page():
    head("My saved decisions", "నా నిర్ణయాలు", "what the desk advised, and what really happened")
    try:
        rows = db.my_decisions()
    except Exception as e:
        st.error(db.friendly(e))
        return
    if not rows:
        st.info("No saved decisions yet. On the 🌾 Mandi desk, enter your crop and tap **💾 Save this decision**.")
    else:
        d = pd.DataFrame(rows)
        d["value_then"] = d["price_rs_q"] * d["quantity_q"]
        d["result"] = (d["outcome_price_rs_q"] - d["price_rs_q"]) * d["quantity_q"]
        show = pd.DataFrame({
            "#": d["id"], "Date": pd.to_datetime(d["decision_date"]).dt.date, "Crop": d["crop"], "District": d["district"],
            "Price (Rs/q)": d["price_rs_q"], "Quintals": d["quantity_q"], "Storage": d["storage_type"],
            "Advice": d["recommendation"], "Expected gain (Rs)": d["expected_gain_rs"],
            "Sold at (Rs/q)": d["outcome_price_rs_q"], "Sold on": pd.to_datetime(d["outcome_date"]).dt.date,
            "Price change x quintals (Rs)": d["result"], "Note": d["note"]})
        st.dataframe(show, hide_index=True, width="stretch",
                     column_config={c: st.column_config.NumberColumn(format="%.0f") for c in
                                    ["Price (Rs/q)", "Expected gain (Rs)", "Sold at (Rs/q)", "Price change x quintals (Rs)"]})
        done = d["outcome_price_rs_q"].notna()
        if done.any():
            st.caption(f"{done.sum()} decision(s) with a recorded sale. The last column is the sale price minus the "
                       f"price on the decision day, times quintals (storage costs not included).")
        st.download_button("⬇️ Download as CSV", show.to_csv(index=False).encode("utf-8"), "my_decisions.csv",
                           "text/csv", width="content")

        labels = {int(r.id): f"#{r.id} · {r.crop} · {pd.Timestamp(r.decision_date):%d %b %Y} · {inr(r.price_rs_q)}/q"
                  for r in d.itertuples()}
        c1, c2 = st.columns(2)
        with c1:
            with st.expander("✍️ Record what you sold it for"):
                pick = st.selectbox("Decision", list(labels), format_func=labels.get, key="out_pick")
                price = st.number_input("Sale price (Rs per quintal)", 100, 100000, step=50, key="out_price",
                                        value=int(d.loc[d["id"] == pick, "price_rs_q"].iloc[0]))
                when = st.date_input("Sale date", value=date.today(), max_value=date.today(), key="out_date")
                if st.button("Save sale", type="primary", key="out_save"):
                    try:
                        db.record_outcome(pick, float(price), when)
                        st.rerun()
                    except Exception as e:
                        st.error(db.friendly(e))
        with c2:
            with st.expander("🗑️ Delete a decision"):
                pick2 = st.selectbox("Decision", list(labels), format_func=labels.get, key="del_pick")
                sure = st.checkbox("Yes, delete it for good", key="del_sure")
                if st.button("Delete", disabled=not sure, key="del_go"):
                    try:
                        db.delete_decision(pick2)
                        st.rerun()
                    except Exception as e:
                        st.error(db.friendly(e))

    head("My price reports", "నా ధర నివేదికలు", "prices you sent from your mandi")
    try:
        reps = db.my_reports()
    except Exception as e:
        st.error(db.friendly(e))
        return
    if not reps:
        st.info("You have not reported a price yet. Use 📣 Report a price.")
        return
    r = pd.DataFrame(reps)
    st.dataframe(pd.DataFrame({
        "#": r["id"], "Date": pd.to_datetime(r["report_date"]).dt.date, "Crop": r["crop"], "Market": r["market"],
        "District": r["district"], "Price (Rs/q)": r["price_rs_q"], "Status": r["status"].map(STATUS_TE)}),
        hide_index=True, width="stretch")
    pend = r[r["status"] == "pending"]
    if len(pend):
        with st.expander("🗑️ Withdraw a pending report"):
            lab = {int(x.id): f"#{x.id} · {x.crop} · {x.market} · {inr(x.price_rs_q)}" for x in pend.itertuples()}
            k = st.selectbox("Report", list(lab), format_func=lab.get, key="rdel_pick")
            if st.button("Withdraw", key="rdel_go"):
                try:
                    db.delete_report(k)
                    st.rerun()
                except Exception as e:
                    st.error(db.friendly(e))


# ------------------------------------------------------------------ report a price
def report_page(crops, telugu, panel, default_crop):
    head("Report today's mandi price", "నేటి మండి ధర చెప్పండి",
         "an admin checks each report before other farmers see it")
    c1, c2 = st.columns(2)
    with c1:
        crop = st.selectbox("Crop", crops, index=crops.index(default_crop), format_func=lambda c: f"{c} · {telugu[c]}",
                            key="rep_crop")
        dists = sorted(panel["district"].dropna().unique().tolist())
        district = st.selectbox("District (market's district)", dists + ["Other"], key="rep_dist")
        if district == "Other":
            district = st.text_input("District name", max_chars=60, key="rep_dist_other").strip()
            mkts = []
        else:
            mkts = sorted(panel.loc[panel["district"] == district, "market"].dropna().unique().tolist())
        market = st.selectbox("Market yard", mkts + ["Other"], key="rep_mkt") if mkts else "Other"
        if market == "Other":
            market = st.text_input("Market name", max_chars=80, key="rep_mkt_other").strip()
    with c2:
        when = st.date_input("Date of the price", value=date.today(), min_value=date.today() - timedelta(days=30),
                             max_value=date.today(), key="rep_date")
        price = st.number_input("Modal price (Rs per quintal)", min_value=100, max_value=100000, value=None, step=50,
                                placeholder="e.g. 2400", key="rep_price")
        qty = st.number_input("Arrivals or your lot (quintals, optional)", min_value=0.0, max_value=100000.0,
                              value=None, step=1.0, key="rep_qty")
        variety = st.text_input("Variety (optional)", max_chars=60, key="rep_var")
    note = st.text_input("Note (optional)", max_chars=300, key="rep_note")

    # sanity check against the recent Andhra Pradesh price of this crop
    recent = panel[(panel["commodity"] == crop) & panel["price"].notna()]
    typical = None
    if len(recent):
        last = recent["week"].max()
        typical = recent.loc[recent["week"] > last - pd.Timedelta(weeks=52), "price"].median()
    unusual = price is not None and typical and not (0.33 * typical <= price <= 3 * typical)
    ok_unusual = True
    if unusual:
        st.warning(f"{inr(price)} is far from the usual {crop.lower()} price in our data (about {inr(typical)}/q). "
                   "Please check the number and the unit (per quintal, not per kg).")
        ok_unusual = st.checkbox("The price is correct", key="rep_confirm")
    if st.button("📣 Send report", type="primary", width="stretch", key="rep_send"):
        if price is None:
            st.error("Enter the price.")
        elif not district or not market:
            st.error("Enter the district and the market.")
        elif not ok_unusual:
            st.error("Please check the price, or tick the box if it is correct.")
        else:
            try:
                db.add_report(crop=crop, district=district, market=market, report_date=when, price_rs_q=float(price),
                              quantity_q=float(qty) if qty else None, variety=variety.strip() or None,
                              note=note.strip() or None)
                db.log_event("price_report", {"crop": crop})
                st.success("Thank you! Your report was sent. An admin will check it, then other farmers can see it.")
            except Exception as e:
                st.error(db.friendly(e))

    head("Prices reported by farmers", "రైతులు చెప్పిన ధరలు", "approved reports from the last 30 days")
    try:
        rows = db.approved_reports(date.today() - timedelta(days=30))
    except Exception as e:
        st.error(db.friendly(e))
        return
    if not rows:
        st.info("No approved reports in the last 30 days yet.")
        return
    a = pd.DataFrame(rows)
    pick = st.multiselect("Crops", sorted(a["crop"].unique()), key="comm_crops", placeholder="All crops")
    if pick:
        a = a[a["crop"].isin(pick)]
    st.dataframe(pd.DataFrame({"Date": pd.to_datetime(a["report_date"]).dt.date, "Crop": a["crop"],
                               "Market": a["market"], "District": a["district"], "Price (Rs/q)": a["price_rs_q"],
                               "Quintals": a["quantity_q"], "Variety": a["variety"]}),
                 hide_index=True, width="stretch")


# ------------------------------------------------------------------ profile
def profile_page(crops, telugu):
    p = st.session_state.get("sb_profile") or {}
    head("My profile", "నా వివరాలు")
    with st.form("profile"):
        c1, c2 = st.columns(2)
        with c1:
            name = st.text_input("Full name", value=p.get("full_name") or "", max_chars=80)
            st.text_input("Email", value=p.get("email") or (db.user() or {}).get("email", ""), disabled=True)
            phone = st.text_input("Mobile number", value=p.get("phone") or "", max_chars=16)
            dist_now = p.get("district")
            district = st.selectbox("District", AP_DISTRICTS,
                                    index=AP_DISTRICTS.index(dist_now) if dist_now in AP_DISTRICTS else None,
                                    placeholder="Choose your district")
        with c2:
            village = st.text_input("Village / mandal", value=p.get("village") or "", max_chars=80)
            main = st.multiselect("My main crops", crops, default=[c for c in (p.get("main_crops") or []) if c in crops],
                                  format_func=lambda c: f"{c} · {telugu[c]}", max_selections=8,
                                  help="Your first crop opens by default on the Mandi desk.")
            acres = st.number_input("Farm size (acres)", min_value=0.0, max_value=10000.0, step=0.5,
                                    value=float(p["farm_acres"]) if p.get("farm_acres") is not None else None)
            lang = st.radio("Language", ["English", "Telugu"], horizontal=True,
                            index=1 if p.get("language") == "Telugu" else 0)
        go = st.form_submit_button("Save profile", type="primary")
    if go:
        phone_c = phone.replace(" ", "").replace("-", "")
        if phone_c and not db.PHONE_RE.match(phone_c):
            st.error("Mobile number should be 10 digits starting with 6, 7, 8 or 9.")
        else:
            try:
                db.save_profile(full_name=name.strip() or None, phone=phone_c or None, district=district,
                                village=village.strip() or None, main_crops=main, farm_acres=acres, language=lang)
                st.success("Profile saved.")
            except Exception as e:
                st.error(db.friendly(e))

    c1, c2 = st.columns(2)
    with c1:
        head("Change password", "పాస్‌వర్డ్ మార్చండి")
        with st.form("pw"):
            a = st.text_input("New password", type="password", autocomplete="new-password")
            b = st.text_input("Repeat new password", type="password", autocomplete="new-password")
            go2 = st.form_submit_button("Change password")
        if go2:
            if not valid_password(a):
                st.error("Password needs at least 8 characters, with letters and numbers.")
            elif a != b:
                st.error("The two passwords do not match.")
            else:
                try:
                    db.set_new_password(a)
                    st.success("Password changed.")
                except Exception as e:
                    st.error(db.friendly(e))
    with c2:
        head("Feedback", "మీ అభిప్రాయం")
        with st.form("fb", clear_on_submit=True):
            stars = st.select_slider("How useful is the app?", options=[1, 2, 3, 4, 5], value=4,
                                     format_func=lambda v: "⭐" * v)
            msg = st.text_area("Your message", max_chars=2000, height=100)
            go3 = st.form_submit_button("Send feedback")
        if go3:
            if not msg.strip():
                st.error("Write a short message.")
            else:
                try:
                    db.add_feedback(stars, msg.strip())
                    st.success("Thank you for the feedback!")
                except Exception as e:
                    st.error(db.friendly(e))
    st.caption("Your data is used only to run this app. To delete your account and all your data, send feedback "
               "asking for deletion and an admin will remove it.")
    if st.button("Sign out", key="prof_signout"):
        db.sign_out()
        st.rerun()


# ------------------------------------------------------------------ admin desk
def admin_page(panel):
    head("Admin desk", "నిర్వాహకుడు", "farmers, reports and activity")
    try:
        ov = db.admin_overview()
        profiles = pd.DataFrame(db.all_profiles())
    except Exception as e:
        st.error(db.friendly(e))
        return
    cols = st.columns(4)
    for col, (lab, key) in zip(cols * 2, [("Farmers", "users"), ("New this week", "new_users_7d"),
                                           ("Active this week", "active_users_7d"), ("Saved decisions", "saved_decisions"),
                                           ("Price reports", "price_reports"), ("Waiting for review", "pending_reports"),
                                           ("Feedback", "feedback")]):
        col.metric(lab, f"{ov.get(key, 0):,}")
    email_of = dict(zip(profiles["id"], profiles["email"])) if len(profiles) else {}
    try:
        fs = db.price_feed_status() or {}
    except Exception:
        fs = {}
    if fs:
        st.info(f"🟢 **Live mandi prices:** latest day {fs.get('latest_day') or '-'} · "
                f"{fs.get('rows_last_7_days', 0):,} prices in the last 7 days · {fs.get('rows_total', 0):,} in all · "
                f"backfill {fs.get('backfill_done', 0)}/{fs.get('backfill_total', 0)} days · "
                f"fetched twice a day (13:00 and 19:00)"
                + (f" · last error: {fs['last_error']}" if fs.get("last_error") else ""))

    t1, t2, t3, t4, t5 = st.tabs(["📣 Price reports", "🧑‍🌾 Farmers", "💾 Decisions", "💬 Feedback", "📊 Activity"])
    with t1:
        which = st.radio("Show", ["pending", "approved", "rejected", "all"], horizontal=True, key="adm_status")
        try:
            r = pd.DataFrame(db.all_reports(None if which == "all" else which))
        except Exception as e:
            st.error(db.friendly(e))
            r = pd.DataFrame()
        if r.empty:
            st.info("Nothing here.")
        else:
            typ = (panel[panel["price"].notna()].sort_values("week").groupby("commodity").tail(52)
                   .groupby("commodity")["price"].median())
            view = pd.DataFrame({"id": r["id"], "date": pd.to_datetime(r["report_date"]).dt.date, "crop": r["crop"],
                                 "market": r["market"], "district": r["district"], "price": r["price_rs_q"],
                                 "usual price": r["crop"].map(typ).round(-1), "variety": r["variety"], "note": r["note"],
                                 "farmer": r["user_id"].map(email_of), "status": r["status"]})
            ed = st.data_editor(view, hide_index=True, width="stretch", key=f"adm_rep_{which}",
                                disabled=[c for c in view.columns if c != "status"],
                                column_config={"status": st.column_config.SelectboxColumn(
                                    options=["pending", "approved", "rejected"], required=True)})
            changed = ed[ed["status"] != view["status"]]
            c1, c2 = st.columns(2)
            if c1.button(f"Save {len(changed)} change(s)", type="primary", disabled=changed.empty, key="adm_rep_save"):
                try:
                    for row in changed.itertuples():
                        db.review_report(int(row.id), row.status)
                    st.success("Saved.")
                    st.rerun()
                except Exception as e:
                    st.error(db.friendly(e))
            if which == "pending" and c2.button("Approve all shown", key="adm_rep_all"):
                try:
                    for i in view["id"]:
                        db.review_report(int(i), "approved")
                    st.rerun()
                except Exception as e:
                    st.error(db.friendly(e))
    with t2:
        if profiles.empty:
            st.info("No farmers yet.")
        else:
            me = (db.user() or {}).get("id")
            pv = pd.DataFrame({"id": profiles["id"], "joined": pd.to_datetime(profiles["created_at"]).dt.date,
                               "name": profiles["full_name"], "email": profiles["email"], "phone": profiles["phone"],
                               "district": profiles["district"], "village": profiles["village"],
                               "crops": profiles["main_crops"].map(lambda v: ", ".join(v or [])),
                               "acres": profiles["farm_acres"], "role": profiles["role"]})
            ed = st.data_editor(pv, hide_index=True, width="stretch", key="adm_users",
                                disabled=[c for c in pv.columns if c != "role"],
                                column_config={"id": None, "role": st.column_config.SelectboxColumn(
                                    options=["farmer", "admin"], required=True)})
            changed = ed[(ed["role"] != pv["role"]) & (ed["id"] != me)]
            if (ed["role"] != pv["role"]).any() and (ed.loc[ed["id"] == me, "role"] != "admin").any():
                st.warning("You cannot remove your own admin role here.")
            if st.button(f"Save {len(changed)} role change(s)", disabled=changed.empty, type="primary", key="adm_users_save"):
                try:
                    for row in changed.itertuples():
                        db.set_role(row.id, row.role)
                    st.rerun()
                except Exception as e:
                    st.error(db.friendly(e))
            st.download_button("⬇️ Farmers CSV", pv.drop(columns="id").to_csv(index=False).encode("utf-8"),
                               "farmers.csv", "text/csv")
    with t3:
        try:
            dd = pd.DataFrame(db.all_decisions())
        except Exception as e:
            st.error(db.friendly(e))
            dd = pd.DataFrame()
        if dd.empty:
            st.info("No saved decisions yet.")
        else:
            dv = pd.DataFrame({"saved": pd.to_datetime(dd["created_at"]).dt.strftime("%Y-%m-%d %H:%M"),
                               "farmer": dd["user_id"].map(email_of), "crop": dd["crop"], "district": dd["district"],
                               "date": dd["decision_date"], "price": dd["price_rs_q"], "quintals": dd["quantity_q"],
                               "storage": dd["storage_type"], "advice": dd["recommendation"],
                               "expected gain": dd["expected_gain_rs"], "sold at": dd["outcome_price_rs_q"]})
            st.bar_chart(dd["crop"].value_counts(), horizontal=True, height=260)
            st.dataframe(dv, hide_index=True, width="stretch")
            st.download_button("⬇️ Decisions CSV", dv.to_csv(index=False).encode("utf-8"), "decisions.csv", "text/csv")
    with t4:
        try:
            fb = pd.DataFrame(db.all_feedback())
        except Exception as e:
            st.error(db.friendly(e))
            fb = pd.DataFrame()
        if fb.empty:
            st.info("No feedback yet.")
        else:
            st.metric("Average rating", f"{fb['rating'].mean():.1f} ⭐")
            st.dataframe(pd.DataFrame({"when": pd.to_datetime(fb["created_at"]).dt.strftime("%Y-%m-%d %H:%M"),
                                       "farmer": fb["user_id"].map(email_of), "rating": fb["rating"],
                                       "message": fb["message"]}), hide_index=True, width="stretch")
    with t5:
        try:
            ev = pd.DataFrame(db.recent_events())
        except Exception as e:
            st.error(db.friendly(e))
            ev = pd.DataFrame()
        if ev.empty:
            st.info("No activity yet.")
        else:
            ev["day"] = pd.to_datetime(ev["created_at"]).dt.tz_convert("Asia/Kolkata").dt.date
            st.caption("Actions per day (last 2,000 events)")
            st.bar_chart(ev.pivot_table(index="day", columns="event", values="id", aggfunc="count").fillna(0), height=260)
            if len(profiles):
                jd = pd.to_datetime(profiles["created_at"]).dt.tz_convert("Asia/Kolkata").dt.date.value_counts().sort_index()
                st.caption("New farmers per day")
                st.bar_chart(jd, height=200)
