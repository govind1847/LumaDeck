import { PhotoEditor, Wallpaper, defaults, usePhotoSettings } from './PhotoEditor.jsx';
import { useClockPhoto } from '../utils/useClockPhoto.js';
import { Atmosphere } from './Atmosphere.jsx';
import { Player, HomeTime } from './Player.jsx';
import { keepClockAwake } from '../utils/clockAwake.js';
import React, { useState, useEffect } from 'react';
import {
  Clock, Layers,
  SlidersHorizontal,
  MousePointer2,
  Keyboard,
  LogOut, Menu, Palette, X, Sparkles, Monitor, ChevronDown,
  Cpu,
  MemoryStick,
  Check,
  AlertTriangle,
} from 'lucide-react';
import { triggerLightHaptic } from '../utils/haptics.js';
import { THEMES } from '../utils/theme.js';
import { WindowsPanel } from './WindowsPanel.jsx';
import { MacrosMediaPanel } from './MacrosMediaPanel.jsx';
import { TouchpadPanel } from './TouchpadPanel.jsx';
import { KeyboardPanel } from './KeyboardPanel.jsx';

const backgrounds = {
  Graphite: '#060607', Black: '#000000', Navy: '#0b1e39',
  Pine: '#082d26', Plum: '#321934', Cocoa: '#382018',
};
const highlights = ['#414858', '#161619', '#285e96', '#146a59', '#793e72', '#915333'];
const gradients = Object.fromEntries(Object.entries(backgrounds).map(([name, base], i) =>
  [name, 'radial-gradient(ellipse at 12% 0%, ' + highlights[i] + ', transparent 68%), linear-gradient(140deg, ' + base + ' 40%, #030407)']
));
function legacyEffect() {
  try { return localStorage.getItem('deck-atmosphere') || 'Christmas'; }
  catch { return 'Christmas'; }
}
const visualizers = ['Wave', 'Bars', 'Dots', 'Off'];

function useChoice(key, options) {
  const [choice, setChoice] = useState(() => {
    try {
      const saved = localStorage.getItem(key);
      if (options.includes(saved)) return saved;
    } catch {}
    return options[0];
  });
  return [choice, value => {
    setChoice(value);
    try { localStorage.setItem(key, value); } catch {}
  }];
}

