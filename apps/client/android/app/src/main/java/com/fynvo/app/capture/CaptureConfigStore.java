package com.fynvo.app.capture;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

public final class CaptureConfigStore {

    public static final String PREFS_NAME = "fynvo_auto_capture";
    public static final String KEY_ENABLED = "enabled";
    public static final String KEY_AUTO_POST = "auto_post";
    public static final String KEY_POPUP_ENABLED = "popup_enabled";
    public static final String KEY_CURRENCY_SYMBOL = "currency_symbol";
    public static final String KEY_DECIMAL_PLACES = "decimal_places";
    public static final String KEY_CATEGORIES = "categories_json";
    public static final String KEY_ACCOUNTS = "accounts_json";
    public static final String KEY_DEFAULT_ACCOUNT_ID = "default_account_id";
    public static final String KEY_QUEUE = "queue";
    public static final String KEY_PENDING_EDIT_ID = "pending_edit_id";
    public static final String KEY_PENDING_SHARE_URL = "pending_share_url";
    private static final String KEY_RECENT_DEDUPE = "recent_dedupe_map";

    private static final int MAX_QUEUE_SIZE = 100;
    private static final long DEDUPE_WINDOW_MS = 45_000L;
    private static final Object LOCK = new Object();

    private CaptureConfigStore() {}

    public static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static boolean isEnabled(Context ctx) {
        return prefs(ctx).getBoolean(KEY_ENABLED, false);
    }

    public static void setEnabled(Context ctx, boolean enabled) {
        prefs(ctx).edit().putBoolean(KEY_ENABLED, enabled).apply();
    }

    public static boolean isAutoPost(Context ctx) {
        return prefs(ctx).getBoolean(KEY_AUTO_POST, false);
    }

    public static boolean isPopupEnabled(Context ctx) {
        return prefs(ctx).getBoolean(KEY_POPUP_ENABLED, true);
    }

    public static String getCurrencySymbol(Context ctx) {
        return prefs(ctx).getString(KEY_CURRENCY_SYMBOL, "₹");
    }

    public static int getDecimalPlaces(Context ctx) {
        return Math.max(0, prefs(ctx).getInt(KEY_DECIMAL_PLACES, 2));
    }

