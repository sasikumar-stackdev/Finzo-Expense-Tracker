package com.fynvo.app.widget;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.widget.RemoteViews;
import com.fynvo.app.R;

public class FynvoQuickAddWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int widgetId : appWidgetIds) {
            updateWidget(context, appWidgetManager, widgetId);
        }
    }

    public static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, FynvoQuickAddWidgetProvider.class));
        for (int id : ids) {
            updateWidget(context, manager, id);
        }
    }

    private static void updateWidget(Context ctx, AppWidgetManager manager, int widgetId) {
        WidgetDataStore.Snapshot snap = WidgetDataStore.load(ctx);
        RemoteViews views = new RemoteViews(ctx.getPackageName(), R.layout.widget_fynvo_quick_add);

        views.setTextViewText(R.id.qa_today_amount, snap.todayExpense);
        views.setOnClickPendingIntent(R.id.qa_today_box, FynvoSummaryWidgetProvider.createLaunchIntent(ctx, 300, null));
        views.setOnClickPendingIntent(R.id.qa_btn_expense, FynvoSummaryWidgetProvider.createLaunchIntent(ctx, 301, "fynvo://quick-add?type=expense"));
        views.setOnClickPendingIntent(R.id.qa_btn_income, FynvoSummaryWidgetProvider.createLaunchIntent(ctx, 302, "fynvo://quick-add?type=income"));
        views.setOnClickPendingIntent(R.id.qa_btn_transfer, FynvoSummaryWidgetProvider.createLaunchIntent(ctx, 303, "fynvo://quick-add?type=transfer"));

        manager.updateAppWidget(widgetId, views);
    }
}
