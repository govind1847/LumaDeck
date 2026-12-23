import { isBrowser } from '../mobile/src/browser.js';
import express from 'express';
import { Bonjour } from 'bonjour-service';
import { authenticate, newCode } from './pairing.js';
import { appNames, launch } from './launcher.js';
const shareClipboard = process.env.POCKETDECK_CLIPBOARD === '1';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFile, spawn } from 'child_process';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const PLATFORM = process.platform; // 'win32' | 'darwin' | 'linux'

// ---------- Network Detection ----------
function getLocalIPv4() {
  const interfaces = os.networkInterfaces();
  const candidates = [];

  for (const [name, list] of Object.entries(interfaces)) {
    if (!list) continue;
    for (const info of list) {
      if (info.family !== 'IPv4' || info.internal) continue;
      const lower = name.toLowerCase();
      let priority = 10;
      if (lower.includes('wi-fi') || lower.includes('wifi') || lower.includes('wlan')) {
        priority = 100;
      } else if (lower.includes('ethernet') || lower.includes('eth') || lower.includes('en0')) {
        priority = 80;
      } else if (
        lower.includes('vethernet') ||
        lower.includes('wsl') ||
        lower.includes('docker') ||
        lower.includes('virtual') ||
        lower.includes('vmware') ||
        lower.includes('vbox') ||
        lower.includes('loopback')
      ) {
        priority = 1;
      }
      if (info.address.startsWith('192.168.')) priority += 15;
      else if (info.address.startsWith('10.')) priority += 10;
      else if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(info.address)) priority += 5;

      candidates.push({ name, address: info.address, priority });
    }
  }

  candidates.sort((a, b) => b.priority - a.priority);
  return candidates[0]?.address || '127.0.0.1';
}

// ---------- Safe OS Command Runner ----------
function runExec(cmd, args, timeout = 3500) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout, windowsHide: true, maxBuffer: 512 * 1024 }, (err, stdout) => {
      if (err) {
        resolve({ ok: false, stdout: '', error: err.message });
        return;
      }
      resolve({ ok: true, stdout: String(stdout || '').trim(), error: null });
    });
  });
}

function runPowerShell(script, timeout = 4000) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return runExec(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    timeout
  );
}

// ---------- Persistent Low-CPU Windows PowerShell Bridge ----------
class WindowsBridge {
  constructor() {
    this.proc = null;
    this.ready = false;
    this.buffer = '';
    this.nextId = 1;
    this.pending = new Map();
    this.scriptPath = path.join(__dirname, 'win-bridge.ps1');
    this.readyResolvers = [];
  }

  start() {
    if (PLATFORM !== 'win32' || this.proc) return;
    this.ready = false;
    this.buffer = '';

    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', this.scriptPath],
      { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }
    );
    this.proc = child;

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      this.buffer += chunk;
      let idx;
      while ((idx = this.buffer.indexOf('\n')) !== -1) {
        const line = this.buffer.slice(0, idx).trim();
        this.buffer = this.buffer.slice(idx + 1);
        if (!line) continue;

        if (line === 'READY') {
          this.ready = true;
          const resolvers = this.readyResolvers.splice(0);
          resolvers.forEach((fn) => fn(true));
          continue;
        }

        const parts = line.split('|');
        if (parts.length < 3) continue;
        const id = Number(parts[0]);
        const status = parts[1];
        const payload = parts.slice(2).join('|');
        const entry = this.pending.get(id);
        if (!entry) continue;
        clearTimeout(entry.timer);
        this.pending.delete(id);

        let decoded = '';
        try {
          decoded = payload ? Buffer.from(payload, 'base64').toString('utf8') : '';
        } catch {
          decoded = '';
        }
        entry.resolve({ ok: status === 'OK', stdout: decoded, error: status === 'OK' ? null : decoded });
      }
    });

    child.on('exit', () => {
      this.proc = null;
      this.ready = false;
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.resolve({ ok: false, stdout: '', error: 'Bridge exited' });
      }
      this.pending.clear();
      const resolvers = this.readyResolvers.splice(0);
      resolvers.forEach((fn) => fn(false));
    });
  }

  waitUntilReady(timeoutMs = 6000) {
    if (this.ready) return Promise.resolve(true);
    if (!this.proc) this.start();
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), timeoutMs);
      this.readyResolvers.push((ok) => {
        clearTimeout(timer);
        resolve(ok);
      });
    });
  }

  async send(cmd, arg = '', timeoutMs = 2500) {
    if (PLATFORM !== 'win32') return { ok: false, stdout: '', error: 'Not Windows' };
    if (!this.ready) {
      const ok = await this.waitUntilReady(5000);
      if (!ok || !this.proc) return { ok: false, stdout: '', error: 'Bridge unavailable' };
    }
    const id = this.nextId++;
    const b64 = Buffer.from(String(arg ?? ''), 'utf8').toString('base64');

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ ok: false, stdout: '', error: `Timeout on ${cmd}` });
      }, timeoutMs);

      this.pending.set(id, { resolve, timer });
      try {
        this.proc.stdin.write(`${id}|${cmd}|${b64}\n`);
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        resolve({ ok: false, stdout: '', error: err.message });
      }
    });
  }
}

const winBridge = new WindowsBridge();
if (PLATFORM === 'win32') {
  winBridge.start();
}

