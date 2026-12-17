"""Short forecasts: 1, 2 and 4 weeks ahead, with honest checks and SHAP explanations.

Works on the same weekly district price table as the main model (build_models.district_table). For every crop:
  1. features that are all known at the forecast week (no look-ahead): price vs its own past-year median, change over
     the last 1 and 4 weeks, how jumpy the last 8 weeks were, how the rest of Andhra moved last week, this district vs
     the rest of Andhra, time of year, district;
  2. quantile models (10%, 50%, 90%) trained on weeks before the crop's cut week, tested on the weeks after it;
  3. scored against "no change" and the seasonal guess: MAE, RMSE, WAPE, direction right, 80% range coverage,
     quantile loss. A horizon is shown in the app ONLY if it beats "no change" by at least 3% and its 80% range held
     the real price 65-95% of the time. Otherwise the app says the forecast is not reliable enough;
  4. refit on all weeks, forecast from each district's latest week (if it is at most 3 weeks old), and SHAP values of
     the 50% model, grouped into plain factors. SHAP shows what moved the model's number, not proven causes.
"""
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor

SH = [1, 2, 4]
SQ = [0.1, 0.5, 0.9]
SX = ["dev", "r1", "r4", "vol8", "state_r1", "vs_state", "sin", "cos", "dcode"]
FACTOR = {"dev": "level", "r1": "recent", "r4": "recent", "vol8": "jumpy", "state_r1": "state", "vs_state": "state",
          "sin": "season", "cos": "season", "dcode": "district"}
MIN_GAIN, COVER = 0.03, (0.65, 0.95)


def short_frame(d):
    lp = np.log(d)
    state = lp.median(axis=1)                             # all-Andhra level each week (districts that reported)
    state_r1 = state - state.shift(1)
    parts = []
    for i, dist in enumerate(d.columns):
        s = lp[dist]
        r = s - s.shift(1)
        f = pd.DataFrame({
            "district": dist, "week": s.index, "P": d[dist].to_numpy(),
            "dev": (s - s.shift(1).rolling(52, min_periods=26).median()).to_numpy(),
            "r1": r.to_numpy(), "r4": (s - s.shift(4)).to_numpy(),
            "vol8": r.rolling(8, min_periods=5).std().to_numpy(),
            "state_r1": state_r1.to_numpy(), "vs_state": (s - state).to_numpy(), "dcode": i})
        for h in SH:
            f[f"t{h}"] = (s.shift(-h) - s).to_numpy()
        parts.append(f)
    f = pd.concat(parts).dropna(subset=["P", "dev", "r1"])
    woy = f["week"].dt.isocalendar().week.astype(int).clip(1, 52)
    f["woy"] = woy
    f["sin"], f["cos"] = np.sin(2 * np.pi * woy / 52), np.cos(2 * np.pi * woy / 52)
    return f


def _model(q, leaf):
    return HistGradientBoostingRegressor(loss="quantile", quantile=q, max_iter=150, learning_rate=0.04, max_leaf_nodes=7,
                                         min_samples_leaf=leaf, random_state=0)   # district as a number: SHAP is exact for it


def _pinball(y, p, q):
    e = y - p
    return float(np.mean(np.maximum(q * e, (q - 1) * e)))


