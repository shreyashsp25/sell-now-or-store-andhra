"""
Accounts and database for the app (Supabase: email + password login, Postgres tables with row level security).

The Supabase URL and the public "anon" key are read from Streamlit secrets:

    [supabase]
    url = "https://xxxx.supabase.co"
    anon_key = "eyJ..."

The anon key is safe in a browser app: every table is protected by the row level security
rules in supabase/schema.sql, so a farmer can only read and change their own rows, and only
admins can see everyone's data. Without secrets the app still runs, without login.
"""
from __future__ import annotations

import re
from datetime import date, datetime, timezone

import streamlit as st
from postgrest import ReturnMethod

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PHONE_RE = re.compile(r"^(\+91[ -]?)?[6-9]\d{9}$")


def config():
    """(url, anon_key) from secrets, or None when the database is not set up."""
    try:
        s = st.secrets.get("supabase", {})
        url, key = s.get("url", ""), s.get("anon_key", "")
    except Exception:  # no secrets file at all
        return None
    if not url or not key:
        return None
    return url.rstrip("/"), key


def enabled():
    return config() is not None


def _new_client():
    from supabase import ClientOptions, create_client
    url, key = config()
    return create_client(url, key, options=ClientOptions(auto_refresh_token=False, persist_session=True,
                                                          postgrest_client_timeout=20))


def client():
    """One Supabase client per browser session (it holds that user's login)."""
    if "sb_client" not in st.session_state:
        st.session_state.sb_client = _new_client()
    return st.session_state.sb_client


def friendly(err):
    """Turn Supabase errors into short messages a farmer can act on."""
    msg = getattr(err, "message", None) or str(err)
    low = msg.lower()
    if "invalid login credentials" in low:
        return "Wrong email or password."
    if "email not confirmed" in low:
        return "Please confirm your email first (check your inbox), then sign in."
    if "already registered" in low or "already been registered" in low or "user_already_exists" in low:
        return "An account with this email already exists. Sign in instead, or reset your password."
    if "password should be" in low or "weak_password" in low or "at least" in low and "character" in low:
        return "Password is too weak. Use at least 8 characters with letters and numbers."
    if "rate limit" in low or "too many" in low or "429" in low or "security purposes" in low:
        return "Too many tries. Please wait a minute and try again."
    if "token has expired" in low or "otp" in low and ("invalid" in low or "expired" in low):
        return "The code is wrong or has expired. Ask for a new code."
    if "jwt expired" in low or "invalid jwt" in low or "not authenticated" in low:
        return "Your session has expired. Please sign in again."
    if "row-level security" in low or "permission denied" in low or "only an admin" in low:
        return "You are not allowed to do that."
    if "timed out" in low or "connect" in low or "network" in low:
        return "Could not reach the server. Check your internet and try again."
    return "Something went wrong: " + msg[:200]


# ------------------------------------------------------------------ session
def user():
    return st.session_state.get("sb_user")


def is_admin():
    p = st.session_state.get("sb_profile") or {}
    return p.get("role") == "admin"


def _after_login(resp):
    sess = resp.session
    if sess is None:
        return False
    st.session_state.sb_user = {"id": resp.user.id, "email": resp.user.email}
    st.session_state.sb_refresh = sess.refresh_token
    load_profile()
    log_event("sign_in")
    return True


def _ensure_session():
    """Refresh the access token if it is about to expire. Returns False when the user must sign in again."""
    c = client()
    try:
        sess = c.auth.get_session()      # refreshes automatically when expired
        if sess is None:
            return False
        st.session_state.sb_refresh = sess.refresh_token
        return True
    except Exception:
        return False


def sign_in(email, password):
    resp = client().auth.sign_in_with_password({"email": email.strip().lower(), "password": password})
    return _after_login(resp)


def sign_up(email, password, full_name, phone, district):
    resp = client().auth.sign_up({
        "email": email.strip().lower(), "password": password,
        "options": {"data": {"full_name": full_name.strip(), "phone": phone.strip(), "district": district or ""}}})
    if resp.session is not None:      # email confirmation switched off: signed in at once
        _after_login(resp)
        return "signed_in"
    return "confirm_email"


def restore(refresh_token):
    """Sign in again from a saved refresh token (keeps farmers signed in after a reload)."""
    try:
        resp = client().auth.refresh_session(refresh_token)
        return _after_login(resp)
    except Exception:
        return False


def app_url():
    try:
        return st.secrets.get("supabase", {}).get("app_url", "") or None
    except Exception:
        return None


