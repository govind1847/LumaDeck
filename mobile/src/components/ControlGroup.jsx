import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

export function ControlGroup({ title, children, initial = false, count }) {
  const [open, setOpen] = useState(() => {
    try { return JSON.parse(localStorage.getItem('deck-group:' + title)) ?? initial; }
    catch { return initial; }
  });
  return (
    <details className="more-controls" open={open} onToggle={e => {
      const next = e.currentTarget.open;
      setOpen(next);
      try { localStorage.setItem('deck-group:' + title, JSON.stringify(next)); } catch {}
    }}>
      <summary>{title}{count != null && <small>{count}</small>}<ChevronDown size={19} /></summary>
      <div className="group-body">{children}</div>
    </details>
  );
}
