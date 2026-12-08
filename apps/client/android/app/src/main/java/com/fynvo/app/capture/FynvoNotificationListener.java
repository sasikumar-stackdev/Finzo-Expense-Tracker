package com.fynvo.app.capture;

import android.app.Notification;
import android.content.ComponentName;
import android.os.Build;
import android.os.Bundle;
import android.os.Parcelable;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

public class FynvoNotificationListener extends NotificationListenerService {

    public static final String PREFS_NAME = CaptureConfigStore.PREFS_NAME;
    public static final String KEY_ENABLED = CaptureConfigStore.KEY_ENABLED;
    public static final String KEY_QUEUE = CaptureConfigStore.KEY_QUEUE;

    private static final Set<String> IGNORED_PACKAGES = new HashSet<>(Arrays.asList(
        "com.fynvo.tracker",
        "android",
        "com.android.systemui",
        "com.android.providers.downloads",
        "com.android.providers.media",
        "com.android.vending",
        "com.android.settings",
        "com.google.android.dialer",
        "com.google.android.deskclock",
        // Chat, social, browser & media apps produce false positives ("sent 500", "paid?", price ads)
        "com.whatsapp",
        "com.whatsapp.w4b",
        "org.telegram.messenger",
        "org.thoughtcrime.securesms",
        "com.instagram.android",
        "com.facebook.orca",
        "com.facebook.katana",
        "com.snapchat.android",
        "com.twitter.android",
        "com.linkedin.android",
        "com.discord",
        "com.Slack",
        "com.microsoft.teams",
        "com.android.chrome",
        "org.mozilla.firefox",
        "com.sec.android.app.sbrowser",
        "com.opera.browser",
        "com.brave.browser",
        "com.google.android.youtube",
        "com.spotify.music",
        "com.netflix.mediaclient"
    ));

    private static final Set<String> UPI_AND_BANK_PACKAGES = new HashSet<>(Arrays.asList(
        "com.google.android.apps.nbu.paisa.user", // Google Pay (India)
        "com.phonepe.app",                       // PhonePe
        "net.one97.paytm",                       // Paytm
        "in.org.npci.upiapp",                    // BHIM
        "com.dreamplug.androidapp",              // CRED
        "in.amazon.mShop.android.shopping",      // Amazon Pay
        "com.snapwork.hdfc",                     // HDFC Bank
        "com.csam.icici.bank.imobile",           // ICICI iMobile
        "com.sbi.lotusintouch",                  // SBI YONO
        "com.axis.mobile",                       // Axis Mobile
        "com.msf.kbank.mobile",                  // Kotak
        "com.rblbank.mobank",                    // RBL MoBank
        "com.idfcfirstbank.optimus",             // IDFC First
        "com.indusind.indusmobile",              // IndusInd
        "com.federalbank.fedmobile",             // FedMobile
        "com.money2me.jupiter",                  // Jupiter
        "com.epifi.paisa",                       // Fi Money
        "indwin.c3.shareapp"                     // Slice
    ));

    private static final Set<String> SMS_APP_PACKAGES = new HashSet<>(Arrays.asList(
        "com.google.android.apps.messaging",     // Google Messages
        "com.samsung.android.messaging",         // Samsung Messages
        "com.oplus.mms",                         // OnePlus / ColorOS Messages
        "com.coloros.mms",                       // ColorOS Messages
        "com.android.mms",                       // Stock / AOSP SMS
        "com.truecaller"                         // Truecaller SMS
    ));

    private static final Set<String> IGNORED_CATEGORIES = new HashSet<>(Arrays.asList(
        Notification.CATEGORY_PROMO,
        Notification.CATEGORY_RECOMMENDATION,
        Notification.CATEGORY_SOCIAL,
        Notification.CATEGORY_PROGRESS,
        Notification.CATEGORY_CALL,
        Notification.CATEGORY_ALARM,
        Notification.CATEGORY_TRANSPORT,
        Notification.CATEGORY_STATUS,
        Notification.CATEGORY_ERROR,
        Notification.CATEGORY_SERVICE
    ));