// ---------- System Telemetry ----------
let prevCpuTimes = os.cpus().map((c) => ({ ...c.times }));

function sampleCpuPercent() {
  const current = os.cpus().map((c) => ({ ...c.times }));
  let idleDelta = 0;
  let totalDelta = 0;

  for (let i = 0; i < current.length; i++) {
    const prev = prevCpuTimes[i] || current[i];
    const curr = current[i];
    const prevTotal = prev.user + prev.nice + prev.sys + prev.idle + prev.irq;
    const currTotal = curr.user + curr.nice + curr.sys + curr.idle + curr.irq;
    idleDelta += Math.max(0, curr.idle - prev.idle);
    totalDelta += Math.max(0, currTotal - prevTotal);
  }

  prevCpuTimes = current;
  if (totalDelta === 0) return 0;
  const usage = ((totalDelta - idleDelta) / totalDelta) * 100;
  return Math.max(0, Math.min(100, Math.round(usage)));
}

function sampleRamPercent() {
  const total = os.totalmem();
  const free = os.freemem();
  if (!total) return 0;
  return Math.max(0, Math.min(100, Math.round(((total - free) / total) * 100)));
}

async function getActiveAppName() {
  if (PLATFORM === 'win32') {
    const res = await winBridge.send('ACTIVE_APP', '', 1500);
    return res.ok && res.stdout.trim() ? res.stdout.trim() : null;
  }

  if (PLATFORM === 'darwin') {
    const script =
      'tell application "System Events" to get name of first application process whose frontmost is true';
    const res = await runExec('osascript', ['-e', script], 2000);
    return res.ok && res.stdout ? res.stdout : null;
  }

  const res = await runExec('xdotool', ['getactivewindow', 'getwindowname'], 2000);
  return res.ok && res.stdout ? res.stdout : null;
}

async function listOpenWindows() {
  if (PLATFORM === 'win32') {
    const res = await winBridge.send('LIST_WINDOWS', '', 2000);
    if (!res.ok || !res.stdout) return null;
    try {
      const parsed = JSON.parse(res.stdout);
      const windows = Array.isArray(parsed.windows)
        ? parsed.windows
            .filter((w) => w && w.id && (w.app || w.title))
            .map((w) => ({
              id: String(w.id),
              processId: w.processId,
              folder: w.folder === true,
              app: String(w.app || 'App'),
              title: String(w.title || w.app || 'Untitled'),
            }))
        : [];
      return {
        activeId: parsed.activeId ? String(parsed.activeId) : '',
        windows,
      };
    } catch {
      return null;
    }
  }

  if (PLATFORM === 'darwin') {
    const script = `
tell application "System Events"
  set frontApp to name of first application process whose frontmost is true
  set procList to (every application process whose visible is true)
  set out to frontApp & "\\n"
  repeat with p in procList
    set pName to name of p
    set wTitle to pName
    try
      if (count of windows of p) > 0 then
        set wTitle to name of window 1 of p
      end if
    end try
    set out to out & pName & "|||" & wTitle & "\\n"
  end repeat
  return out
end tell`.trim();
    const res = await runExec('osascript', ['-e', script], 2500);
    if (!res.ok || !res.stdout) return null;
    const lines = res.stdout.split(/\r?\n/).filter(Boolean);
    const activeId = lines[0]?.trim() || '';
    const windows = lines.slice(1).map((line) => {
      const [appName = 'App', title = appName] = line.split('|||');
      return { id: appName.trim(), app: appName.trim(), title: title.trim() || appName.trim() };
    });
    return { activeId, windows };
  }

  // Linux: wmctrl -lx with xdotool active window fallback
  const [listRes, activeRes] = await Promise.all([
    runExec('wmctrl', ['-lx'], 2000),
    runExec('xdotool', ['getactivewindow'], 1200),
  ]);
  if (!listRes.ok || !listRes.stdout) return null;
  const activeDec = activeRes.ok ? activeRes.stdout.trim() : '';
  const activeHex = activeDec && /^\d+$/.test(activeDec) ? `0x${Number(activeDec).toString(16).padStart(8, '0')}` : '';

  const windows = listRes.stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const parts = line.trim().split(/\s+/);
      const id = parts[0] || '';
      const wmClass = (parts[2] || 'App').split('.').pop() || 'App';
      const title = parts.slice(4).join(' ') || wmClass;
      return { id, app: wmClass, title };
    })
    .filter((w) => w.id);

  const match = windows.find((w) => activeHex && w.id.toLowerCase() === activeHex.toLowerCase());
  return { activeId: match ? match.id : '', windows };
}

