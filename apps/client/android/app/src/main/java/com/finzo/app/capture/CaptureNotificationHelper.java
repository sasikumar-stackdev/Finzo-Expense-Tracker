package com.finzo.app.capture;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import com.finzo.app.MainActivity;
import com.finzo.app.R;
import org.json.JSONObject;

public final class CaptureNotificationHelper {

    public static final String CHANNEL_ID = "finzo_capture_confirm";
    private static final String CHANNEL_NAME = "Captured Transactions";

    private CaptureNotificationHelper() {}

    public static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel existing = nm.getNotificationChannel(CHANNEL_ID);
            if (existing == null) {
                NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    CHANNEL_NAME,
                    NotificationManager.IMPORTANCE_HIGH
                );
                channel.setDescription("Confirmation alerts when Finzo captures a UPI or bank transaction");
                nm.createNotificationChannel(channel);
            }
        }
    }

    public static boolean hasNotificationPermission(Context ctx) {
        if (Build.VERSION.SDK_INT < 33) return true;
        return ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
            == PackageManager.PERMISSION_GRANTED;
    }

    public static void showConfirmationNotification(Context ctx, JSONObject item) {
        if (!hasNotificationPermission(ctx) || item == null) return;
        ensureChannel(ctx);

        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        String id = item.optString("id");
        String packageName = item.optString("packageName", "");
        String type = item.optString("type", "expense");
        String amountDisplay = item.optString("amountDisplay", "");
        String merchant = item.optString("merchant", "Transaction");
        String categoryName = item.optString("categoryName", "");
        String rawText = item.optString("text", "");

        String label = "income".equals(type) ? "Income" : "Expense";
        String title = "Confirm " + label + (amountDisplay.isEmpty() ? "" : ": " + amountDisplay);
        String summaryLine = merchant + (categoryName.isEmpty() ? "" : " • " + categoryName);
        String bigBody = rawText.isEmpty() || rawText.equals(merchant)
            ? summaryLine
            : summaryLine + "\n\"" + rawText + "\"";
        int notifId = Math.abs(id.hashCode());

        Intent editIntent = new Intent(ctx, MainActivity.class);
        editIntent.setAction(Intent.ACTION_VIEW);
        editIntent.setData(Uri.parse("finzo://capture-confirm?id=" + Uri.encode(id)));
        editIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);

        int immutableFlag = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent contentPi = PendingIntent.getActivity(ctx, notifId, editIntent, immutableFlag);

        Intent saveIntent = new Intent(ctx, CaptureActionReceiver.class);
        saveIntent.setAction(CaptureActionReceiver.ACTION_SAVE);
        saveIntent.putExtra(CaptureActionReceiver.EXTRA_CAPTURE_ID, id);
        PendingIntent savePi = PendingIntent.getBroadcast(ctx, notifId + 1, saveIntent, immutableFlag);

        Intent dismissIntent = new Intent(ctx, CaptureActionReceiver.class);
        dismissIntent.setAction(CaptureActionReceiver.ACTION_DISMISS);
        dismissIntent.putExtra(CaptureActionReceiver.EXTRA_CAPTURE_ID, id);
        PendingIntent dismissPi = PendingIntent.getBroadcast(ctx, notifId + 2, dismissIntent, immutableFlag);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setColor(ContextCompat.getColor(ctx, R.color.finzo_primary))
            .setSubText(CaptureOverlayService.resolveAppLabel(packageName))
            .setContentTitle(title)
            .setContentText(summaryLine)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(bigBody))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_EVENT)
            .setAutoCancel(true)
            .setContentIntent(contentPi)
            .addAction(0, "Save", savePi)
            .addAction(0, "Edit", contentPi)
            .addAction(0, "Dismiss", dismissPi);

        nm.notify(notifId, builder.build());
    }

    public static void cancelNotification(Context ctx, String id) {
        if (id == null || id.isEmpty()) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(Math.abs(id.hashCode()));
        }
    }
}