def send_reset_link(email):
    """Email a reset link. It opens the app with the login tokens, and the app asks for a new password."""
    from supabase import ClientOptions, create_client
    url, key = config()
    c = create_client(url, key, options=ClientOptions(flow_type="implicit", auto_refresh_token=False))
    opts = {"redirect_to": app_url()} if app_url() else None
    c.auth.reset_password_for_email(email.strip().lower(), opts)


def sign_in_from_link(access_token, refresh_token):
    """The reset link brings tokens back to the app: sign in with them."""
    resp = client().auth.set_session(access_token, refresh_token)
    return _after_login(resp)


def set_new_password(new_password):
    _ensure_session()
    client().auth.update_user({"password": new_password})


def sign_out():
    try:
        log_event("sign_out")
        client().auth.sign_out()
    except Exception:
        pass
    for k in ["sb_user", "sb_profile", "sb_refresh", "sb_client", "nav"]:
        st.session_state.pop(k, None)


# ------------------------------------------------------------------ tables
def _t(name):
    if not _ensure_session():
        raise RuntimeError("Your session has expired. Please sign in again.")
    return client().table(name)


def load_profile():
    u = user()
    if u is None:
        return None
    rows = _t("profiles").select("*").eq("id", u["id"]).limit(1).execute().data
    st.session_state.sb_profile = rows[0] if rows else {"id": u["id"], "email": u["email"], "role": "farmer"}
    return st.session_state.sb_profile


def save_profile(**fields):
    u = user()
    allowed = {"full_name", "phone", "district", "village", "main_crops", "farm_acres", "language"}
    data = {k: v for k, v in fields.items() if k in allowed}
    rows = _t("profiles").update(data).eq("id", u["id"]).execute().data
    if rows:
        st.session_state.sb_profile = rows[0]
    return rows


def log_event(event, detail=None):
    """Best effort: activity for the admin page. Never breaks the app."""
    if user() is None:
        return
    try:
        _t("app_events").insert({"event": event, "detail": detail or {}}, returning=ReturnMethod.minimal).execute()
    except Exception:
        pass


def save_decision(**row):
    for k, v in list(row.items()):
        if isinstance(v, date):
            row[k] = v.isoformat()
    return _t("saved_decisions").insert(row).execute().data


def my_decisions():
    return _t("saved_decisions").select("*").eq("user_id", user()["id"]).order("created_at", desc=True).limit(500).execute().data


def record_outcome(decision_id, price, when):
    return (_t("saved_decisions").update({"outcome_price_rs_q": price, "outcome_date": when.isoformat()})
            .eq("id", decision_id).execute().data)


def delete_decision(decision_id):
    return _t("saved_decisions").delete().eq("id", decision_id).execute().data


def add_report(**row):
    for k, v in list(row.items()):
        if isinstance(v, date):
            row[k] = v.isoformat()
    return _t("price_reports").insert(row).execute().data


def my_reports():
    return _t("price_reports").select("*").eq("user_id", user()["id"]).order("created_at", desc=True).limit(500).execute().data


def delete_report(report_id):
    return _t("price_reports").delete().eq("id", report_id).execute().data


def approved_reports(since):
    return (_t("price_reports").select("crop,district,market,report_date,price_rs_q,quantity_q,variety")
            .eq("status", "approved").gte("report_date", since.isoformat())
            .order("report_date", desc=True).limit(1000).execute().data)


def add_feedback(rating, message):
    return _t("feedback").insert({"rating": rating, "message": message}).execute().data


# ------------------------------------------------------------------ admin
def admin_overview():
    rows = _t("admin_overview").select("*").execute().data
    return rows[0] if rows else {}


def price_feed_status():
    _ensure_session()
    return client().rpc("price_feed_status").execute().data


def all_profiles():
    return _t("profiles").select("*").order("created_at", desc=True).limit(5000).execute().data


def all_reports(status=None):
    q = _t("price_reports").select("*")
    if status:
        q = q.eq("status", status)
    return q.order("created_at", desc=True).limit(5000).execute().data


def review_report(report_id, status):
    return (_t("price_reports").update({"status": status, "reviewed_by": user()["id"],
                                        "reviewed_at": datetime.now(timezone.utc).isoformat()})
            .eq("id", report_id).execute().data)


def all_decisions():
    return _t("saved_decisions").select("*").order("created_at", desc=True).limit(5000).execute().data


def all_feedback():
    return _t("feedback").select("*").order("created_at", desc=True).limit(2000).execute().data


def recent_events(limit=2000):
    return _t("app_events").select("*").order("created_at", desc=True).limit(limit).execute().data


def set_role(user_id, role):
    return _t("profiles").update({"role": role}).eq("id", user_id).execute().data