async function focusWindowById(idRaw) {
  const id = String(idRaw || '').trim();
  if (!id) return { ok: false, action: 'FOCUS_WINDOW', message: 'Missing window id' };

  if (PLATFORM === 'win32') {
    if (!/^\d+$/.test(id)) {
      return { ok: false, action: 'FOCUS_WINDOW', message: 'Invalid window handle' };
    }
    const res = await winBridge.send('FOCUS_WINDOW', id, 2500);
    const matched = openWindows.find((w) => w.id === id);
    if (res.ok && res.stdout === 'OK') {
      activeWindowId = id;
      if (matched?.app) activeApp = matched.app;
      broadcast({ type: 'WINDOWS_UPDATE', activeId: activeWindowId, windows: openWindows });
      if (matched?.app) {
        broadcast({ type: 'CONTEXT_CHANGE', app: activeApp, tab: classifyTabForApp(activeApp) });
      }
      return { ok: true, action: 'FOCUS_WINDOW', message: `Focused ${matched?.app || 'window'}` };
    }
    return { ok: false, action: 'FOCUS_WINDOW', message: 'Could not focus window' };
  }

  if (PLATFORM === 'darwin') {
    const safeName = id.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const res = await runExec('osascript', ['-e', `tell application "System Events" to set frontmost of process "${safeName}" to true`], 2000);
    return { ok: res.ok, action: 'FOCUS_WINDOW', message: res.ok ? `Focused ${id}` : 'Could not focus app' };
  }

  const res = await runExec('wmctrl', ['-ia', id], 2000);
  if (res.ok) return { ok: true, action: 'FOCUS_WINDOW', message: 'Window focused' };
  const fb = await runExec('xdotool', ['windowactivate', id], 2000);
  return { ok: fb.ok, action: 'FOCUS_WINDOW', message: fb.ok ? 'Window focused' : 'Could not focus window' };
}

function classifyTabForApp(appName) {
  const s = (appName || '').toLowerCase();
  if (
    s.includes('code') ||
    s.includes('cursor') ||
    s.includes('studio') ||
    s.includes('intellij') ||
    s.includes('webstorm') ||
    s.includes('pycharm') ||
    s.includes('vim') ||
    s.includes('nvim') ||
    s.includes('terminal') ||
    s.includes('powershell') ||
    s.includes('pwsh') ||
    s.includes('cmd') ||
    s.includes('iterm') ||
    s.includes('alacritty') ||
    s.includes('wezterm') ||
    s.includes('antigravity') ||
    s.includes('zed')
  ) {
    return 'coding';
  }
  if (
    s.includes('spotify') ||
    s.includes('vlc') ||
    s.includes('music') ||
    s.includes('youtube') ||
    s.includes('netflix') ||
    s.includes('mpv') ||
    s.includes('media') ||
    s.includes('plex') ||
    s.includes('twitch')
  ) {
    return 'media';
  }
  if (
    s.includes('notion') ||
    s.includes('obsidian') ||
    s.includes('word') ||
    s.includes('docs') ||
    s.includes('slack') ||
    s.includes('discord') ||
    s.includes('chatgpt') ||
    s.includes('claude') ||
    s.includes('notepad')
  ) {
    return 'clipboard';
  }
  return null;
}

// ---------- Clipboard Reading & History ----------
let clipboardHistory = [];

function recordClipboardItem(rawText) {
  const text = String(rawText || '').trim();
  if (!text || text.length > 2000) return false;
  if (clipboardHistory[0] === text) return false;
  clipboardHistory = [text, ...clipboardHistory.filter((item) => item !== text)].slice(0, 5);
  return true;
}

async function readClipboardText() {
  if (PLATFORM === 'win32') {
    const res = await winBridge.send('GET_CLIP', '', 1500);
    return res.ok ? res.stdout : '';
  }
  if (PLATFORM === 'darwin') {
    const res = await runExec('pbpaste', [], 2000);
    return res.ok ? res.stdout : '';
  }
  const res = await runExec('xclip', ['-selection', 'clipboard', '-o'], 2000);
  if (res.ok) return res.stdout;
  const fallback = await runExec('xsel', ['--clipboard', '--output'], 2000);
  return fallback.ok ? fallback.stdout : '';
}

async function writeClipboardText(text) {
  const safe = String(text ?? '');
  if (PLATFORM === 'win32') {
    return winBridge.send('SET_CLIP', safe, 2000);
  }
  if (PLATFORM === 'darwin') {
    return new Promise((resolve) => {
      const child = execFile('pbcopy', [], { timeout: 2500 }, (err) => {
        resolve({ ok: !err, error: err?.message || null });
      });
      child.stdin?.end(safe, 'utf8');
    });
  }
  return new Promise((resolve) => {
    const child = execFile('xclip', ['-selection', 'clipboard'], { timeout: 2500 }, (err) => {
      resolve({ ok: !err, error: err?.message || null });
    });
    child.stdin?.end(safe, 'utf8');
  });
}

// ---------- Zero-Dependency OS Macro Execution ----------
async function sendWindowsKeys(sendKeysPattern) {
  return winBridge.send('SEND_KEYS', sendKeysPattern, 2000);
}

async function sendWindowsMediaKey(virtualKeyHex) {
  return winBridge.send('MEDIA_KEY', virtualKeyHex, 2000);
}

async function setWindowsVolumePercent(level) {
  const clamped = Math.max(0, Math.min(100, Math.round(Number(level) || 0)));
  return winBridge.send('SET_VOL', String(clamped), 2000);
}

async function getWindowsVolumePercent() {
  if (PLATFORM !== 'win32') return null;
  const res = await winBridge.send('GET_VOL', '', 1500);
  if (!res.ok) return null;
  const n = Math.round(Number(res.stdout));
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : null;
}

// ---------- Safe Pointer & Keyboard Input Handlers ----------
function clampDelta(value, maxAbs) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(-maxAbs, Math.min(maxAbs, Math.round(num)));
}