def evaluate(f, cut):
    """Scores on the weeks after `cut` (never used for training)."""
    out = {}
    leaf = int(np.clip(len(f) // 60, 20, 150))
    for h in SH:
        r = f.dropna(subset=[f"t{h}"])
        tr, te = r[r["week"] < cut], r[r["week"] >= cut]
        if len(tr) < 300 or len(te) < 40:
            out[str(h)] = {"ok": False, "why": "too few weeks to test", "n": int(len(te))}
            continue
        y = te[f"t{h}"].to_numpy()
        pr = {q: _model(q, leaf).fit(tr[SX], tr[f"t{h}"]).predict(te[SX]) for q in SQ}
        lo, mid, hi = np.minimum(pr[0.1], pr[0.5]), pr[0.5], np.maximum(pr[0.9], pr[0.5])
        seas = tr.groupby(["district", "woy"])[f"t{h}"].median()
        sg = np.array([seas.get(k, np.nan) for k in zip(te["district"], te["woy"])])
        sg = np.where(np.isnan(sg), 0.0, sg)
        p0 = te["P"].to_numpy()
        actual, fc = p0 * np.exp(y), p0 * np.exp(mid)
        mae, mae0, mae_s = float(np.mean(np.abs(mid - y))), float(np.mean(np.abs(y))), float(np.mean(np.abs(sg - y)))
        cover = float(np.mean((y >= lo) & (y <= hi)))
        moved = np.abs(y) > 0.01
        m = {
            "n": int(len(te)), "mae": round(mae, 4), "mae_nochange": round(mae0, 4), "mae_seasonal": round(mae_s, 4),
            "rmse": round(float(np.sqrt(np.mean((mid - y) ** 2))), 4),
            "wape": round(float(np.sum(np.abs(fc - actual)) / np.sum(actual)), 4),
            "direction": round(float(np.mean(np.sign(mid[moved]) == np.sign(y[moved]))), 3) if moved.any() else None,
            "cover80": round(cover, 3),
            "qloss": round(float(np.mean([_pinball(y, pr[q], q) for q in SQ])), 5),
            "gain_vs_nochange": round(1 - mae / mae0, 3) if mae0 > 0 else 0.0,
        }
        ok = m["gain_vs_nochange"] >= MIN_GAIN and COVER[0] <= cover <= COVER[1]
        m["ok"] = bool(ok)
        if not ok:
            m["why"] = "not better than 'no change'" if m["gain_vs_nochange"] < MIN_GAIN else "price range not reliable"
        out[str(h)] = m
    return out


def forecast(f, check, now, explain=True):
    """Forecasts from each district's latest week for the horizons that passed, with SHAP factors."""
    good = [h for h in SH if check.get(str(h), {}).get("ok")]
    if not good:
        return {}
    leaf = int(np.clip(len(f) // 60, 20, 150))
    last = f.sort_values("week").groupby("district").tail(1)
    last = last[last["week"] >= now - pd.Timedelta(weeks=3)].dropna(subset=SX)
    if not len(last):
        return {}
    res = {d: {"week": w.strftime("%Y-%m-%d"), "price": round(float(p), 1), "h": {}} for d, w, p in zip(last["district"], last["week"], last["P"])}
    try:
        import shap
    except Exception:                                    # explanations are optional; forecasts still work
        shap, explain = None, False
    for h in good:
        r = f.dropna(subset=[f"t{h}"])
        ms = {q: _model(q, leaf).fit(r[SX], r[f"t{h}"]) for q in SQ}
        pr = {q: ms[q].predict(last[SX]) for q in SQ}
        contrib = None
        if explain:
            try:
                ex = shap.TreeExplainer(ms[0.5])
                sv = ex.shap_values(last[SX])
                base = float(np.ravel(ex.expected_value)[0])
                # SHAP must add up exactly to the model's own number, or it is not shown
                if np.max(np.abs(base + sv.sum(axis=1) - pr[0.5])) < 1e-6:
                    contrib = (sv, base)
            except Exception:
                contrib = None
        for i, dist in enumerate(last["district"]):
            lo, mid, hi = sorted([float(pr[0.1][i]), float(pr[0.5][i]), float(pr[0.9][i])])
            item = {"lo": round(float(np.exp(lo)), 4), "mid": round(float(np.exp(mid)), 4), "hi": round(float(np.exp(hi)), 4)}
            if contrib is not None:
                sv, base = contrib
                g = {}
                for j, x in enumerate(SX):
                    g[FACTOR[x]] = g.get(FACTOR[x], 0.0) + float(sv[i][j])
                item["base"] = round(base, 4)
                item["why"] = {k: round(v, 4) for k, v in sorted(g.items(), key=lambda kv: -abs(kv[1])) if abs(v) >= 0.002}
            res[dist]["h"][str(h)] = item
    return res


def short_doc(d, cut, now):
    f = short_frame(d)
    check = evaluate(f, cut)
    return {"check": check, "district": forecast(f, check, now)}
