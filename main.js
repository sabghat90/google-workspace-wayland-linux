const {
  app,
  BaseWindow,
  BrowserWindow,
  Menu,
  Tray,
  WebContentsView,
  desktopCapturer,
  dialog,
  ipcMain,
  nativeImage,
  powerSaveBlocker,
  screen,
  session,
  shell,
} = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const WORKSPACE_APPS = {
  gmail: { label: 'Gmail', url: 'https://mail.google.com/' },
  calendar: { label: 'Calendar', url: 'https://calendar.google.com/' },
  drive: { label: 'Drive', url: 'https://drive.google.com/' },
  docs: { label: 'Docs', url: 'https://docs.google.com/document/' },
  sheets: { label: 'Sheets', url: 'https://docs.google.com/spreadsheets/' },
  meet: { label: 'Meet', url: 'https://meet.google.com/' },
};

const ICON_PATH = path.join(__dirname, 'assets', 'icon.png');
const IS_SNAP = Boolean(process.env.SNAP);
const LAUNCH_SCRIPT = path.join(__dirname, 'launch.sh');
const STATE_PATH = path.join(app.getPath('userData'), 'window-state.json');
const AUTOSTART_DIR = path.join(os.homedir(), '.config', 'autostart');
const AUTOSTART_FILE = path.join(AUTOSTART_DIR, 'google-workspace-wayland.desktop');

if (process.platform === 'linux') {
  if (process.env.WAYLAND_DISPLAY || process.env.XDG_SESSION_TYPE === 'wayland') {
    app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
  }
  app.commandLine.appendSwitch('enable-features', 'WebRTCPipeWireCapturer');
  app.commandLine.appendSwitch('enable-webrtc-pipewire-capturer');
}

const ALLOWED_HOST_SUFFIXES = [
  'google.com',
  'googleapis.com',
  'googleusercontent.com',
  'gstatic.com',
  'youtube.com',
];
const ALLOWED_PERMISSIONS = new Set([
  'media',
  'display-capture',
  'notifications',
  'clipboard-read',
  'clipboard-sanitized-write',
  'fullscreen',
  'openExternal',
]);

const TITLEBAR_HEIGHT = 38;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 0.1;

let mainWindow = null;
let titlebarView = null;
let appView = null;
const tabViews = new Map();
const tabHibernateTimers = new Map();
const tabLastUrls = new Map();
const TAB_HIBERNATE_MS = 10 * 60 * 1000;
const PINNED_TABS = new Set(['gmail']);
let tray = null;
let baseTrayIcon = null;
let badgeTrayIcon = null;
let isQuitting = false;
let activeApp = 'gmail';
let alwaysOnTop = false;
let keepAwake = false;
let startMinimized = false;
let zoomFactor = 1.0;
let unreadCount = 0;
let sleepBlockerId = null;

function isAllowedUrl(urlString) {
  if (!urlString) return false;
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_HOST_SUFFIXES.some((s) => host === s || host.endsWith('.' + s));
  } catch {
    return false;
  }
}

function loadState() {
  try {
    const d = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
    const z = Number(d.zoomFactor);
    return {
      width: Number(d.width) || 1320,
      height: Number(d.height) || 840,
      x: typeof d.x === 'number' ? d.x : undefined,
      y: typeof d.y === 'number' ? d.y : undefined,
      maximized: Boolean(d.maximized),
      activeApp: WORKSPACE_APPS[d.activeApp] ? d.activeApp : 'gmail',
      alwaysOnTop: Boolean(d.alwaysOnTop),
      keepAwake: Boolean(d.keepAwake),
      startMinimized: Boolean(d.startMinimized),
      zoomFactor: Number.isFinite(z) ? Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z)) : 1.0,
    };
  } catch {
    return { width: 1320, height: 840, maximized: false, activeApp: 'gmail', alwaysOnTop: false, keepAwake: false, startMinimized: false, zoomFactor: 1.0 };
  }
}

function saveState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    const bounds = mainWindow.getNormalBounds();
    fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
    fs.writeFileSync(STATE_PATH, JSON.stringify({ ...bounds, maximized: mainWindow.isMaximized(), activeApp, alwaysOnTop, keepAwake, startMinimized, zoomFactor: Math.round(zoomFactor * 100) / 100 }, null, 2));
  } catch (err) {
    console.error('[google-workspace-wayland] saveState failed:', err.message);
  }
}

