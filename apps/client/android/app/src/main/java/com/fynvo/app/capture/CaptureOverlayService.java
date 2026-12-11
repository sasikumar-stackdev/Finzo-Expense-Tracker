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
import android.view.View;
import android.view.WindowManager;
import android.view.animation.DecelerateInterpolator;
import android.widget.LinearLayout;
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

    private static final Handler MAIN_HANDLER = new Handler(Looper.getMainLooper());
    private static WindowManager activeWindowManager;
    private static View activeOverlayView;
    private static String activeCaptureId;
    private static Runnable activeStopCallback;
    private static final Runnable ACTIVE_TIMEOUT_RUNNABLE = () -> closeOverlayOnly(activeStopCallback);

    public static void show(Context ctx, String captureId) {
        show(ctx, captureId, null);
    }

    public static void show(Context ctx, String captureId, JSONObject fallbackItem) {
        if (captureId == null || captureId.isEmpty()) return;
        Context appCtx = ctx.getApplicationContext();
        Intent intent = new Intent(appCtx, CaptureOverlayService.class);
        intent.putExtra(EXTRA_CAPTURE_ID, captureId);
        try {
            appCtx.startService(intent);
        } catch (Throwable backgroundRestricted) {
            JSONObject item = fallbackItem != null ? fallbackItem : CaptureConfigStore.findItem(appCtx, captureId);
            if (item != null) {
                MAIN_HANDLER.post(() -> renderOverlayOnContext(appCtx, item, null));
            }
        }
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

        MAIN_HANDLER.post(() -> renderOverlayOnContext(this, item, this::stopSelf));
        return START_NOT_STICKY;
    }

    private static void renderOverlayOnContext(Context ctx, JSONObject item, Runnable onStop) {
        Context appCtx = ctx.getApplicationContext();
        try {
            removeOverlayView();
            MAIN_HANDLER.removeCallbacks(ACTIVE_TIMEOUT_RUNNABLE);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(appCtx)) {
                CaptureNotificationHelper.showConfirmationNotification(appCtx, item);
                if (onStop != null) onStop.run();
                return;
            }

            if (activeWindowManager == null) {
                activeWindowManager = (WindowManager) appCtx.getSystemService(WINDOW_SERVICE);
            }
            if (activeWindowManager == null) {
                CaptureNotificationHelper.showConfirmationNotification(appCtx, item);
                if (onStop != null) onStop.run();
                return;
            }

            activeStopCallback = onStop;
            activeCaptureId = item.optString("id");
            String packageName = item.optString("packageName", "");
            String type = item.optString("type", "expense");
            long amountMinor = item.optLong("amountMinor", 0L);
            String amountDisplay = item.optString("amountDisplay", "");
            String merchant = item.optString("merchant", "");
            String rawText = item.optString("text", "");
            String initialCategoryId = item.optString("categoryId", "");

            Context themed = new ContextThemeWrapper(appCtx, R.style.AppTheme_NoActionBar);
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
            View categoryContainer = view.findViewById(R.id.popup_category_container);
            View categoryHeader = view.findViewById(R.id.popup_category_header);
            TextView categoryValueView = view.findViewById(R.id.popup_category_value);
            TextView categoryChevron = view.findViewById(R.id.popup_category_chevron);
            View categoryListScroll = view.findViewById(R.id.popup_category_list_scroll);
            LinearLayout categoryList = view.findViewById(R.id.popup_category_list);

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
            JSONArray categories = CaptureConfigStore.getCategories(appCtx);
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

            final String[] chosenCategoryIdHolder = new String[] {
                !catIds.isEmpty() ? catIds.get(selectedIndex) : initialCategoryId
            };

            if (catIds.isEmpty()) {
                categoryContainer.setVisibility(View.GONE);
            } else {
                categoryValueView.setText(catNames.get(selectedIndex));
                float density = themed.getResources().getDisplayMetrics().density;
                int padH = Math.round(6 * density);
                int padV = Math.round(7 * density);
                for (int i = 0; i < catIds.size(); i++) {
                    final String cid = catIds.get(i);
                    final String cname = catNames.get(i);
                    TextView row = new TextView(themed);
                    row.setText(cname);
                    row.setTextSize(13f);
                    row.setPadding(padH, padV, padH, padV);
                    row.setTextColor(ContextCompat.getColor(
                        themed,
                        cid.equals(chosenCategoryIdHolder[0]) ? R.color.fynvo_primary : R.color.fynvo_text
                    ));
                    row.setOnClickListener(v -> {
                        chosenCategoryIdHolder[0] = cid;
                        categoryValueView.setText(cname);
                        categoryListScroll.setVisibility(View.GONE);
                        categoryChevron.setText("▾");
                    });
                    categoryList.addView(row);
                }

                categoryHeader.setOnClickListener(v -> {
                    boolean expanded = categoryListScroll.getVisibility() == View.VISIBLE;
                    categoryListScroll.setVisibility(expanded ? View.GONE : View.VISIBLE);
                    categoryChevron.setText(expanded ? "▾" : "▴");
                });
            }

            closeBtn.setOnClickListener(v -> closeOverlayOnly(onStop));

            dismissBtn.setOnClickListener(v -> {
                CaptureConfigStore.updateItemResolution(appCtx, activeCaptureId, "dismissed", null);
                WidgetDataStore.adjustPendingCount(appCtx, -1);
                CaptureNotificationHelper.cancelNotification(appCtx, activeCaptureId);
                closeOverlayOnly(onStop);
            });

            editBtn.setOnClickListener(v -> {
                String targetId = activeCaptureId;
                CaptureConfigStore.setPendingEditId(appCtx, targetId);
                CaptureNotificationHelper.cancelNotification(appCtx, targetId);
                launchMainAppForEdit(appCtx, item, targetId, onStop);
            });

            saveBtn.setOnClickListener(v -> {
                CaptureConfigStore.updateItemResolution(appCtx, activeCaptureId, "approved", chosenCategoryIdHolder[0]);
                WidgetDataStore.applyOptimisticCapture(appCtx, type, amountMinor, -1);
                CaptureNotificationHelper.cancelNotification(appCtx, activeCaptureId);
                String label = amountDisplay.isEmpty() ? "transaction" : amountDisplay;
                Toast.makeText(appCtx, "Saved " + label + " to Fynvo", Toast.LENGTH_SHORT).show();
                closeOverlayOnly(onStop);
            });

            int windowType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;

            WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                windowType,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                    | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
                PixelFormat.TRANSLUCENT
            );
            params.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
            params.y = Math.round(8 * appCtx.getResources().getDisplayMetrics().density);

            activeWindowManager.addView(view, params);
            activeOverlayView = view;
            if (cardView != null) {
                cardView.setTranslationY(-80f);
                cardView.setAlpha(0f);
                cardView.animate()
                    .translationY(0f)
                    .alpha(1f)
                    .setDuration(220L)
                    .setInterpolator(new DecelerateInterpolator())
                    .start();
            }
            MAIN_HANDLER.postDelayed(ACTIVE_TIMEOUT_RUNNABLE, AUTO_DISMISS_MS);
        } catch (Throwable t) {
            CaptureNotificationHelper.showConfirmationNotification(appCtx, item);
            if (onStop != null) onStop.run();
        }
    }

    /**
     * Launch MainActivity BEFORE removing the overlay window so Android 14/15 Background Activity
     * Launch (BAL) grants visible-window foregrounding privilege, plus post a fallback notification
     * if OEM ROM restrictions (e.g. ColorOS Background Pop-up) prevent immediate launch.
     */
    private static void launchMainAppForEdit(Context appCtx, JSONObject item, String targetId, Runnable onStop) {
        Intent editIntent = new Intent(appCtx, MainActivity.class);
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
            PendingIntent pi = PendingIntent.getActivity(appCtx, Math.abs(targetId.hashCode()) + 9, editIntent, piFlags);
            if (Build.VERSION.SDK_INT >= 34) {
                Bundle opts = ActivityOptions.makeBasic()
                    .setPendingIntentBackgroundActivityStartMode(
                        ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED
                    )
                    .toBundle();
                pi.send(appCtx, 0, null, null, null, null, opts);
            } else {
                pi.send();
            }
            launched = true;
        } catch (Exception ignored) {
            try {
                appCtx.startActivity(editIntent);
                launched = true;
            } catch (Exception ignored2) {}
        }

        if (!launched) {
            CaptureNotificationHelper.showConfirmationNotification(appCtx, item);
        } else {
            // Delay overlay teardown briefly so BAL privilege stays active during transition;
            // if OEM ColorOS still blocked app foregrounding, show heads-up notification fallback.
            MAIN_HANDLER.postDelayed(() -> {
                if (!AutoCapturePlugin.isAppForegrounded()) {
                    CaptureNotificationHelper.showConfirmationNotification(appCtx, item);
                }
                closeOverlayOnly(onStop);
            }, 450L);
            return;
        }

        closeOverlayOnly(onStop);
    }

    private static void closeOverlayOnly(Runnable onStop) {
        MAIN_HANDLER.removeCallbacks(ACTIVE_TIMEOUT_RUNNABLE);
        removeOverlayView();
        activeStopCallback = null;
        if (onStop != null) onStop.run();
    }

    private static void removeOverlayView() {
        if (activeWindowManager != null && activeOverlayView != null) {
            try {
                activeWindowManager.removeViewImmediate(activeOverlayView);
            } catch (Exception ignored) {}
            activeOverlayView = null;
        }
    }

    @Override
    public void onDestroy() {
        MAIN_HANDLER.removeCallbacks(ACTIVE_TIMEOUT_RUNNABLE);
        removeOverlayView();
        activeStopCallback = null;
        super.onDestroy();
    }
}