const WIN_SPECIAL_KEYS = {
  enter: { vk: '0D', ext: false },
  backspace: { vk: '08', ext: false },
  tab: { vk: '09', ext: false },
  esc: { vk: '1B', ext: false },
  escape: { vk: '1B', ext: false },
  up: { vk: '26', ext: true },
  down: { vk: '28', ext: true },
  left: { vk: '25', ext: true },
  right: { vk: '27', ext: true },
  space: { vk: '20', ext: false },
  delete: { vk: '2E', ext: true },
  f5: { vk: '74', ext: false },
  f11: { vk: '7A', ext: false },
  f12: { vk: '7B', ext: false },
};

const MAC_KEY_CODES = {
  enter: 36,
  backspace: 51,
  tab: 48,
  esc: 53,
  escape: 53,
  up: 126,
  down: 125,
  left: 123,
  right: 124,
  space: 49,
  delete: 117,
  f5: 96,
  f11: 103,
  f12: 111,
};

const LINUX_KEY_SYMS = {
  enter: 'Return',
  backspace: 'BackSpace',
  tab: 'Tab',
  esc: 'Escape',
  escape: 'Escape',
  up: 'Up',
  down: 'Down',
  left: 'Left',
  right: 'Right',
  space: 'space',
  delete: 'Delete',
  f5: 'F5',
  f11: 'F11',
  f12: 'F12',
};

function normalizeModifiers(mods = {}) {
  return {
    ctrl: Boolean(mods?.ctrl),
    alt: Boolean(mods?.alt),
    shift: Boolean(mods?.shift),
    meta: Boolean(mods?.meta),
  };
}

async function handlePointerMove(dxRaw, dyRaw) {
  const dx = clampDelta(dxRaw, 120);
  const dy = clampDelta(dyRaw, 120);
  if (dx === 0 && dy === 0) return { ok: true };

  if (PLATFORM === 'win32') {
    return winBridge.send('MOUSE_MOVE', `${dx},${dy}`, 1000);
  }
  if (PLATFORM === 'linux') {
    return runExec('xdotool', ['mousemove_relative', '--', String(dx), String(dy)], 1000);
  }
  // macOS fallback (optional cliclick if installed)
  return runExec('cliclick', [`m:+${dx},+${dy}`], 1000);
}

async function handlePointerClick(buttonRaw) {
  const button = buttonRaw === 'right' ? 'right' : 'left';
  if (PLATFORM === 'win32') {
    return winBridge.send('MOUSE_CLICK', button, 1500);
  }
  if (PLATFORM === 'linux') {
    return runExec('xdotool', ['click', button === 'right' ? '3' : '1'], 1200);
  }
  return runExec('cliclick', [button === 'right' ? 'rc:.' : 'c:.'], 1200);
}

async function handlePointerScroll(dxRaw, dyRaw) {
  const dx = clampDelta(dxRaw, 480);
  const dy = clampDelta(dyRaw, 480);
  if (dx === 0 && dy === 0) return { ok: true };

  if (PLATFORM === 'win32') {
    // Win32 WHEEL_DELTA is 120 per notch; positive dy scrolls up
    return winBridge.send('MOUSE_SCROLL', `${dx},${dy}`, 1000);
  }
  if (PLATFORM === 'linux') {
    if (Math.abs(dy) >= Math.abs(dx)) {
      const btn = dy > 0 ? '4' : '5';
      const steps = Math.max(1, Math.min(5, Math.round(Math.abs(dy) / 40)));
      return runExec('xdotool', ['click', '--repeat', String(steps), btn], 1200);
    }
    const btn = dx > 0 ? '7' : '6';
    const steps = Math.max(1, Math.min(5, Math.round(Math.abs(dx) / 40)));
    return runExec('xdotool', ['click', '--repeat', String(steps), btn], 1200);
  }
  return { ok: false, error: 'Scroll requires cliclick or OS helper on macOS' };
}

async function handleKeyText(textRaw, modifiersRaw) {
  const text = String(textRaw ?? '');
  if (!text) return { ok: false, message: 'Empty text' };
  const safeText = text.slice(0, 500);
  const mods = normalizeModifiers(modifiersRaw);
  const hasMod = mods.ctrl || mods.alt || mods.meta;

  // Single character with modifier (e.g. Ctrl+C, Ctrl+S, Alt+F)
  if (safeText.length === 1 && hasMod) {
    const ch = safeText.toUpperCase();
    if (PLATFORM === 'win32') {
      const vk = ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0');
      const modHex = [];
      if (mods.ctrl) modHex.push('11');
      if (mods.alt) modHex.push('12');
      if (mods.shift) modHex.push('10');
      if (mods.meta) modHex.push('5B');
      const res = await winBridge.send('KEY_PRESS', `${vk}:0:${modHex.join(',')}`, 1500);
      return { ok: res.ok, message: res.ok ? `Sent shortcut (${ch})` : 'Shortcut failed' };
    }
  }

  if (PLATFORM === 'win32') {
    const res = await winBridge.send('KEY_TEXT', safeText, 2500);
    return {
      ok: res.ok,
      message: res.ok ? `Typed ${safeText.length} char${safeText.length === 1 ? '' : 's'}` : 'Type failed',
    };
  }
  if (PLATFORM === 'darwin') {
    const escaped = safeText.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const res = await runExec('osascript', ['-e', `tell application "System Events" to keystroke "${escaped}"`], 2500);
    return { ok: res.ok, message: res.ok ? `Typed ${safeText.length} chars` : 'Type failed' };
  }
  const res = await runExec('xdotool', ['type', '--clearmodifiers', '--', safeText], 2500);
  return { ok: res.ok, message: res.ok ? `Typed ${safeText.length} chars` : 'Type failed' };
}

