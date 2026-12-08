package com.fynvo.app.capture;

import android.app.ActivityOptions;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.graphics.PixelFormat;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.view.ContextThemeWrapper;
import android.view.Gravity;
import android.view.LayoutInflater;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.animation.DecelerateInterpolator;
import android.widget.ArrayAdapter;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;
import androidx.core.content.ContextCompat;
import com.fynvo.app.MainActivity;
import com.fynvo.app.R;
import com.fynvo.app.widget.WidgetDataStore;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

public class CaptureOverlayService extends Service {

    public static final String EXTRA_CAPTURE_ID = "capture_id";
    private static final long AUTO_DISMISS_MS = 25_000L;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Runnable timeoutRunnable = this::closeOverlayOnly;

    private WindowManager windowManager;
    private View overlayView;
    private String currentCaptureId;

    public static void show(Context ctx, String captureId) {
        if (captureId == null || captureId.isEmpty()) return;
        Intent intent = new Intent(ctx, CaptureOverlayService.class);
        intent.putExtra(EXTRA_CAPTURE_ID, captureId);
        ctx.startService(intent);
    }

    public static String resolveAppLabel(String packageName) {
        if (packageName == null) return "Alert";
        if (packageName.startsWith("sms:")) return "Bank SMS";
        switch (packageName) {
            case "com.google.android.apps.nbu.paisa.user":
                return "GPay";
            case "com.phonepe.app":
                return "PhonePe";
            case "net.one97.paytm":
                return "Paytm";
            case "in.org.npci.upiapp":
                return "BHIM";
            case "com.dreamplug.androidapp":
                return "CRED";
            case "in.amazon.mShop.android.shopping":
                return "Amazon Pay";
            case "com.snapwork.hdfc":
                return "HDFC Bank";
            case "com.csam.icici.bank.imobile":
                return "ICICI Bank";
            case "com.sbi.lotusintouch":
                return "SBI Bank";
            case "com.axis.mobile":
                return "Axis Bank";
            case "com.msf.kbank.mobile":
                return "Kotak Bank";
            case "com.rblbank.mobank":
                return "RBL Bank";
            case "com.google.android.apps.messaging":
            case "com.samsung.android.messaging":
            case "com.oplus.mms":
            case "com.coloros.mms":
            case "com.android.mms":
            case "com.truecaller":
                return "Bank SMS";
            default:
                return "UPI / Bank";
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String id = intent != null ? intent.getStringExtra(EXTRA_CAPTURE_ID) : null;
        if (id == null || id.isEmpty()) {
            stopSelf();
            return START_NOT_STICKY;
        }

        JSONObject item = CaptureConfigStore.findItem(this, id);
        if (item == null) {
            stopSelf();
            return START_NOT_STICKY;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
            CaptureNotificationHelper.showConfirmationNotification(this, item);
            stopSelf();
            return START_NOT_STICKY;
        }

        mainHandler.post(() -> renderOverlay(item));
        return START_NOT_STICKY;
    }

    private void renderOverlay(JSONObject item) {
        removeOverlayView();
        mainHandler.removeCallbacks(timeoutRunnable);

        if (windowManager == null) {
            windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
        }
        if (windowManager == null) {
            stopSelf();
            return;
        }

        currentCaptureId = item.optString("id");
        String packageName = item.optString("packageName", "");
        String type = item.optString("type", "expense");
        long amountMinor = item.optLong("amountMinor", 0L);
        String amountDisplay = item.optString("amountDisplay", "");
        String merchant = item.optString("merchant", "");
        String rawText = item.optString("text", "");
        String initialCategoryId = item.optString("categoryId", "");

        Context themed = new ContextThemeWrapper(this, R.style.AppTheme_NoActionBar);
        View view = LayoutInflater.from(themed).inflate(R.layout.overlay_capture_popup, null);

        View cardView = view.findViewById(R.id.popup_card);
        TextView sourceBadge = view.findViewById(R.id.popup_source_badge);
        TextView badge = view.findViewById(R.id.popup_type_badge);
        TextView amountView = view.findViewById(R.id.popup_amount);
        TextView merchantView = view.findViewById(R.id.popup_merchant);
        TextView rawSnippetView = view.findViewById(R.id.popup_raw_snippet);
        TextView closeBtn = view.findViewById(R.id.popup_close);
        TextView dismissBtn = view.findViewById(R.id.popup_btn_dismiss);
        TextView editBtn = view.findViewById(R.id.popup_btn_edit);
        TextView saveBtn = view.findViewById(R.id.popup_btn_save);
        Spinner categorySpinner = view.findViewById(R.id.popup_category_spinner);
        View categoryContainer = view.findViewById(R.id.popup_category_container);

        sourceBadge.setText(resolveAppLabel(packageName));

        boolean isIncome = "income".equals(type);
        badge.setText(isIncome ? "INCOME" : "EXPENSE");
        badge.setBackgroundResource(isIncome ? R.drawable.fynvo_pill_income : R.drawable.fynvo_pill_expense);
        badge.setTextColor(ContextCompat.getColor(themed, isIncome ? R.color.fynvo_income : R.color.fynvo_expense));

        amountView.setText(amountDisplay.isEmpty() ? rawText : amountDisplay);
        amountView.setTextColor(ContextCompat.getColor(themed, isIncome ? R.color.fynvo_income : R.color.fynvo_expense));
        merchantView.setText(!merchant.isEmpty() ? merchant : "Captured Transaction");
        if (!rawText.isEmpty() && !rawText.equals(merchant)) {
            rawSnippetView.setVisibility(View.VISIBLE);
            rawSnippetView.setText(rawText);
        } else {
            rawSnippetView.setVisibility(View.GONE);
        }

        final List<String> catIds = new ArrayList<>();
        final List<String> catNames = new ArrayList<>();
        JSONArray categories = CaptureConfigStore.getCategories(this);
        int selectedIndex = 0;

        for (int i = 0; i < categories.length(); i++) {
            JSONObject cat = categories.optJSONObject(i);
            if (cat == null) continue;
            if (!type.equals(cat.optString("type", "expense"))) continue;
            String cid = cat.optString("id", "");
            String cname = cat.optString("name", "");
            if (cid.isEmpty() || cname.isEmpty()) continue;
            if (cid.equals(initialCategoryId)) {
                selectedIndex = catIds.size();
            }
            catIds.add(cid);
            catNames.add(cname);
        }

        if (catIds.isEmpty()) {
            categoryContainer.setVisibility(View.GONE);
        } else {
            ArrayAdapter<String> adapter = new ArrayAdapter<>(themed, android.R.layout.simple_spinner_item, catNames);
            adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
            categorySpinner.setAdapter(adapter);
            categorySpinner.setSelection(selectedIndex);
        }

        closeBtn.setOnClickListener(v -> closeOverlayOnly());

        dismissBtn.setOnClickListener(v -> {
            CaptureConfigStore.updateItemResolution(this, currentCaptureId, "dismissed", null);
            WidgetDataStore.adjustPendingCount(this, -1);
            CaptureNotificationHelper.cancelNotification(this, currentCaptureId);
            closeOverlayOnly();
        });

        editBtn.setOnClickListener(v -> {
            String targetId = currentCaptureId;
            CaptureConfigStore.setPendingEditId(this, targetId);
            CaptureNotificationHelper.cancelNotification(this, targetId);
            launchMainAppForEdit(item, targetId);
        });

        saveBtn.setOnClickListener(v -> {
            String chosenCategoryId = initialCategoryId;
            if (!catIds.isEmpty()) {
                int pos = categorySpinner.getSelectedItemPosition();
                if (pos >= 0 && pos < catIds.size()) {
                    chosenCategoryId = catIds.get(pos);
                }
            }
            CaptureConfigStore.updateItemResolution(this, currentCaptureId, "approved", chosenCategoryId);
            WidgetDataStore.applyOptimisticCapture(this, type, amountMinor, -1);
            CaptureNotificationHelper.cancelNotification(this, currentCaptureId);
            String label = amountDisplay.isEmpty() ? "transaction" : amountDisplay;
            Toast.makeText(getApplicationContext(), "Saved " + label + " to Fynvo", Toast.LENGTH_SHORT).show();
            closeOverlayOnly();
        });

        view.setOnTouchListener((v, event) -> {
            if (event.getAction() == MotionEvent.ACTION_OUTSIDE) {
                closeOverlayOnly();
                return true;
            }
            return false;
        });

        int windowType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            : WindowManager.LayoutParams.TYPE_PHONE;

        WindowManager.LayoutParams params = new WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            windowType,
            WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                | WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
            PixelFormat.TRANSLUCENT
        );
        params.gravity = Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;

        try {
            windowManager.addView(view, params);
            overlayView = view;
            if (cardView != null) {
                cardView.setTranslationY(80f);
                cardView.setAlpha(0f);
                cardView.animate()
                    .translationY(0f)
                    .alpha(1f)
                    .setDuration(220L)
                    .setInterpolator(new DecelerateInterpolator())
                    .start();
            }
            mainHandler.postDelayed(timeoutRunnable, AUTO_DISMISS_MS);
        } catch (Exception e) {
            CaptureNotificationHelper.showConfirmationNotification(this, item);
            stopSelf();
        }
    }

