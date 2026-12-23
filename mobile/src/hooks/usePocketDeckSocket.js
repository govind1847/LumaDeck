import nacl from 'tweetnacl';
import { channel, randomId } from '../channel.js';
const DEVICE = 'pocketdeck_device_v2';
function savedDevice() {
  try { return JSON.parse(localStorage.getItem(DEVICE)); } catch { return null; }
}
import { useCallback, useEffect, useRef, useState } from 'react';

const STORAGE_KEY = 'pocketdeck_connection_v1';

// The launcher serves this page and WebSocket on the same LAN host.
const pageHost = location.protocol === 'http:' && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(location.hostname)
  ? location.hostname : '';
const defaultEndpoint = { ip: pageHost, port: location.port && location.port !== '5173' && pageHost ? location.port : '3000' };

function loadSavedConnection() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultEndpoint;
    const parsed = JSON.parse(raw);
    if (pageHost && (!parsed.ip || parsed.ip === 'pocketdeck.local')) return defaultEndpoint;
    return {
      ip: typeof parsed.ip === 'string' ? parsed.ip : '',
      port: typeof parsed.port === 'string' && parsed.port.trim() ? parsed.port : '3000',
    };
  } catch {
    return defaultEndpoint;
  }
}

function saveConnection(ip, port) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ip, port }));
  } catch {
    // Ignore storage quota errors
  }
}

