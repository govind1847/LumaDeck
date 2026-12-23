const image = document.querySelector('#feature-image');
const choices = document.querySelectorAll('[data-screen]');
for (const button of choices) button.addEventListener('click', () => {
  choices.forEach(b => b.setAttribute('aria-pressed', String(b === button)));
  image.src = 'assets/' + button.dataset.screen + '.png';
  image.alt = button.firstChild.textContent + ' in LumaDeck';
});
for (let i=0;i<56;i++) {
  const p = document.createElementNS('http://www.w3.org/2000/svg','path');
  const y=i*3.1;
  p.setAttribute('d','M270 '+(610+y)+' C650 '+(860-y*2)+' 650 '+(93+y*2.8)+' 993 '+(352+y*.9)+' S1330 '+(430-y*1.4)+' 1510 '+(69+y*1.65));
  p.setAttribute('opacity', .09+.38*Math.pow(Math.cos(i/18),6));
  document.querySelector('#lines').append(p);
}


// Serve the Windows release in static assets and only save a verified, complete file.
const releaseHash = '3c219c817ee11207f656494085c6a79529a9c32060a2665f74c9a5df9f886931';
const windowsButtons = [...document.querySelectorAll('[data-file="exe"]')];
let downloading = false;
async function downloadWindows(event) {
  event.preventDefault();
  if (downloading) return;
  downloading = true;
  const labels = windowsButtons.map(button => {
    const label = document.createElement('span');
    label.setAttribute('role','status');
    const previous = [...button.childNodes];
    button.replaceChildren(label);
    button.setAttribute('aria-disabled','true');
    return {button, label, previous};
  });
  const status = text => labels.forEach(({label}) => { label.textContent = text; });
  let failed = false;
  try {
    let received = 0;
    status('Downloading Windows…');
    const parts = await Promise.all(Array.from({length: 6}, async (_,i) => {
      const response = await fetch('downloads/' + releaseHash.slice(0,12) + '-' + i + '.part');
      if (!response.ok) throw Error('Download failed');
      const bytes = await response.arrayBuffer();
      received += bytes.byteLength;
      status('Downloading ' + Math.floor(received * 100 / 42253312) + '%');
      return bytes;
    }));
    const file = new Blob(parts, {type:'application/octet-stream'});
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    const hex = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2,'0')).join('');
    if (hex !== releaseHash) throw Error('File check failed');
    const link = document.createElement('a');
    link.download = 'LumaDeck.exe';
    link.href = URL.createObjectURL(file);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href),60000);
    status('Download requested');
  } catch {
    failed = true;
    status('Download failed. Try again');
  } finally {
    setTimeout(() => {
      for (const {button,previous} of labels) {
        button.replaceChildren(...previous);
        button.removeAttribute('aria-disabled');
      }
      downloading = false;
    }, failed ? 3000 : 1600);
  }
}
windowsButtons.forEach(button => button.addEventListener('click', downloadWindows));
