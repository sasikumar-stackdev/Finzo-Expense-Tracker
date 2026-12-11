# Changelog

All notable features, improvements, and bug fixes for **Fynvo** (`com.fynvo.tracker`) on the `v2.0` development branch are documented in this file.

---

## [2.0.0] — Unreleased (`v2.0` branch)

### Features & Improvements
- **Merchant Auto-Learning, Clean Name Formatter & Custom Auto-Split Rules** ([entities.ts](packages/shared/src/models/entities.ts), [merchant-rules.ts](packages/shared/src/utils/merchant-rules.ts), [storage.service.ts](apps/client/src/app/core/storage.service.ts), [finance.store.ts](apps/client/src/app/core/finance.store.ts), [import.service.ts](apps/client/src/app/core/import.service.ts), [merchant-rules-modal.component.ts](apps/client/src/app/features/settings/merchant-rules-modal.component.ts), [capture-confirm-modal.component.ts](apps/client/src/app/features/capture-confirm-modal/capture-confirm-modal.component.ts), [transaction-modal.component.ts](apps/client/src/app/features/transaction-modal/transaction-modal.component.ts), [import-modal.component.ts](apps/client/src/app/features/import-modal/import-modal.component.ts), [settings.page.ts](apps/client/src/app/features/settings/settings.page.ts))
  - Added `cleanMerchantName` and `extractLearnPattern` in `@fynvo/shared` to automatically turn messy bank/UPI strings (e.g., `UPI/43412/PAYTMQR28X/RAJU TEA`, `ZOMATO MEDIA PVT LTD`) into clean names (`Raju Tea`, `Zomato`, `Uber`, `DMart`) across both Notification Capture and Excel/CSV Bank Import.
  - Added `MerchantRule` persistence (`merchant_rules` in IndexedDB `DB_VERSION = 4` and JSON backup/restore): correcting a payee name, category, or account once in **Confirm Alert**, **Edit Transaction**, or **Smart Statement Importer** automatically saves/updates a local rule for future matches.
  - Added **Payee & Auto-Split Rules** manager (`MerchantRulesModalComponent`) in **Settings** with a live formatter tester and custom `"If text contains ... -> Clean Name + Auto-Category + Auto-Account + Auto-Split 50/50 with Friend/Group"` rules.
- **Offline Splitwise-Style Bill Splitting & Group Settlements** ([entities.ts](packages/shared/src/models/entities.ts), [split.ts](packages/shared/src/utils/split.ts), [storage.service.ts](apps/client/src/app/core/storage.service.ts), [finance.store.ts](apps/client/src/app/core/finance.store.ts), [splits.page.ts](apps/client/src/app/features/splits/splits.page.ts), [split-expense-modal.component.ts](apps/client/src/app/features/splits/split-expense-modal.component.ts), [export.service.ts](apps/client/src/app/core/export.service.ts), [tabs-layout.component.ts](apps/client/src/app/features/shell/tabs-layout.component.ts), [app.routes.ts](apps/client/src/app/app.routes.ts), [record-detail-modal.component.ts](apps/client/src/app/features/records/record-detail-modal.component.ts), [transaction-modal.component.ts](apps/client/src/app/features/transaction-modal/transaction-modal.component.ts))
  - Added 100% offline shared-expense entities (`SplitMember`, `SplitGroup`, `SplitExpense`) with IndexedDB `DB_VERSION = 3` object stores (`split_members`, `split_groups`, `split_expenses`) and JSON backup/restore persistence.
  - Implemented integer minor-unit split allocators (`allocateEqualMinor`, `allocateByWeightsMinor`, `allocateItemizedMinor`) supporting **Equally**, **Exact**, **Percent (%)**, **Shares**, and **By Item** (proportional tax/discount/fee sharing) plus single & multi-payer support.
  - Added greedy minimum-transfer debt simplification (`computeSimplifiedDebts`) with a per-group **Simplify group debts** toggle, 1-on-1 pairwise balances (`computePairwiseBalancesForSelf`), **Settle Up** flow (with optional personal Account ledger entry), and native/clipboard **Share Summary** export for WhatsApp/messaging.
  - Added the `/tabs/splits` hub (`SplitsPage`), replaced `Categories` in the 5-slot mobile bottom bar with `Splits` (keeping `Categories` in the navigation drawer), and added **"Split with Friends"** entry points in both `RecordDetailModalComponent` and `TransactionModalComponent`.
