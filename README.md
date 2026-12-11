# Yandex.Music ’95 Desktop

The Electron app uses the same player and Yandex Music service as the CLD/OS app. It opens its own window, stores the account locally and runs without a CLD/OS server.

Drag the Windows 95-style title bar to move the window, or drag an edge to resize it. The three title bar buttons minimize, maximize or restore, and close the window.

The player theme can follow the system or be set to Light or Dark in Settings.

Install Node.js 24 and Python 3.12. Install `requirements.txt` into a virtual environment, run `npm ci`, then run `npm run package`. Set `Y95_PYTHON` to that environment’s Python executable when it is outside `.venv`.

Build on each target platform. electron-builder writes the Windows NSIS installer, Linux AppImage or macOS DMG to `dist/`. GitHub Actions publishes the desktop installers and signed Android APK to the GitHub release for each new version on `main`. Pull requests produce workflow artifacts. For a desktop development launch, run `npm run prepare:desktop` followed by `npm start`.

The CLD/OS web app manifest defines the shared version. After updating it, run `node sync-version.mjs <path-to-web-app-manifest.json>` in this repository and commit the updated files. The release tag follows that version, for example `v1.0.11`.

Desktop CI installers are unsigned and the macOS packages are not notarized. The Android app uses Android System WebView for the shared player and embeds the Python backend, so it can play without a CLD/OS server. The APK supports Android 7.0 or later on arm64 and x86_64.

The Android job builds with Android SDK 35, Gradle 8.13, Java 17 and Python 3.12. To reproduce it locally, build the shared UI with `npm ci`, `npx vite build` and `node android/prepare.mjs`, then follow the Python wheel and Gradle steps in the workflow. Release signing uses the repository's `Y95_ANDROID_KEYSTORE` and `Y95_ANDROID_KEY_PASSWORD` secrets.

The optional original-versions feature uses the public [F_ckCensor catalog](https://github.com/fcensor-data/FkCensorData). Original audio is retrieved on demand.

The player originated in [CLD/OS](https://github.com/QueenDekim/CLD-OS). It takes visual inspiration from [Spotify ’95, a Swift95 example](https://github.com/DimaMishchenko/swift95/tree/main/Examples/Spotify95). The Swift95 license is included with the player.