function setKeepAwake(enabled) {
  keepAwake = Boolean(enabled);
  if (keepAwake) {
    if (sleepBlockerId === null || !powerSaveBlocker.isStarted(sleepBlockerId)) sleepBlockerId = powerSaveBlocker.start('prevent-display-sleep');
  } else if (sleepBlockerId !== null) {
    if (powerSaveBlocker.isStarted(sleepBlockerId)) powerSaveBlocker.stop(sleepBlockerId);
    sleepBlockerId = null;
  }
  saveState(); buildAppMenu(); updateTrayMenu();
}

function setAlwaysOnTop(enabled) {
  alwaysOnTop = Boolean(enabled);
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setAlwaysOnTop(alwaysOnTop);
  saveState(); sendTitlebarState(); buildAppMenu(); updateTrayMenu();
}

function createTabView(key) {
  const view = new WebContentsView({
    webPreferences: { partition: 'persist:google-workspace', contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true, backgroundThrottling: true },
  });
  view.webContents.on('did-finish-load', () => { view.webContents.setZoomFactor(zoomFactor); if (view === appView) { scheduleLayout(); sendTitlebarState(); } });
  view.webContents.on('did-navigate', () => { if (view === appView) sendTitlebarState(); });
  view.webContents.on('did-navigate-in-page', () => { if (view === appView) sendTitlebarState(); });
  view.webContents.on('page-title-updated', (_e, t) => { const c = t || 'Google Workspace'; if (view === appView && mainWindow && !mainWindow.isDestroyed()) mainWindow.setTitle(c); if (key === 'gmail' || view === appView) updateUnreadIndicator(c); });
  view.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown' || (!i.control && !i.meta)) return;
    if (i.key === '=' || i.key === '+') { e.preventDefault(); applyZoom(zoomFactor + ZOOM_STEP); }
    else if (i.key === '-') { e.preventDefault(); applyZoom(zoomFactor - ZOOM_STEP); }
    else if (i.key === '0') { e.preventDefault(); applyZoom(1.0); }
    else if (/^[1-9]$/.test(i.key)) { const keys = Object.keys(WORKSPACE_APPS); const target = keys[Number(i.key) - 1]; if (target) { e.preventDefault(); switchWorkspaceApp(target); } }
  });
  view.webContents.setUserAgent(view.webContents.getUserAgent().replace(/\sElectron\/[^\s]+/i, '').replace(/\sgoogle-workspace-wayland\/[^\s]+/i, '').trim());
  view.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedUrl(url)) {
      if (/accounts\.google\.com\/(o\/oauth2|gsi\/|signin\/|AccountChooser)/i.test(url)) {
        return { action: 'allow' };
      }
      const matchTab = /mail\.google\.com/i.test(url) ? 'gmail'
        : /calendar\.google\.com/i.test(url) ? 'calendar'
        : /drive\.google\.com/i.test(url) ? 'drive'
        : /docs\.google\.com\/spreadsheets/i.test(url) ? 'sheets'
        : /docs\.google\.com\/document/i.test(url) ? 'docs'
        : /meet\.google\.com/i.test(url) ? 'meet'
        : null;
      if (matchTab) {
        switchWorkspaceApp(matchTab);
        const tv = tabViews.get(matchTab);
        if (tv && !tv.webContents.isDestroyed()) tv.webContents.loadURL(url);
      } else {
        view.webContents.loadURL(url);
      }
      return { action: 'deny' };
    }
    shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });
  mainWindow.contentView.addChildView(view);
  tabViews.set(key, view);
  view.webContents.loadURL(tabLastUrls.get(key) || WORKSPACE_APPS[key].url);
  return view;
}

function clearHibernateTimer(key) {
  const t = tabHibernateTimers.get(key);
  if (t) { clearTimeout(t); tabHibernateTimers.delete(key); }
}

function hibernateTab(key) {
  clearHibernateTimer(key);
  if (key === activeApp || PINNED_TABS.has(key)) return;
  const view = tabViews.get(key);
  if (!view) return;
  tabViews.delete(key);
  try {
    if (!view.webContents.isDestroyed()) {
      const currentUrl = view.webContents.getURL();
      if (currentUrl && isAllowedUrl(currentUrl)) tabLastUrls.set(key, currentUrl);
    }
  } catch {}
  try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.contentView.removeChildView(view); } catch {}
  try { if (!view.webContents.isDestroyed()) view.webContents.close(); } catch {}
}

