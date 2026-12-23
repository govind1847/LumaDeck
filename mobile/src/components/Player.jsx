import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, SkipBack, SkipForward, VolumeX, Volume2 } from 'lucide-react';

export function HomeTime() {
  const [date, setDate] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setDate(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <div className="home-time">
    <time>{date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}</time>
    <span>{date.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}</span>
  </div>;
}

function Wave({ mode }) {
  const ref = useRef(null);
  useEffect(() => {
    const bars = Array.from(ref.current.children);
    const levels = Array(bars.length).fill(0);
    function draw() {
      bars.forEach((bar, i) => {
        bar.style.transform = mode === 'Dots'
          ? `translateY(${levels[i] * (i % 2 ? 42 : -42)}%)`
          : `scaleY(${0.07 + 0.93 * levels[i]})`;
      });
    }
    draw();
    let idle;
    function sample(event) {
      clearTimeout(idle);
      idle = setTimeout(() => { levels.fill(0); draw(); }, 900);
      levels.shift();
      levels.push(Math.min(100, Math.max(0, event.detail)) / 100);
      draw();
    }
    window.addEventListener('deck-level', sample);
    return () => {
      clearTimeout(idle);
      window.removeEventListener('deck-level', sample);
    };
  }, [mode]);
  return <div ref={ref} className={`wave wave-${mode}`} aria-hidden="true">
    {Array.from({ length: 42 }, (_, i) => <i key={i} />)}
  </div>;
}

export function Player({ media, volume, send, visualizer = 'Wave' }) {
  const [draft, setDraft] = useState(null);
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);
  const level = draft ?? volume;
  function change(event) {
    const value = Number(event.target.value);
    setDraft(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      send({ action: 'volume_set', value });
      timer.current = setTimeout(() => setDraft(null), 1600);
    }, 70);
  }
  return <section className="player" aria-label="Laptop audio">
    <div className="track-state">{media.playing ? 'Now playing' : media.title ? 'Paused' : 'Laptop audio'}</div>
    <div className="track-name">{media.title || (media.playing ? 'Playing on your laptop' : 'No track selected')}</div>
    <div className="track-artist">{media.artist || (media.title ? '' : 'Control playback from here')}</div>
    {visualizer !== 'Off' && <Wave mode={visualizer} />}
    <div className="player-actions">
      <button aria-label="Previous track" onClick={() => send({action:'media_prev'})}><SkipBack /></button>
      <button className="play-main" aria-label={media.playing ? 'Pause' : 'Play'} onClick={() => send({action:'media_play_pause'})}>
        {media.playing ? <Pause /> : <Play />}
      </button>
      <button aria-label="Next track" onClick={() => send({action:'media_next'})}><SkipForward /></button>
    </div>
    <div className="player-volume">
      <button aria-label="Toggle mute" onClick={() => send({action:'media_mute'})}>{level === 0 ? <VolumeX /> : <Volume2 />}</button>
      <input aria-label="Laptop volume" type="range" min="0" max="100" value={level ?? 0} onChange={change} />
      <output>{level == null ? '—' : level + '%'}</output>
    </div>
  </section>;
}
