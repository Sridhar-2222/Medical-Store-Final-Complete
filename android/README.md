# Bharose Android app

A Trusted Web Activity: the Play Store app opens the live web app
(`https://sridhar-2222.github.io/Medical-Store-Final-Complete/app/`) full screen.

- Package: `in.bharose.app` (permanent once uploaded to Play).
- Built by `.github/workflows/android.yml` on every change under `android/`.
  - Always: `bharose-test-apk` (temporary test key, shows an address bar).
  - With the upload key in GitHub Secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`,
    `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`): `bharose-full-screen-apk` and `bharose-play-store-aab`.
- Full screen needs `https://sridhar-2222.github.io/.well-known/assetlinks.json`
  (repo `sridhar-2222.github.io`) to list the key's SHA-256 fingerprint.
  After the first Play upload, also add Play's app signing fingerprint there.
- The key file itself is never committed (`*.jks` is ignored).
