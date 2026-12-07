package com.finzo.app.widget;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.widget.RemoteViews;
import com.finzo.app.R;

public class FinzoQuickAddWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int widgetId : appWidgetIds) {
            updateWidget(context, appWidgetManager, widgetId);
        }
    }

    public static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, FinzoQuickAddWidgetProvider.class));
        for (int id : ids) {
            updateWidget(context, manager, id);
        }
    }

    private static void updateWidget(Context ctx, AppWidgetManager manager, int widgetId) {
        WidgetDataStore.Snapshot snap = WidgetDataStore.load(ctx);
        RemoteViews views = new RemoteViews(ctx.getPackageName(), R.layout.widget_finzo_quick_add);

        views.setTextViewText(R.id.qa_today_amount, snap.todayExpense);
        views.setOnClickPendingIntent(R.id.qa_today_box, FinzoSummaryWidgetProvider.createLaunchIntent(ctx, 300, null));
        views.setOnClickPendingIntent(R.id.qa_btn_expense, FinzoSummaryWidgetProvider.createLaunchIntent(ctx, 301, "finzo://quick-add?type=expense"));
        views.setOnClickPendingIntent(R.id.qa_btn_income, FinzoSummaryWidgetProvider.createLaunchIntent(ctx, 302, "finzo://quick-add?type=income"));
        views.setOnClickPendingIntent(R.id.qa_btn_transfer, FinzoSummaryWidgetProvider.createLaunchIntent(ctx, 303, "finzo://quick-add?type=transfer"));

        manager.updateAppWidget(widgetId, views);
    }
}