export function normalizeEndpoint(rawIp, rawPort) {
  let cleanIp = String(rawIp || '').trim();
  cleanIp = cleanIp.replace(/^ws:\/\//i, '').replace(/^wss:\/\//i, '').replace(/^http:\/\//i, '').replace(/^https:\/\//i, '');
  cleanIp = cleanIp.replace(/\/.*$/, '');

  let port = String(rawPort || '3000').trim() || '3000';
  if (cleanIp.includes(':')) {
    const parts = cleanIp.split(':');
    cleanIp = parts[0].trim();
    if (parts[1]?.trim()) port = parts[1].trim();
  }

  return { ip: cleanIp, port };
}

export function usePocketDeckSocket() {
  const saved = useRef(loadSavedConnection());
  const wsRef = useRef(null);
  const device = useRef(savedDevice());
  const [apps, setApps] = useState([]);
  const [paired, setPaired] = useState(Boolean(device.current));
  const connectTimerRef = useRef(null);
  const ackTimerRef = useRef(null);

  const [savedEndpoint, setSavedEndpoint] = useState(saved.current);
  const [status, setStatus] = useState('idle'); // 'idle' | 'connecting' | 'connected' | 'error'
  const [statusMessage, setStatusMessage] = useState('');
  const [connectedHost, setConnectedHost] = useState('');

  const [activeApp, setActiveApp] = useState('Desktop');
  const [activeWindowId, setActiveWindowId] = useState('');
  const [openWindows, setOpenWindows] = useState([]);
  const [contextTab, setContextTab] = useState(null);
  const [contextEventId, setContextEventId] = useState(0);
  const [telemetry, setTelemetry] = useState({ cpu: 0, ram: 0 });
  const [media, setMedia] = useState({});
  const [initialVolume, setInitialVolume] = useState(null);
  const [clipboardHistory, setClipboardHistory] = useState([]);
  const [lastAck, setLastAck] = useState(null);

  const clearTimers = () => {
    if (connectTimerRef.current) {
      clearTimeout(connectTimerRef.current);
      connectTimerRef.current = null;
    }
  };

  const disconnect = useCallback(() => {
    setClipboardHistory([]);
    setApps([]);
    setMedia({});
    setInitialVolume(null);
    clearTimers();
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore close errors
      }
      wsRef.current = null;
    }
    setStatus('idle');
    setStatusMessage('');
    setConnectedHost('');
  }, []);

  const forget = useCallback(() => {
    disconnect();
    localStorage.removeItem(DEVICE);
    device.current = null;
    setPaired(false);
  }, [disconnect]);

  const connect = useCallback(function attempt(rawIp, rawPort, input = '', retry = 0) {
    const { ip, port } = normalizeEndpoint(rawIp.trim() || pageHost || 'pocketdeck.local', rawPort);
    const code = input.toLowerCase().replace(/[\s-]/g, '');
    const credentials = code ? { id: 'new', key: code } : device.current;
    disconnect();
    if (!credentials || !/^[a-f0-9]{32}$/.test(credentials.key)) {
      setStatus('error');
      setStatusMessage('Enter the 32-character code from the desktop.');
      return;
    }
    setStatus('connecting');
    setStatusMessage('Finding ' + ip + '…');
    let socket;
    try { socket = new WebSocket('ws://' + ip + ':' + port); }
    catch {
      setStatus('error');
      setStatusMessage('Check the address and port.');
      return;
    }
    wsRef.current = socket;
    socket.binaryType = 'arraybuffer';
    let session, ready = false;
    function lost(rejected = false) {
      if (wsRef.current !== socket) return;
      disconnect();
      setStatus('error');
      if (rejected || (code && !ready)) {
        setStatusMessage(rejected ? 'Pairing failed. Enter a fresh desktop code.' : 'Could not reach ' + ip + ':' + port + '. Check that LumaDeck is running and both devices are on the same Wi-Fi.');
        return;
      }
      const seconds = Math.min(30, 2 ** retry);
      setStatusMessage('Connection lost. Retrying in ' + seconds + 's.');
      connectTimerRef.current = setTimeout(() => attempt(ip, port, '', retry + 1), seconds * 1000);
    }
    socket.onclose = e => lost(e.code === 4003);
    connectTimerRef.current = setTimeout(() => lost(), 8000);
    socket.onmessage = event => {
      if (wsRef.current !== socket) return;
      let msg;
      try {
        if (!session) {
          const { challenge } = JSON.parse(event.data);
          const phone = randomId(nacl);
          session = channel(nacl, credentials.key, challenge, phone);
          socket.send(JSON.stringify({ id: credentials.id, phone }));
          socket.send(session.seal(JSON.stringify({ type: 'AUTH' })));
          return;
        }
        msg = session.open(event.data);
      } catch { lost(true); return; }
      clearTimers();
      connectTimerRef.current = setTimeout(() => lost(), 12000);
      if (!ready) {
        if (msg.type !== 'READY') return lost(true);
        if (msg.device) {
          device.current = msg.device;
          setPaired(true);
          try { localStorage.setItem(DEVICE, JSON.stringify(msg.device)); } catch {}
        }
        ready = true;
        retry = 0;
        socket.session = session;
        saveConnection(ip, port);
        setSavedEndpoint({ ip, port });
        setConnectedHost(ip + ':' + port);
        setStatus('connected');
        return;
      }

      if (msg.type === 'LEVEL') {
        window.dispatchEvent(new CustomEvent('deck-level', { detail: msg.peak }));
      } else if (msg.type === 'MEDIA') {
        setMedia(msg);
        if (typeof msg.volume === 'number') setInitialVolume(msg.volume);
      } else if (msg.type === 'TELEMETRY') {
        setTelemetry({
          cpu: typeof msg.cpu === 'number' ? msg.cpu : 0,
          ram: typeof msg.ram === 'number' ? msg.ram : 0,
        });
      } else if (msg.type === 'CONTEXT_CHANGE') {
        if (msg.app) setActiveApp(msg.app);
        if (msg.tab) {
          setContextTab(msg.tab);
          setContextEventId((n) => n + 1);
        }
      } else if (msg.type === 'WINDOWS_UPDATE') {
        if (typeof msg.activeId === 'string') setActiveWindowId(msg.activeId);
        if (Array.isArray(msg.windows)) setOpenWindows(msg.windows);
      } else if (msg.type === 'WELCOME') {
        setApps(msg.apps || []);
        if (msg.app) setActiveApp(msg.app);
        if (msg.tab) {
          setContextTab(msg.tab);
          setContextEventId((n) => n + 1);
        }
        if (typeof msg.volume === 'number') {
          setInitialVolume(msg.volume);
        }
      } else if (msg.type === 'CLIPBOARD_HISTORY') {
        if (Array.isArray(msg.items)) {
          setClipboardHistory(msg.items.slice(0, 5));
        }
      } else if (msg.type === 'ACTION_ACK') {
        if (msg.ok && ['key_text', 'key_press'].includes(msg.action)) return;
        setLastAck({
          ok: Boolean(msg.ok),
          action: msg.action || '',
          message: msg.message || (msg.ok ? 'Done' : 'Action failed'),
          ts: Date.now(),
        });
        if (ackTimerRef.current) clearTimeout(ackTimerRef.current);
        ackTimerRef.current = setTimeout(() => setLastAck(null), 2600);
      }
    };

  }, [disconnect]);

  useEffect(() => {
    if (device.current && saved.current.ip) connect(saved.current.ip, saved.current.port);
    return () => {
      clearTimers();
      const old = wsRef.current;
      wsRef.current = null;
      old?.close();
      clearTimeout(ackTimerRef.current);
    };
  }, [connect]);

  const sendPacket = useCallback(packet => {
    const socket = wsRef.current;
    if (!socket?.session || socket.readyState !== WebSocket.OPEN) return false;
    socket.send(socket.session.seal(JSON.stringify(packet)));
    return true;
  }, []);
  const sendAction = useCallback(payload => sendPacket({ type: 'ACTION', payload }), [sendPacket]);

  return {
    apps, paired, forget,
    savedEndpoint,
    status,
    statusMessage,
    connectedHost,
    activeApp,
    activeWindowId,
    openWindows,
    contextTab,
    contextEventId,
    media, telemetry,
    initialVolume,
    clipboardHistory,
    lastAck,
    connect,
    disconnect,
    sendAction,
    sendPacket,
  };
}
