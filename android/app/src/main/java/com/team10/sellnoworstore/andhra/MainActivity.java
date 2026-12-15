package com.team10.sellnoworstore.andhra;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** Opens the Andhra Pradesh "Sell Now or Store?" mandi desk full screen and keeps the farmer signed in. */
public class MainActivity extends Activity {
    private WebView web;
    private String home;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        home = getString(R.string.app_url);
        getWindow().setStatusBarColor(Color.parseColor("#1F3B2D"));
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);                       // the "stay signed in" cookie
        cookies.setAcceptThirdPartyCookies(web, true);
        web.setWebChromeClient(new WebChromeClient());
        // CSV downloads (My records, Admin) open in the phone's browser
        web.setDownloadListener((url, ua, cd, mime, len) -> openOutside(Uri.parse(url)));
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                String host = r.getUrl().getHost();
                if (host != null && (host.endsWith("streamlit.app") || host.endsWith("streamlit.io")
                        || host.endsWith("supabase.co") || host.endsWith("github.com"))) return false;
                openOutside(r.getUrl());
                return true;
            }
            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) v.loadDataWithBaseURL(null,
                    "<html><head><meta name='viewport' content='width=device-width'></head>"
                    + "<body style='font-family:sans-serif;padding:32px;color:#1F3B2D;background:#EFE2C4'>"
                    + "<h2>No internet &middot; ఇంటర్నెట్ లేదు</h2><p>The mandi desk needs the internet to get the forecast."
                    + " Connect and tap below.</p><p><a href='" + home + "'>Try again</a></p></body></html>",
                    "text/html", "utf-8", null);
            }
        });
        setContentView(web);
        if (saved != null) web.restoreState(saved); else web.loadUrl(home);
    }

    private void openOutside(Uri uri) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); } catch (ActivityNotFoundException ignored) { }
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();               // keep the login after the app is closed
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }
}
