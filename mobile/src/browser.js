const browsers = new Set([
  'chrome', 'googlechrome', 'chromium', 'msedge', 'microsoftedge', 'firefox',
  'opera', 'operagx', 'brave', 'bravebrowser', 'vivaldi', 'safari', 'arc',
  'zen', 'zenbrowser', 'librewolf', 'waterfox', 'floorp', 'duckduckgo', 'torbrowser',
]);

export function isBrowser(app = '') {
  return browsers.has(app.toLowerCase().replace(/\.exe$/, '').replace(/[ ._-]/g, ''));
}
