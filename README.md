# Fynvo — Cross-Platform Expense & Budget App

Offline-first personal finance & budgeting application built with **Ionic + Angular**, **Capacitor (Android & iOS)**, **Electron (Windows `.exe`)**, and an optional **Node.js + Native MongoDB OOP Sync Server**.

## Project Structure
- `packages/shared` (`@fynvo/shared`) — Shared TypeScript domain models, currency formatting (`INR ₹` default + extensible presets), calculator expression evaluator, and period date utilities.
- `apps/client` (`@fynvo/client`) — Ionic 8 + Angular 19+ standalone application with adaptive mobile bottom tabs and desktop split-pane layout, IndexedDB offline storage, Chart.js analysis, CSV/PDF export, JSON backup/restore, PIN lock, Electron wrapper, and Capacitor config.
- `apps/server` (`@fynvo/server`) — Node.js + Express + TypeScript backend using the official native `mongodb` driver with an OOP architecture (`MongoDatabase`, `BaseSyncRepository<T>`, domain repositories, `AuthService`, `SyncService`, controllers).

## Quick Commands

### 1. Build Shared Package & Run Tests
```bash
npm run build:shared
npm run test:shared
npm run test:server
```

### 2. Run Client in Browser (Dev)
```bash
npm run dev:client
```

### 3. Run / Package Windows Desktop Native `.exe` (Electron)
```bash
npm run desktop:dev
npm run desktop:exe
```
The Windows installer and portable `.exe` are generated under `apps/client/release/`.

### 4. Mobile Builds (Android APK / AAB & iOS via Capacitor)
```bash
npm run build:client
npm run mobile:sync
npm run mobile:apk            # Builds debug APK (Fynvo-debug.apk)
npm run mobile:apk:release    # Builds release APK (requires keystore signing config)
npm run mobile:aab            # Builds Play Store AAB (Fynvo-release.aab)
npm run mobile:open:android   # Opens Android Studio
```
For iOS (macOS + Xcode required): run `npm run mobile:add:ios --workspace=@fynvo/client` then `npx cap open ios` inside `apps/client/`.

### Android Studio Step-by-Step Build Guide

#### Step 1: Sync Latest Fynvo Web Assets & Icons
Whenever you change Angular/Ionic code, first run this from `d:\expense_tracker_app`:
```powershell
npm.cmd run mobile:sync
```
*(This updates `apps/client/android/app/src/main/assets/public` with your latest Fynvo build.)*

#### Step 2: Open the Project in Android Studio
Run:
```powershell
npm.cmd run mobile:open:android
```
*(Or manually open Android Studio → **File → Open…** → select `d:\expense_tracker_app\apps\client\android`.)*

#### Step 3: Verify Gradle Sync & JDK (One-Time Check)
- Wait for **Gradle sync** at the bottom status bar to finish.
- If you see a Java version error (`Unsupported class file major version 69`), point Android Studio's Gradle JDK to the compatible JDK 21 already on your machine:
  1. Go to **File → Settings → Build, Execution, Deployment → Build Tools → Gradle**.
  2. Set **Gradle JDK** to **`jbr-21`** (`C:\Users\u59231\.jdks\jbr-21.0.11`).
  3. Click **Apply → OK**, then click **File → Sync Project with Gradle Files**.

#### Step 4A: Build a Quick Debug APK (For Testing Only)
1. In the top menu bar, click **Build → Build App(s) / APK(s) → Build APK(s)**.
2. Wait for the bottom-right notification: **"APK(s) generated successfully"**.
3. Click **locate** in that popup to open:
   `d:\expense_tracker_app\apps\client\android\app\build\outputs\apk\debug\Fynvo-debug.apk`

#### Step 4B: Build a Signed Release APK (For Sharing / Direct Install) or `.aab` (For Play Store)
1. In the top menu bar, click **Build → Generate Signed App Bundle / APK…**
2. Choose:
   - **APK** (to install directly on Android phones) **or**
   - **Android App Bundle** (`.aab`, required for Google Play Store upload)  
   Click **Next**.
3. **Keystore setup:**
   - **First time:** Click **Create new…**, save your `.jks` file in a safe folder (e.g., `D:\keys\fynvo-release.jks`), set a **Key store password**, **Key alias** (`fynvo-key`), **Key password**, and fill **First and Last Name** → click **OK**.
   - **Already have a `.jks`:** Click **Choose existing…**, select your `.jks`, and enter your passwords/alias.
   - Click **Next**.
4. Under **Build Variants**, select **`release`**.
5. Click **Create** (or **Finish**).
6. When the bottom-right popup appears, click **locate**:
   - **Release APK:** `d:\expense_tracker_app\apps\client\android\app\release\Fynvo-release.apk`
   - **Play Store Bundle:** `d:\expense_tracker_app\apps\client\android\app\release\Fynvo-release.aab`

#### Step 5: Install & Test on Your Phone
- **Via USB:** Connect your phone with **USB Debugging** enabled, select your device in Android Studio's top toolbar, and press the green **Run ▶** button.
- **Via File Transfer:** Copy `Fynvo-release.apk` (or `Fynvo-debug.apk`) to your phone, tap it, allow **"Install unknown apps"** when prompted, and install **Fynvo**.

### 5. Optional Node.js + Native MongoDB Sync Server
1. Copy `apps/server/.env.example` to `apps/server/.env` and set `MONGODB_URI` and `JWT_SECRET`.
2. Start the server:
```bash
npm run dev:server
```
3. In the app's **Settings & Sync**, sign in or register to sync between your Windows `.exe`, Android, and iOS devices.