- **Smart Subtract Mode for Itemized Bills** ([currency.ts](packages/shared/src/utils/currency.ts), [transaction-modal.component.ts](apps/client/src/app/features/transaction-modal/transaction-modal.component.ts), [record-detail-modal.component.ts](apps/client/src/app/features/records/record-detail-modal.component.ts), [records.page.ts](apps/client/src/app/features/records/records.page.ts))
  - Added `shouldAutoSyncLineItems(overallAmountMinor, items)` so existing, auto-captured, or pre-entered transaction totals default `Auto-sum total` to **OFF**.
  - Adding itemized entries subtracts from the existing payment total and displays the `Remaining` balance instead of overwriting the overall amount.
  - Blank `0`-amount new records continue to auto-sum items automatically.
- **1-Tap Remaining Actions & Negative Discounts / Coupons** ([currency.ts](packages/shared/src/utils/currency.ts), [item-breakdown-editor.component.ts](apps/client/src/app/shared/item-breakdown-editor.component.ts), [shared.test.ts](packages/shared/src/__tests__/shared.test.ts))
  - Updated `normalizeLineItems` and `computeLineItemsTotalMinor` to support signed (negative) discount/coupon line items while still ignoring `0` entries.
  - Added **`+ Add <amount> Tax / Fee`** when `Remaining > 0`, **`− Add <amount> Discount`** when `Over > 0`, and **`Set Total = <amount>`** quick reconciliation actions.
  - Added a **`− Discount / Coupon`** toggle chip and leading `-` input support in the itemized form, plus `Discount` badge highlighting in the item list.
- **Real `Rate × Qty` Line-Item Calculation** ([item-breakdown-editor.component.ts](apps/client/src/app/shared/item-breakdown-editor.component.ts))
  - Added a **`Rate × Qty` / `Fixed Total`** toggle (defaulting to `Rate × Qty`) with live math preview (e.g., `3 × ₹40.00 = ₹120.00`).
  - Editing existing items automatically recovers clean unit rates or switches to `Fixed Total` when a line total is not evenly divisible by `quantity`.

### Fixes
- **Over-App Confirmation Popup Reliability on Android (e.g. while WhatsApp is open)** (`9509fef` — [CaptureOverlayService.java](apps/client/android/app/src/main/java/com/fynvo/app/capture/CaptureOverlayService.java), [CapturePipeline.java](apps/client/android/app/src/main/java/com/fynvo/app/capture/CapturePipeline.java), [AutoCapturePlugin.java](apps/client/android/app/src/main/java/com/fynvo/app/capture/AutoCapturePlugin.java), [overlay_capture_popup.xml](apps/client/android/app/src/main/res/layout/overlay_capture_popup.xml), [settings.page.ts](apps/client/src/app/features/settings/settings.page.ts))
  - Removed `FLAG_WATCH_OUTSIDE_TOUCH` and `MotionEvent.ACTION_OUTSIDE` auto-close so tapping or typing in background apps no longer dismisses the popup during fade-in.
  - Moved the overlay window to `Gravity.TOP | Gravity.CENTER_HORIZONTAL` (`y = 8dp`) with a slide-down animation so soft keyboards (IME) no longer cover the popup.
  - Added `FLAG_NOT_FOCUSABLE | FLAG_NOT_TOUCH_MODAL` and replaced the focus-requiring `<Spinner>` dialog with an inline collapsible category selector inside the overlay card.
  - Updated `AutoCapturePlugin.emitLiveCapture` (plus `handleOnStop()`) to verify `activity.hasWindowFocus()` so backgrounded/split-screen states do not swallow the native popup.
  - Added direct `WindowManager` overlay rendering on `MAIN_HANDLER` and `CaptureNotificationHelper.showConfirmationNotification` fallbacks when `startService()` or `addView()` is restricted on Android 12+ / OEM ROMs.
  - Clarified the **Auto-Save high-confidence alerts** subtitle in Settings (`Saves silently with no popup (uncheck for quick popup / Pending Review)`).
- **Itemized Editor Light & Dark Mode Contrast & Layout** ([item-breakdown-editor.component.ts](apps/client/src/app/shared/item-breakdown-editor.component.ts))
  - Redesigned the reconciliation header/actions into a two-row `.reconcile-card` with explicit `appearance: none` themed button styles (`.reconcile-btn`) and dedicated Light/Dark contrast rules (`.ion-palette-dark`) for `Matched`, `Remaining`, `Over by`, `− Discount`, and `Set Total` controls.

---

## [1.0.0] — `v1.0` / `master`
- Initial Play Store release preparation and complete rebrand from **Finzo** to **Fynvo** (`com.fynvo.tracker`), target SDK 36 / min SDK 24 configuration, store graphics, and Privacy Policy (`docs/index.html`).
