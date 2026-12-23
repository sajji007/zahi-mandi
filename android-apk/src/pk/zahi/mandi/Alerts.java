package pk.zahi.mandi;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONArray;
import org.json.JSONObject;

/** About every 15 minutes, when there is internet, asks the site for new alerts and shows them. No Google service needed. */
public class Alerts extends JobService {
    private static final int JOB = 7;
    private static final String CHANNEL = "alerts";

    static void set(Context c, String host, String token) {
        SharedPreferences p = c.getSharedPreferences("alerts", MODE_PRIVATE);
        JobScheduler js = (JobScheduler) c.getSystemService(JOB_SCHEDULER_SERVICE);
        if (token.isEmpty()) { p.edit().clear().apply(); js.cancel(JOB); return; }
        if (token.equals(p.getString("token", ""))) return; // already running for this login
        p.edit().putString("host", host).putString("token", token).putLong("last", -1).apply();
        js.schedule(new JobInfo.Builder(JOB, new ComponentName(c, Alerts.class)).setPeriodic(15 * 60 * 1000L).setPersisted(true).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build());
    }

    @Override public boolean onStartJob(final JobParameters job) {
        new Thread(new Runnable() { @Override public void run() {
            try { look(); } catch (Exception e) { android.util.Log.w("ZahiMandi", "alerts: " + e); }
            jobFinished(job, false);
        } }).start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters job) { return false; }

    private void look() throws Exception {
        SharedPreferences p = getSharedPreferences("alerts", MODE_PRIVATE);
        String token = p.getString("token", ""), host = p.getString("host", "");
        if (token.isEmpty()) return;
        HttpURLConnection h = (HttpURLConnection) new URL("https://" + host + "/api/notes/new?after=" + p.getLong("last", -1)).openConnection();
        try {
            h.setConnectTimeout(20000);
            h.setReadTimeout(20000);
            h.setInstanceFollowRedirects(false);
            h.setRequestProperty("Authorization", "Bearer " + token);
            int code = h.getResponseCode();
            if (code == 401) { set(this, host, ""); return; } // logged out elsewhere
            if (code != 200) return;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            InputStream in = h.getInputStream();
            byte[] b = new byte[4096];
            for (int n; (n = in.read(b)) > 0 && out.size() < 100000; ) out.write(b, 0, n);
            JSONObject o = new JSONObject(out.toString("UTF-8"));
            JSONArray rows = o.getJSONArray("rows");
            for (int i = rows.length() - 1; i >= 0; i--) show(rows.getJSONObject(i));
            p.edit().putLong("last", o.getLong("last")).apply();
        } finally { h.disconnect(); }
    }

    private void show(JSONObject r) throws Exception {
        NotificationManager m = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        String link = r.optString("link", ""), text = r.getString("text");
        int id = link.isEmpty() ? r.getInt("id") : link.hashCode(); // one line per chat or listing, not a pile
        Intent open = new Intent(this, Main.class).putExtra("link", link.isEmpty() ? "notes" : link);
        PendingIntent tap = PendingIntent.getActivity(this, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder n = new Notification.Builder(this).setSmallIcon(R.drawable.notify).setColor(0xFF0F5A32).setContentTitle("Zahi Mandi").setContentText(text)
            .setStyle(new Notification.BigTextStyle().bigText(text)).setAutoCancel(true).setContentIntent(tap).setDefaults(Notification.DEFAULT_ALL).setPriority(Notification.PRIORITY_HIGH);
        if (Build.VERSION.SDK_INT >= 26) { // channels are newer than the Android library this is built with
            Class<?> k = Class.forName("android.app.NotificationChannel");
            Object ch = k.getConstructor(String.class, CharSequence.class, int.class).newInstance(CHANNEL, "Zahi Mandi", 4);
            NotificationManager.class.getMethod("createNotificationChannel", k).invoke(m, ch);
            Notification.Builder.class.getMethod("setChannelId", String.class).invoke(n, CHANNEL);
        }
        m.notify(id, n.build());
    }
}
