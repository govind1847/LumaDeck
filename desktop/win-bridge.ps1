$ErrorActionPreference = 'SilentlyContinue'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Windows.Forms

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;

[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int f0(); int f1(); int f2(); int f3();
  [PreserveSig] int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
  int f5(); [PreserveSig] int GetMasterVolumeLevelScalar(out float pfLevel);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  [PreserveSig] int Activate(ref Guid id, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object interfacePointer);
}
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
  int f0();
  [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint);
}
[Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioMeterInformation {
  [PreserveSig] int GetPeakValue(out float peak);
}
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class MMDeviceEnumeratorComObject { }

[StructLayout(LayoutKind.Sequential)]
public struct POINT {
  public int X;
  public int Y;
}

[StructLayout(LayoutKind.Sequential)]
public struct INPUT {
  public uint type;
  public InputUnion U;
}

[StructLayout(LayoutKind.Explicit)]
public struct InputUnion {
  [FieldOffset(0)] public MOUSEINPUT mi;
  [FieldOffset(0)] public KEYBDINPUT ki;
}

[StructLayout(LayoutKind.Sequential)]
public struct MOUSEINPUT {
  public int dx;
  public int dy;
  public uint mouseData;
  public uint dwFlags;
  public uint time;
  public IntPtr dwExtraInfo;
}

[StructLayout(LayoutKind.Sequential)]
public struct KEYBDINPUT {
  public ushort wVk;
  public ushort wScan;
  public uint dwFlags;
  public uint time;
  public IntPtr dwExtraInfo;
}

public static class PocketDeckNative {
  const uint INPUT_KEYBOARD = 1;
  const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
  const uint KEYEVENTF_KEYUP = 0x0002;
  const uint KEYEVENTF_UNICODE = 0x0004;

  const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
  const uint MOUSEEVENTF_LEFTUP = 0x0004;
  const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
  const uint MOUSEEVENTF_RIGHTUP = 0x0010;
  const uint MOUSEEVENTF_WHEEL = 0x0800;
  const uint MOUSEEVENTF_HWHEEL = 0x1000;

  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, int dwExtraInfo);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, int dwData, int dwExtraInfo);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int nIndex);
  [DllImport("user32.dll", SetLastError = true)] public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

  delegate bool WindowCallback(IntPtr window, IntPtr data);
  [DllImport("user32.dll")] static extern bool EnumWindows(WindowCallback callback, IntPtr data);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr window, uint command);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr window, int index);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder text, int size);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr window, int attr, out int value, int size);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint message, IntPtr w, IntPtr l);

  public class WindowInfo {
    public string id, app, title;
    public uint processId;
    public bool folder;
  }

  public static WindowInfo[] Windows() {
    var items = new System.Collections.Generic.List<WindowInfo>();
    EnumWindows(delegate(IntPtr h, IntPtr data) {
      // Skip owned dialogs, tool windows and windows on other desktops.
      int cloaked;
      if (!IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero ||
          (GetWindowLong(h, -20) & 0x80) != 0 ||
          (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0)) return true;
      var title = new StringBuilder(1024);
      if (GetWindowText(h, title, title.Capacity) == 0) return true;
      var cls = new StringBuilder(256);
      GetClassName(h, cls, cls.Capacity);
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      try {
        using (var process = System.Diagnostics.Process.GetProcessById((int)pid)) {
          string app = process.ProcessName;
          bool folder = app.Equals("explorer", StringComparison.OrdinalIgnoreCase);
          if (folder && cls.ToString() != "CabinetWClass") return true;
          items.Add(new WindowInfo { id=h.ToInt64().ToString(), processId=pid,
            app=app, title=title.ToString(), folder=folder });
        }
      } catch (ArgumentException) { /* Window disappeared during enumeration. */ }
        catch (InvalidOperationException) {}
        catch (System.ComponentModel.Win32Exception) {}
      return true;
    }, IntPtr.Zero);
    return items.ToArray();
  }

  public static bool RequestClose(long handle, uint expectedPid) {
    var h = new IntPtr(handle);
    uint pid;
    return expectedPid != 0 && GetWindowThreadProcessId(h, out pid) != 0 &&
      pid == expectedPid && IsWindowVisible(h) &&
      PostMessage(h, 0x0010, IntPtr.Zero, IntPtr.Zero); // WM_CLOSE, never terminate the process
  }

  public static bool FocusWindow(long handle) {
    IntPtr hWnd = new IntPtr(handle);
    if (hWnd == IntPtr.Zero) return false;
    if (IsIconic(hWnd)) {
      ShowWindowAsync(hWnd, 9); // SW_RESTORE
    }
    IntPtr fg = GetForegroundWindow();
    uint dummy;
    uint fgThread = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out dummy) : 0;
    uint curThread = GetCurrentThreadId();
    uint targetThread = GetWindowThreadProcessId(hWnd, out dummy);

    bool attachedFg = false;
    bool attachedTarget = false;
    try {
      if (fgThread != 0 && fgThread != curThread) {
        attachedFg = AttachThreadInput(curThread, fgThread, true);
      }
      if (targetThread != 0 && targetThread != curThread) {
        attachedTarget = AttachThreadInput(curThread, targetThread, true);
      }
      BringWindowToTop(hWnd);
      bool ok = SetForegroundWindow(hWnd);
      if (!ok) {
        // Fallback: brief Alt pulse releases foreground lock on modern Windows
        keybd_event(0x12, 0, 0, 0);
        keybd_event(0x12, 0, KEYEVENTF_KEYUP, 0);
        ok = SetForegroundWindow(hWnd);
      }
      return ok;
    } finally {
      if (attachedTarget) AttachThreadInput(curThread, targetThread, false);
      if (attachedFg) AttachThreadInput(curThread, fgThread, false);
    }
  }

  public static void TapVirtualKey(byte vk) {
    keybd_event(vk, 0, 0, 0);
    System.Threading.Thread.Sleep(25);
    keybd_event(vk, 0, KEYEVENTF_KEYUP, 0);
  }

  public static void KeyCombo(byte[] modifiers, byte keyVk, bool extended) {
    foreach (byte mod in modifiers) {
      keybd_event(mod, 0, 0, 0);
    }
    uint downFlags = extended ? KEYEVENTF_EXTENDEDKEY : 0;
    uint upFlags = downFlags | KEYEVENTF_KEYUP;
    keybd_event(keyVk, 0, downFlags, 0);
    System.Threading.Thread.Sleep(18);
    keybd_event(keyVk, 0, upFlags, 0);
    for (int i = modifiers.Length - 1; i >= 0; i--) {
      keybd_event(modifiers[i], 0, KEYEVENTF_KEYUP, 0);
    }
  }

  public static void TypeUnicodeText(string text) {
    if (string.IsNullOrEmpty(text)) return;
    int size = Marshal.SizeOf(typeof(INPUT));
    var inputs = new System.Collections.Generic.List<INPUT>(text.Length * 2);

    foreach (char ch in text) {
      if (ch == '\r') continue;
      if (ch == '\n') {
        INPUT enterDown = new INPUT { type = INPUT_KEYBOARD };
        enterDown.U.ki = new KEYBDINPUT { wVk = 0x0D, wScan = 0, dwFlags = 0 };
        INPUT enterUp = new INPUT { type = INPUT_KEYBOARD };
        enterUp.U.ki = new KEYBDINPUT { wVk = 0x0D, wScan = 0, dwFlags = KEYEVENTF_KEYUP };
        inputs.Add(enterDown);
        inputs.Add(enterUp);
        continue;
      }
      if (ch == '\t') {
        INPUT tabDown = new INPUT { type = INPUT_KEYBOARD };
        tabDown.U.ki = new KEYBDINPUT { wVk = 0x09, wScan = 0, dwFlags = 0 };
        INPUT tabUp = new INPUT { type = INPUT_KEYBOARD };
        tabUp.U.ki = new KEYBDINPUT { wVk = 0x09, wScan = 0, dwFlags = KEYEVENTF_KEYUP };
        inputs.Add(tabDown);
        inputs.Add(tabUp);
        continue;
      }
      INPUT down = new INPUT { type = INPUT_KEYBOARD };
      down.U.ki = new KEYBDINPUT { wVk = 0, wScan = ch, dwFlags = KEYEVENTF_UNICODE };
      INPUT up = new INPUT { type = INPUT_KEYBOARD };
      up.U.ki = new KEYBDINPUT { wVk = 0, wScan = ch, dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP };
      inputs.Add(down);
      inputs.Add(up);
    }

    if (inputs.Count > 0) {
      INPUT[] arr = inputs.ToArray();
      SendInput((uint)arr.Length, arr, size);
    }
  }

  public static void MoveCursorBy(int dx, int dy) {
    POINT pt;
    if (!GetCursorPos(out pt)) return;
    int minX = GetSystemMetrics(76); // SM_XVIRTUALSCREEN
    int minY = GetSystemMetrics(77); // SM_YVIRTUALSCREEN
    int width = GetSystemMetrics(78); // SM_CXVIRTUALSCREEN
    int height = GetSystemMetrics(79); // SM_CYVIRTUALSCREEN
    int maxX = minX + width - 1;
    int maxY = minY + height - 1;
    int nextX = Math.Max(minX, Math.Min(maxX, pt.X + dx));
    int nextY = Math.Max(minY, Math.Min(maxY, pt.Y + dy));
    SetCursorPos(nextX, nextY);
  }

  public static void ClickMouse(string button) {
    if (button == "right") {
      mouse_event(MOUSEEVENTF_RIGHTDOWN, 0, 0, 0, 0);
      System.Threading.Thread.Sleep(15);
      mouse_event(MOUSEEVENTF_RIGHTUP, 0, 0, 0, 0);
    } else {
      mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, 0);
      System.Threading.Thread.Sleep(15);
      mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, 0);
    }
  }

  public static void ScrollMouse(int dx, int dy) {
    if (dy != 0) {
      mouse_event(MOUSEEVENTF_WHEEL, 0, 0, dy, 0);
    }
    if (dx != 0) {
      mouse_event(MOUSEEVENTF_HWHEEL, 0, 0, dx, 0);
    }
  }

  private static object GetAudioEndpoint(Type type) {
    var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
    IMMDevice dev;
    Marshal.ThrowExceptionForHR(enumerator.GetDefaultAudioEndpoint(0, 1, out dev));
    Guid iid = type.GUID;
    object epvObj;
    Marshal.ThrowExceptionForHR(dev.Activate(ref iid, 23, IntPtr.Zero, out epvObj));
    return epvObj;
  }

  private static IAudioEndpointVolume GetAudioEndpoint() {
    return (IAudioEndpointVolume)GetAudioEndpoint(typeof(IAudioEndpointVolume));
  }

  static IAudioMeterInformation meter;
  static DateTime refresh;
  public static float Peak() {
    if (meter == null || DateTime.UtcNow >= refresh) {
      meter = (IAudioMeterInformation)GetAudioEndpoint(typeof(IAudioMeterInformation));
      refresh = DateTime.UtcNow.AddSeconds(5);
    }
    float peak;
    Marshal.ThrowExceptionForHR(meter.GetPeakValue(out peak));
    return peak;
  }

  public static float GetVolume() {
    float vol;
    Marshal.ThrowExceptionForHR(GetAudioEndpoint().GetMasterVolumeLevelScalar(out vol));
    return vol;
  }

  public static void SetVolume(float level) {
    float clamped = level < 0f ? 0f : (level > 1f ? 1f : level);
    Guid ctx = Guid.Empty;
    Marshal.ThrowExceptionForHR(GetAudioEndpoint().SetMasterVolumeLevelScalar(clamped, ref ctx));
  }
}
"@ -ErrorAction SilentlyContinue

