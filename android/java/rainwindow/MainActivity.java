package rainwindow;

import android.Manifest;
import android.app.Activity;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.IOException;
import java.io.OutputStream;

/** The rain window as an Android app: shows the page, and offers it location, notifications and updates. */
public class MainActivity extends Activity {
    private static final String INSTALL = "io.github.svgbml.rainwindow.INSTALL";
    static final String TRIP = "trip";
    private static final int ASK_LOCATION = 1, ASK_NOTIFY = 2;

    private WebView web;
    private GeolocationPermissions.Callback location;
    private volatile boolean updating;
    private String opened = ""; // the fixed trip of the notification that was tapped

    /** Android reports here how installing an update goes. */
    private final BroadcastReceiver install = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            int state = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (state == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT);
                if (ask != null) startActivity(ask);
                return;
            }
            updating = false;
            if (state == PackageInstaller.STATUS_FAILURE_ABORTED) tell("appAborted");
            else if (state == PackageInstaller.STATUS_FAILURE_CONFLICT || state == PackageInstaller.STATUS_FAILURE_INCOMPATIBLE) tell("appConflict");
            else if (state != PackageInstaller.STATUS_SUCCESS) tell("appFail");
        }
    };

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        IntentFilter filter = new IntentFilter(INSTALL);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(install, filter, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(install, filter);
        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        setContentView(web);
        Page.prepare(web, new Bridge());
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback answer) {
                if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) { answer.invoke(origin, true, false); return; }
                location = answer;
                requestPermissions(new String[] {Manifest.permission.ACCESS_COARSE_LOCATION}, ASK_LOCATION);
            }
        });
        if (state == null) remember(getIntent());
        web.loadUrl(Page.HOME); // the page remembers the last question itself
    }

    @Override
    protected void onNewIntent(Intent i) { super.onNewIntent(i); remember(i); run("window.appOpened && appOpened()"); }
    private synchronized void remember(Intent i) { String id = i.getStringExtra(TRIP); if (id != null) opened = id; }
    private synchronized String takeOpened() { String id = opened; opened = ""; return id; }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        boolean yes = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        if (code == ASK_LOCATION && location != null) { location.invoke("https://" + Page.HOST, yes, false); location = null; }
        if (code == ASK_NOTIFY) run("window.appPermission && appPermission()");
    }

    @Override protected void onPause() { web.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() { unregisterReceiver(install); web.destroy(); super.onDestroy(); }

    /** Back first closes an open window in the page. */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.appBack ? appBack() : false", new ValueCallback<String>() {
            @Override public void onReceiveValue(String closed) { if (!"true".equals(closed)) moveTaskToBack(true); }
        });
    }

    private final class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (Page.HOST.equals(u.getHost())) return false;
            if ("https".equals(u.getScheme())) open(new Intent(Intent.ACTION_VIEW, u));
            return true;
        }
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return Page.answer(MainActivity.this, r); }
        /** Android can clear the page of an app at rest. Without this the whole app would stop. */
        @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { recreate(); return true; }
    }

    private boolean open(Intent i) {
        try { startActivity(i); return true; } catch (ActivityNotFoundException e) { return false; }
    }
    private Uri self() { return Uri.parse("package:" + getPackageName()); }
    private void run(final String js) {
        runOnUiThread(new Runnable() { @Override public void run() { if (!isDestroyed()) web.evaluateJavascript(js, null); } });
    }
    private void tell(String state) { run("window.appUpdate && appUpdate('" + state + "')"); }

    /** Offers the downloaded app to Android, which asks for permission and refuses an app with another signature. */
    private void install(byte[] apk) throws IOException {
        PackageInstaller in = getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        p.setAppPackageName(getPackageName());
        int id = in.createSession(p);
        try (PackageInstaller.Session s = in.openSession(id)) {
            try (OutputStream o = s.openWrite("rain-window", 0, apk.length)) { o.write(apk); s.fsync(o); }
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            s.commit(PendingIntent.getBroadcast(this, id, new Intent(INSTALL).setPackage(getPackageName()), flags).getIntentSender());
        }
    }

    /** What the page can ask the app. Only the page inside the app is ever loaded here. */
    private final class Bridge {
        @JavascriptInterface
        public String version() {
            try {
                PackageInfo p = getPackageManager().getPackageInfo(getPackageName(), 0);
                return p.versionCode + "|" + p.versionName;
            } catch (PackageManager.NameNotFoundException e) { return "0|"; }
        }
        @JavascriptInterface public String opened() { return takeOpened(); }
        @JavascriptInterface public boolean canNotify() { return Notices.allowed(MainActivity.this); }
        @JavascriptInterface public void schedule(String when) { Notices.schedule(MainActivity.this, Long.parseLong(when)); }
        @JavascriptInterface public boolean hasWidget() { return Widget.present(MainActivity.this); }
        @JavascriptInterface public boolean canAddWidget() { return Widget.canAdd(MainActivity.this); }
        @JavascriptInterface public void addWidget() { Widget.add(MainActivity.this); }
        @JavascriptInterface public void widget(String json, String when) { Widget.show(MainActivity.this, json, Long.parseLong(when)); }
        /** Asks Android for permission; if that was refused before, opens the settings of this app. */
        @JavascriptInterface
        public void askNotify() {
            runOnUiThread(new Runnable() { @Override public void run() {
                boolean asked = getPreferences(MODE_PRIVATE).getBoolean("asked", false);
                if (Build.VERSION.SDK_INT >= 33 && (!asked || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))) {
                    getPreferences(MODE_PRIVATE).edit().putBoolean("asked", true).apply();
                    requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, ASK_NOTIFY);
                } else open(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
            } });
        }
        @JavascriptInterface
        public void colors(final String top, final String bottom, final boolean dark) {
            runOnUiThread(new Runnable() { @Override public void run() {
                getWindow().setStatusBarColor(Color.parseColor(top));
                getWindow().setNavigationBarColor(Color.parseColor(bottom));
                getWindow().getDecorView().setBackgroundColor(Color.parseColor(bottom));
                getWindow().getDecorView().setSystemUiVisibility(dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
            } });
        }
        @JavascriptInterface
        public void update(final String version, final String sha256) {
            if (updating) return;
            if (!getPackageManager().canRequestPackageInstalls()) {
                tell(open(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, self())) ? "appAllow" : "appFail");
                return;
            }
            updating = true;
            tell("appFetch");
            new Thread(new Runnable() { @Override public void run() {
                try { install(Release.fetch(version, sha256)); tell("appConfirm"); }
                catch (IOException | RuntimeException e) { updating = false; tell("appFail"); }
            } }).start();
        }
    }
}