export function DeckScreen({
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
  theme,
  onThemeChange,
  onDisconnect,
  apps, onSendAction,
  onSendPacket,
}) {
  const [christmas, setChristmas] = useChoice('deck-christmas', legacyEffect() === 'Christmas' ? ['On','Off'] : ['Off','On']);
  const [particles, setParticles] = useChoice('clock-particles', legacyEffect() === 'Particles' ? ['On','Off'] : ['Off','On']);
  const { photo, busy, error, save } = useClockPhoto();
  const [source, setSource] = useChoice('clock-source', ['Gradient', 'Photo']);
  const [background, setBackground] = useChoice('clock-background', Object.keys(backgrounds));
  const showPhoto = source === 'Photo' && photo;
  const [settings, update] = usePhotoSettings();
  const wallpaper = showPhoto && <Wallpaper photo={photo} settings={settings} />;
  const [visualizer, setVisualizer] = useChoice('audio-visualizer', visualizers);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (!menu) return;
    const escape = e => { if (e.key === 'Escape') setMenu(false); };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [menu]);
  const [clock, setClock] = useState(false);
  useEffect(() => {
    if (clock) return keepClockAwake();
  }, [clock]);
  const [home, setHome] = useState(() => localStorage.getItem('deck-page') !== 'controls');
  const [activeTab, setActiveTab] = useState('touchpad');

  const handleTabPress = (tab) => {
    setActiveTab(tab);
    void triggerLightHaptic();
  };

  const cpuVal = Math.max(0, Math.min(100, telemetry.cpu || 0));
  const ramVal = Math.max(0, Math.min(100, telemetry.ram || 0));

  const player = <Player visualizer={visualizer} media={media} volume={initialVolume} send={onSendAction} />;
  const metrics = (
        <div className="telemetry-grid">
          {[
            ['CPU', Cpu, cpuVal, 80, 'fill-cpu'],
            ['RAM', MemoryStick, ramVal, 85, 'fill-ram'],
          ].map(([name, Icon, value, limit, color]) => (
            <div className="usage" key={name}>
              <div className={`mini-gauge ${value > limit ? 'is-warn' : ''}`}>
                <Icon size={14} /> {name} <strong>{value}%</strong>
              </div>
              <div className="gauge-track" role="meter" aria-label={name}
                aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
                <div className={`gauge-fill ${value > limit ? 'fill-warn' : color}`}
                  style={{ width: `${value}%` }} />
              </div>
            </div>
          ))}
        </div>
  );

  return (
    <main className="deck-shell">
      {!clock && christmas === 'On' && <Atmosphere effect="Christmas" />}
      {clock && <ClockView christmas={christmas} particles={particles} wallpaper={wallpaper} background={showPhoto ? '#000' : gradients[background]} onClose={() => setClock(false)} player={player}>{metrics}</ClockView>}
      <header className="deck-header">
        <div className="deck-top-row">
          <div className="connected-pill" title={`Connected to ${connectedHost}`}>
            <span className="dot-live" />
            <div className="deck-identity"><span className="wordmark">LumaDeck</span>
              <small>{connectedHost}</small></div>
          </div>

          <div className="header-actions">
            <button className="clock-trigger" aria-label="Landscape clock" title="Landscape clock"
              onClick={() => {
                setClock(true);
                try { document.documentElement.requestFullscreen().catch(() => {}); } catch {}
              }}><Clock size={19} /></button>
            <button className="clock-trigger" aria-label="Menu" aria-expanded={menu}
              onClick={() => setMenu(true)}><Menu size={20} /></button>
            {menu && <>
              <button aria-label="Dismiss menu" className="menu-shade" onClick={() => setMenu(false)} />
              <section className="deck-menu" aria-label="LumaDeck options">
                <div className="menu-heading">Menu
                  <button autoFocus aria-label="Close menu" onClick={() => setMenu(false)}><X size={18} /></button>
                </div>
                <details open className="options-group">
                  <summary><Clock size={17}/>Clock &amp; audio<ChevronDown size={17}/></summary>
                <button onClick={() => {
                  setMenu(false);
                  setClock(true);
                  try { document.documentElement.requestFullscreen().catch(() => {}); } catch {}
                }}><Clock size={17}/> Landscape clock</button>
                <div className="menu-heading">Clock background · {showPhoto ? 'Photo' : background}</div>
                <div className="clock-colors" role="group" aria-label="Clock background">
                  {Object.entries(backgrounds).map(([name, color]) => (
                    <button key={name} aria-label={name} title={name} aria-pressed={!showPhoto && background === name}
                      onClick={() => { setSource('Gradient'); setBackground(name); }}>
                      <span style={{ background: gradients[name] }}>{!showPhoto && background === name && <Check size={15} />}</span>
                    </button>
                  ))}
                </div>
                <div className="clock-photo">
                  {photo && <button aria-pressed={Boolean(showPhoto)} onClick={() => setSource('Photo')}>
                    <img src={photo} alt="" />My photo{showPhoto && <Check size={16}/>}
                  </button>}
                  <label className="photo-picker">
                    {busy ? 'Loading…' : photo ? 'Replace photo' : 'Choose photo'}
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif"
                      disabled={busy} onChange={async e => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file && await save(file)) { update(defaults); setSource('Photo'); }
                      }}/>
                  </label>
                  {photo && <button disabled={busy} onClick={async () => {
                    if (await save(null)) { update(defaults); setSource('Gradient'); }
                  }}>Remove</button>}
                </div>
                {showPhoto && <PhotoEditor photo={photo} settings={settings} update={update} />}
                {error && <small role="alert">{error}</small>}
                <label className="visualizer-choice">Visualizer
                  <select value={visualizer} onChange={e => setVisualizer(e.target.value)}>
                    {visualizers.map(name => <option key={name}>{name}</option>)}
                  </select>
                </label>
                </details>
                <details open className="options-group">
                  <summary><Sparkles size={17}/>Background effects<ChevronDown size={17}/></summary>
                  {[
                    ['Christmas', 'Entire app', christmas, setChristmas],
                    ['Particles', 'Landscape clock only', particles, setParticles],
                  ].map(([name, scope, value, update]) => (
                    <button key={name} className="effect-setting" role="switch"
                      aria-checked={value === 'On'} onClick={() => update(value === 'On' ? 'Off' : 'On')}>
                      <span>{name}<small>{scope}</small></span><span className="switch-track"/>
                    </button>
                  ))}
                </details>
                <details className="options-group">
                  <summary><Palette size={17}/>Themes<ChevronDown size={17}/></summary>
                {THEMES.map(item => (
                  <button key={item.id} aria-pressed={theme === item.id}
                    onClick={() => onThemeChange(item.id)}>
                    <i style={{ background: item.swatch, borderColor: item.accent }} />
                    {item.label}
                    {theme === item.id && <Check size={16}/>}
                  </button>
                ))}
                </details>
                <details open className="options-group">
                  <summary><Monitor size={17}/>Connection<ChevronDown size={17}/></summary>
                  <small>Connected to {connectedHost}</small>
                {typeof window !== 'undefined' && window.LumaDevice?.checkUpdates && <button onClick={() => window.LumaDevice.checkUpdates()}>Check for updates</button>}
                <button className="menu-exit" onClick={onDisconnect}><LogOut size={17}/> Exit and disconnect</button>
                </details>
              </section>
            </>}
          </div>
        </div>

      </header>
      <nav className="page-switch" aria-label="Main navigation">
        {['Home', 'Controls'].map((label, index) => (
          <button key={label} aria-pressed={home === !index} onClick={() => {
            setHome(!index);
            localStorage.setItem('deck-page', index ? 'controls' : 'home');
          }}>{label}</button>
        ))}
      </nav>
      {home ? (
        <section className="home-page">
          <HomeTime />
          {metrics}
          {!clock && player}
        </section>
      ) : <>

      {/* 4-Tab Navigation */}
      <nav className="deck-tabs-4" aria-label="Deck modes">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'touchpad' ? 'active tab-pad' : ''}`}
          aria-pressed={activeTab === 'touchpad'}
          onClick={() => handleTabPress('touchpad')}
        >
          <MousePointer2 size={16} />
          <span>Touchpad</span>
        </button>

        <button
          type="button"
          className={`tab-btn ${activeTab === 'keyboard' ? 'active tab-keys' : ''}`}
          aria-pressed={activeTab === 'keyboard'}
          onClick={() => handleTabPress('keyboard')}
        >
          <Keyboard size={16} />
          <span>Keyboard</span>
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'windows' ? 'active tab-windows' : ''}`}
          aria-pressed={activeTab === 'windows'}
          onClick={() => handleTabPress('windows')}
        >
          <Layers size={16} />
          <span>Windows</span>
        </button>

        <button
          type="button"
          className={`tab-btn ${activeTab === 'macros' ? 'active tab-coding' : ''}`}
          aria-pressed={activeTab === 'macros'}
          onClick={() => handleTabPress('macros')}
        >
          <SlidersHorizontal size={16} />
          <span>Macros</span>
        </button>

      </nav>

      {/* Active Deck Module */}
      <section className="deck-body">
        {activeTab === 'windows' && (
          <WindowsPanel apps={apps}
            openWindows={openWindows}
            activeWindowId={activeWindowId}
            onSendAction={onSendAction}
          />
        )}

        {activeTab === 'macros' && (
          <MacrosMediaPanel
            contextTab={contextTab}
            contextEventId={contextEventId}
            initialVolume={initialVolume}
            clipboardHistory={clipboardHistory}
            onSendAction={onSendAction}
          />
        )}

        {activeTab === 'touchpad' && (
          <TouchpadPanel onSendPacket={onSendPacket} />
        )}

        {activeTab === 'keyboard' && (
          <KeyboardPanel onSendPacket={onSendPacket} />
        )}
      </section>

      </>}
      {/* Action Confirmation Toast */}
      {(!home || lastAck?.ok === false) && <footer className="deck-footer" aria-live="polite">
        {lastAck ? (
          <div className={`ack-toast ${lastAck.ok ? 'ack-ok' : 'ack-err'}`}>
            {lastAck.ok ? <Check size={14} /> : <AlertTriangle size={14} />}
            <span>{lastAck.message}</span>
          </div>
        ) : (
          <span className="footer-idle">{activeApp} · {connectedHost}</span>
        )}
      </footer>}
    </main>
  );
}