function showTabView(key) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  clearHibernateTimer(key);
  const view = tabViews.has(key) ? tabViews.get(key) : createTabView(key);
  appView = view;
  for (const [k, v] of tabViews.entries()) {
    if (v && !v.webContents.isDestroyed()) v.setVisible(k === key);
    if (k !== key && !PINNED_TABS.has(k) && !tabHibernateTimers.has(k)) {
      tabHibernateTimers.set(k, setTimeout(() => hibernateTab(k), TAB_HIBERNATE_MS));
    }
  }
  scheduleLayout();
}

function switchWorkspaceApp(key) {
  if (!WORKSPACE_APPS[key]) return;
  activeApp = key;
  showTabView(key);
  saveState(); sendTitlebarState(); buildAppMenu(); updateTrayMenu();
}

function applyZoom(nextZoom) {
  zoomFactor = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(nextZoom * 100) / 100));
  for (const v of tabViews.values()) {
    if (v && !v.webContents.isDestroyed()) v.webContents.setZoomFactor(zoomFactor);
  }
  saveState();
}

function buildBadgeIcon(icon24) {
  const { width: w, height: h } = icon24.getSize();
  const bitmap = Buffer.from(icon24.toBitmap());
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dist = Math.hypot(x - (w - 5), y - 5);
      if (dist <= 4.6) {
        const i = (y * w + x) * 4;
        if (dist <= 3.5) { bitmap[i] = 0x35; bitmap[i + 1] = 0x39; bitmap[i + 2] = 0xe5; bitmap[i + 3] = 0xff; }
        else { bitmap[i] = 0x1f; bitmap[i + 1] = 0x1f; bitmap[i + 2] = 0x1f; bitmap[i + 3] = 0xff; }
      }
    }
  }
  return nativeImage.createFromBitmap(bitmap, { width: w, height: h });
}

function updateUnreadIndicator(title) {
  const m = typeof title === 'string' ? title.match(/\((\d+)\)/) : null;
  const next = m ? parseInt(m[1], 10) : 0;
  if (next === unreadCount) return;
  unreadCount = next;
  if (!tray) return;
  tray.setToolTip(unreadCount > 0 ? `Google Workspace — ${unreadCount} unread` : 'Google Workspace');
  tray.setImage(unreadCount > 0 && badgeTrayIcon ? badgeTrayIcon : baseTrayIcon);
}

async function clearCacheAndReset() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const res = await dialog.showMessageBox(mainWindow, {
    type: 'warning', buttons: ['Cancel', 'Clear & Reload'], defaultId: 0, cancelId: 0,
    title: 'Clear Cache & Sign Out', message: 'Reset Google Workspace session and cache?',
  });
  if (res.response !== 1) return;
  const s = session.fromPartition('persist:google-workspace');
  await s.clearStorageData({ storages: ['cookies', 'localstorage', 'serviceworkers', 'cachestorage', 'indexeddb'] });
  await s.clearCache();
  unreadCount = 0;
  if (appView && !appView.webContents.isDestroyed()) appView.webContents.loadURL(WORKSPACE_APPS[activeApp].url);
}

function sendTitlebarState() {
  if (!titlebarView || titlebarView.webContents.isDestroyed()) return;
  const nav = appView && !appView.webContents.isDestroyed() ? appView.webContents.navigationHistory : null;
  titlebarView.webContents.send('window:state', {
    canGoBack: nav ? nav.canGoBack() : false,
    canGoForward: nav ? nav.canGoForward() : false,
    activeApp,
    alwaysOnTop,
  });
}

function configurePermissionsAndMedia(targetSession) {
  targetSession.setPermissionCheckHandler((_wc, permission, origin) => ALLOWED_PERMISSIONS.has(permission) && (!origin || isAllowedUrl(origin)));
  targetSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    const origin = details?.requestingUrl || wc?.getURL() || '';
    callback(ALLOWED_PERMISSIONS.has(permission) && (!origin || isAllowedUrl(origin)));
  });
  targetSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 400, height: 240 } });
      if (!sources || sources.length === 0) return callback({});
      callback({ video: sources[0] });
    } catch (err) {
      console.error('[google-workspace-wayland] Display media failed:', err);
      callback({});
    }
  });
}

function buildAppMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([{
    label: 'Workspace',
    submenu: [
      ...Object.entries(WORKSPACE_APPS).map(([k, v]) => ({ label: v.label, type: 'radio', checked: activeApp === k, click: () => switchWorkspaceApp(k) })),
      { type: 'separator' },
      { label: 'Always on top', type: 'checkbox', checked: alwaysOnTop, click: (i) => setAlwaysOnTop(i.checked) },
      { label: 'Keep screen awake', type: 'checkbox', checked: keepAwake, click: (i) => setKeepAwake(i.checked) },
      { type: 'separator' },
      { label: 'Zoom In', accelerator: 'CmdOrCtrl+=', click: () => applyZoom(zoomFactor + ZOOM_STEP) },
      { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: () => applyZoom(zoomFactor - ZOOM_STEP) },
      { label: 'Reset Zoom', accelerator: 'CmdOrCtrl+0', click: () => applyZoom(1.0) },
      { type: 'separator' },
      { label: 'Clear Cache & Sign Out...', click: clearCacheAndReset },
      { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: () => appView && appView.webContents.reload() },
      { label: 'Quit', accelerator: 'CmdOrCtrl+Q', click: () => { isQuitting = true; app.quit(); } },
    ],
  }, { role: 'editMenu' }, { role: 'windowMenu' }]));
}

function updateTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show Google Workspace', click: () => mainWindow && (mainWindow.show(), mainWindow.focus()) },
    { label: 'Apps', submenu: Object.entries(WORKSPACE_APPS).map(([k, v]) => ({ label: v.label, type: 'radio', checked: activeApp === k, click: () => switchWorkspaceApp(k) })) },
    { type: 'separator' },
    { label: 'Always on top', type: 'checkbox', checked: alwaysOnTop, click: (i) => setAlwaysOnTop(i.checked) },
    { label: 'Keep screen awake', type: 'checkbox', checked: keepAwake, click: (i) => setKeepAwake(i.checked) },
    { type: 'separator' },
    { label: 'Reload', click: () => appView && appView.webContents.reload() },
    { label: 'Clear Cache & Sign Out...', click: clearCacheAndReset },
    { type: 'separator' },
    { label: 'Quit', click: () => { isQuitting = true; app.quit(); } },
  ]));
}

function createTray() {
  try {
    baseTrayIcon = nativeImage.createFromPath(ICON_PATH).resize({ width: 24, height: 24 });
    badgeTrayIcon = buildBadgeIcon(baseTrayIcon);
    tray = new Tray(baseTrayIcon);
    tray.setToolTip('Google Workspace');
    tray.on('click', () => mainWindow && (mainWindow.isVisible() ? mainWindow.hide() : (mainWindow.show(), mainWindow.focus())));
    updateTrayMenu();
  } catch (err) {
    console.warn('[google-workspace-wayland] Tray unavailable:', err.message);
  }
}

function layoutViews() {
  if (!mainWindow || mainWindow.isDestroyed() || !titlebarView || !appView) return;
  const { width, height } = mainWindow.getContentBounds();
  titlebarView.setBounds({ x: 0, y: 0, width: Math.max(0, width), height: TITLEBAR_HEIGHT });
  appView.setBounds({ x: 0, y: TITLEBAR_HEIGHT, width: Math.max(0, width), height: Math.max(0, height - TITLEBAR_HEIGHT) });
}
const scheduleLayout = () => { layoutViews(); setTimeout(layoutViews, 50); setTimeout(layoutViews, 150); };

function clampToWorkArea(state) {
  const wa = screen.getPrimaryDisplay().workArea;
  const width = Math.min(state.width, wa.width);
  const height = Math.min(state.height, wa.height);
  const x = (typeof state.x === 'number' && state.x >= wa.x && state.x + width <= wa.x + wa.width) ? state.x : wa.x + Math.round((wa.width - width) / 2);
  const y = (typeof state.y === 'number' && state.y >= wa.y && state.y + height <= wa.y + wa.height) ? state.y : wa.y + Math.round((wa.height - height) / 2);
  return { ...state, width, height, x, y };
}

