package rainwindow;

import android.annotation.SuppressLint;
import android.content.Context;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.HashMap;

/** The rain window itself is one page inside the app. The page gets the weather directly from the weather services. */
final class Page {
    // Reserved by Google for files inside apps: does not exist on the internet.
    static final String HOST = "appassets.androidplatform.net";
    static final String HOME = "https://" + HOST + "/";

    private Page() {}

    @SuppressLint("SetJavaScriptEnabled")
    static void prepare(WebView web, Object bridge) {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.addJavascriptInterface(bridge, "RainAndroid");
    }

    /** Answers requests for the page inside the app; null leaves a request to the network. */
    static WebResourceResponse answer(Context c, WebResourceRequest r) {
        Uri u = r.getUrl();
        if (!HOST.equals(u.getHost())) return null;
        try {
            if ("/".equals(u.getPath())) return new WebResourceResponse("text/html", "utf-8", c.getAssets().open("index.html"));
        } catch (IOException e) { /* below */ }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
    }
}
