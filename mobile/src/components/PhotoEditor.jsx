import React, { useEffect, useRef, useState } from 'react';

export const defaults = { brightness: 50, blur: 0, zoom: 1, x: .5, y: .5 };
const key = 'pocketdeck-clock-crop';
const clamp = n => Math.min(1, Math.max(0, n));

export function usePhotoSettings() {
  const [settings, update] = useState(() => {
    try { return { ...defaults, ...JSON.parse(localStorage.getItem(key)) }; }
    catch { return defaults; }
  });
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(settings)); } catch {}
  }, [settings]);
  return [settings, update];
}

// Position is a fraction of the available crop on each axis. The same
// framing works in the small preview and the rotated fullscreen container.
export function Wallpaper({ photo, settings }) {
  const { x, y, zoom, brightness, blur } = settings;
  return <div className="photo-layer" aria-hidden="true">
    <img src={photo} alt="" draggable={false} style={{
      width: zoom * 100 + '%', height: zoom * 100 + '%',
      left: (1 - zoom) * x * 100 + '%', top: (1 - zoom) * y * 100 + '%',
      objectPosition: x * 100 + '% ' + y * 100 + '%',
      filter: 'brightness(' + brightness + '%) blur(' + blur / 4 + 'cqh)',
    }} />
  </div>;
}

export function PhotoEditor({ photo, settings, update }) {
  const start = useRef(null);
  const [ratio, setRatio] = useState(16/9);
  useEffect(() => {
    function measure() {
      const { width, height } = window.screen;
      if (width && height) setRatio(Math.max(width, height) / Math.min(width, height));
    }
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  function begin(e) {
    const box = e.currentTarget;
    const img = box.querySelector('img');
    if (!img.naturalWidth || !e.isPrimary) return;
    const { width, height } = box.getBoundingClientRect();
    const scale = Math.max(width / img.naturalWidth, height / img.naturalHeight) * settings.zoom;
    start.current = { left:e.clientX, top:e.clientY, x:settings.x, y:settings.y,
      dx:img.naturalWidth * scale - width, dy:img.naturalHeight * scale - height };
    box.setPointerCapture(e.pointerId);
  }
  function move(e) {
    const s = start.current;
    if (!s || !e.isPrimary || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    update(prev => ({ ...prev,
      x:s.dx > .5 ? clamp(s.x - (e.clientX - s.left) / s.dx) : s.x,
      y:s.dy > .5 ? clamp(s.y - (e.clientY - s.top) / s.dy) : s.y,
    }));
  }
  return <details className="photo-edit" open>
    <summary>Adjust photo</summary>
    <div className="photo-preview" style={{ aspectRatio: ratio }}
      onPointerDown={begin} onPointerMove={move} onLostPointerCapture={() => { start.current = null; }}>
      <Wallpaper photo={photo} settings={settings} />
      <strong>12:45</strong><span>◀　Ⅱ　▶</span>
    </div>
    <small>Drag to reposition. Zoom in for more room to move.</small>
    {[
      ['brightness','Brightness',10,150,1,'%'],
      ['blur','Blur',0,24,1,''],
      ['zoom','Zoom',1,4,.05,'×'],
    ].map(([id,title,min,max,step,unit]) => (
      <label key={id}>{title}
        <input type="range" min={min} max={max} step={step} value={settings[id]}
          onChange={e => update({ ...settings, [id]: Number(e.target.value) })} />
        <output>{settings[id]}{unit}</output>
      </label>
    ))}
    <button onClick={() => update(defaults)}>Reset adjustments</button>
  </details>;
}
