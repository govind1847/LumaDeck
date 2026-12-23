import { isBrowser } from '../browser.js';
import { ControlGroup } from './ControlGroup.jsx';
import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  X,
  AppWindow,
  Radio,
} from 'lucide-react';
import { triggerLightHaptic } from '../utils/haptics.js';

const TAB_ACTIONS = [
  { id: 'tab_prev', label: 'Prev Tab', hint: 'Ctrl+Shift+Tab', icon: ChevronLeft },
  { id: 'tab_next', label: 'Next Tab', hint: 'Ctrl+Tab', icon: ChevronRight },
  { id: 'tab_reopen', label: 'Reopen', hint: 'Ctrl+Shift+T', icon: RotateCcw },
  { id: 'tab_close', label: 'Close Tab', hint: 'Ctrl+W', icon: X, danger: true },
];

export function WindowsPanel({ apps, openWindows, activeWindowId, onSendAction }) {
  const [pressedId, setPressedId] = useState(null);

  const fire = (id, payload) => {
    setPressedId(id);
    void triggerLightHaptic();
    onSendAction(payload);
    setTimeout(() => setPressedId((prev) => (prev === id ? null : prev)), 180);
  };

  return (
    <div className="windows-panel" aria-label="Windows and Browser Tabs">
      {apps.length > 0 && <>
        <ControlGroup title="Launch an app" count={apps.length}>
        <div className="tab-cycle-grid">
          {apps.map(name => (
            <button key={name} className="cycle-btn" type="button"
              onClick={() => fire(name, { action: 'launch', name })}>
              <AppWindow size={15} /> {name}
            </button>
          ))}
        </div>
        </ControlGroup>
      </>}
      <ControlGroup title="Open windows" count={openWindows.length} initial>
      {openWindows.length === 0 ? (
        <div className="clip-empty">
          <AppWindow size={22} />
          <p>Waiting for open desktop windows…</p>
        </div>
      ) : (
        <div className="window-list" role="list">
          {openWindows.map((win) => {
            const isActive = win.id === activeWindowId;
            return (
              <div role="listitem" key={win.id}>
              <div className="window-row">
              <button
                type="button"
                className={`window-card ${isActive ? 'is-active' : ''} ${pressedId === `win-${win.id}` ? 'is-pressed' : ''}`}
                onClick={() => {
                  fire(`win-${win.id}`, { action: 'FOCUS_WINDOW', id: win.id });
                }}
              >
                <div className="window-icon-wrap">
                  <AppWindow size={18} />
                </div>
                <div className="window-meta">
                  <div className="window-app-row">
                    <span className="window-app">{win.app}</span>
                    {isActive && (
                      <span className="window-active-badge">
                        <Radio size={10} /> Active
                      </span>
                    )}
                  </div>
                  <span className="window-title">{win.title}</span>
                </div>
              </button>
              {win.processId && <button type="button" className="window-close"
                aria-label={`Close window: ${win.title}`} title="Close window"
                onClick={() => {
                  if (window.confirm(`Close the entire ${win.app} window?\n\n${win.title}\n\nThis includes all tabs in this window.`)) {
                    fire('close-' + win.id, { action: 'CLOSE_WINDOW', id: win.id,
                      processId: win.processId, app: win.app, title: win.title });
                  }
                }}><X size={19} /></button>}
              </div>
              {isActive && (isBrowser(win.app) || win.folder) && (
      <div className="browser-tools" role="group" aria-label="Tab shortcuts">

      <div className={win.folder ? "tab-cycle-grid folder-tabs" : "tab-cycle-grid"}>
        {TAB_ACTIONS.filter(btn => !win.folder || btn.id !== 'tab_reopen').map((btn) => {
          const Icon = btn.icon;
          return (
            <button
              key={btn.id}
              title={btn.hint}
              type="button"
              className={`cycle-btn ${btn.danger ? 'is-danger' : ''} ${pressedId === btn.id ? 'is-pressed' : ''}`}
              onClick={() => fire(btn.id, { action: btn.id, id: win.id })}
            >
              <Icon size={17} />
              <span>{btn.label}</span>
            </button>
          );
        })}
      </div>

      </div>
              )}
              </div>
            );
          })}
        </div>
      )}
      </ControlGroup>
    </div>
  );
}
