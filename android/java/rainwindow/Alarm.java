package rainwindow;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Goes off when a fixed trip needs a check. Android forgets alarms after a restart, so then a check sets the right one again. */
public class Alarm extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        if (Notices.CHECK.equals(i.getAction())) Check.begin(c.getApplicationContext(), goAsync());
        else {
            if (Notices.next(c) > 0) Notices.schedule(c, System.currentTimeMillis() + 30000);
            Widget.restore(c);
        }
    }
}
