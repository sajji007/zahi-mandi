package pk.zahi.mandi;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;

/**
 * Zahi Mandi for Android. assets/site.txt decides what it opens:
 * empty = the test version packed inside the app (works without internet), otherwise the live site.
 */
public class Main extends Activity {
    private static final String LOCAL = "app.zahimandi.test"; // never leaves the phone: every request is answered from assets
    private static final int FILES = 1, PLACE = 2;
    private WebView web;
    private String host;
    private boolean local;
    private ValueCallback<Uri[]> picked;
    private GeolocationPermissions.Callback place;
    private String placeFor;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        String site = site();
        local = site.isEmpty();
        host = local ? LOCAL : site;
        web = new WebView(this);
        web.setBackgroundColor(0xFF0F5A32);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setGeolocationEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        s.setUserAgentString(s.getUserAgentString() + " ZahiMandiApp/1");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Chrome());
        if (!local) web.addJavascriptInterface(new Bridge(), "ZahiApp"); // only our own site is ever shown in this view
        String to = link(getIntent());
        if (!to.isEmpty()) web.loadUrl("https://" + host + "/#" + to);
        else if (saved == null || web.restoreState(saved) == null) web.loadUrl("https://" + host + (local ? "/index.html" : "/"));
    }

    /** A tapped alert opens its own screen. Anything that does not look like one of our screens is ignored. */
    private static String link(Intent i) {
        String l = i == null ? null : i.getStringExtra("link");
        return l != null && l.matches("[a-z]{1,20}(-[0-9]{1,12}){0,2}") ? l : "";
    }
    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        String to = link(i);
        if (!to.isEmpty()) web.loadUrl("https://" + host + "/#" + to);
    }
    private class Bridge {
        @JavascriptInterface public void login(final String token) {
            runOnUiThread(new Runnable() { @Override public void run() {
                Alerts.set(Main.this, host, token == null ? "" : token);
                if (token != null && !token.isEmpty() && Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED)
                    requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, 3);
            } });
        }
    }

    private String site() {
        try {
            BufferedReader r = new BufferedReader(new InputStreamReader(getAssets().open("site.txt"), "UTF-8"));
            try { String l = r.readLine(); return l == null ? "" : l.trim(); } finally { r.close(); }
        } catch (IOException e) { return ""; }
    }

    private static String type(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }

    private class Pages extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest q) {
            Uri u = q.getUrl();
            if (!local || !LOCAL.equals(u.getHost())) return null;
            String p = u.getPath();
            if (p == null || p.equals("/") || p.isEmpty()) p = "/index.html";
            try {
                InputStream in = getAssets().open("www" + p);
                String t = type(p);
                return new WebResourceResponse(t, t.startsWith("text/") ? "UTF-8" : null, in);
            } catch (IOException e) {
                WebResourceResponse none = new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
                none.setStatusCodeAndReasonPhrase(404, "Not Found");
                return none;
            }
        }
        @Override @SuppressWarnings("deprecation") public boolean shouldOverrideUrlLoading(WebView v, String url) {
            Uri u = Uri.parse(url);
            if ("https".equals(u.getScheme()) && host.equals(u.getHost())) return false;
            String k = u.getScheme() == null ? "" : u.getScheme();
            if (k.equals("https") || k.equals("tel") || k.equals("mailto")) { // WhatsApp, calls and other sites open in their own apps
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); }
                catch (ActivityNotFoundException e) { Toast.makeText(Main.this, url, Toast.LENGTH_LONG).show(); }
            }
            return true;
        }
        @Override public void onReceivedError(WebView v, WebResourceRequest q, WebResourceError e) {
            if (!local && q.isForMainFrame()) v.loadDataWithBaseURL("https://" + host + "/", "<body style='font:20px sans-serif;background:#0f5a32;color:#fff;text-align:center;padding-top:40%'><p>Internet nahi mil raha</p><p><a style='color:#f7c22b' href='https://" + host + "/'>Dobara koshish karein</a></p>", "text/html", "UTF-8", null);
        }
    }

    private class Chrome extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
            if (picked != null) picked.onReceiveValue(null);
            picked = done;
            Intent i = new Intent(Intent.ACTION_GET_CONTENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("image/*");
            i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try { startActivityForResult(i, FILES); }
            catch (ActivityNotFoundException e) { picked = null; return false; }
            return true;
        }
        @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
            if (checkSelfPermission23()) { cb.invoke(origin, true, false); return; }
            place = cb; placeFor = origin;
            requestPermissions(new String[] { Manifest.permission.ACCESS_COARSE_LOCATION }, PLACE);
        }
    }
    private boolean checkSelfPermission23() { return checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED; }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] ok) {
        if (code == PLACE && place != null) { place.invoke(placeFor, ok.length > 0 && ok[0] == PackageManager.PERMISSION_GRANTED, false); place = null; }
    }
    @Override protected void onActivityResult(int code, int result, Intent data) {
        if (code != FILES || picked == null) return;
        Uri[] out = null;
        if (result == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                out = new Uri[data.getClipData().getItemCount()];
                for (int i = 0; i < out.length; i++) out[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data.getData() != null) out = new Uri[] { data.getData() };
        }
        picked.onReceiveValue(out);
        picked = null;
    }
    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); web.saveState(b); }
    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
