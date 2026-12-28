package rainwindow;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The widget on the home screen. The page (widget.js) supplies frames with a start time; this class draws the one that counts now.
 * Its two alarms, for the next frame and for a new forecast, never wake the phone: with the screen off there is nothing to see.
 */
public class Widget extends AppWidgetProvider {
    static final String FRAME = "io.github.svgbml.rainwindow.FRAME", REFRESH = "io.github.svgbml.rainwindow.REFRESH", TAP = "io.github.svgbml.rainwindow.TAP";
    private static final long RETRY = 30 * 60000L;

    @Override
    public void onReceive(Context c, Intent i) {
        String action = i.getAction();
        if (FRAME.equals(action)) draw(c, false);
        else if (REFRESH.equals(action) || TAP.equals(action)) {
            if (!present(c)) return;
            if (TAP.equals(action)) draw(c, true);
            Check.widget(c.getApplicationContext(), goAsync());
        } else super.onReceive(c, i);
    }
    /** Also called by Android after a restart and after an update of the app, when all alarms are gone. */
    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { restore(c); }
    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle b) { draw(c, false); }
    /** The first widget was placed: what is stored can be old. */
    @Override public void onEnabled(Context c) { store(c).edit().clear().apply(); }
    @Override public void onDisabled(Context c) { alarms(c).cancel(intent(c, FRAME)); alarms(c).cancel(intent(c, REFRESH)); store(c).edit().clear().apply(); }

    private static SharedPreferences store(Context c) { return c.getSharedPreferences("widget", Context.MODE_PRIVATE); }
    private static AppWidgetManager manager(Context c) { return AppWidgetManager.getInstance(c); } // null on devices without widgets
    private static AlarmManager alarms(Context c) { return (AlarmManager) c.getSystemService(Context.ALARM_SERVICE); }
    private static int[] ids(Context c) {
        AppWidgetManager m = manager(c);
        return m == null ? new int[0] : m.getAppWidgetIds(new ComponentName(c, Widget.class));
    }
    static boolean present(Context c) { return ids(c).length > 0; }
    static boolean canAdd(Context c) { AppWidgetManager m = manager(c); return m != null && m.isRequestPinAppWidgetSupported(); }
    /** Android asks whether the widget may be placed. */
    static void add(Context c) { if (canAdd(c)) manager(c).requestPinAppWidget(new ComponentName(c, Widget.class), null, null); }

    /** New content from the page. `when` is the time for the next forecast; 0 means there is no route yet. */
    static void show(Context c, String json, long when) {
        store(c).edit().putString("content", json).putLong("refresh", when > 0 ? when : Long.MAX_VALUE).putBoolean("failed", false).apply();
        restore(c);
    }
    /** A check brought no new content: the old frames stay, with a note. */
    static void fail(Context c) {
        store(c).edit().putBoolean("failed", true).putLong("refresh", System.currentTimeMillis() + RETRY).apply();
        restore(c);
    }
    static void restore(Context c) {
        if (!present(c)) return;
        draw(c, false);
        long when = store(c).getLong("refresh", 0);
        if (when == Long.MAX_VALUE) alarms(c).cancel(intent(c, REFRESH));
        else alarms(c).setWindow(AlarmManager.RTC, Math.max(System.currentTimeMillis() + 1000, when), 5 * 60000L, intent(c, REFRESH));
    }

    /** Index of the last frame that has started, or -1. */
    static int current(JSONArray frames, long now) {
        int found = -1;
        for (int i = 0; i < frames.length(); i++) if (frames.optJSONObject(i).optLong("from") <= now) found = i;
        return found;
    }

    static void draw(Context c, boolean busy) {
        int[] ids = ids(c);
        if (ids.length == 0) return;
        long now = System.currentTimeMillis();
        JSONObject all;
        try { all = new JSONObject(store(c).getString("content", "{}")); } catch (JSONException e) { all = new JSONObject(); }
        JSONArray frames = all.optJSONArray("frames");
        if (frames == null) frames = new JSONArray();
        int at = current(frames, now);
        JSONObject f = at < 0 ? new JSONObject() : frames.optJSONObject(at);
        String stamp = f.optString("stamp");
        if (busy) stamp = all.optString("busy");
        else if (store(c).getBoolean("failed", false)) stamp = all.optString("failed") + (stamp.isEmpty() ? "" : ", " + stamp);
        for (int id : ids) {
            // Android gives the size upright as smallest width and largest height, and sideways the other way round.
            Bundle o = manager(c).getAppWidgetOptions(id);
            int w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250), h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 110);
            int wide = Math.max(w, o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, w)), high = Math.max(h, o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, h));
            String label = all.optString("refresh");
            manager(c).updateAppWidget(id, new RemoteViews(views(c, f, stamp, label, wide, h), views(c, f, stamp, label, w, high)));
        }
        PendingIntent next = intent(c, FRAME);
        if (at + 1 >= frames.length()) { alarms(c).cancel(next); return; }
        long when = frames.optJSONObject(at + 1).optLong("from");
        if (Build.VERSION.SDK_INT >= 31 && !alarms(c).canScheduleExactAlarms()) alarms(c).setWindow(AlarmManager.RTC, when, 10 * 60000L, next);
        else alarms(c).setExact(AlarmManager.RTC, when, next);
    }

    static RemoteViews views(Context c, JSONObject f, String stamp, String refresh, int wide, int high) {
        RemoteViews v = new RemoteViews(c.getPackageName(), id(c, "layout", "widget"));
        JSONArray bars = f.optJSONArray("bars");
        boolean room = high >= 105, chart = room && bars != null && bars.length() > 0, axis = chart && high >= 135;
        // Without a chart the cloud fills the widget.
        v.setInt(id(c, "id", "widget"), "setBackgroundResource", id(c, "drawable", chart ? "widget_sky" : "widget_full"));
        v.setInt(id(c, "id", "w_cloud"), "setBackgroundResource", chart ? id(c, "drawable", "widget_cloud") : 0);
        if (f.length() > 0) {
            text(c, v, "w_route", f.optString("route"), high >= 75);
            text(c, v, "w_title", f.optString("title"), true);
            text(c, v, "w_sub", f.optString("sub"), true);
        }
        text(c, v, "w_stamp", stamp, true);
        text(c, v, "w_from", f.optString("a"), axis);
        text(c, v, "w_to", f.optString("b"), axis);
        v.setViewVisibility(id(c, "id", "w_axis"), axis ? View.VISIBLE : View.GONE);
        v.setViewVisibility(id(c, "id", "w_chart"), chart ? View.VISIBLE : View.GONE);
        if (chart) v.setImageViewBitmap(id(c, "id", "w_chart"), rain(c, bars, f.optInt("best", -1), wide - 28, Math.max(12, high - (axis ? 104 : 84))));
        v.setOnClickPendingIntent(id(c, "id", "widget"), Notices.open(c, f.optString("id")));
        v.setOnClickPendingIntent(id(c, "id", "w_refresh"), intent(c, TAP));
        if (!refresh.isEmpty()) v.setContentDescription(id(c, "id", "w_refresh"), refresh);
        return v;
    }

    /** The same rain as in the page: one bar per departure, hanging from the cloud, with yellow for the best one. Sizes in dp. */
    static Bitmap rain(Context c, JSONArray bars, int best, int wide, int high) {
        float d = Math.min(2.5f, c.getResources().getDisplayMetrics().density);
        Bitmap b = Bitmap.createBitmap(Math.max(1, Math.round(wide * d)), Math.max(1, Math.round(high * d)), Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(b);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        double top = 0.5;
        for (int i = 0; i < bars.length(); i++) top = Math.max(top, bars.optDouble(i, 0));
        float step = (float) b.getWidth() / bars.length(), gap = Math.min(step * 0.15f, 1.5f * d), round = Math.min(3 * d, step / 3);
        for (int i = 0; i < bars.length(); i++) {
            double mm = bars.optDouble(i, 0);
            float left = i * step + gap, right = (i + 1) * step - gap;
            if (i == best) { paint.setColor(c.getColor(id(c, "color", "coat"))); canvas.drawRoundRect(new RectF(left, -round, right, b.getHeight()), round, round, paint); }
            if (mm < 0.005) continue;
            paint.setColor(c.getColor(id(c, "color", "rain")));
            canvas.drawRoundRect(new RectF(left, -round, right, Math.max(2 * d, (float) (mm / top / 1.08 * b.getHeight()))), round, round, paint);
        }
        return b;
    }

    private static int id(Context c, String kind, String name) { return c.getResources().getIdentifier(name, kind, c.getPackageName()); }
    private static void text(Context c, RemoteViews v, String name, String s, boolean fits) {
        v.setTextViewText(id(c, "id", name), s);
        v.setViewVisibility(id(c, "id", name), fits && !s.isEmpty() ? View.VISIBLE : View.GONE);
    }
    private static PendingIntent intent(Context c, String action) {
        return PendingIntent.getBroadcast(c, 0, new Intent(c, Widget.class).setAction(action), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
