# PocketDeck v0.2

PocketDeck connects a phone to a desktop on the same Wi-Fi. Use the Windows tab to start apps, including Windows Terminal (PowerShell fallback), Explorer, Calculator and Notepad. Chrome and VS Code appear when detected in common install locations. The coding shortcut still toggles an editor terminal.

## Windows quick start

Double-click PocketDeck.exe in the project folder. Keep it next to desktop and mobile. It uses the installed Node.js runtime and serves the built phone interface on port 3000. Close any older server first. On trusted home Wi-Fi, open the displayed address on your phone and pair. Use Show to check the code. Bookmark the page for next time. The browser saves pairing separately for each address.

Select Start when I sign in for automatic startup. Closing the window hides it. Double-click the tray icon to reopen it or choose Quit to stop the server.

## 1. Run the Desktop Server

```bash
cd desktop
npm install
npm start
```

Keep the server open. It prints a Wi-Fi IP and a one-use pairing code that changes after five minutes or successful pairing. Keep the code private. Allow TCP 3000 and mDNS (UDP 5353) on trusted private networks only.

## 2. Run the Mobile Web Preview

```bash
cd mobile
npm install
npm run dev
```

For development open http://localhost:5173 on the laptop. Use localhost as the desktop address. For a phone preview on trusted Wi-Fi use http://<laptop-IP>:5173. HTTP preview serves unsigned app code over the network. Prefer the installed APK for regular use.

1. On the phone, leave the address blank to resolve pocketdeck.local via mDNS. Use the printed IP if your network blocks multicast or multiple desktops share the name. Enter a custom port if configured.
2. Enter the latest desktop code (hyphens optional) and tap **Pair and connect**.
3. After pairing the app retries dropped connections with delays up to 30 seconds. Disconnect stops retries until you reopen the app. Forget pairing removes the local key.
4. To revoke all phones, stop the desktop process and run `npm start -- --forget-all` in desktop. Pair again with a new code.

Phone keys are saved in localStorage and desktop keys in ~/.pocketdeck/devices.json. Protect both like passwords. Paired phones have keyboard and mouse control. Clipboard history is off by default. In PowerShell set `$env:POCKETDECK_CLIPBOARD='1'` before starting to enable it for all paired phones.

Run `node --test desktop/pairing.test.js` from the project root to check the pairing flow.

## 3. Build the Standalone Android `.apk` (Capacitor)

Make sure **Android Studio** (with Android SDK & JDK 17+) is installed, then run:

```bash
cd mobile
npm install
npm run build
npx cap add android
npx cap sync
```

### Enable Local LAN WebSockets (`ws://192.168.x.x:3000`)

Android 9+ blocks plain HTTP/WS traffic by default. After running `npx cap add android`, open:

```text
mobile/android/app/src/main/AndroidManifest.xml
```

1. Ensure the internet permission is present (inside `<manifest>`):

```xml
<uses-permission android:name="android.permission.INTERNET" />
```

2. Add `android:usesCleartextTraffic="true"` to the `<application>` tag:

```xml
<application
    android:allowBackup="true"
    android:icon="@mipmap/ic_launcher"
    android:label="@string/app_name"
    android:roundIcon="@mipmap/ic_launcher_round"
    android:supportsRtl="true"
    android:theme="@style/AppTheme"
    android:usesCleartextTraffic="true">
```

*(A copy of this snippet is also included in [AndroidManifest.snippet.xml](mobile/android-config/AndroidManifest.snippet.xml).)*

Then sync and assemble the debug APK:

```bash
npx cap sync
cd android
./gradlew assembleDebug
```

On Windows PowerShell/CMD, use `.\gradlew.bat assembleDebug` instead of `./gradlew assembleDebug`.

Your installable APK will be generated at:

```text
mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

---

## 4. WebSocket Protocol Overview

The server sends a random challenge. The client replies with a device ID (or new) and fresh random value. AUTH, READY and all subsequent packets use TweetNaCl secretbox with a session key derived from both random values and the pairing code or saved device key. The following examples show decrypted payloads. WELCOME includes the allowed apps and the launch action takes a name from that list.

### Desktop → Phone
- `{ type: "WINDOWS_UPDATE", activeId, windows: [{ id, app, title }] }` — Live open desktop windows list & focused handle every 1s
- `{ type: "CONTEXT_CHANGE", app, tab }` — Active OS app context update (`tab`: `"coding" | "media" | "clipboard" | null`)
- `{ type: "TELEMETRY", cpu, ram }` — Live CPU % and RAM % every 2s
- `{ type: "CLIPBOARD_HISTORY", items }` — Up to 5 most recent copied laptop text items
- `{ type: "ACTION_ACK", action, ok, message }` — Confirmation toast after macro/window/input execution

### Phone → Desktop
- `{ type: "ACTION", payload: { action, id?, value?, text? } }`
  - Windows & Browser Tabs: `FOCUS_WINDOW` (`id`), `tab_prev`, `tab_next`, `tab_reopen`, `tab_close`
  - Coding: `format`, `terminal`, `comment`, `git_status`, `undo`, `redo`
  - Media: `media_play_pause`, `media_prev`, `media_next`, `media_mute`, `volume_set` (`value: 0–100`)
  - Clipboard/AI: `paste_item` (`text`), `ai_refactor`
- `{ type: "POINTER_MOVE", dx, dy, seq? }` — Throttled cursor delta (clamped to `[-120, 120]` px per packet with out-of-order `seq` protection)
- `{ type: "POINTER_CLICK", button }` — `"left" | "right"` mouse click
- `{ type: "POINTER_SCROLL", dx, dy }` — Throttled vertical/horizontal scroll delta (clamped to `[-480, 480]`)
- `{ type: "KEY_TEXT", text, modifiers? }` — Literal Unicode text typing (or single-key combo when Ctrl/Alt/Win is armed)
- `{ type: "KEY_PRESS", key, modifiers? }` — Special/function keys (`enter`, `backspace`, `tab`, `esc`, `f5`, `f11`, `f12`, `up`, `down`, `left`, `right`) with sticky `modifiers: { ctrl, alt, shift, meta }`

## 5. Themes
Supports **OLED Dark** (`#000000`), **Light** (`#F8FAFC`), **Midnight Blue**, and **Amber Night**, switched from the header palette icon and persisted in `localStorage`.