    /**
     * Launch MainActivity BEFORE removing the overlay window so Android 14/15 Background Activity
     * Launch (BAL) grants visible-window foregrounding privilege, plus post a fallback notification
     * if OEM ROM restrictions (e.g. ColorOS Background Pop-up) prevent immediate launch.
     */
    private void launchMainAppForEdit(JSONObject item, String targetId) {
        Intent editIntent = new Intent(this, MainActivity.class);
        editIntent.setAction(Intent.ACTION_VIEW);
        editIntent.setData(Uri.parse("fynvo://capture-confirm?id=" + Uri.encode(targetId)));
        editIntent.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_CLEAR_TOP
                | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
        );

        boolean launched = false;
        try {
            int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
            PendingIntent pi = PendingIntent.getActivity(this, Math.abs(targetId.hashCode()) + 9, editIntent, piFlags);
            if (Build.VERSION.SDK_INT >= 34) {
                Bundle opts = ActivityOptions.makeBasic()
                    .setPendingIntentBackgroundActivityStartMode(
                        ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED
                    )
                    .toBundle();
                pi.send(this, 0, null, null, null, null, opts);
            } else {
                pi.send();
            }
            launched = true;
        } catch (Exception ignored) {
            try {
                startActivity(editIntent);
                launched = true;
            } catch (Exception ignored2) {}
        }

        if (!launched) {
            CaptureNotificationHelper.showConfirmationNotification(this, item);
        } else {
            // Delay overlay teardown briefly so BAL privilege stays active during transition;
            // if OEM ColorOS still blocked app foregrounding, show heads-up notification fallback.
            mainHandler.postDelayed(() -> {
                if (!AutoCapturePlugin.isAppForegrounded()) {
                    CaptureNotificationHelper.showConfirmationNotification(getApplicationContext(), item);
                }
                closeOverlayOnly();
            }, 450L);
            return;
        }

        closeOverlayOnly();
    }

    private void closeOverlayOnly() {
        mainHandler.removeCallbacks(timeoutRunnable);
        removeOverlayView();
        stopSelf();
    }

    private void removeOverlayView() {
        if (windowManager != null && overlayView != null) {
            try {
                windowManager.removeViewImmediate(overlayView);
            } catch (Exception ignored) {}
            overlayView = null;
        }
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacks(timeoutRunnable);
        removeOverlayView();
        super.onDestroy();
    }
}