async function handleKeyPress(keyRaw, modifiersRaw) {
  const key = String(keyRaw || '').trim().toLowerCase();
  const mods = normalizeModifiers(modifiersRaw);

  if (PLATFORM === 'win32') {
    let spec = WIN_SPECIAL_KEYS[key];
    if (!spec && key.length === 1) {
      const upper = key.toUpperCase();
      spec = { vk: upper.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'), ext: false };
    }
    if (!spec) return { ok: false, message: `Unsupported key: ${key}` };

    const modHex = [];
    if (mods.ctrl) modHex.push('11');
    if (mods.alt) modHex.push('12');
    if (mods.shift) modHex.push('10');
    if (mods.meta) modHex.push('5B');

    const res = await winBridge.send('KEY_PRESS', `${spec.vk}:${spec.ext ? '1' : '0'}:${modHex.join(',')}`, 1500);
    const activeMods = [
      mods.ctrl ? 'Ctrl' : '',
      mods.alt ? 'Alt' : '',
      mods.shift ? 'Shift' : '',
      mods.meta ? 'Win' : '',
    ].filter(Boolean);
    const label = [...activeMods, key.toUpperCase()].join('+');
    return { ok: res.ok, message: res.ok ? `Key ${label}` : `Key failed: ${label}` };
  }

  if (PLATFORM === 'darwin') {
    const code = MAC_KEY_CODES[key];
    if (typeof code !== 'number') return { ok: false, message: `Unsupported key: ${key}` };
    const using = [];
    if (mods.ctrl) using.push('control down');
    if (mods.alt) using.push('option down');
    if (mods.shift) using.push('shift down');
    if (mods.meta) using.push('command down');
    const suffix = using.length ? ` using {${using.join(', ')}}` : '';
    const res = await runExec('osascript', ['-e', `tell application "System Events" to key code ${code}${suffix}`], 1500);
    return { ok: res.ok, message: res.ok ? `Key ${key.toUpperCase()}` : 'Key failed' };
  }

  const sym = LINUX_KEY_SYMS[key] || (key.length === 1 ? key : null);
  if (!sym) return { ok: false, message: `Unsupported key: ${key}` };
  const parts = [];
  if (mods.ctrl) parts.push('ctrl');
  if (mods.alt) parts.push('alt');
  if (mods.shift) parts.push('shift');
  if (mods.meta) parts.push('super');
  parts.push(sym);
  const res = await runExec('xdotool', ['key', parts.join('+')], 1500);
  return { ok: res.ok, message: res.ok ? `Key ${parts.join('+')}` : 'Key failed' };
}

async function triggerPaste() {
  if (PLATFORM === 'win32') return sendWindowsKeys('^v');
  if (PLATFORM === 'darwin') {
    return runExec('osascript', ['-e', 'tell application "System Events" to keystroke "v" using command down']);
  }
  return runExec('xdotool', ['key', 'ctrl+v']);
}

async function executeMacro(payload = {}) {
  const action = String(payload.action || '').trim();
  if (!action) {
    return { ok: false, action: '', message: 'Missing action name' };
  }

  // Window Focus & Browser Tab Cycling
  if (action === 'FOCUS_WINDOW') {
    return focusWindowById(payload.id);
  }

  if (action === 'CLOSE_WINDOW' && PLATFORM === 'win32') {
    const snapshot = await listOpenWindows();
    const target = snapshot?.windows.find(w => w.id === payload.id);
    if (!target || !Number.isInteger(target.processId) || target.processId !== payload.processId ||
        target.app !== payload.app || target.title !== payload.title) {
      return { ok: false, action, message: 'Window changed. Select it again.' };
    }
    const result = await winBridge.send('CLOSE_WINDOW', `${target.id}:${target.processId}`, 2000);
    const ok = result.ok && result.stdout === 'OK';
    return { ok, action, message: ok ? 'Close requested. Check your PC for save prompts.' : 'Could not close window' };
  }

  if (['tab_next', 'tab_prev', 'tab_close', 'tab_reopen'].includes(action)) {
    const snapshot = await listOpenWindows();
    const target = snapshot?.windows.find(win => win.id === payload.id);
    if (!target || snapshot.activeId !== target.id || !(isBrowser(target.app) || (target.folder && action !== 'tab_reopen'))) {
      return { ok: false, action, message: 'Select the window again' };
    }
  }

  if (action === 'tab_next') {
    const res = await handleKeyPress('tab', { ctrl: true });
    return { ok: res.ok, action, message: res.ok ? 'Next Tab' : 'Next Tab failed' };
  }

  if (action === 'tab_prev') {
    const res = await handleKeyPress('tab', { ctrl: true, shift: true });
    return { ok: res.ok, action, message: res.ok ? 'Prev Tab' : 'Prev Tab failed' };
  }

  if (action === 'tab_close') {
    const mods = PLATFORM === 'darwin' ? { meta: true } : { ctrl: true };
    const res = await handleKeyPress('w', mods);
    return { ok: res.ok, action, message: res.ok ? 'Closed Tab' : 'Close Tab failed' };
  }

  if (action === 'tab_reopen') {
    const mods = PLATFORM === 'darwin' ? { meta: true, shift: true } : { ctrl: true, shift: true };
    const res = await handleKeyPress('t', mods);
    return { ok: res.ok, action, message: res.ok ? 'Reopened Tab' : 'Reopen Tab failed' };
  }

  // Coding shortcuts
  const shortcutMap = {
    format: {
      win: '+%f',
      mac: 'tell application "System Events" to keystroke "f" using {option down, shift down}',
      linux: ['key', 'shift+alt+f'],
      label: 'Format Document',
    },
    terminal: {
      win: '^`',
      mac: 'tell application "System Events" to keystroke "`" using {control down}',
      linux: ['key', 'ctrl+grave'],
      label: 'Toggle Terminal',
    },
    comment: {
      win: '^/',
      mac: 'tell application "System Events" to keystroke "/" using {command down}',
      linux: ['key', 'ctrl+slash'],
      label: 'Toggle Comment',
    },
    undo: {
      win: '^z',
      mac: 'tell application "System Events" to keystroke "z" using {command down}',
      linux: ['key', 'ctrl+z'],
      label: 'Undo',
    },
    redo: {
      win: '^y',
      mac: 'tell application "System Events" to keystroke "z" using {command down, shift down}',
      linux: ['key', 'ctrl+y'],
      label: 'Redo',
    },
  };

  if (shortcutMap[action]) {
    const def = shortcutMap[action];
    let res;
    if (PLATFORM === 'win32') res = await sendWindowsKeys(def.win);
    else if (PLATFORM === 'darwin') res = await runExec('osascript', ['-e', def.mac]);
    else res = await runExec('xdotool', def.linux);
    return {
      ok: res.ok,
      action,
      message: res.ok ? `Executed ${def.label}` : `Failed: ${def.label}`,
    };
  }

  if (action === 'git_status') {
    const cmdText = 'git status\n';
    await writeClipboardText(cmdText);
    const res = await triggerPaste();
    return {
      ok: res.ok,
      action,
      message: res.ok ? 'Sent "git status"' : 'Failed to send git status',
    };
  }

  // Media controls
  if (action === 'media_play_pause') {
    let res;
    if (PLATFORM === 'win32') res = await sendWindowsMediaKey('0xB3');
    else if (PLATFORM === 'darwin') res = await runExec('osascript', ['-e', 'tell application "System Events" to key code 16']);
    else res = await runExec('xdotool', ['key', 'XF86AudioPlay']);
    return { ok: res.ok, action, message: res.ok ? 'Play / Pause' : 'Media control failed' };
  }

  if (action === 'media_next') {
    let res;
    if (PLATFORM === 'win32') res = await sendWindowsMediaKey('0xB0');
    else if (PLATFORM === 'darwin') res = await runExec('osascript', ['-e', 'tell application "System Events" to key code 17']);
    else res = await runExec('xdotool', ['key', 'XF86AudioNext']);
    return { ok: res.ok, action, message: res.ok ? 'Next Track' : 'Media control failed' };
  }

  if (action === 'media_prev') {
    let res;
    if (PLATFORM === 'win32') res = await sendWindowsMediaKey('0xB1');
    else if (PLATFORM === 'darwin') res = await runExec('osascript', ['-e', 'tell application "System Events" to key code 18']);
    else res = await runExec('xdotool', ['key', 'XF86AudioPrev']);
    return { ok: res.ok, action, message: res.ok ? 'Previous Track' : 'Media control failed' };
  }

  if (action === 'media_mute') {
    let res;
    if (PLATFORM === 'win32') res = await sendWindowsMediaKey('0xAD');
    else if (PLATFORM === 'darwin') res = await runExec('osascript', ['-e', 'set volume with output muted']);
    else res = await runExec('xdotool', ['key', 'XF86AudioMute']);
    return { ok: res.ok, action, message: res.ok ? 'Toggled Mute' : 'Mute failed' };
  }

  if (action === 'volume_set') {
    const level = Math.max(0, Math.min(100, Math.round(Number(payload.value ?? 50))));
    let res;
    if (PLATFORM === 'win32') res = await setWindowsVolumePercent(level);
    else if (PLATFORM === 'darwin') res = await runExec('osascript', ['-e', `set volume output volume ${level}`]);
    else res = await runExec('pactl', ['set-sink-volume', '@DEFAULT_SINK@', `${level}%`]);
    return { ok: res.ok, action, message: res.ok ? `Volume → ${level}%` : 'Volume change failed', value: level };
  }

  // Clipboard & AI
  if (action === 'paste_item') {
    const text = typeof payload.text === 'string' ? payload.text : '';
    if (!text) return { ok: false, action, message: 'No clipboard text provided' };
    await writeClipboardText(text);
    const res = await triggerPaste();
    const preview = text.length > 28 ? `${text.slice(0, 28)}…` : text;
    return {
      ok: res.ok,
      action,
      message: res.ok ? `Pasted "${preview}"` : 'Paste failed',
    };
  }

  if (action === 'ai_refactor') {
    if (!shareClipboard) return { ok: false, action, message: 'Clipboard sharing disabled' };
    const current = (await readClipboardText()) || clipboardHistory[0] || '';
    if (!current.trim()) {
      return { ok: false, action, message: 'Clipboard is empty — copy code first' };
    }
    const wrapped = [
      'Refactor the following code for clarity, readability, and edge-case safety while keeping behavior identical. Briefly explain what changed:',
      '',
      '```',
      current.trim(),
      '```',
    ].join('\n');
    await writeClipboardText(wrapped);
    recordClipboardItem(wrapped);
    broadcast({ type: 'CLIPBOARD_HISTORY', items: clipboardHistory });
    await triggerPaste();
    return { ok: true, action, message: 'Wrapped clipboard in AI Refactor prompt' };
  }

  return { ok: false, action, message: `Unknown action: ${action}` };
}

// ---------- HTTP + WebSocket Server ----------
const app = express();

app.use(express.json());
app.use(express.static(path.join(__dirname, '../mobile/dist'), { index: 'index.html' }));

let activeApp = 'Desktop';
let activeWindowId = '';
let openWindows = [];
let lastWindowsSig = '';
let lastTelemetry = { cpu: 0, ram: sampleRamPercent() };
const localIp = getLocalIPv4();

app.get('/health', (_, res) => res.json({ ok: true, version: '0.3.0', audioMeter: PLATFORM === 'win32' }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, maxPayload: 131072 });

function broadcast(data) {
  const raw = JSON.stringify(data);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.deliver?.(raw);
    }
  }
}

