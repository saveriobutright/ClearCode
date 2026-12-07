import { app, BrowserWindow, dialog, protocol, session } from 'electron';
import { execFile } from 'node:child_process';
import { release } from 'node:os';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { readAppAsset } from '../app-assets.mjs';

const scheme = 'clearcode';
const host = 'app';
const workspace = `${scheme}://${host}/workspace`;
const windowsBuild = Number(release().split('.')[2]);
const run = promisify(execFile);

async function enableBackdrop(window) {
  if (process.platform !== 'win32') return false;
  if (windowsBuild >= 22621) {
    window.setBackgroundMaterial('acrylic');
  } else {
    const handle = window.getNativeWindowHandle().readBigUInt64LE().toString(16);
    const helper = fileURLToPath(new URL('./windows-backdrop.exe', import.meta.url));
    try { await run(helper, [handle, String(process.pid)], { windowsHide: true, timeout: 2000 }); }
    catch (error) {
      console.warn('Desktop backdrop unavailable:', error.code);
      return false;
    }
  }
  window.setBackgroundColor('#00000000');
  return true;
}

protocol.registerSchemesAsPrivileged([
  { scheme, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

function isAppUrl(url) {
  const parsed = new URL(url);
  return parsed.protocol === `${scheme}:` && parsed.host === host;
}

app.setAppUserModelId('ClearCode.Desktop');

if (app.requestSingleInstanceLock()) {
  let window;
  app.on('second-instance', () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on('window-all-closed', () => app.quit());

  app.whenReady().then(async () => {
    let backdrop = false;
    protocol.handle(scheme, async request => {
      if (!isAppUrl(request.url)) return new Response(null, { status: 404 });
      const { pathname } = new URL(request.url);
      if (pathname === '/' && request.method === 'GET') return Response.redirect(workspace);
      const { status, headers, body } = await readAppAsset(pathname, request.method);
      const content = headers?.['Content-Type'].startsWith('text/html')
        ? body.toString().replace('<html ', `<html data-desktop data-startup="splash"${backdrop ? ' data-native-backdrop="blur"' : ''} `)
        : body;
      return new Response(content, { status, headers });
    });

    session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => {
      callback(permission === 'fullscreen' && contents === window?.webContents && isAppUrl(contents.getURL()));
    });

    window = new BrowserWindow({
      title: 'ClearCode',
      width: 1400,
      height: 900,
      minWidth: 680,
      minHeight: 500,
      show: false,
      backgroundColor: '#0e171d',
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    backdrop = await enableBackdrop(window);
    window.removeMenu();
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event, url) => {
      if (!isAppUrl(url)) event.preventDefault();
    });
    window.on('closed', () => { window = undefined; });
    window.once('ready-to-show', () => window.show());
    await window.loadURL(workspace);
  }).catch(error => {
    dialog.showErrorBox('ClearCode', error.message);
    app.exit(1);
  });
} else {
  app.quit();
}
