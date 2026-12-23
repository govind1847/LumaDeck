import React, { useRef, useState } from 'react';
import {
  Keyboard,
  CornerDownLeft,
  Delete,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Command,
} from 'lucide-react';
import { triggerLightHaptic } from '../utils/haptics.js';

const MODIFIERS = [
  { id: 'ctrl', label: 'Ctrl' },
  { id: 'alt', label: 'Alt' },
  { id: 'shift', label: 'Shift' },
  { id: 'meta', label: 'Win/Cmd', icon: Command },
];

export function KeyboardPanel({ onSendPacket }) {
  const [mods, setMods] = useState({ ctrl: false, alt: false, shift: false, meta: false });
  const composing = useRef(false);
  const [pressedKey, setPressedKey] = useState(null);

  const toggleMod = async (id) => {
    await triggerLightHaptic();
    setMods((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const flashKey = (id) => {
    setPressedKey(id);
    setTimeout(() => setPressedKey((prev) => (prev === id ? null : prev)), 150);
  };

  const sendSpecialKey = (key) => {
    flashKey(key);
    void triggerLightHaptic();
    onSendPacket({ type: 'KEY_PRESS', key, modifiers: mods });
  };

  // Keep one invisible character so mobile keyboards can delete even
  // when the laptop cursor is in text entered outside LumaDeck.
  const resetField = field => {
    field.value = '\u200b';
    field.setSelectionRange(1, 1);
  };

  const forwardInput = field => {
    const value = field.value;
    resetField(field);
    if (!value) return sendSpecialKey('backspace');
    const text = value.replace('\u200b', '');
    if (text === '\n') return sendSpecialKey('enter');
    // The host accepts at most 500 UTF-16 units per text packet.
    for (let start = 0; start < text.length;) {
      let end = Math.min(start + 500, text.length);
      if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
      const chunk = text.slice(start, end);
      onSendPacket({ type: 'KEY_TEXT', text: mods.shift && text.length === 1 ? chunk.toUpperCase() : chunk,
        modifiers: text.length === 1 ? mods : {} });
      start = end;
    }
  };

  const activeModLabels = MODIFIERS.filter((m) => mods[m.id]).map((m) => m.label);

  return (
    <div className="keyboard-panel" onMouseDown={e => { if (e.target.closest("button")) e.preventDefault(); }} aria-label="Remote keyboard">
      <label className="live-keyboard">
        <Keyboard size={22} aria-hidden="true" />
        <span>
          <strong>Tap to type</strong>
          <small>Keys go directly to the active PC window.</small>
        </span>
        <textarea
          rows={1}
          defaultValue={'\u200b'}
          aria-label="Live keyboard for the active PC window"
          autoCorrect="off" autoCapitalize="none" autoComplete="off" spellCheck={false}
          onFocus={e => resetField(e.currentTarget)}
          onClick={e => { if (!composing.current) resetField(e.currentTarget); }}
          onCompositionStart={() => { composing.current = true; }}
          onCompositionEnd={e => {
            composing.current = false;
            if (e.currentTarget.value) forwardInput(e.currentTarget);
            else resetField(e.currentTarget);
          }}
          onInput={e => {
            if (!composing.current && !e.nativeEvent.isComposing) forwardInput(e.currentTarget);
          }}
          onKeyDown={e => {
            if (composing.current || e.nativeEvent.isComposing || e.keyCode === 229) return;
            const key = { Backspace: 'backspace', Enter: 'enter', ArrowLeft: 'left',
              ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[e.key];
            if (key) {
              e.preventDefault();
              sendSpecialKey(key);
            }
          }}
        />
      </label>
      {activeModLabels.length > 0 && <small>Active shortcuts: {activeModLabels.join(' + ')}</small>}

      {/* Sticky Modifiers */}
      <div className="mod-row" role="group" aria-label="Modifier keys">
        {MODIFIERS.map((m) => {
          const Icon = m.icon;
          const active = mods[m.id];
          return (
            <button
              key={m.id}
              type="button"
              className={`mod-btn ${active ? 'is-armed' : ''}`}
              onClick={() => toggleMod(m.id)}
              aria-pressed={active}
            >
              {Icon && <Icon size={13} />}
              <span>{m.label}</span>
            </button>
          );
        })}
      </div>

      {/* Quick Function Keys Row */}
      <div className="fn-row" aria-label="Function keys">
        {['f5', 'f11', 'f12'].map((fk) => (
          <button
            key={fk}
            type="button"
            className={`fn-key ${pressedKey === fk ? 'is-pressed' : ''}`}
            onClick={() => sendSpecialKey(fk)}
          >
            {fk.toUpperCase()}
          </button>
        ))}
      </div>

      {/* Special Keys Row */}
      <div className="special-row">
        <button
          type="button"
          className={`spec-key ${pressedKey === 'esc' ? 'is-pressed' : ''}`}
          onClick={() => sendSpecialKey('esc')}
        >
          Esc
        </button>
        <button
          type="button"
          className={`spec-key ${pressedKey === 'tab' ? 'is-pressed' : ''}`}
          onClick={() => sendSpecialKey('tab')}
        >
          Tab
        </button>
        <button
          type="button"
          className={`spec-key ${pressedKey === 'backspace' ? 'is-pressed' : ''}`}
          onClick={() => sendSpecialKey('backspace')}
          aria-label="Backspace"
        >
          <Delete size={17} />
          <span>Bksp</span>
        </button>
        <button
          type="button"
          className={`spec-key spec-enter ${pressedKey === 'enter' ? 'is-pressed' : ''}`}
          onClick={() => sendSpecialKey('enter')}
        >
          <CornerDownLeft size={16} />
          <span>Enter</span>
        </button>
      </div>

      <button type="button" className={`spec-key space-key ${pressedKey === 'space' ? 'is-pressed' : ''}`}
        onClick={() => sendSpecialKey('space')}>Space</button>

      {/* Arrow Key D-Pad */}
      <div className="dpad-wrap" aria-label="Arrow keys">
        <div className="dpad-grid">
          <div />
          <button
            type="button"
            className={`arrow-key ${pressedKey === 'up' ? 'is-pressed' : ''}`}
            onClick={() => sendSpecialKey('up')}
            aria-label="Up Arrow"
          >
            <ArrowUp size={22} />
          </button>
          <div />
          <button
            type="button"
            className={`arrow-key ${pressedKey === 'left' ? 'is-pressed' : ''}`}
            onClick={() => sendSpecialKey('left')}
            aria-label="Left Arrow"
          >
            <ArrowLeft size={22} />
          </button>
          <button
            type="button"
            className={`arrow-key ${pressedKey === 'down' ? 'is-pressed' : ''}`}
            onClick={() => sendSpecialKey('down')}
            aria-label="Down Arrow"
          >
            <ArrowDown size={22} />
          </button>
          <button
            type="button"
            className={`arrow-key ${pressedKey === 'right' ? 'is-pressed' : ''}`}
            onClick={() => sendSpecialKey('right')}
            aria-label="Right Arrow"
          >
            <ArrowRight size={22} />
          </button>
        </div>
      </div>
    </div>
  );
}
