import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

const apps = {
  win32: { Terminal: ['wt.exe'], Explorer: ['explorer.exe'], Notepad: ['notepad.exe'], Calculator: ['calc.exe'] },
  darwin: { Terminal: ['open','-a','Terminal'], Finder: ['open','-a','Finder'], Calculator: ['open','-a','Calculator'] },
  linux: { Terminal: ['x-terminal-emulator'], Files: ['xdg-open', '.'], Calculator: ['gnome-calculator'] }
}[process.platform] || {};

if (process.platform === 'win32') {
  const { LOCALAPPDATA, ProgramFiles } = process.env;
  const roots = [ProgramFiles, process.env['ProgramFiles(x86)'], LOCALAPPDATA].filter(Boolean);
  const chrome = roots.map(root => join(root, 'Google/Chrome/Application/chrome.exe')).find(existsSync);
  const vscode = [LOCALAPPDATA && join(LOCALAPPDATA, 'Programs'), ProgramFiles]
    .filter(Boolean).map(root => join(root, 'Microsoft VS Code/Code.exe')).find(existsSync);
  if (chrome) apps.Chrome = [chrome];
  if (vscode) apps['VS Code'] = [vscode];
  if (!LOCALAPPDATA || !existsSync(join(LOCALAPPDATA, 'Microsoft/WindowsApps/wt.exe'))) {
    apps.Terminal = ['powershell.exe', '-NoProfile'];
  }
}

export const appNames = Object.keys(apps);
export async function launch(name) {
  const action = 'launch';
  if (!appNames.includes(name)) return { action, ok: false, message: 'Unknown app' };
  const [file, ...args] = apps[name];
  const ok = await new Promise(resolve => {
    const child = spawn(file, args, { detached: true, stdio: 'ignore', shell: false });
    child.once('error', () => resolve(false));
    child.once('spawn', () => { child.unref(); resolve(true); });
  });
  return { action, ok, message: ok ? 'Opening ' + name : 'Could not start ' + name };
}

