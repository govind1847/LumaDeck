# LumaDeck update releases

The installed apps read https://lumadeck-remote.stunningtapir128.chatgpt.site/updates.json over HTTPS. Keep that address stable. Windows compares the three numeric version components. Android compares versionCode. Neither app runs a downloaded installer automatically.

## Publishing another coordinated release

1. Bump AssemblyVersion in desktop/PocketDeck.cs (including a final .0), versionName in packaging/android/AndroidManifest.xml and the Android integer versionCode. Keep the package ID and signing identity. Update health and npm version labels. Edit packaging/notes.json with concise plain-text release notes.
2. Build mobile with npm run build. From the project root run packaging/windows.ps1, packaging/android.ps1 and packaging/sign.ps1 using the existing local build environment. Keep .build/LumaDeck.p12 and its password private. The DPAPI password file is tied to this Windows account. Keep a separate secure backup of the signing identity and recoverable password.
3. Verify the EXE version and APK signature, version code and signer against the previous release. Smoke test both installers. Run packaging/test-updates.ps1 with Windows PowerShell, updating its sample versions when needed.
4. Sync the latest Sites checkout before staging. Run python packaging/stage.py from the project root. This stages both downloads, hashes, website and version feed together under lumadeck-site/dist. For a single-platform release preserve the unchanged platform's version, package and metadata.
5. Publish that checkout to the existing LumaDeck site. Verify the live feed and both installers after publishing. Do not advertise an update by editing the version feed alone.

## Behavior

The first release with notifications is 0.3.0. Users on 0.2 need a manual upgrade. The Android app checks on startup, resumes pending checks when active and retries a failed connection after 15 minutes while open. Windows checks on startup and while running, including the tray. Normal checks repeat every six hours. A reminder applies only to the offered release for 24 hours. Manual checks bypass it. No internet is required for local PC control.

For Windows updates quit the tray app and replace the existing executable at its usual path to preserve startup configuration. On Android install over the current APK. Uninstalling first removes app data.