function Decode-B64([string]$b64) {
  if ([string]::IsNullOrEmpty($b64)) { return '' }
  return [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($b64))
}

function Encode-B64([string]$text) {
  if ($null -eq $text) { $text = '' }
  return [System.Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($text))
}

function Read-MediaSession {
  $ErrorActionPreference = 'Stop'
  if (!$script:mediaManager) {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $type = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
    $script:asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
      $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and
      $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    } | Select-Object -First 1
    $request = $script:asTask.MakeGenericMethod($type).Invoke($null, @($type::RequestAsync()))
    if (!$request.Wait(400)) { throw 'Media session unavailable' }
    $script:mediaManager = $request.Result
  }
  $session = $script:mediaManager.GetCurrentSession()
  if (!$session) { return '{}' }
  $status = $session.GetPlaybackInfo().PlaybackStatus.ToString()
  $propType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties,Windows.Media.Control,ContentType=WindowsRuntime]
  $task = $script:asTask.MakeGenericMethod($propType).Invoke($null, @($session.TryGetMediaPropertiesAsync()))
  if (!$task.Wait(150)) { throw 'Media metadata timed out' }
  return (@{title=$task.Result.Title; artist=$task.Result.Artist; playing=($status -eq 'Playing')} | ConvertTo-Json -Compress)
}