wss.on('connection', (ws, req) => authenticate(ws, () => {
  const remote = req.socket.remoteAddress || 'unknown';
  console.log(`[WS] Phone connected from ${remote} (total: ${wss.clients.size})`);

  // Send immediate snapshot so the UI populates instantly
  getWindowsVolumePercent().then((volume) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.deliver(
        JSON.stringify({
          type: 'WELCOME', apps: appNames,
          host: localIp,
          platform: PLATFORM,
          app: activeApp,
          tab: classifyTabForApp(activeApp),
          volume,
        })
      );
    }
  });
  ws.deliver(JSON.stringify({ type: 'TELEMETRY', ...lastTelemetry }));
  ws.deliver(JSON.stringify({ type: 'CONTEXT_CHANGE', app: activeApp, tab: classifyTabForApp(activeApp) }));
  ws.deliver(JSON.stringify({ type: 'WINDOWS_UPDATE', activeId: activeWindowId, windows: openWindows }));
  ws.deliver(JSON.stringify({ type: 'CLIPBOARD_HISTORY', items: clipboardHistory }));

  let lastPointerSeq = -1;

  ws.on('message', async (raw) => {
    let msg;
    try {
      msg = ws.session.open(raw);
      if (!msg?.type) throw Error();
    } catch {
      ws.close(4003);
      return;
    }

    if (msg.type === 'PING') {
      ws.deliver(JSON.stringify({ type: 'PONG', ts: Date.now() }));
      return;
    }

    if (msg.type === 'POINTER_MOVE') {
      // Guard against out-of-order packets when sequence numbers are supplied
      if (typeof msg.seq === 'number') {
        if (msg.seq <= lastPointerSeq && lastPointerSeq - msg.seq < 5000) return;
        lastPointerSeq = msg.seq;
      }
      await handlePointerMove(msg.dx, msg.dy);
      return;
    }

    if (msg.type === 'POINTER_CLICK') {
      const btn = msg.button === 'right' ? 'right' : 'left';
      const result = await handlePointerClick(btn);
      console.log(`[POINTER] click ${btn} -> ${result.ok ? 'OK' : 'ERR'}`);
      ws.deliver(
        JSON.stringify({
          type: 'ACTION_ACK',
          action: `click_${btn}`,
          ok: result.ok,
          message: result.ok ? `${btn === 'right' ? 'Right' : 'Left'} Click` : 'Click failed',
          ts: Date.now(),
        })
      );
      return;
    }

    if (msg.type === 'POINTER_SCROLL') {
      await handlePointerScroll(msg.dx, msg.dy);
      return;
    }

    if (msg.type === 'KEY_TEXT') {
      const result = await handleKeyText(msg.text, msg.modifiers);
      console.log(`[KEY_TEXT] len=${String(msg.text || '').length} -> ${result.ok ? 'OK' : 'ERR'}`);
      ws.deliver(
        JSON.stringify({
          type: 'ACTION_ACK',
          action: 'key_text',
          ok: result.ok,
          message: result.message,
          ts: Date.now(),
        })
      );
      return;
    }

    if (msg.type === 'KEY_PRESS') {
      const result = await handleKeyPress(msg.key, msg.modifiers);
      console.log(`[KEY_PRESS] ${msg.key} -> ${result.ok ? 'OK' : 'ERR'}: ${result.message}`);
      ws.deliver(
        JSON.stringify({
          type: 'ACTION_ACK',
          action: 'key_press',
          ok: result.ok,
          message: result.message,
          ts: Date.now(),
        })
      );
      return;
    }

    if (msg.type === 'ACTION') {
      if (!msg.payload?.action) return;
      const result = msg.payload.action === 'launch' ? await launch(msg.payload.name) : await executeMacro(msg.payload);
      console.log(`[ACTION] ${result.action || 'unknown'} -> ${result.ok ? 'OK' : 'ERR'}: ${result.message}`);
      ws.deliver(JSON.stringify({ type: 'ACTION_ACK', ...result, ts: Date.now() }));
      return;
    }
  });

  ws.on('close', () => {
    console.log(`[WS] Phone disconnected from ${remote} (total: ${wss.clients.size})`);
  });
}));