    public static JSONArray getCategories(Context ctx) {
        try {
            return new JSONArray(prefs(ctx).getString(KEY_CATEGORIES, "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    public static void saveConfig(
        Context ctx,
        boolean enabled,
        boolean autoPost,
        boolean popupEnabled,
        String currencySymbol,
        int decimalPlaces,
        String categoriesJson,
        String accountsJson,
        String defaultAccountId
    ) {
        prefs(ctx)
            .edit()
            .putBoolean(KEY_ENABLED, enabled)
            .putBoolean(KEY_AUTO_POST, autoPost)
            .putBoolean(KEY_POPUP_ENABLED, popupEnabled)
            .putString(KEY_CURRENCY_SYMBOL, currencySymbol != null && !currencySymbol.isEmpty() ? currencySymbol : "₹")
            .putInt(KEY_DECIMAL_PLACES, Math.max(0, decimalPlaces))
            .putString(KEY_CATEGORIES, categoriesJson != null ? categoriesJson : "[]")
            .putString(KEY_ACCOUNTS, accountsJson != null ? accountsJson : "[]")
            .putString(KEY_DEFAULT_ACCOUNT_ID, defaultAccountId != null ? defaultAccountId : "")
            .apply();
    }

    public static void setPendingEditId(Context ctx, String id) {
        prefs(ctx).edit().putString(KEY_PENDING_EDIT_ID, id != null ? id : "").apply();
    }

    public static String consumePendingEditId(Context ctx) {
        SharedPreferences sp = prefs(ctx);
        String id = sp.getString(KEY_PENDING_EDIT_ID, "");
        if (id != null && !id.isEmpty()) {
            sp.edit().remove(KEY_PENDING_EDIT_ID).apply();
            return id;
        }
        return "";
    }

    public static void setPendingShareUrl(Context ctx, String url) {
        prefs(ctx).edit().putString(KEY_PENDING_SHARE_URL, url != null ? url : "").apply();
    }

    public static String consumePendingShareUrl(Context ctx) {
        synchronized (LOCK) {
            SharedPreferences sp = prefs(ctx);
            String url = sp.getString(KEY_PENDING_SHARE_URL, "");
            if (url != null && !url.isEmpty()) {
                sp.edit().remove(KEY_PENDING_SHARE_URL).apply();
                return url;
            }
            return "";
        }
    }

    /**
     * Prevents duplicate captures when both SmsCaptureReceiver and NotificationListener
     * receive the same bank alert within 45 seconds.
     */
    public static boolean isRecentDuplicate(Context ctx, String type, long amountMinor, String rawText) {
        String digits = rawText == null ? "" : rawText.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
        if (digits.length() > 36) digits = digits.substring(0, 36);
        String key = type + "|" + amountMinor + "|" + digits.hashCode();
        long now = System.currentTimeMillis();

        synchronized (LOCK) {
            try {
                SharedPreferences sp = prefs(ctx);
                JSONObject map = new JSONObject(sp.getString(KEY_RECENT_DEDUPE, "{}"));
                long lastTs = map.optLong(key, 0L);
                if (lastTs > 0L && (now - lastTs) < DEDUPE_WINDOW_MS) {
                    return true;
                }

                // Prune expired entries
                JSONObject cleaned = new JSONObject();
                JSONArray names = map.names();
                if (names != null) {
                    for (int i = 0; i < names.length(); i++) {
                        String k = names.optString(i);
                        long ts = map.optLong(k, 0L);
                        if ((now - ts) < DEDUPE_WINDOW_MS) {
                            cleaned.put(k, ts);
                        }
                    }
                }
                cleaned.put(key, now);
                sp.edit().putString(KEY_RECENT_DEDUPE, cleaned.toString()).apply();
                return false;
            } catch (Exception ignored) {
                return false;
            }
        }
    }

    public static void enqueueItem(Context ctx, JSONObject entry) {
        synchronized (LOCK) {
            try {
                SharedPreferences sp = prefs(ctx);
                JSONArray array = new JSONArray(sp.getString(KEY_QUEUE, "[]"));
                array.put(entry);

                if (array.length() > MAX_QUEUE_SIZE) {
                    JSONArray trimmed = new JSONArray();
                    for (int i = array.length() - MAX_QUEUE_SIZE; i < array.length(); i++) {
                        trimmed.put(array.get(i));
                    }
                    array = trimmed;
                }

                sp.edit().putString(KEY_QUEUE, array.toString()).apply();
            } catch (Exception ignored) {
                // Keep service safe on corrupt queue state.
            }
        }
    }

    public static JSONObject findItem(Context ctx, String id) {
        if (id == null || id.isEmpty()) return null;
        synchronized (LOCK) {
            try {
                JSONArray array = new JSONArray(prefs(ctx).getString(KEY_QUEUE, "[]"));
                for (int i = array.length() - 1; i >= 0; i--) {
                    JSONObject obj = array.optJSONObject(i);
                    if (obj != null && id.equals(obj.optString("id"))) {
                        return obj;
                    }
                }
            } catch (Exception ignored) {}
        }
        return null;
    }

    public static JSONObject updateItemResolution(Context ctx, String id, String resolution, String categoryId) {
        if (id == null || id.isEmpty()) return null;
        synchronized (LOCK) {
            try {
                SharedPreferences sp = prefs(ctx);
                JSONArray array = new JSONArray(sp.getString(KEY_QUEUE, "[]"));
                JSONObject updated = null;
                for (int i = array.length() - 1; i >= 0; i--) {
                    JSONObject obj = array.optJSONObject(i);
                    if (obj != null && id.equals(obj.optString("id"))) {
                        obj.put("resolution", resolution);
                        if (categoryId != null && !categoryId.isEmpty()) {
                            obj.put("categoryId", categoryId);
                        }
                        array.put(i, obj);
                        updated = obj;
                        break;
                    }
                }
                sp.edit().putString(KEY_QUEUE, array.toString()).apply();
                return updated;
            } catch (Exception ignored) {
                return null;
            }
        }
    }

    public static JSONArray drainQueue(Context ctx) {
        synchronized (LOCK) {
            SharedPreferences sp = prefs(ctx);
            String raw = sp.getString(KEY_QUEUE, "[]");
            sp.edit().putString(KEY_QUEUE, "[]").apply();
            try {
                return new JSONArray(raw);
            } catch (Exception e) {
                return new JSONArray();
            }
        }
    }
}