    private static final Pattern PROMO_SENDER_PATTERN = Pattern.compile("^[A-Z]{2}-[A-Z0-9]{2,12}-P$");
    private static final Pattern SUMMARY_COUNT_PATTERN = Pattern.compile(
        "^\\d+\\s+(?:new\\s+|unread\\s+)?messages?(?:\\s+from.*)?$",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern CURRENCY_PATTERN = Pattern.compile("(?:₹|\\brs\\.?|\\binr\\b)", Pattern.CASE_INSENSITIVE);
    private static final Pattern TXN_VERB_PATTERN = Pattern.compile(
        "\\b(?:debited|credited|paid|spent|received|withdrawn|deducted|deposited|refund(?:ed)?|cashback|sent)\\b",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern FINANCIAL_CONTEXT_PATTERN = Pattern.compile(
        "\\b(?:a/c|acct|account|upi|utr|rrn|neft|imps|rtgs|vpa|debited|credited|withdrawn|payment\\s+of|spent\\s+on|balance)\\b",
        Pattern.CASE_INSENSITIVE
    );

    @Override
    public void onListenerDisconnected() {
        super.onListenerDisconnected();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            requestRebind(new ComponentName(this, FynvoNotificationListener.class));
        }
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null) return;
        if (!CaptureConfigStore.isEnabled(this)) return;

        String pkg = sbn.getPackageName();
        if (pkg == null || getPackageName().equals(pkg) || IGNORED_PACKAGES.contains(pkg)) {
            return;
        }

        Notification notification = sbn.getNotification();
        if (notification == null || notification.extras == null) {
            return;
        }
        if ((notification.flags & Notification.FLAG_ONGOING_EVENT) != 0) {
            return;
        }
        if ((notification.flags & Notification.FLAG_GROUP_SUMMARY) != 0) {
            return;
        }
        if (notification.category != null && IGNORED_CATEGORIES.contains(notification.category)) {
            return;
        }

        Bundle extras = notification.extras;
        if (extras.getInt(Notification.EXTRA_PROGRESS_MAX, 0) > 0) {
            return;
        }

        String title = readCharSequence(extras, Notification.EXTRA_TITLE);
        String bigText = readCharSequence(extras, Notification.EXTRA_BIG_TEXT);
        String bodyText = readCharSequence(extras, Notification.EXTRA_TEXT);
        String latestLineText = readLatestTextLine(extras);
        String messagingText = readLatestMessagingStyleText(extras);

        // Prefer MessagingStyle (used by Google Messages) -> BigText -> Text -> InboxStyle line
        String mainBody = !messagingText.isEmpty()
            ? messagingText
            : (!bigText.isEmpty() ? bigText : (!bodyText.isEmpty() ? bodyText : latestLineText));

        if (mainBody.isEmpty() || SUMMARY_COUNT_PATTERN.matcher(mainBody).matches()) {
            return;
        }
        if (PROMO_SENDER_PATTERN.matcher(title.trim().toUpperCase(Locale.ROOT)).matches()) {
            return;
        }

        String combined = (title + " " + mainBody).replaceAll("\\s+", " ").trim();
        if (combined.length() < 8) {
            return;
        }

        boolean hasCurrency = CURRENCY_PATTERN.matcher(combined).find();
        boolean hasTxnVerb = TXN_VERB_PATTERN.matcher(combined).find();

        if (!hasTxnVerb) {
            return;
        }

        if (UPI_AND_BANK_PACKAGES.contains(pkg)) {
            // Known UPI/banking apps: allow either explicit currency OR financial verb like "Paid 250 to Merchant"
        } else if (SMS_APP_PACKAGES.contains(pkg)) {
            // SMS notifications must contain a currency symbol/code and bank/txn verb to avoid conversational dummy numbers
            if (!hasCurrency) {
                return;
            }
        } else {
            // Other third-party apps must include currency AND explicit banking/UPI context
            if (!hasCurrency || !FINANCIAL_CONTEXT_PATTERN.matcher(combined).find()) {
                return;
            }
        }

        CapturePipeline.handleIncomingText(this, pkg, title, combined, sbn.getPostTime());
    }

    private static String readCharSequence(Bundle extras, String key) {
        CharSequence cs = extras.getCharSequence(key);
        return cs != null ? cs.toString().trim() : "";
    }

    private static String readLatestTextLine(Bundle extras) {
        CharSequence[] textLines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
        if (textLines != null && textLines.length > 0) {
            CharSequence latest = textLines[textLines.length - 1];
            if (latest != null) {
                return latest.toString().trim();
            }
        }
        return "";
    }

    @SuppressWarnings("deprecation")
    private static String readLatestMessagingStyleText(Bundle extras) {
        Parcelable[] messages = extras.getParcelableArray(Notification.EXTRA_MESSAGES);
        if (messages == null || messages.length == 0) {
            return "";
        }
        Parcelable last = messages[messages.length - 1];
        if (last instanceof Bundle) {
            Bundle msgBundle = (Bundle) last;
            CharSequence text = msgBundle.getCharSequence("text");
            if (text != null) {
                return text.toString().trim();
            }
        }
        return "";
    }
}