// Only paired phones receive track metadata and output levels.
if (PLATFORM === 'win32') {
  const connected = () => [...wss.clients].some(ws => ws.session && ws.readyState === WebSocket.OPEN);
  let reading = false, sampling = false;
  setInterval(async () => {
    if (reading || !connected()) return;
    reading = true;
    try {
      const result = await winBridge.send('NOW_PLAYING', '', 1500);
      const track = result.ok ? JSON.parse(result.stdout) : {};
      const playing = Boolean(track.playing);
      broadcast({ type: 'MEDIA', title: track.title || '', artist: track.artist || '',
        playing, volume: await getWindowsVolumePercent() });
    } catch {
      broadcast({ type: 'MEDIA', playing: false });
    } finally { reading = false; }
  }, 1200);
  setInterval(async () => {
    if (sampling || !connected()) return;
    sampling = true;
    try {
      const result = await winBridge.send('PEAK', '', 500);
      if (result.ok) broadcast({ type: 'LEVEL', peak: Number(result.stdout) || 0 });
    } finally { sampling = false; }
  }, 100);
}

// ---------- Background Polling Loops ----------
let pollingWindows = false;
setInterval(async () => {
  if (pollingWindows) return;
  pollingWindows = true;
  try {
    const snap = await listOpenWindows();
    if (snap) {
      activeWindowId = snap.activeId;
      openWindows = snap.windows;

      const activeEntry = openWindows.find((w) => w.id === activeWindowId);
      const nextApp = activeEntry?.app || (await getActiveAppName());
      if (nextApp && nextApp !== activeApp) {
        activeApp = nextApp;
        if (wss.clients.size > 0) {
          broadcast({ type: 'CONTEXT_CHANGE', app: activeApp, tab: classifyTabForApp(activeApp) });
        }
      }

      const sig = JSON.stringify({ activeId: activeWindowId, windows: openWindows });
      if (sig !== lastWindowsSig) {
        lastWindowsSig = sig;
        if (wss.clients.size > 0) {
          broadcast({ type: 'WINDOWS_UPDATE', activeId: activeWindowId, windows: openWindows });
        }
      }
    } else if (wss.clients.size > 0) {
      const detected = await getActiveAppName();
      if (detected && detected !== activeApp) {
        activeApp = detected;
        broadcast({ type: 'CONTEXT_CHANGE', app: activeApp, tab: classifyTabForApp(activeApp) });
      }
    }
  } finally {
    pollingWindows = false;
  }
}, 1000);

