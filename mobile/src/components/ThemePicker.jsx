import React, { useEffect, useRef, useState } from 'react';
import { Palette, Check } from 'lucide-react';
import { THEMES } from '../utils/theme.js';
import { triggerLightHaptic } from '../utils/haptics.js';

export function ThemePicker({ theme, onChange, compact = false }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onOutside);
    return () => document.removeEventListener('pointerdown', onOutside);
  }, [open]);

  const current = THEMES.find((t) => t.id === theme) || THEMES[0];

  const handleSelect = async (id) => {
    await triggerLightHaptic();
    onChange(id);
    setOpen(false);
  };

  return (
    <div className="theme-picker" ref={wrapRef}>
      <button
        type="button"
        className={`theme-trigger ${compact ? 'is-compact' : ''}`}
        onClick={async () => {
          await triggerLightHaptic();
          setOpen((prev) => !prev);
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Theme: ${current.label}`}
        title={`Theme: ${current.label}`}
      >
        <Palette size={14} />
        <span
          className="theme-swatch-dot"
          style={{ background: current.accent }}
        />
        {!compact && <span>{current.label.split(' ')[0]}</span>}
      </button>

      {open && (
        <div className="theme-menu" role="listbox" aria-label="Select theme">
          {THEMES.map((item) => {
            const active = item.id === theme;
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={active}
                className={`theme-option ${active ? 'is-active' : ''}`}
                onClick={() => handleSelect(item.id)}
              >
                <span
                  className="theme-option-swatch"
                  style={{
                    background: item.swatch,
                    boxShadow: `inset 0 0 0 2px ${item.accent}`,
                  }}
                />
                <span className="theme-option-label">{item.label}</span>
                {active && <Check size={14} className="theme-check" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
