import media from 'nosleep.js/src/media.js';

// Plain HTTP on the LAN often lacks navigator.wakeLock. Use a muted,
// inline clip in that case and stop it whenever the clock is hidden.
export function keepClockAwake() {
  if (window.LumaDevice) {
    window.LumaDevice.clock(true);
    return () => window.LumaDevice.clock(false);
  }
  let lock, video, generation = 0;

  function stop() {
    generation++;
    lock?.release().catch(() => {});
    lock = null;
    video?.pause();
    video?.remove();
    video = null;
  }

  async function sync() {
    stop();
    if (document.hidden) return;
    const current = generation;
    if (navigator.wakeLock?.request) {
      try {
        const pending = await navigator.wakeLock.request('screen');
        if (current !== generation) await pending.release();
        else lock = pending;
        return;
      } catch { /* Try inline playback if the browser declined the lock. */ }
    }
    if (current !== generation) return;
    video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.loop = true;
    video.disablePictureInPicture = true;
    video.setAttribute('aria-hidden', 'true');
    video.className = 'clock-awake';
    video.src = video.canPlayType('video/webm; codecs="vp8"') ? media.webm : media.mp4;
    document.querySelector('.clock-view')?.appendChild(video);
    video.play().catch(() => {});
  }

  sync();
  document.addEventListener('visibilitychange', sync);
  return () => {
    document.removeEventListener('visibilitychange', sync);
    stop();
  };
}
