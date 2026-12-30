# GovCareer Native Android App (Kotlin + Jetpack Compose + Material 3)

This is the native Android Studio project for **GovCareer** (`applicationId: in.govcareer.app`). It is **not** a WebView wrapper. It shares the exact same Express backend APIs and Firebase project (`skillful-braid-cqvh5`, database `ai-studio-4a2a3f80-957a-49b4-997d-5639cdc7ff06`) as the GovCareer web application.

## Prerequisites
- Android Studio Ladybug (2024.2+) or newer
- JDK 17
- Android SDK 35

## 1. Connect Firebase (Required for Auth, Sync & FCM)
1. Open Firebase Console for project **`skillful-braid-cqvh5`**.
2. Register the Android app with package name **`in.govcareer.app`** (debug builds keep `in.govcareer.app` with no `.debug` suffix so both debug and release match your registration).
3. Add your debug and release **SHA-1** and **SHA-256** signing fingerprints in Firebase Project Settings.
4. Place the downloaded configuration file exactly at:
   `android/app/google-services.json` *(gitignored — never commit to a public repo; rename from `google-services (3).json` if needed)*.
5. `web_client_id` in `android/app/src/main/res/values/strings.xml` is already set to the existing project's Web OAuth Client ID for Google Sign-In via Credential Manager.

## 1b. Render Backend Env Vars for Live Push (FCM HTTP v1)
Set these on Render (never commit private keys or service-account JSON):
- `FIREBASE_PROJECT_ID=skillful-braid-cqvh5`
- `FIREBASE_CLIENT_EMAIL=<your-service-account-email>`
- `FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"`
- `FCM_ENABLED=true`

## 2. Configure Backend URL (Optional)
By default `API_BASE_URL` points to `https://govcareer.onrender.com/`.
To target a custom deployment (for example `https://govcarrer-1.onrender.com/`), pass a Gradle property:
```bash
./gradlew assembleRelease -PGOVCAREER_API_BASE_URL="https://govcarrer-1.onrender.com/"
```

## 3. Configure Release Signing (Never Commit Keystores)
Create `android/keystore.properties` *(gitignored)*:
```properties
storeFile=/absolute/path/to/your-release.jks
storePassword=YOUR_STORE_PASSWORD
keyAlias=YOUR_KEY_ALIAS
keyPassword=YOUR_KEY_PASSWORD
```

## 4. Build the Signed Release APK
```bash
cd android
./gradlew assembleRelease
```
The signed APK will be generated at:
`android/app/build/outputs/apk/release/app-release.apk`

## 5. Publish via GovCareer Admin Console
1. Sign in to the GovCareer website with an authorised Super Admin account.
2. Open **Admin Console → Android APK Releases**.
3. Upload the signed `.apk`, enter `versionName`, `versionCode`, `minSupportedVersionCode`, optional signing cert SHA-256, and release notes.
4. Click **Approve** → **Publish**.
5. The website `/app` download page and in-app Android update gate immediately serve the verified build with its server-computed SHA-256 checksum.