[Console]::Out.WriteLine('READY')
[Console]::Out.Flush()

while ($null -ne ($line = [Console]::In.ReadLine())) {
  if ([string]::IsNullOrWhiteSpace($line)) { continue }
  $parts = $line.Split('|', 3)
  if ($parts.Length -lt 2) { continue }
  $id = $parts[0]
  $cmd = $parts[1]
  $arg = if ($parts.Length -ge 3) { Decode-B64 $parts[2] } else { '' }

  try {
    $result = ''
    switch ($cmd) {
      'ACTIVE_APP' {
        $hwnd = [PocketDeckNative]::GetForegroundWindow()
        if ($hwnd -ne [IntPtr]::Zero) {
          [uint32]$wpid = 0
          [void][PocketDeckNative]::GetWindowThreadProcessId($hwnd, [ref]$wpid)
          $proc = Get-Process -Id $wpid -ErrorAction SilentlyContinue
          $sb = New-Object System.Text.StringBuilder 256
          [void][PocketDeckNative]::GetWindowText($hwnd, $sb, 256)
          $name = if ($proc) { $proc.ProcessName } else { '' }
          $title = $sb.ToString()
          $result = if ($name) { $name } else { $title }
        }
      }
      'LIST_WINDOWS' {
        $fg = [PocketDeckNative]::GetForegroundWindow()
        $activeId = [string]$fg.ToInt64()
        $items = @(
          [PocketDeckNative]::Windows() |
            Sort-Object @{ Expression = { $_.id -eq $activeId }; Descending = $true }, app, title
        )
        $payload = [PSCustomObject]@{
          activeId = $activeId
          windows = $items
        }
        $result = $payload | ConvertTo-Json -Compress -Depth 3
      }
      'CLOSE_WINDOW' {
        $handleText, $processText = $arg.Split(':')
        $ok = [PocketDeckNative]::RequestClose([long]$handleText, [uint32]$processText)
        $result = if ($ok) { 'OK' } else { 'FAIL' }
      }
      'FOCUS_WINDOW' {
        $hwndNum = [long]::Parse($arg, [System.Globalization.CultureInfo]::InvariantCulture)
        $ok = [PocketDeckNative]::FocusWindow($hwndNum)
        $result = if ($ok) { 'OK' } else { 'FAIL' }
      }
      'GET_CLIP' {
        $raw = Get-Clipboard -Raw -ErrorAction SilentlyContinue
        if ($null -ne $raw) { $result = [string]$raw }
      }
      'SET_CLIP' {
        Set-Clipboard -Value $arg -ErrorAction Stop
        $result = 'OK'
      }
      'SEND_KEYS' {
        [System.Windows.Forms.SendKeys]::SendWait($arg)
        $result = 'OK'
      }
      'MEDIA_KEY' {
        $vk = [byte]([Convert]::ToInt32($arg, 16))
        [PocketDeckNative]::TapVirtualKey($vk)
        $result = 'OK'
      }
      'SET_VOL' {
        $pct = [double]::Parse($arg, [System.Globalization.CultureInfo]::InvariantCulture)
        $scalar = [float]($pct / 100.0)
        [PocketDeckNative]::SetVolume($scalar)
        $result = [string][Math]::Round($pct)
      }
      'NOW_PLAYING' { $result = Read-MediaSession }
      'PEAK' { $result = [string][Math]::Round([PocketDeckNative]::Peak() * 100) }
      'GET_VOL' {
        $scalar = [PocketDeckNative]::GetVolume()
        $result = [string][Math]::Round($scalar * 100)
      }
      'MOUSE_MOVE' {
        $xy = $arg.Split(',')
        $dx = [int]$xy[0]
        $dy = [int]$xy[1]
        [PocketDeckNative]::MoveCursorBy($dx, $dy)
        $result = 'OK'
      }
      'MOUSE_CLICK' {
        [PocketDeckNative]::ClickMouse($arg)
        $result = 'OK'
      }
      'MOUSE_SCROLL' {
        $xy = $arg.Split(',')
        $dx = [int]$xy[0]
        $dy = [int]$xy[1]
        [PocketDeckNative]::ScrollMouse($dx, $dy)
        $result = 'OK'
      }
      'KEY_TEXT' {
        [PocketDeckNative]::TypeUnicodeText($arg)
        $result = 'OK'
      }
      'KEY_PRESS' {
        # Format: <keyVkHex>:<extended 0|1>:<modVkHex,modVkHex...>
        $kp = $arg.Split(':', 3)
        $keyVk = [byte]([Convert]::ToInt32($kp[0], 16))
        $extended = ($kp.Length -ge 2 -and $kp[1] -eq '1')
        $modList = New-Object System.Collections.Generic.List[byte]
        if ($kp.Length -ge 3 -and -not [string]::IsNullOrWhiteSpace($kp[2])) {
          foreach ($m in $kp[2].Split(',')) {
            $modList.Add([byte]([Convert]::ToInt32($m, 16)))
          }
        }
        [PocketDeckNative]::KeyCombo($modList.ToArray(), $keyVk, $extended)
        $result = 'OK'
      }
      default {
        throw "Unknown bridge command: $cmd"
      }
    }
    [Console]::Out.WriteLine("$id|OK|$(Encode-B64 $result)")
    [Console]::Out.Flush()
  } catch {
    $errMsg = $_.Exception.Message
    [Console]::Out.WriteLine("$id|ERR|$(Encode-B64 $errMsg)")
    [Console]::Out.Flush()
  }
}
