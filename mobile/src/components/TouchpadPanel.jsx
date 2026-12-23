import { ControlGroup } from './ControlGroup.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { MousePointer2, Gauge } from 'lucide-react';
import { triggerLightHaptic } from '../utils/haptics.js';

const SENS_KEY = 'pocketdeck_touchpad_sensitivity_v1';

function loadSensitivity() {
  try {
    const n = Number(localStorage.getItem(SENS_KEY));
    if (Number.isFinite(n) && n >= 0.5 && n <= 3.0) return Number(n.toFixed(1));
  } catch {
    // Ignore storage errors
  }
  return 1.4;
}

export function TouchpadPanel({ onSendPacket }) {
  const [sensitivity, setSensitivity] = useState(loadSensitivity);
  const [cursorDot, setCursorDot] = useState(null); // { x, y, mode: 'move' | 'scroll' }
  const [pressedBtn, setPressedBtn] = useState(null);

  const surfaceRef = useRef(null);
  const sensRef = useRef(sensitivity);
  sensRef.current = sensitivity;

  // Pending batched deltas flushed via requestAnimationFrame (~60Hz)
  const pendingMoveRef = useRef({ dx: 0, dy: 0 });
  const pendingScrollRef = useRef({ dx: 0, dy: 0 });
  const rafRef = useRef(null);

  // Active gesture state
  const gestureRef = useRef({
    active: false,
    mode: 'none', // 'move' | 'scroll'
    startTime: 0,
    maxTouches: 0,
    movedDist: 0,
    lastX: 0,
    lastY: 0,
    pointerId: null,
  });

  const scheduleFlush = () => {
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const move = pendingMoveRef.current;
      if (Math.abs(move.dx) >= 1 || Math.abs(move.dy) >= 1) {
        const dx = Math.round(move.dx);
        const dy = Math.round(move.dy);
        move.dx -= dx;
        move.dy -= dy;
        onSendPacket({ type: 'POINTER_MOVE', dx, dy });
      }
      const scroll = pendingScrollRef.current;
      if (Math.abs(scroll.dx) >= 4 || Math.abs(scroll.dy) >= 4) {
        const dx = Math.round(scroll.dx);
        const dy = Math.round(scroll.dy);
        scroll.dx = 0;
        scroll.dy = 0;
        onSendPacket({ type: 'POINTER_SCROLL', dx, dy });
      }
    });
  };

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const updateSensitivity = (val) => {
    const clamped = Math.max(0.5, Math.min(3.0, Number(val)));
    const rounded = Number(clamped.toFixed(1));
    setSensitivity(rounded);
    try {
      localStorage.setItem(SENS_KEY, String(rounded));
    } catch {
      // Ignore
    }
  };

  const fireClick = (button) => {
    setPressedBtn(button);
    void triggerLightHaptic();
    onSendPacket({ type: 'POINTER_CLICK', button });
    setTimeout(() => setPressedBtn((prev) => (prev === button ? null : prev)), 150);
  };

  const toLocal = (clientX, clientY) => {
    const rect = surfaceRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  // Touch handlers (supports 1-finger move/tap & 2-finger scroll/right-click)
  const handleTouchStart = (e) => {
    const g = gestureRef.current;
    const count = e.touches.length;
    if (count === 1) {
      const t = e.touches[0];
      g.active = true;
      g.mode = 'move';
      g.startTime = Date.now();
      g.maxTouches = 1;
      g.movedDist = 0;
      g.lastX = t.clientX;
      g.lastY = t.clientY;
      setCursorDot({ ...toLocal(t.clientX, t.clientY), mode: 'move' });
    } else if (count >= 2) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;
      g.active = true;
      g.mode = 'scroll';
      g.maxTouches = Math.max(g.maxTouches, 2);
      g.lastX = midX;
      g.lastY = midY;
      setCursorDot({ ...toLocal(midX, midY), mode: 'scroll' });
    }
  };

  const handleTouchMove = (e) => {
    const g = gestureRef.current;
    if (!g.active) return;

    if (e.touches.length === 1 && g.mode === 'move') {
      const t = e.touches[0];
      const rawDx = t.clientX - g.lastX;
      const rawDy = t.clientY - g.lastY;
      g.lastX = t.clientX;
      g.lastY = t.clientY;
      g.movedDist += Math.hypot(rawDx, rawDy);

      pendingMoveRef.current.dx += rawDx * sensRef.current;
      pendingMoveRef.current.dy += rawDy * sensRef.current;
      scheduleFlush();
      setCursorDot({ ...toLocal(t.clientX, t.clientY), mode: 'move' });
    } else if (e.touches.length >= 2) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;
      const rawDx = midX - g.lastX;
      const rawDy = midY - g.lastY;
      g.lastX = midX;
      g.lastY = midY;
      g.mode = 'scroll';
      g.maxTouches = Math.max(g.maxTouches, 2);
      g.movedDist += Math.hypot(rawDx, rawDy);

      // Multiply for crisp Win32 wheel delta (120 per notch)
      pendingScrollRef.current.dx += rawDx * 4 * sensRef.current;
      pendingScrollRef.current.dy += rawDy * 5 * sensRef.current;
      scheduleFlush();
      setCursorDot({ ...toLocal(midX, midY), mode: 'scroll' });
    }
  };

  const handleTouchEnd = (e) => {
    const g = gestureRef.current;
    if (e.touches.length === 1 && g.active) {
      g.mode = 'move';
      g.lastX = e.touches[0].clientX;
      g.lastY = e.touches[0].clientY;
      setCursorDot({ ...toLocal(g.lastX, g.lastY), mode: 'move' });
      return;
    }
    if (e.touches.length > 0) return;

    const elapsed = Date.now() - g.startTime;
    if (g.active && elapsed < 280 && g.movedDist < 12) {
      if (g.maxTouches >= 2) fireClick('right');
      else fireClick('left');
    }

    g.active = false;
    g.mode = 'none';
    setCursorDot(null);
  };

  // Mouse fallback for desktop browser preview testing
  const handleMouseDown = (e) => {
    if (e.nativeEvent.sourceCapabilities?.firesTouchEvents) return;
    if (e.button !== 0 && e.button !== 2) return;
    const g = gestureRef.current;
    g.active = true;
    g.mode = e.shiftKey ? 'scroll' : 'move';
    g.startTime = Date.now();
    g.maxTouches = e.button === 2 ? 2 : 1;
    g.movedDist = 0;
    g.lastX = e.clientX;
    g.lastY = e.clientY;
    setCursorDot({ ...toLocal(e.clientX, e.clientY), mode: g.mode });
  };

  const handleMouseMove = (e) => {
    const g = gestureRef.current;
    if (!g.active || g.pointerId === 'touch') return;
    const rawDx = e.clientX - g.lastX;
    const rawDy = e.clientY - g.lastY;
    g.lastX = e.clientX;
    g.lastY = e.clientY;
    g.movedDist += Math.hypot(rawDx, rawDy);

    if (g.mode === 'scroll') {
      pendingScrollRef.current.dx += rawDx * 4 * sensRef.current;
      pendingScrollRef.current.dy += rawDy * 5 * sensRef.current;
    } else {
      pendingMoveRef.current.dx += rawDx * sensRef.current;
      pendingMoveRef.current.dy += rawDy * sensRef.current;
    }
    scheduleFlush();
    setCursorDot({ ...toLocal(e.clientX, e.clientY), mode: g.mode });
  };

  const handleMouseUp = () => {
    const g = gestureRef.current;
    if (!g.active) return;
    const elapsed = Date.now() - g.startTime;
    if (elapsed < 260 && g.movedDist < 10) {
      fireClick(g.maxTouches >= 2 ? 'right' : 'left');
    }
    g.active = false;
    g.mode = 'none';
    setCursorDot(null);
  };

  const handleWheel = (e) => {
    e.preventDefault();
    pendingScrollRef.current.dx += e.deltaX * 0.8;
    pendingScrollRef.current.dy += -e.deltaY * 1.2;
    scheduleFlush();
  };

  return (
    <div className="touchpad-panel" aria-label="Touchpad controller">
      <ControlGroup title="Pointer speed">
      <div className="sensitivity-bar">
        <span className="sens-label">
          <Gauge size={14} /> Sensitivity
        </span>
        <input
          type="range"
          min="0.5"
          max="3.0"
          step="0.1"
          value={sensitivity}
          onChange={(e) => updateSensitivity(e.target.value)}
          className="sens-slider"
          aria-label="Touchpad sensitivity"
        />
        <span className="sens-value">{sensitivity.toFixed(1)}x</span>
      </div>

      </ControlGroup>
      <div
        ref={surfaceRef}
        className={`gesture-surface ${cursorDot ? 'is-active' : ''}`}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={() => {
          gestureRef.current.active = false;
          setCursorDot(null);
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
          pendingMoveRef.current = { dx: 0, dy: 0 };
          pendingScrollRef.current = { dx: 0, dy: 0 };
        }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
        onContextMenu={(e) => e.preventDefault()}
        role="application"
        aria-label="Gesture Touchpad Area"
      >
        <div className="gesture-hint">
          <MousePointer2 size={22} />
          <span>Drag to move · Tap to click</span>
          <span className="gesture-sub">2-finger drag to scroll · 2-finger tap right-click</span>
        </div>

        {cursorDot && (
          <div
            className={`touch-dot ${cursorDot.mode === 'scroll' ? 'dot-scroll' : ''}`}
            style={{ transform: `translate(${cursorDot.x - 18}px, ${cursorDot.y - 18}px)` }}
          />
        )}
      </div>

      <div className="mouse-buttons">
        <button
          type="button"
          className={`mouse-btn ${pressedBtn === 'left' ? 'is-pressed' : ''}`}
          onClick={() => fireClick('left')}
        >
          Left Click
        </button>
        <button
          type="button"
          className={`mouse-btn ${pressedBtn === 'right' ? 'is-pressed' : ''}`}
          onClick={() => fireClick('right')}
        >
          Right Click
        </button>
      </div>
    </div>
  );
}
