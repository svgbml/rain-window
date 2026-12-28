package rainwindow;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

/** Shows notifications and keeps the one alarm for the next check of the fixed trips. */
final class Notices {
    static final String CHECK = "io.github.svgbml.rainwindow.CHECK";
    private static final String CHANNEL = "fixed";
    private static final long HOUR = 3600000L;

    private Notices() {}

    private static SharedPreferences store(Context c) { return c.getSharedPreferences("alarm", Context.MODE_PRIVATE); }
    private static NotificationManager manager(Context c) { return (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE); }

    static boolean allowed(Context c) {
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false;
        return manager(c).areNotificationsEnabled();
    }

    /** A new notification of the same trip replaces the previous one. */
    static void show(Context c, String id, String title, String text) {
        if (!allowed(c)) return;
        manager(c).createNotificationChannel(new NotificationChannel(CHANNEL, name(c, "channel"), NotificationManager.IMPORTANCE_HIGH));
        manager(c).notify(id, 1, new Notification.Builder(c, CHANNEL)
                .setSmallIcon(c.getResources().getIdentifier("notice", "drawable", c.getPackageName()))
                .setColor(0xFF33444F)
                .setContentTitle(title).setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setContentIntent(open(c, id))
                .setAutoCancel(true).setTimeoutAfter(6 * HOUR)
                .build());
    }
    /** A tap opens the app with this trip; an empty id only opens the app. */
    static PendingIntent open(Context c, String id) {
        Intent i = new Intent(c, MainActivity.class).setAction("trip:" + id).putExtra(MainActivity.TRIP, id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    private static String name(Context c, String key) { return c.getString(c.getResources().getIdentifier(key, "string", c.getPackageName())); }

    /** Wakes the phone at this time for a check; 0 means no more checks. There is never more than one alarm. */
    static void schedule(Context c, long when) {
        AlarmManager a = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent p = PendingIntent.getBroadcast(c, 0, new Intent(c, Alarm.class).setAction(CHECK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        store(c).edit().putLong("next", when).apply();
        if (when <= 0) { a.cancel(p); return; }
        long t = Math.max(System.currentTimeMillis() + 1000, when);
        if (Build.VERSION.SDK_INT >= 31 && !a.canScheduleExactAlarms()) a.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t, p);
        else a.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t, p);
    }
    static long next(Context c) { return store(c).getLong("next", 0); }
}