function ClockView({ wallpaper, christmas, particles, background, children, onClose, player }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    const escape = e => { if (e.key === 'Escape') onClose(); };
    const lock = async () => {
      try { await screen.orientation.lock('landscape'); } catch {}
    };
    const fullscreen = () => { if (!document.fullscreenElement) onClose(); else lock(); };
    const pending = setTimeout(lock, 0);
    document.addEventListener('keydown', escape);
    document.addEventListener('fullscreenchange', fullscreen);
    return () => {
      clearInterval(timer);
      clearTimeout(pending);
      document.removeEventListener('keydown', escape);
      document.removeEventListener('fullscreenchange', fullscreen);
      queueMicrotask(() => {
        if (document.querySelector('.clock-view')) return;
        try { screen.orientation.unlock(); } catch {}
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      });
    };
  }, []);
  return (
    <div style={{ background }} className={player ? 'clock-view with-music' : 'clock-view'} role="dialog" aria-modal="true" aria-label="Landscape clock">
      {wallpaper}
      {christmas === 'On' && <Atmosphere effect="Christmas" />}
      {particles === 'On' && <Atmosphere effect="Particles" />}
      <div className="clock-face"><time>{now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}</time>
      {children}</div>
      {player}
      <button className="clock-dismiss" autoFocus aria-label="Return to LumaDeck" onClick={onClose} />
    </div>
  );
}


