import { ControlGroup } from './ControlGroup.jsx';
import React, { useState } from 'react';
import {
  Terminal,
  MessageSquareCode,
  GitBranch,
  Undo2,
  Redo2,
  ClipboardPaste,
  Wand2,
} from 'lucide-react';
import { triggerLightHaptic } from '../utils/haptics.js';

const CODING_KEYS = [
  { id: 'format', label: 'Format', hint: 'Shift+Alt+F', icon: Wand2, accent: 'emerald' },
  { id: 'terminal', label: 'Terminal', hint: 'Ctrl+`', icon: Terminal, accent: 'cyan' },
  { id: 'comment', label: 'Comment', hint: 'Ctrl+/', icon: MessageSquareCode, accent: 'violet' },
  { id: 'git_status', label: 'Git Status', hint: 'git status', icon: GitBranch, accent: 'amber' },
  { id: 'undo', label: 'Undo', hint: 'Ctrl+Z', icon: Undo2, accent: 'slate' },
  { id: 'redo', label: 'Redo', hint: 'Ctrl+Y', icon: Redo2, accent: 'slate' },
];

export function MacrosMediaPanel({
  clipboardHistory,
  onSendAction,
}) {
  const [pressedId, setPressedId] = useState(null);

  const fireAction = async (id, payload) => {
    setPressedId(id);
    await triggerLightHaptic();
    onSendAction(payload);
    setTimeout(() => setPressedId((prev) => (prev === id ? null : prev)), 180);
  };

  return (
    <div className="macros-scroll" aria-label="Macros and Clipboard">
      <ControlGroup title="Coding shortcuts">
        <div className="macro-grid" aria-label="Coding macros">
          {CODING_KEYS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`macro-key accent-${item.accent} ${pressedId === item.id ? 'is-pressed' : ''}`}
                onClick={() => fireAction(item.id, { action: item.id })}
              >
                <div className="macro-icon-wrap">
                  <Icon size={22} strokeWidth={2} />
                </div>
                <span className="macro-label">{item.label}</span>
                <span className="macro-hint">{item.hint}</span>
              </button>
            );
          })}
        </div>
      </ControlGroup>
      <ControlGroup title="Clipboard history" count={clipboardHistory.length}>
        {clipboardHistory.length === 0 ? (
          <div className="clip-empty">
            <ClipboardPaste size={20} />
            <p>No items yet. Clipboard sharing is off by default.</p>
          </div>
        ) : (
          <div className="clip-list">
            {clipboardHistory.map((item, idx) => {
              const id = `clip-${idx}`;
              return (
                <button
                  key={`${idx}-${item.slice(0, 18)}`}
                  type="button"
                  className={`clip-item ${pressedId === id ? 'is-pressed' : ''}`}
                  onClick={() => fireAction(id, { action: 'paste_item', text: item })}
                >
                  <span className="clip-index">{idx + 1}</span>
                  <span className="clip-text">{item}</span>
                  <ClipboardPaste size={15} className="clip-paste-icon" />
                </button>
              );
            })}
          </div>
        )}
      </ControlGroup>
    </div>
  );
}