function createMainWindow() {
  const state = clampToWorkArea(loadState());
  activeApp = state.activeApp; alwaysOnTop = state.alwaysOnTop; keepAwake = state.keepAwake; startMinimized = state.startMinimized; zoomFactor = state.zoomFactor;
  configurePermissionsAndMedia(session.fromPartition('persist:google-workspace'));

  mainWindow = new BaseWindow({ width: state.width, height: state.height, x: state.x, y: state.y, minWidth: 820, minHeight: 580, title: 'Google Workspace', icon: ICON_PATH, backgroundColor: '#1f1f1f', frame: false, show: !process.argv.includes('--minimized') });
  if (alwaysOnTop) mainWindow.setAlwaysOnTop(true);
  if (keepAwake) sleepBlockerId = powerSaveBlocker.start('prevent-display-sleep');

  titlebarView = new WebContentsView({ webPreferences: { contextIsolation: true, nodeIntegration: false, preload: path.join(__dirname, 'titlebar-preload.js') } });
  mainWindow.contentView.addChildView(titlebarView);
  showTabView(activeApp);
  titlebarView.webContents.loadFile(path.join(__dirname, 'titlebar.html'));

  ['window:minimize', 'window:toggle-maximize', 'window:close', 'window:toggle-always-on-top', 'nav:back', 'nav:forward', 'nav:reload', 'nav:open-external', 'ws:switch'].forEach((c) => ipcMain.removeAllListeners(c));
  ipcMain.on('window:minimize', () => mainWindow && !mainWindow.isDestroyed() && mainWindow.minimize());
  ipcMain.on('window:toggle-maximize', () => mainWindow && !mainWindow.isDestroyed() && (mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize()));
  ipcMain.on('window:close', () => mainWindow && !mainWindow.isDestroyed() && mainWindow.close());
  ipcMain.on('window:toggle-always-on-top', () => setAlwaysOnTop(!alwaysOnTop));
  ipcMain.on('nav:back', () => appView && appView.webContents.navigationHistory.canGoBack() && appView.webContents.navigationHistory.goBack());
  ipcMain.on('nav:forward', () => appView && appView.webContents.navigationHistory.canGoForward() && appView.webContents.navigationHistory.goForward());
  ipcMain.on('nav:reload', () => appView && appView.webContents.reload());
  ipcMain.on('nav:open-external', () => { const u = appView && !appView.webContents.isDestroyed() ? appView.webContents.getURL() : ''; if (u && /^https?:\/\//i.test(u)) shell.openExternal(u).catch(() => {}); });
  ipcMain.on('ws:switch', (_e, k) => switchWorkspaceApp(k));

  const sendMaxState = () => titlebarView && !titlebarView.webContents.isDestroyed() && mainWindow && !mainWindow.isDestroyed() && titlebarView.webContents.send('window:maximized', mainWindow.isMaximized());
  ['maximize', 'unmaximize'].forEach((ev) => mainWindow.on(ev, () => { scheduleLayout(); sendMaxState(); }));
  ['restore', 'show', 'enter-full-screen', 'leave-full-screen'].forEach((ev) => mainWindow.on(ev, scheduleLayout));
  ['resize', 'resized'].forEach((ev) => mainWindow.on(ev, () => { scheduleLayout(); saveState(); }));
  mainWindow.on('move', saveState);
  mainWindow.once('ready-to-show', scheduleLayout);
  mainWindow.on('close', (e) => { saveState(); if (!isQuitting && tray) { e.preventDefault(); mainWindow.hide(); } });

  titlebarView.webContents.once('did-finish-load', () => { scheduleLayout(); sendMaxState(); sendTitlebarState(); });

  if (state.maximized && !process.argv.includes('--minimized')) mainWindow.maximize();
  buildAppMenu(); createTray();
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => mainWindow && (mainWindow.isMinimized() && mainWindow.restore(), mainWindow.show(), mainWindow.focus()));
  app.whenReady().then(() => { app.setAppUserModelId('local.google-workspace-wayland'); createMainWindow(); });
  app.on('before-quit', () => { isQuitting = true; saveState(); if (sleepBlockerId !== null && powerSaveBlocker.isStarted(sleepBlockerId)) powerSaveBlocker.stop(sleepBlockerId); });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
