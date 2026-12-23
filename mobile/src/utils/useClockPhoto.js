import { useEffect, useState } from 'react';

// Store only the selected file in this browser, separate from connection data.
function photoStore(file) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('pocketdeck-background', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('photos');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('photos', file === undefined ? 'readonly' : 'readwrite');
      const store = tx.objectStore('photos');
      const request = file === undefined ? store.get('clock')
        : file === null ? store.delete('clock') : store.put(file, 'clock');
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}

export function useClockPhoto() {
  const [photo, setPhoto] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    photoStore().then(file => {
      if (!cancelled && file) setPhoto(URL.createObjectURL(file));
    }).catch(() => {}).finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, []);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);

  async function save(file) {
    setError('');
    setBusy(true);
    let url;
    try {
      if (file) {
        if (!/^image\/(jpeg|png|webp|avif|heic|heif)$/.test(file.type)) {
          setError('Choose a photo in JPEG, PNG, WebP, AVIF or HEIC format.');
          return false;
        }
        url = URL.createObjectURL(file);
        const image = new Image();
        image.src = url;
        await image.decode();
      }
      await photoStore(file);
      setPhoto(url || '');
      return true;
    } catch {
      if (url) URL.revokeObjectURL(url);
      setError(file ? 'Could not save this photo. Try a smaller JPEG or PNG.' : 'Could not remove this photo.');
      return false;
    } finally { setBusy(false); }
  }
  return { photo, busy, error, save };
}
