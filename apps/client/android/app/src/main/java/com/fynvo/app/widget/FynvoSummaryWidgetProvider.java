package com.fynvo.app.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import com.fynvo.app.MainActivity;
import com.fynvo.app.R;

public class FynvoSummaryWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int widgetId : appWidgetIds) {
            updateWidget(context, appWidgetManager, widgetId);
        }
    }

    public static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, FynvoSummaryWidgetProvider.class));
        for (int id : ids) {
            updateWidget(context, manager, id);
        }
    }

    private static void updateWidget(Context ctx, AppWidgetManager manager, int widgetId) {
        WidgetDataStore.Snapshot snap = WidgetDataStore.load(ctx);
        RemoteViews views = new RemoteViews(ctx.getPackageName(), R.layout.widget_fynvo_summary);

        views.setTextViewText(R.id.widget_month_label, snap.monthLabel);
        views.setTextViewText(R.id.widget_today_expense, snap.todayExpense);
        views.setTextViewText(R.id.widget_month_expense, snap.monthExpense);
        views.setTextViewText(R.id.widget_month_income, snap.monthIncome);

        if (snap.pendingCount > 0) {
            views.setViewVisibility(R.id.widget_pending_badge, View.VISIBLE);
            views.setTextViewText(R.id.widget_pending_badge, snap.pendingCount + " Review");
        } else {
            views.setViewVisibility(R.id.widget_pending_badge, View.GONE);
        }

        views.setOnClickPendingIntent(R.id.widget_header_row, createLaunchIntent(ctx, 200, null));
        views.setOnClickPendingIntent(R.id.widget_pending_badge, createLaunchIntent(ctx, 201, "fynvo://review-pending"));
        views.setOnClickPendingIntent(R.id.widget_btn_expense, createLaunchIntent(ctx, 202, "fynvo://quick-add?type=expense"));
        views.setOnClickPendingIntent(R.id.widget_btn_income, createLaunchIntent(ctx, 203, "fynvo://quick-add?type=income"));
        views.setOnClickPendingIntent(R.id.widget_btn_transfer, createLaunchIntent(ctx, 204, "fynvo://quick-add?type=transfer"));

        manager.updateAppWidget(widgetId, views);
    }

    static PendingIntent createLaunchIntent(Context ctx, int requestCode, String deepLink) {
        Intent intent = new Intent(ctx, MainActivity.class);
        if (deepLink != null) {
            intent.setAction(Intent.ACTION_VIEW);
            intent.setData(Uri.parse(deepLink));
        } else {
            intent.setAction(Intent.ACTION_MAIN);
            intent.addCategory(Intent.CATEGORY_LAUNCHER);
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(
            ctx,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }
}
