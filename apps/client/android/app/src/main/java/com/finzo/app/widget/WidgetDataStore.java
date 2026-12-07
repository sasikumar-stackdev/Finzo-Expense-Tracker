package com.finzo.app.widget;

import android.content.Context;
import android.content.SharedPreferences;
import java.text.NumberFormat;
import java.util.Locale;

public final class WidgetDataStore {

    private static final String PREFS_NAME = "finzo_widget_state";
    private static final String KEY_TODAY_EXPENSE = "today_expense";
    private static final String KEY_MONTH_EXPENSE = "month_expense";
    private static final String KEY_MONTH_INCOME = "month_income";
    private static final String KEY_NET_WORTH = "net_worth";
    private static final String KEY_MONTH_LABEL = "month_label";
    private static final String KEY_PENDING_COUNT = "pending_count";
    private static final String KEY_CURRENCY_SYMBOL = "currency_symbol";
    private static final String KEY_DECIMAL_PLACES = "decimal_places";
    private static final String KEY_TODAY_EXPENSE_MINOR = "today_expense_minor";
    private static final String KEY_MONTH_EXPENSE_MINOR = "month_expense_minor";
    private static final String KEY_MONTH_INCOME_MINOR = "month_income_minor";

    private WidgetDataStore() {}

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static void saveSnapshot(
        Context ctx,
        String todayExpenseFormatted,
        String monthExpenseFormatted,
        String monthIncomeFormatted,
        String netWorthFormatted,
        String monthLabel,
        int pendingCount,
        String currencySymbol,
        int decimalPlaces,
        long todayExpenseMinor,
        long monthExpenseMinor,
        long monthIncomeMinor
    ) {
        prefs(ctx)
            .edit()
            .putString(KEY_TODAY_EXPENSE, safe(todayExpenseFormatted, "₹0"))
            .putString(KEY_MONTH_EXPENSE, safe(monthExpenseFormatted, "₹0"))
            .putString(KEY_MONTH_INCOME, safe(monthIncomeFormatted, "₹0"))
            .putString(KEY_NET_WORTH, safe(netWorthFormatted, "₹0"))
            .putString(KEY_MONTH_LABEL, safe(monthLabel, "This Month"))
            .putInt(KEY_PENDING_COUNT, Math.max(0, pendingCount))
            .putString(KEY_CURRENCY_SYMBOL, safe(currencySymbol, "₹"))
            .putInt(KEY_DECIMAL_PLACES, Math.max(0, decimalPlaces))
            .putLong(KEY_TODAY_EXPENSE_MINOR, Math.max(0L, todayExpenseMinor))
            .putLong(KEY_MONTH_EXPENSE_MINOR, Math.max(0L, monthExpenseMinor))
            .putLong(KEY_MONTH_INCOME_MINOR, Math.max(0L, monthIncomeMinor))
            .apply();

        refreshAll(ctx);
    }

    public static void adjustPendingCount(Context ctx, int delta) {
        SharedPreferences sp = prefs(ctx);
        int current = sp.getInt(KEY_PENDING_COUNT, 0);
        sp.edit().putInt(KEY_PENDING_COUNT, Math.max(0, current + delta)).apply();
        refreshAll(ctx);
    }

    public static void applyOptimisticCapture(Context ctx, String type, long amountMinor, int pendingDelta) {
        SharedPreferences sp = prefs(ctx);
        String symbol = sp.getString(KEY_CURRENCY_SYMBOL, "₹");
        int decimals = sp.getInt(KEY_DECIMAL_PLACES, 2);
        int pending = Math.max(0, sp.getInt(KEY_PENDING_COUNT, 0) + pendingDelta);

        SharedPreferences.Editor editor = sp.edit().putInt(KEY_PENDING_COUNT, pending);
        if (amountMinor > 0) {
            if ("income".equals(type)) {
                long nextIncome = sp.getLong(KEY_MONTH_INCOME_MINOR, 0L) + amountMinor;
                editor.putLong(KEY_MONTH_INCOME_MINOR, nextIncome);
                editor.putString(KEY_MONTH_INCOME, formatMinor(nextIncome, symbol, decimals));
            } else if ("expense".equals(type)) {
                long nextToday = sp.getLong(KEY_TODAY_EXPENSE_MINOR, 0L) + amountMinor;
                long nextMonth = sp.getLong(KEY_MONTH_EXPENSE_MINOR, 0L) + amountMinor;
                editor.putLong(KEY_TODAY_EXPENSE_MINOR, nextToday);
                editor.putLong(KEY_MONTH_EXPENSE_MINOR, nextMonth);
                editor.putString(KEY_TODAY_EXPENSE, formatMinor(nextToday, symbol, decimals));
                editor.putString(KEY_MONTH_EXPENSE, formatMinor(nextMonth, symbol, decimals));
            }
        }
        editor.apply();
        refreshAll(ctx);
    }

    public static Snapshot load(Context ctx) {
        SharedPreferences sp = prefs(ctx);
        return new Snapshot(
            sp.getString(KEY_TODAY_EXPENSE, "₹0"),
            sp.getString(KEY_MONTH_EXPENSE, "₹0"),
            sp.getString(KEY_MONTH_INCOME, "₹0"),
            sp.getString(KEY_NET_WORTH, "₹0"),
            sp.getString(KEY_MONTH_LABEL, "This Month"),
            sp.getInt(KEY_PENDING_COUNT, 0)
        );
    }

    public static void refreshAll(Context ctx) {
        FinzoSummaryWidgetProvider.updateAll(ctx);
        FinzoQuickAddWidgetProvider.updateAll(ctx);
    }

    private static String formatMinor(long minor, String symbol, int decimals) {
        double divisor = Math.pow(10, Math.max(0, decimals));
        double major = divisor > 0 ? minor / divisor : minor;
        NumberFormat nf = NumberFormat.getNumberInstance(Locale.getDefault());
        nf.setMinimumFractionDigits(major == Math.rint(major) ? 0 : Math.min(2, decimals));
        nf.setMaximumFractionDigits(Math.min(2, decimals));
        return symbol + nf.format(major);
    }

    private static String safe(String val, String fallback) {
        return val != null && !val.trim().isEmpty() ? val : fallback;
    }

    public static final class Snapshot {
        public final String todayExpense;
        public final String monthExpense;
        public final String monthIncome;
        public final String netWorth;
        public final String monthLabel;
        public final int pendingCount;

        public Snapshot(
            String todayExpense,
            String monthExpense,
            String monthIncome,
            String netWorth,
            String monthLabel,
            int pendingCount
        ) {
            this.todayExpense = todayExpense;
            this.monthExpense = monthExpense;
            this.monthIncome = monthIncome;
            this.netWorth = netWorth;
            this.monthLabel = monthLabel;
            this.pendingCount = pendingCount;
        }
    }
}
