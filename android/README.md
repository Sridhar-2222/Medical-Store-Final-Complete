# Bharose Android apps

Each Bharose Android app is a Trusted Web Activity: a Play Store app that opens one of
our web apps full screen. All apps share this one project, one build and one signing key.

## The list of apps: `android/apps.json`

| Field | Meaning |
|---|---|
| `flavor` | Short code name (letters only), e.g. `pharma` |
| `id` | Play Store package, e.g. `in.bharose.app`. **Permanent after the first Play upload** |
| `name` | Name under the phone icon |
| `url` | The web app it opens (ends with `/`) |
| `bar`, `background` | Top-bar and splash colours |
| `versionCode`, `versionName` | Raise `versionCode` by 1 for every Play upload |

## Add another Bharose app
1. Add an entry to `apps.json`, e.g. `{"flavor":"circle","id":"in.bharose.circle","name":"Bharose Circle","url":"https://…/circle/",…}`.
2. Icons: copy `app/src/pharma/res` to `app/src/<flavor>/res` and replace the PNGs
   (`mipmap-*/ic_launcher.png`, `drawable/splash.png`). Without them the build fails.
3. Full screen: add the new `id` to `https://<site>/.well-known/assetlinks.json`
   (repo `sridhar-2222.github.io`), with the same SHA-256 fingerprint.
   If the app lives on another website, that site needs its own `assetlinks.json`.
4. Push. GitHub builds every app.

## What GitHub builds (`.github/workflows/android.yml`)
- Always: `bharose-test-apks` (temporary test key; shows an address bar).
- With the upload key in GitHub Secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`,
  `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`): `bharose-full-screen-apks` and
  `bharose-play-store-aabs` (one file per app).
- After an app's first Play upload, add Play's app-signing SHA-256 (Play Console → App integrity)
  to `assetlinks.json` too.
- The key file is never committed (`*.jks` is ignored).