setInterval(() => {
  lastTelemetry = { cpu: sampleCpuPercent(), ram: sampleRamPercent() };
  if (wss.clients.size > 0) {
    broadcast({ type: 'TELEMETRY', ...lastTelemetry });
  }
}, 2000);

let pollingClipboard = false;
setInterval(async () => {
  if (!shareClipboard || pollingClipboard) return;
  pollingClipboard = true;
  try {
    const text = await readClipboardText();
    if (recordClipboardItem(text) && wss.clients.size > 0) {
      broadcast({ type: 'CLIPBOARD_HISTORY', items: clipboardHistory });
    }
  } finally {
    pollingClipboard = false;
  }
}, 1500);

// Seed clipboard history & open windows list once on startup
if (shareClipboard) readClipboardText().then((text) => recordClipboardItem(text));
listOpenWindows().then((snap) => {
  if (snap) {
    activeWindowId = snap.activeId;
    openWindows = snap.windows;
    const activeEntry = openWindows.find((w) => w.id === activeWindowId);
    if (activeEntry?.app) activeApp = activeEntry.app;
  }
});

process.on('exit', () => {
  if (winBridge.proc) {
    try {
      winBridge.proc.kill();
    } catch {
      // Ignore shutdown error
    }
  }
});

server.listen(PORT, HOST, () => {
  newCode();
  const discovery = new Bonjour({}, () => console.warn('Discovery unavailable. Use the IP below.'));
  const service = discovery.publish({ name: 'LumaDeck ' + os.hostname(), type: 'pocketdeck', host: 'pocketdeck.local', port: PORT });
  service.on('error', () => console.warn('Discovery unavailable. Use the IP below.'));
  console.log('======================================================');
  console.log(`  LumaDeck server running on ${PLATFORM}`);
  // Earlier Windows launchers parse this exact prefix from redirected output.
  const appLabel = process.stdout.isTTY || process.env.LUMADECK_LAUNCHER ? 'LumaDeck' : 'PocketDeck';
  console.log(`  Type this IP in the ${appLabel} phone app: ${localIp}:${PORT}`);
  console.log(`  Health check: http://localhost:${PORT}/health`);
  console.log('======================================================');
  console.log('');
});
