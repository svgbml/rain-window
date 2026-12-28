package rainwindow;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** One check while the app is closed. Loads the page without a screen, so it uses the same saved trips and the same calculation. */
final class Check {
    private static final long MAX = 45000; // Android gives a receiver in the background about a minute
    private static final long RETRY = 5 * 60000L;
    private static boolean running;

    private final Context c;
    private final BroadcastReceiver.PendingResult result;
    private final Handler main = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock awake;
    private WebView web;
    private boolean ended;
    private volatile boolean shown; // the page gave the widget new content

    private Check(Context c, BroadcastReceiver.PendingResult result) { this.c = c; this.result = result; }

    /** Call on the main thread. */
    static void begin(Context c, BroadcastReceiver.PendingResult result) {
        if (running) { Notices.schedule(c, System.currentTimeMillis() + 60000); result.finish(); return; } // the widget is being refreshed
        running = true;
        Notices.schedule(c, System.currentTimeMillis() + RETRY); // in case this check gets stuck; the page sets the real time
        new Check(c, result).start();
    }

    /** The same check, started for the widget. The alarm for the fixed trips stays as it is until the page sets it. */
    static void widget(Context c, BroadcastReceiver.PendingResult result) {
        if (running) { result.finish(); return; }
        running = true;
        new Check(c, result).start();
    }

    private void start() {
        awake = ((PowerManager) c.getSystemService(Context.POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "rainwindow:check");
        awake.acquire(MAX + 5000);
        main.postDelayed(new Runnable() { @Override public void run() { end(); } }, MAX);
        try {
            web = new WebView(c);
            Page.prepare(web, new Bridge());
            web.setWebViewClient(new WebViewClient() {
                @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
                @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return Page.answer(c, r); }
                @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { end(); return true; }
            });
            web.loadUrl(Page.HOME + "?background");
        } catch (RuntimeException e) { end(); } // for example while Android updates WebView
    }

    private void end() {
        if (ended) return;
        ended = true;
        running = false;
        main.removeCallbacksAndMessages(null);
        if (web != null) web.destroy();
        if (awake.isHeld()) awake.release();
        if (!shown && Widget.present(c)) Widget.fail(c);
        result.finish();
    }

    /** What the page can ask without a screen. */
    private final class Bridge {
        @JavascriptInterface public String version() { return "0|"; }
        @JavascriptInterface public boolean canNotify() { return Notices.allowed(c); }
        @JavascriptInterface public void show(String id, String title, String text) { Notices.show(c, id, title, text); }
        @JavascriptInterface public void schedule(String when) { Notices.schedule(c, Long.parseLong(when)); }
        @JavascriptInterface public boolean hasWidget() { return Widget.present(c); }
        @JavascriptInterface public void widget(String json, String when) { shown = true; Widget.show(c, json, Long.parseLong(when)); }
        @JavascriptInterface public void done() { main.post(new Runnable() { @Override public void run() { end(); } }); }
        @JavascriptInterface public void colors(String top, String bottom, boolean dark) { /* no screen */ }
    }
}
