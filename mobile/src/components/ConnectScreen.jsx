import { Atmosphere } from './Atmosphere.jsx';
import { ControlGroup } from './ControlGroup.jsx';
import React, { useState } from 'react';
import { Wifi, ArrowRight, Loader2, AlertCircle, CheckCircle2, PanelsTopLeft } from 'lucide-react';
import { triggerLightHaptic } from '../utils/haptics.js';
import { ThemePicker } from './ThemePicker.jsx';

export function ConnectScreen({ paired, onCancel, onForget, savedEndpoint, status, statusMessage, theme, onThemeChange, onConnect }) {
  const [christmas] = useState(() => {
    try {
      const saved = localStorage.getItem('deck-christmas');
      return saved ? saved === 'On' : (localStorage.getItem('deck-atmosphere') || 'Christmas') === 'Christmas';
    } catch { return true; }
  });
  const [visible, setVisible] = useState(false);
  const [code, setCode] = useState('');
  const [ip, setIp] = useState(savedEndpoint.ip || '');
  const [port, setPort] = useState(savedEndpoint.port || '3000');

  const isConnecting = status === 'connecting';
  const isConnected = status === 'connected';
  const isError = status === 'error';

  const digits = code.replace(/[\s-]/g, '');
  const invalid = /[^a-f0-9]/i.test(digits) || digits.length > 32;
  const ready = !invalid && (digits.length === 32 || (paired && !digits));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!ready || isConnecting) return;
    await triggerLightHaptic();
    onConnect(ip, port, code);
  };

  return (
    <main className="connect-shell">
      {christmas && <Atmosphere effect="Christmas" />}
      <section className="connect-card" aria-label="Desktop connection">
        <header className="brand-row">
          <PanelsTopLeft size={23} aria-hidden="true" />
          <span className="wordmark">LumaDeck</span>
          <ThemePicker theme={theme} onChange={onThemeChange} />
        </header>

        <svg className="pair-art" viewBox="0 0 300 116" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <g strokeLinejoin="round">
            <rect x="34" y="15" width="119" height="78" rx="7" fill="var(--surface)" />
            <path d="M24 93h139l-6 7H30z" fill="var(--surface-elevated)" />
            <path d="M84 94h19" stroke="var(--accent)" />
            <rect x="223" y="14" width="48" height="87" rx="9" fill="var(--surface)" />
            <path d="M240 94h14" />
          </g>
          <g fill="var(--accent)" stroke="none">
            {[0,1,2,3,4,5].map(i => <rect key={i} x={66+i%3*20} y={36+Math.floor(i/3)*20} width="16" height="16" rx="4" opacity={i===0 ? 1 : .3} />)}
            {[0,1,2,3,4,5].map(i => <rect key={i} x={232+i%2*17} y={32+Math.floor(i/2)*17} width="13" height="13" rx="3" opacity={i===0 ? 1 : .3} />)}
          </g>
          <path d="M157 55h62" strokeDasharray="2 5" stroke="var(--accent)" />
          <circle cx="188" cy="55" r="17" stroke="none" fill="var(--accent)" />
          <Wifi x="178" y="45" size={20} color="var(--accent-btn-text)" />
        </svg>
        <h1>{paired ? 'Reconnect to your PC' : 'Pair your PC'}</h1>
        <p className="brand-sub">Use the same Wi-Fi on both devices. {paired ? 'Your pairing is saved on this device.' : 'Open LumaDeck on your PC and enter the code shown there.'}</p>

        <form onSubmit={handleSubmit} className="connect-form">
          <div className="field-group">
            <label htmlFor="pair-code" className="field-label">{paired ? 'New code (optional)' : 'Desktop pairing code'}</label>
            <output id="progress" className={invalid ? 'invalid' : ''}>{invalid ? 'Use 32 digits (0–9, A–F)' : digits.length + ' / 32'}</output>
            <div className="pair-entry">
            <input id="pair-code" aria-describedby="progress" aria-invalid={invalid} className="field-input" type={visible ? 'text' : 'password'} spellCheck={false} autoCapitalize="none" autoCorrect="off"  autoComplete="off"
              value={code} onChange={e => setCode(e.target.value)} disabled={isConnecting}
              placeholder={paired ? 'Use saved pairing' : 'Enter or paste code'} />
            <button type="button" aria-controls="pair-code" onClick={() => setVisible(v => !v)}>
              {visible ? 'Hide' : 'Show'}
            </button>
            </div>
          </div>
          <ControlGroup title="Connection settings" count={`${ip.trim() || 'Automatic'}:${port || '3000'}`}>
          <div className="field-group">
            <label htmlFor="laptop-ip" className="field-label">
              Laptop IP or hostname
            </label>
            <input
              id="laptop-ip"
              type="text"
              inputMode="text"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="Automatic"
              value={ip}
              onChange={(e) => setIp(e.target.value)}
              className="field-input"
              disabled={isConnecting}
            />
          </div>

          <div className="field-group">
            <label htmlFor="laptop-port" className="field-label">
              Port <span className="field-optional">(optional)</span>
            </label>
            <input
              id="laptop-port"
              type="text"
              inputMode="numeric"
              placeholder="3000"
              value={port}
              onChange={(e) => setPort(e.target.value)}
              className="field-input field-input-port"
              disabled={isConnecting}
            />
          </div>

          </ControlGroup>
          <button type="submit" className="connect-btn" disabled={isConnecting || !ready}>
            {isConnecting ? (
              <>
                <Loader2 size={18} className="spin" />
                <span>Connecting...</span>
              </>
            ) : (
              <>
                <span>{paired && !digits ? 'Connect' : 'Pair and connect'}</span>
                <ArrowRight size={18} />
              </>
            )}
          </button>
        </form>

        {(isConnecting || isError) && <button className="reconnect-pill" onClick={onCancel}>Cancel</button>}
        {paired && !isConnecting && <button className="reconnect-pill" onClick={onForget}>Forget pairing</button>}
        {(isConnecting || isConnected || isError) && (
          <div
            role="status"
            aria-live="polite"
            className={`status-banner ${
              isConnected ? 'status-ok' : isError ? 'status-err' : 'status-busy'
            }`}
          >
            {isConnecting && <Loader2 size={16} className="spin" />}
            {isConnected && <CheckCircle2 size={16} />}
            {isError && <AlertCircle size={16} />}
            <span>{statusMessage}</span>
          </div>
        )}

        {typeof window !== 'undefined' && window.LumaDevice?.checkUpdates &&
          <button className="reconnect-pill" onClick={() => window.LumaDevice.checkUpdates()}>Check for updates</button>}
      </section>
    </main>
  );
}
