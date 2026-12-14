# Bharose Android framework (Capacitor)

One Android project for every Bharose app. Each app opens its own Bharose web app inside a
native shell that adds phone features the browser can't give.

## Shared native layer (all apps)
| Feature | Where |
|---|---|
| WhatsApp / Gallery → Share → Bharose (photos, PDFs) | `MainActivity` + `BharoseNativePlugin.takeShared` |
| On-device text reading, offline (Google ML Kit) | `BharoseNativePlugin.read` |
| Barcode scan (Google code scanner) | `@capacitor-mlkit/barcode-scanning` |
| Offline translation | `@capacitor-mlkit/translation` |
| Camera / gallery file picker, location | WebView + permissions in `AndroidManifest.xml` |
| Status/navigation bar spacing | `MainActivity` |

Web side: `app/native.js` exposes `BharoseNative.isApp`, `takeShared()`, `onShared()`,
`readText(blob)`, `scanBarcode()`. In a normal browser they do nothing.

## Links from WhatsApp and the chatbot (App Links)
- Each app opens links to its own web address (`url` in apps.json). Verified by
  `https://<host>/.well-known/assetlinks.json` listing the app id and the signing fingerprint.
  For GitHub Pages apps that file is in the repo `sridhar-2222.github.io`; a Lovable app needs it in
  its own `public/.well-known/`.
- App installed → the link opens inside the app at that screen. Not installed → the same link opens the web app.
- Direct screens: add `?open=` to the link — `billing`, `sales`, `purchase`, `stock`, `stockin`, `alerts`,
  `shortage`, `accounts`, `patients`, `photos`, `summary`, `circle`, `orders`. Unknown names go home.
  Example: `https://sridhar-2222.github.io/Medical-Store-Final-Complete/app/?open=billing`
- A link to another app's address is refused by this app (no wrong-app routing).
- Login is kept (the session stays in the app's storage). Phone Back: the screen's ← first, then Home,
  then the app goes to the background.
- Test builds use a temporary key, so links are only verified on signed builds.

## The list of apps: `native/apps.json`
| Field | Meaning |
|---|---|
| `flavor` | Short code name (lowercase letters), e.g. `pharma` |
| `id` | Play Store package, e.g. `in.bharose.pharma`. **Permanent after the first Play upload** |
| `name` | Name under the icon |
| `url` | Web app it opens (https, ends with `/`) |
| `icon` | 512×512 PNG used to make the launcher icons and splash |
| `bar`, `background` | Colours |
| `versionCode`, `versionName` | Raise `versionCode` by 1 for every Play upload |

## Add another Bharose app
1. Add an entry to `apps.json`.
2. Run `python3 tools/make-icons.py` (from `native/`) and commit the new `android/app/src/<flavor>/res`.
3. Push. GitHub builds every app (`.github/workflows/android.yml`).
4. Its web app should load `native.js` (copy from `app/native.js`) to use the phone features.

## Builds on GitHub
- Always: `bharose-test-apks` (temporary key).
- With the upload key in GitHub Secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`,
  `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`): `bharose-signed-apks` and `bharose-play-store-aabs`.
- The same upload key signs every app; Google Play gives each app its own final signing key.
- The key file is never committed.

## Local work
Capacitor CLI needs Node 24: `npx -p node@24 -- node node_modules/@capacitor/cli/bin/capacitor sync android`,
then `node prepare-apps.cjs`.
