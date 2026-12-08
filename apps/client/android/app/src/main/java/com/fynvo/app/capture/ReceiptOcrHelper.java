package com.fynvo.app.capture;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import android.net.Uri;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.io.InputStream;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class ReceiptOcrHelper {

    public interface Callback {
        void onComplete(String normalizedText);
    }

    private static final Pattern HERO_CANDIDATE = Pattern.compile(
        "^(?:[₹?RZTFS§&£$€]|rs\\.?|inr\\.?)?\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*$",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern INLINE_CURRENCY = Pattern.compile(
        "(?:₹|rs\\.?|inr\\.?)\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)",
        Pattern.CASE_INSENSITIVE
    );

    private ReceiptOcrHelper() {}

    public static void extractReceiptText(Context ctx, Uri imageUri, Callback callback) {
        Bitmap bitmap = loadScaledBitmap(ctx, imageUri);
        if (bitmap == null) {
            callback.onComplete("");
            return;
        }

        InputImage image = InputImage.fromBitmap(bitmap, 0);
        TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
            .process(image)
            .addOnSuccessListener((visionText) -> {
                try {
                    String formatted = formatAndFixVisionText(bitmap, visionText);
                    callback.onComplete(formatted);
                } finally {
                    if (!bitmap.isRecycled()) bitmap.recycle();
                }
            })
            .addOnFailureListener((err) -> {
                if (!bitmap.isRecycled()) bitmap.recycle();
                callback.onComplete("");
            });
    }

    private static Bitmap loadScaledBitmap(Context ctx, Uri uri) {
        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            try (InputStream is = ctx.getContentResolver().openInputStream(uri)) {
                if (is == null) return null;
                BitmapFactory.decodeStream(is, null, bounds);
            }
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;

            int sample = 1;
            int maxDim = Math.max(bounds.outWidth, bounds.outHeight);
            while (maxDim / sample > 2200) {
                sample *= 2;
            }

            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = sample;
            opts.inPreferredConfig = Bitmap.Config.ARGB_8888;
            Bitmap decoded;
            try (InputStream is2 = ctx.getContentResolver().openInputStream(uri)) {
                if (is2 == null) return null;
                decoded = BitmapFactory.decodeStream(is2, null, opts);
            }
            if (decoded == null) return null;

            // Upscale narrow screenshots so the two top horizontal strokes of '₹' separate cleanly from '7'
            if (decoded.getWidth() < 960) {
                float scale = 1080f / decoded.getWidth();
                Bitmap scaled = Bitmap.createScaledBitmap(
                    decoded,
                    Math.round(decoded.getWidth() * scale),
                    Math.round(decoded.getHeight() * scale),
                    true
                );
                if (scaled != decoded) decoded.recycle();
                return scaled;
            }
            return decoded;
        } catch (Exception e) {
            return null;
        }
    }

    private static String formatAndFixVisionText(Bitmap bitmap, Text visionText) {
        if (visionText == null) return "";
        int imgH = bitmap.getHeight();
        float topCut = imgH * 0.055f;
        float bottomCut = imgH * 0.945f;

        StringBuilder body = new StringBuilder();
        Text.Line bestHeroLine = null;
        String bestHeroAmount = null;
        int bestHeroScore = -1;

        for (Text.TextBlock block : visionText.getTextBlocks()) {
            for (Text.Line line : block.getLines()) {
                String raw = line.getText() != null ? line.getText().trim() : "";
                if (raw.isEmpty()) continue;

                Rect box = line.getBoundingBox();
                if (box != null && (box.top < topCut || box.bottom > bottomCut)) {
                    continue; // Skip phone status bar (clock/battery/speed) & navigation bar
                }

                body.append(raw).append('\n');

                String candidateAmount = evaluateHeroCandidate(bitmap, line, raw);
                if (candidateAmount != null) {
                    int fontHeight = box != null ? box.height() : 20;
                    int score = fontHeight + (raw.contains("₹") ? 35 : 0);
                    if (score > bestHeroScore) {
                        bestHeroScore = score;
                        bestHeroLine = line;
                        bestHeroAmount = candidateAmount;
                    }
                }
            }
        }

        if (bestHeroLine != null && bestHeroAmount != null && !bestHeroAmount.isEmpty()) {
            return "[HERO_AMOUNT] ₹" + bestHeroAmount + "\n" + body.toString().trim();
        }
        return body.toString().trim();
    }

    private static String evaluateHeroCandidate(Bitmap bitmap, Text.Line line, String raw) {
        String lower = raw.toLowerCase(Locale.ROOT);
        if (
            lower.contains("upi id") ||
            lower.contains("transaction id") ||
            lower.contains("ref") ||
            lower.contains("+91") ||
            lower.contains("%") ||
            lower.contains("kb/s") ||
            lower.contains(":")
        ) {
            Matcher inline = INLINE_CURRENCY.matcher(raw);
            return inline.find() ? inline.group(1) : null;
        }

        String compact = raw.replaceAll("\\s+", "");
        Matcher m = HERO_CANDIDATE.matcher(compact);
        if (!m.matches()) {
            Matcher inline = INLINE_CURRENCY.matcher(raw);
            return inline.find() ? inline.group(1) : null;
        }

        String num = m.group(1);
        if (num == null) return null;

        String digitsOnly = num.replace(",", "").replaceAll("\\..*$", "");
        if (digitsOnly.length() >= 8) {
            return null; // Reject 10-digit phone numbers & 12-digit UPI ref numbers
        }
        try {
            long intVal = Long.parseLong(digitsOnly);
            if (!num.contains(".") && intVal >= 2020 && intVal <= 2035 && !raw.contains("₹")) {
                return null; // Likely year "2026"
            }
        } catch (NumberFormatException ignored) {}

        // Fix common ML Kit OCR misread where '₹' (e.g. "₹91") is read as leading '7' / '3' / '2' ("791")
        boolean hasExplicitCurrency =
            lower.contains("₹") || lower.contains("rs") || lower.contains("inr");
        if (!hasExplicitCurrency && num.length() >= 2 && (num.startsWith("7") || num.startsWith("3") || num.startsWith("2"))) {
            if (firstGlyphLooksLikeRupeeSymbol(bitmap, line, compact)) {
                return num.substring(1);
            }
        }
        return num;
    }

    /**
     * Checks pixel rows in the upper half of the first character bounding box:
     * A real digit ('7'/'3'/'2') has at most 1 full top horizontal bar in rows 0..46%,
     * whereas the Indian Rupee symbol '₹' has TWO parallel horizontal bars separated by a gap.
     */
    private static boolean firstGlyphLooksLikeRupeeSymbol(Bitmap bitmap, Text.Line line, String compactText) {
        List<Text.Element> elements = line.getElements();
        if (elements.isEmpty()) return false;

        Text.Element firstElem = elements.get(0);
        Rect box = firstElem.getBoundingBox();
        if (box == null || box.width() < 12 || box.height() < 16) return false;

        int elemLen = Math.max(1, firstElem.getText() != null ? firstElem.getText().trim().length() : compactText.length());
        int charWidth = elements.size() > 1 && elemLen == 1
            ? box.width()
            : Math.max(8, Math.round((float) box.width() / elemLen));

        int left = Math.max(0, box.left);
        int right = Math.min(bitmap.getWidth() - 1, left + Math.round(charWidth * 1.15f));
        int top = Math.max(0, box.top);
        int bottom = Math.min(bitmap.getHeight() - 1, box.bottom);
        int w = right - left;
        int h = bottom - top;
        if (w < 6 || h < 12) return false;

        // Estimate card background luminance around top/left padding
        int sampleX = Math.max(0, left - 4);
        int sampleY = Math.max(0, top - 4);
        double bgLum = luminance(bitmap.getPixel(sampleX, sampleY));

        int maxUpperRow = Math.max(4, Math.round(h * 0.48f));
        int barTransitions = 0;
        boolean inBar = false;
        int gapRows = 0;

        for (int y = 0; y < maxUpperRow; y++) {
            int fgPixels = 0;
            for (int x = 0; x < w; x++) {
                double pxLum = luminance(bitmap.getPixel(left + x, top + y));
                if (Math.abs(pxLum - bgLum) > 36.0) {
                    fgPixels++;
                }
            }
            float coverage = (float) fgPixels / w;
            if (coverage >= 0.42f) {
                if (!inBar) {
                    inBar = true;
                    barTransitions++;
                }
                gapRows = 0;
            } else if (coverage <= 0.30f && inBar) {
                gapRows++;
                if (gapRows >= 1) {
                    inBar = false;
                }
            }
        }
        return barTransitions >= 2;
    }

    private static double luminance(int pixel) {
        int r = (pixel >> 16) & 0xff;
        int g = (pixel >> 8) & 0xff;
        int b = pixel & 0xff;
        return 0.299 * r + 0.587 * g + 0.114 * b;
    }
}
