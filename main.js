const { app, BrowserWindow, ipcMain, dialog, Tray, Menu, shell, globalShortcut, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const crypto = require('crypto');
const { execFile } = require('child_process');
const { pathToFileURL } = require('url');
const mm = require('music-metadata');
const iconv = require('iconv-lite');
const { parseLrc } = require('./src/js/lrc-parser');

const AUDIO_EXTS = new Set(['.mp3', '.flac', '.wav', '.m4a', '.aac', '.ogg', '.ape', '.opus', '.wma', '.aiff']);
const THEMES = ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple'];
const THEME_LABELS = { red: '烈焰红', orange: '阳光橙', yellow: '柠檬黄', green: '青草绿', cyan: '碧海青', blue: '经典蓝', purple: '梦幻紫' };

const PANELS = {
  main:           { title: '千千静听',     width: 316, height: 238, x: 140, y: 80,  minWidth: 300, minHeight: 220, defaultShow: true,  skipTaskbar: false },
  playlist:       { title: '播放列表',     width: 316, height: 468, x: 140, y: 326, minWidth: 300, minHeight: 260, defaultShow: true,  skipTaskbar: true },
  lyrics:         { title: '歌词秀',       width: 316, height: 300, x: 466, y: 80,  minWidth: 280, minHeight: 200, defaultShow: false, skipTaskbar: true },
  eq:             { title: '均衡器',       width: 316, height: 404, x: 466, y: 390, minWidth: 300, minHeight: 330, defaultShow: false, skipTaskbar: true },
  manager:        { title: '音乐文件管理', width: 316, height: 430, x: 792, y: 80,  minWidth: 300, minHeight: 300, defaultShow: false, skipTaskbar: true },
  desktopLyrics:  { title: '桌面歌词',     width: 680, height: 72,  x: 300, y: 900, minWidth: 300, minHeight: 48,  defaultShow: false, skipTaskbar: true, alwaysOnTop: true }
};

let isQuitting = false;
let tray = null;
let openFileQueue = [];
const windows = {};
let settings = {};

/* ---------- 全局状态（唯一数据源） ---------- */
const state = {
  queue: [], library: [], folders: [],
  currentIndex: -1, playing: false, time: 0, duration: 0,
  volume: 0.75, muted: false, mode: 'loop',
  theme: 'blue',
  eq: { enabled: false, preamp: 0, bands: [0,0,0,0,0,0,0,0,0,0], preset: 'flat' },
  lyricsRaw: '', lyricsPath: '', lyricsLines: [], lyricOffset: 0,
  desktopLyrics: false,
  listTab: 'playlist', sort: { key: '', asc: true }, filter: '',
  visibility: Object.fromEntries(Object.entries(PANELS).map(([k, v]) => [k, v.defaultShow]))
};

const userData = () => app.getPath('userData');
const settingsPath = () => path.join(userData(), 'settings.json');
const iconCacheDir = () => path.join(userData(), 'music-icons');
const asset = (...p) => path.join(__dirname, 'build', 'assets', ...p);

function loadSettings() {
  try { settings = JSON.parse(fs.readFileSync(settingsPath(), 'utf8')); } catch { settings = {}; }
  state.queue = Array.isArray(settings.queue) ? settings.queue : [];
  state.library = Array.isArray(settings.library) ? settings.library : [];
  state.folders = Array.isArray(settings.folders) ? settings.folders : [];
  state.volume = settings.volume != null ? settings.volume : 0.75;
  state.muted = !!settings.muted;
  state.mode = settings.mode || 'loop';
  state.theme = THEMES.includes(settings.theme) ? settings.theme : 'blue';
  state.eq = Object.assign({}, state.eq, settings.eq || {});
  state.lyricOffset = Number(settings.lyricOffset) || 0;
  state.associations = settings.associations || [];
  state.listTab = settings.listTab || 'playlist';
  // 独立窗口显隐：仅当存在新格式设置时沿用，否则严格按默认（仅主窗口+播放列表）
  if (settings.windowVisibility && typeof settings.windowVisibility === 'object') {
    for (const k of Object.keys(PANELS)) {
      if (typeof settings.windowVisibility[k] === 'boolean') state.visibility[k] = settings.windowVisibility[k];
    }
  }
  state.desktopLyrics = state.visibility.desktopLyrics;
}

function saveSettings(patch) {
  settings = Object.assign({}, settings, patch || {}, {
    queue: state.queue, library: state.library, folders: state.folders,
    volume: state.volume, muted: state.muted, mode: state.mode,
    theme: state.theme, eq: state.eq, lyricOffset: state.lyricOffset,
    associations: state.associations, listTab: state.listTab,
    windowVisibility: state.visibility
  });
  try { fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2), 'utf8'); } catch {}
  return settings;
}
function saveState() { saveSettings({}); }

function sendTo(name, event, data) {
  const win = windows[name];
  if (win && !win.isDestroyed()) win.webContents.send('bus:event', { event, data });
}
function broadcast(event, data, except) {
  for (const name of Object.keys(PANELS)) {
    if (name !== except) sendTo(name, event, data);
  }
}
function snapshot() {
  return {
    queue: state.queue, library: state.library, folders: state.folders,
    currentIndex: state.currentIndex, playing: state.playing,
    time: state.time, duration: state.duration,
    volume: state.volume, muted: state.muted, mode: state.mode,
    theme: state.theme, eq: state.eq,
    lyricsRaw: state.lyricsRaw, lyricsPath: state.lyricsPath, lyricsLines: state.lyricsLines,
    lyricOffset: state.lyricOffset, desktopLyrics: state.desktopLyrics,
    listTab: state.listTab, sort: state.sort, filter: state.filter,
    visibility: state.visibility, associations: state.associations
  };
}

/* ---------- 图标与元数据 ---------- */
function pngToIco(pngBuffer, size = 64) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(1, 4);
  const entry = Buffer.alloc(16);
  entry[0] = size >= 256 ? 0 : size; entry[1] = size >= 256 ? 0 : size;
  entry.writeUInt16LE(1, 4); entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(pngBuffer.length, 8); entry.writeUInt32LE(22, 12);
  return Buffer.concat([header, entry, pngBuffer]);
}

async function generateMusicIcon(filePath) {
  await fsp.mkdir(iconCacheDir(), { recursive: true });
  const key = crypto.createHash('md5').update(filePath.toLowerCase()).digest('hex').slice(0, 16);
  const icoPath = path.join(iconCacheDir(), `${key}.ico`);
  if (fs.existsSync(icoPath)) return icoPath;
  let img = null;
  try {
    const meta = await mm.parseFile(filePath, { duration: false, skipCovers: false });
    const pic = meta.common && meta.common.picture && meta.common.picture[0];
    if (pic && pic.data) {
      img = nativeImage.createFromBuffer(Buffer.from(pic.data));
      if (!img.isEmpty()) img = img.resize({ width: 64, height: 64, quality: 'good' });
    }
  } catch {}
  if (!img || img.isEmpty()) {
    const theme = THEMES.includes(state.theme) ? state.theme : 'blue';
    img = nativeImage.createFromPath(asset(`theme-${theme}.png`)).resize({ width: 64, height: 64 });
  }
  await fsp.writeFile(icoPath, pngToIco(img.toPNG(), 64));
  return icoPath;
}

async function readMeta(filePath) {
  const st = await fsp.stat(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const base = repairText(path.basename(filePath, ext));
  let info = {
    path: filePath, name: repairText(path.basename(filePath)), title: base, artist: '', album: '',
    duration: 0, bitrate: 0, sampleRate: 0, channels: 0,
    format: ext.replace('.', '').toUpperCase(), size: st.size, icon: ''
  };
  try {
    const m = await mm.parseFile(filePath, { duration: true, skipCovers: true });
    const c = m.common || {}, f = m.format || {};
    info = Object.assign(info, {
      title: repairText(c.title) || base,
      artist: repairText(Array.isArray(c.artists) && c.artists.length ? c.artists.join(', ') : (c.artist || '')),
      album: repairText(c.album || ''),
      duration: Number(f.duration) || 0,
      bitrate: Math.round((f.bitrate || 0) / 1000),
      sampleRate: f.sampleRate || 0,
      channels: f.numberOfChannels || 0,
      format: (f.container || ext.replace('.', '')).toUpperCase()
    });
  } catch {}
  try { info.icon = await generateMusicIcon(filePath); } catch {}
  return info;
}

async function scanFolderRecursive(dir, out = [], depth = 0) {
  if (depth > 8) return out;
  let entries;
  try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (!ent.name.startsWith('.')) await scanFolderRecursive(full, out, depth + 1);
    } else if (AUDIO_EXTS.has(path.extname(ent.name).toLowerCase())) out.push(full);
  }
  return out;
}

function decodeLrcBuffer(buf) {
  if (buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) return buf.slice(3).toString('utf8');
  const decoded = buf.toString('utf8');
  if (!decoded.includes('\uFFFD')) return decoded;
  try { return iconv.decode(buf, 'gbk'); } catch { return decoded; }
}

// 修复 ID3v1 / 旧版标签中 GBK(或 UTF-8) 中文被按 ISO-8859-1/Latin-1 解码造成的乱码
// 例：GBK "只要有你" 被误读为 "Ö»ÒªÓÐÄã"，此处按 latin1 还原原始字节再用正确编码重解
const HAS_CJK = /[\u3400-\u9FFF\uF900-\uFAFF]/;
function decodeGbkStrict(buf) {
  let out = '', i = 0, cjk = 0;
  while (i < buf.length) {
    const b = buf[i];
    if (b < 0x80) { out += String.fromCharCode(b); i++; continue; }
    if (b < 0x81 || i + 1 >= buf.length) return null;
    const b2 = buf[i + 1];
    if (b2 < 0x80 || b2 === 0xFF) return null; // 第二字节须为高字节，避免把拉丁重音字符误判为汉字
    let ch;
    try { ch = iconv.decode(buf.slice(i, i + 2), 'gbk'); } catch { return null; }
    if (ch.length !== 1 || ch.includes('\uFFFD') || !HAS_CJK.test(ch)) return null;
    out += ch; cjk++; i += 2;
  }
  return cjk ? out : null;
}
function repairText(s) {
  if (!s || typeof s !== 'string') return s;
  if (!/[\u0080-\u00FF]/.test(s)) return s;   // 纯 ASCII，无乱码可能
  if (/[^\u0000-\u00FF]/.test(s)) return s;   // 已含非 Latin-1 字符（正常中文等），不重复转换
  const buf = Buffer.from(s, 'latin1');
  try {
    const utf8 = new TextDecoder('utf-8', { fatal: true }).decode(buf);
    if (/[^\u0000-\u007F]/.test(utf8)) return utf8;
  } catch {}
  return decodeGbkStrict(buf) || s;
}

async function loadLyricsForCurrent() {
  const cur = state.queue[state.currentIndex];
  let raw = '', lrcPath = '';
  if (cur) {
    const base = cur.path.replace(/\.[^.]+$/, '');
    for (const p of [`${base}.lrc`, `${base}.LRC`, `${base}.txt`, `${base}.lrc.txt`]) {
      try {
        const buf = await fsp.readFile(p);
        raw = decodeLrcBuffer(buf); lrcPath = p; break;
      } catch {}
    }
  }
  state.lyricsRaw = raw;
  state.lyricsPath = lrcPath;
  state.lyricsLines = parseLrc(raw);
  broadcast('lyrics:update', { raw: state.lyricsRaw, path: state.lyricsPath, lines: state.lyricsLines });
}

/* ---------- 窗口管理 ---------- */
function trayIconPath(theme) {
  const t = THEMES.includes(theme) ? theme : 'blue';
  const p = asset(`theme-${t}.ico`);
  return fs.existsSync(p) ? p : path.join(__dirname, 'build', 'icon.ico');
}
function updateTrayIcon(theme) {
  if (!tray) return;
  try { tray.setImage(nativeImage.createFromPath(trayIconPath(theme)).resize({ width: 32, height: 32 })); } catch {}
}
function buildTrayMenu() {
  const panelItems = Object.entries(PANELS).filter(([k]) => k !== 'desktopLyrics').map(([k, cfg]) => ({
    label: cfg.title, type: 'checkbox', checked: !!state.visibility[k],
    click: () => togglePanel(k)
  }));
  const themeItems = THEMES.map(t => ({
    label: THEME_LABELS[t], type: 'radio', checked: state.theme === t,
    click: () => setTheme(t)
  }));
  return Menu.buildFromTemplate([
    { label: '显示 / 隐藏主窗口', click: () => {
      const w = windows.main;
      if (!w) { showPanel('main'); return; }
      if (w.isVisible()) w.hide(); else { w.show(); w.focus(); }
    }},
    { type: 'separator' },
    { label: '播放 / 暂停', click: () => sendTo('main', 'player:command', { cmd: 'toggle' }) },
    { label: '上一首', click: () => sendTo('main', 'player:command', { cmd: 'prev' }) },
    { label: '下一首', click: () => sendTo('main', 'player:command', { cmd: 'next' }) },
    { label: '桌面歌词', type: 'checkbox', checked: !!state.visibility.desktopLyrics, click: () => togglePanel('desktopLyrics') },
    { type: 'separator' },
    { label: '独立面板', submenu: panelItems },
    { label: '七彩主题', submenu: themeItems },
    { type: 'separator' },
    { label: '打开音乐文件...', click: () => openAudioDialog() },
    { label: '管理音乐文件夹...', click: () => showPanel('manager') },
    { type: 'separator' },
    { label: '退出千千静听', click: () => { isQuitting = true; app.quit(); } }
  ]);
}

function createPanel(name) {
  const cfg = PANELS[name];
  if (!cfg) return null;
  const saved = (settings.windowBounds && settings.windowBounds[name]) || {};
  const win = new BrowserWindow({
    width: saved.width || cfg.width,
    height: saved.height || cfg.height,
    x: saved.x != null ? saved.x : cfg.x,
    y: saved.y != null ? saved.y : cfg.y,
    minWidth: cfg.minWidth,
    minHeight: cfg.minHeight,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: name !== 'desktopLyrics',
    skipTaskbar: cfg.skipTaskbar,
    alwaysOnTop: !!cfg.alwaysOnTop,
    icon: path.join(__dirname, 'build', 'icon.ico'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: false
    }
  });
  win.panelName = name;
  windows[name] = win;
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) win.show();
    sendTo(name, 'state:init', snapshot());
  });
  win.loadFile(path.join(__dirname, 'src', 'windows', `${name}.html`));

  let persistTimer = null;
  const persistBounds = () => {
    if (win.isDestroyed() || win.isMaximized()) return;
    clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
      if (win.isDestroyed() || win.isMaximized()) return;
      settings.windowBounds = Object.assign({}, settings.windowBounds, { [name]: win.getBounds() });
      saveSettings({});
    }, 350);
  };
  win.on('resize', persistBounds);
  win.on('move', persistBounds);

  // 拖动主窗口时，播放列表按固定相对偏移同步移动，并将两个窗口一起提到前端
  if (name === 'main') {
    let last = win.getBounds();
    let lastMoveTs = 0;
    const bringPairToFront = () => {
      const pl = windows.playlist;
      if (!pl || pl.isDestroyed() || !pl.isVisible()) return;
      pl.moveTop();
      if (!win.isDestroyed()) win.moveTop();
    };
    win.on('show', () => { last = win.getBounds(); bringPairToFront(); });
    win.on('focus', bringPairToFront);
    win.on('restore', () => { last = win.getBounds(); bringPairToFront(); });
    win.on('move', () => {
      const cur = win.getBounds();
      const dx = cur.x - last.x, dy = cur.y - last.y;
      last = cur;
      const pl = windows.playlist;
      if (!dx && !dy) return;
      const now = Date.now();
      if (now - lastMoveTs > 350) bringPairToFront();
      lastMoveTs = now;
      if (!pl || pl.isDestroyed() || !pl.isVisible() || win.isMaximized() || win.isMinimized()) return;
      const b = pl.getBounds();
      pl.setPosition(b.x + dx, b.y + dy);
    });
  }
  win.on('closed', () => {
    windows[name] = null;
    if (!isQuitting) {
      state.visibility[name] = false;
      if (name === 'desktopLyrics') state.desktopLyrics = false;
      saveState();
      broadcast('panel:visibility', state.visibility);
      if (tray) tray.setContextMenu(buildTrayMenu());
    }
  });
  return win;
}

function showPanel(name) {
  if (!PANELS[name]) return;
  if (windows[name] && !windows[name].isDestroyed()) {
    windows[name].show();
    windows[name].focus();
  } else {
    createPanel(name);
  }
  state.visibility[name] = true;
  if (name === 'desktopLyrics') state.desktopLyrics = true;
  saveState();
  broadcast('panel:visibility', state.visibility);
  if (tray) tray.setContextMenu(buildTrayMenu());
}
function hidePanel(name) {
  if (windows[name] && !windows[name].isDestroyed()) windows[name].close();
  else {
    state.visibility[name] = false;
    if (name === 'desktopLyrics') state.desktopLyrics = false;
    saveState();
    broadcast('panel:visibility', state.visibility);
    if (tray) tray.setContextMenu(buildTrayMenu());
  }
}
function togglePanel(name) {
  if (windows[name] && !windows[name].isDestroyed() && windows[name].isVisible()) hidePanel(name);
  else showPanel(name);
}
function setTheme(theme) {
  if (!THEMES.includes(theme)) return;
  state.theme = theme;
  saveState();
  updateTrayIcon(theme);
  if (tray) tray.setContextMenu(buildTrayMenu());
  broadcast('theme:changed', theme);
}

/* ---------- 数据操作 ---------- */
function notifyLibraryChanged() {
  saveState();
  broadcast('library:changed', {
    queue: state.queue, library: state.library, folders: state.folders,
    listTab: state.listTab, sort: state.sort, filter: state.filter
  });
}
// 安装器按用户勾选写入注册表，启动时同步实际关联列表供「音乐文件管理」展示
async function syncAssociationsFromRegistry() {
  const exts = ['mp3', 'flac', 'wav', 'm4a', 'ogg', 'ape', 'lrc'];
  const found = [];
  for (const ext of exts) {
    let out;
    try {
      out = await new Promise((resolve, reject) =>
        execFile('reg.exe', ['query', `HKCU\\Software\\Classes\\.${ext}`, '/ve'], { windowsHide: true },
          (err, stdout) => {
            // reg query 找不到键时返回退出码 1（正常，表示未关联）；程序被禁用时才放弃同步
            if (err && ['EPERM', 'ENOENT', 'EACCES'].includes(err.code)) reject(err);
            else resolve(stdout || '');
          }));
    } catch { return; }
    if (out && out.toLowerCase().includes(`ttplayerclassic.${ext}`)) found.push(ext);
  }
  state.associations = found;
  saveState();
  broadcast('settings:update', { associations: found });
}

async function openAudioDialog() {
  const { canceled, filePaths } = await dialog.showOpenDialog(windows.main, {
    title: '打开音乐文件',
    filters: [
      { name: '全部支持的音频', extensions: ['mp3', 'flac', 'wav', 'm4a', 'aac', 'ogg', 'ape', 'opus', 'wma', 'aiff'] },
      { name: '所有文件', extensions: ['*'] }
    ],
    properties: ['openFile', 'multiSelections']
  });
  if (!canceled && filePaths.length) await addFiles(filePaths, 'queue', true);
}
async function addFiles(paths, target = 'queue', autoplay = false) {
  const list = (paths || []).filter(Boolean);
  if (!list.length) return [];
  const metas = [];
  for (const p of list) { try { metas.push(await readMeta(p)); } catch {} }
  const dest = target === 'library' ? state.library : state.queue;
  const existing = new Set(dest.map(x => x.path.toLowerCase()));
  let added = 0;
  for (const m of metas) {
    if (existing.has(m.path.toLowerCase())) continue;
    existing.add(m.path.toLowerCase()); dest.push(m); added++;
  }
  if (target === 'library') {
    const qExist = new Set(state.queue.map(x => x.path.toLowerCase()));
    for (const m of metas) if (!qExist.has(m.path.toLowerCase())) { state.queue.push(m); qExist.add(m.path.toLowerCase()); }
  }
  notifyLibraryChanged();
  broadcast('toast', `已导入 ${added} 首歌曲`);
  if (autoplay && state.queue.length) {
    // 显式打开/添加音乐文件时，无论当前是否正在播放，立刻切到本次导入的第一首播放
    const firstPath = metas.length ? metas[0].path : list[0];
    let idx = firstPath ? state.queue.findIndex(x => x.path.toLowerCase() === firstPath.toLowerCase()) : -1;
    if (idx < 0) idx = state.currentIndex < 0 ? 0 : -1;
    if (idx >= 0) sendTo('main', 'player:command', { cmd: 'loadIndex', arg: idx, autoplay: true });
  }
  return metas;
}
async function addFolder(dir, target = 'library') {
  if (!dir) return;
  const files = await scanFolderRecursive(dir);
  if (target === 'library' && !state.folders.includes(dir)) state.folders.push(dir);
  await addFiles(files, target);
}
async function refreshLibrary() {
  const all = [];
  for (const dir of state.folders) all.push(...(await scanFolderRecursive(dir)));
  const metas = [];
  for (const p of all) { try { metas.push(await readMeta(p)); } catch {} }
  const existing = new Set(state.library.map(x => x.path.toLowerCase()));
  let added = 0;
  for (const m of metas) { if (existing.has(m.path.toLowerCase())) continue; existing.add(m.path.toLowerCase()); state.library.push(m); added++; }
  const live = new Set(metas.map(x => x.path.toLowerCase()));
  state.library = state.library.filter(x => live.has(x.path.toLowerCase()));
  const qExist = new Set(state.queue.map(x => x.path.toLowerCase()));
  for (const m of state.library) if (!qExist.has(m.path.toLowerCase())) { state.queue.push(m); qExist.add(m.path.toLowerCase()); }
  notifyLibraryChanged();
  broadcast('toast', `媒体库刷新完成，新增 ${added} 首`);
}

/* ---------- 主进程消息路由 ---------- */
async function handleBusEvent(event, data, sender, ipcEvent) {
  switch (event) {
    case 'theme:changed': setTheme(data); break;
    case 'panel:show': showPanel(data); break;
    case 'panel:hide': hidePanel(data); break;
    case 'panel:toggle': togglePanel(data); break;
    case 'window:control': {
      const w = BrowserWindow.fromWebContents(ipcEvent.sender);
      if (!w) break;
      if (data === 'minimize') w.minimize();
      else if (data === 'maximize') w.isMaximized() ? w.unmaximize() : w.maximize();
      else if (data === 'close') {
        if (w.panelName === 'main') { isQuitting = true; app.quit(); }
        else w.close();
      } else if (data === 'hide') w.hide();
      break;
    }
    case 'toast': broadcast('toast', data); break;

    case 'player:playPath': {
      let idx = state.queue.findIndex(x => x.path === data);
      if (idx < 0) {
        const item = state.library.find(x => x.path === data) || await readMeta(data);
        state.queue.push(item); idx = state.queue.length - 1;
        notifyLibraryChanged();
      }
      sendTo('main', 'player:command', { cmd: 'loadIndex', arg: idx, autoplay: true });
      break;
    }

    /* 播放器命令由主窗口执行 */
    case 'player:command': {
      if (data && data.cmd === 'mode') {
        state.mode = data.arg; saveState(); broadcast('settings:update', { mode: state.mode });
      } else if (data && data.cmd === 'volume') {
        state.volume = data.arg.volume; state.muted = data.arg.muted; saveState();
      }
      sendTo('main', 'player:command', data);
      break;
    }
    case 'player:tick': {
      state.time = data.time || 0;
      state.duration = data.duration || 0;
      state.playing = !!data.playing;
      state.currentIndex = typeof data.currentIndex === 'number' ? data.currentIndex : state.currentIndex;
      broadcast('player:tick', data, sender);
      break;
    }
    case 'player:trackChanged': {
      state.currentIndex = data;
      broadcast('player:trackChanged', data);
      await loadLyricsForCurrent();
      break;
    }

    /* 播放列表 / 媒体库 */
    case 'library:addFiles': await addFiles(data.paths, data.target, data.autoplay); break;
    case 'library:addFolder': await addFolder(data.dir, data.target); break;
    case 'library:remove': {
      const set = new Set((data.paths || []).map(x => x.toLowerCase()));
      const dest = data.target === 'library' ? state.library : state.queue;
      const before = dest.length;
      if (data.target === 'library') state.library = state.library.filter(x => !set.has(x.path.toLowerCase()));
      else {
        state.queue = state.queue.filter(x => !set.has(x.path.toLowerCase()));
        sendTo('main', 'player:command', { cmd: 'syncQueue' });
      }
      notifyLibraryChanged();
      broadcast('toast', `已移除 ${before - dest.length} 首`);
      break;
    }
    case 'library:clear': {
      if (data.target === 'library') state.library = [];
      else { state.queue = []; state.currentIndex = -1; state.lyricsRaw = ''; state.lyricsLines = []; broadcast('lyrics:update', { raw: '', path: '', lines: [] }); sendTo('main', 'player:command', { cmd: 'stop' }); }
      notifyLibraryChanged();
      break;
    }
    case 'library:sort': state.sort = { key: data.key, asc: data.asc }; saveState(); broadcast('library:changed', { queue: state.queue, library: state.library, folders: state.folders, listTab: state.listTab, sort: state.sort, filter: state.filter }); break;
    case 'library:filter': state.filter = data || ''; broadcast('library:changed', { queue: state.queue, library: state.library, folders: state.folders, listTab: state.listTab, sort: state.sort, filter: state.filter }); break;
    case 'library:tab': state.listTab = data; saveState(); broadcast('library:tab', data, sender); break;
    case 'library:refresh': await refreshLibrary(); break;
    case 'library:removeFolder': {
      state.folders = state.folders.filter(x => x !== data);
      const prefix = data.toLowerCase().replace(/[\\/]+$/, '');
      state.library = state.library.filter(x => !x.path.toLowerCase().startsWith(prefix));
      notifyLibraryChanged();
      break;
    }

    /* 歌词 */
    case 'lyrics:offset': {
      state.lyricOffset = Number(data) || 0; saveState();
      broadcast('settings:update', { lyricOffset: state.lyricOffset });
      break;
    }
    case 'lyrics:setRaw': {
      const cur = state.queue[state.currentIndex];
      state.lyricsRaw = data.raw || '';
      state.lyricsLines = parseLrc(state.lyricsRaw);
      if (cur) {
        try {
          const p = await fsp.writeFile(cur.path.replace(/\.[^.]+$/, '') + '.lrc', state.lyricsRaw, 'utf8');
          state.lyricsPath = p;
        } catch {}
      }
      broadcast('lyrics:update', { raw: state.lyricsRaw, path: state.lyricsPath, lines: state.lyricsLines });
      broadcast('toast', '歌词已保存');
      break;
    }
    case 'lyrics:loadFile': {
      const cur = state.queue[state.currentIndex];
      const { canceled, filePaths } = await dialog.showOpenDialog(windows.lyrics || windows.main, {
        title: '选择歌词文件', filters: [{ name: '歌词文件', extensions: ['lrc', 'txt'] }, { name: '所有文件', extensions: ['*'] }],
        properties: ['openFile']
      });
      if (canceled || !filePaths.length) break;
      const buf = await fsp.readFile(filePaths[0]);
      state.lyricsRaw = decodeLrcBuffer(buf);
      state.lyricsPath = filePaths[0];
      if (cur) { try { state.lyricsPath = await fsp.writeFile(cur.path.replace(/\.[^.]+$/, '') + '.lrc', state.lyricsRaw, 'utf8'); } catch {} }
      state.lyricsLines = parseLrc(state.lyricsRaw);
      broadcast('lyrics:update', { raw: state.lyricsRaw, path: state.lyricsPath, lines: state.lyricsLines });
      broadcast('toast', '歌词已载入');
      break;
    }

    /* 均衡器 */
    case 'eq:changed': {
      state.eq = Object.assign({}, state.eq, data || {});
      saveState();
      broadcast('eq:changed', state.eq, sender);
      break;
    }
  }
}

/* ---------- 单实例 ---------- */
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (event, argv) => {
    const files = argv.slice(1).filter(a => !a.startsWith('-') && AUDIO_EXTS.has(path.extname(a).toLowerCase()));
    if (files.length) addFiles(files, 'queue', true);
    showPanel('main');
  });

  app.whenReady().then(async () => {
    loadSettings();
    // 按默认/保存的显隐逐一创建独立窗口
    const mainWin = createPanel('main');
    for (const [name] of Object.entries(PANELS)) {
      if (name !== 'main' && state.visibility[name]) createPanel(name);
    }
    if (tray) tray.destroy();
    tray = new Tray(nativeImage.createFromPath(trayIconPath(state.theme)));
    tray.setToolTip('千千静听 · 经典复刻版');
    tray.setContextMenu(buildTrayMenu());
    updateTrayIcon(state.theme);
    tray.on('click', () => {
      if (!windows.main) { showPanel('main'); return; }
      if (windows.main.isVisible()) windows.main.hide(); else { windows.main.show(); windows.main.focus(); }
    });
    tray.on('double-click', () => showPanel('main'));

    for (const [accel, channel] of [
      ['MediaPlayPause', 'toggle'], ['MediaNextTrack', 'next'],
      ['MediaPreviousTrack', 'prev'], ['MediaStop', 'stop']
    ]) {
      try { globalShortcut.register(accel, () => sendTo('main', 'player:command', { cmd: channel })); } catch {}
    }

    // 等主窗口渲染进程就绪后再下发启动播放命令
    await new Promise(resolve => {
      if (mainWin.webContents.isLoadingMainFrame()) mainWin.once('ready-to-show', resolve);
      else resolve();
    });
    const argv = process.argv.slice(1).filter(a => !a.startsWith('-') && AUDIO_EXTS.has(path.extname(a).toLowerCase()));
    if (argv.length) addFiles(argv, 'queue', true);
    if (openFileQueue.length) { addFiles(openFileQueue, 'queue', true); openFileQueue = []; }
    syncAssociationsFromRegistry().catch(() => {});
  });
}

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => { if (process.platform !== 'darwin') { isQuitting = true; app.quit(); } });

/* ---------- IPC ---------- */
ipcMain.handle('bus:send', (e, event, data) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  return handleBusEvent(event, data, w ? w.panelName : null, e);
});
ipcMain.handle('bus:state', () => snapshot());

ipcMain.handle('app:info', () => ({ version: app.getVersion(), userData: userData(), iconCache: iconCacheDir(), theme: state.theme }));
ipcMain.handle('app:argv', () => process.argv.slice(1).filter(a => !a.startsWith('-') && AUDIO_EXTS.has(path.extname(a).toLowerCase())));
ipcMain.handle('app:iconCache', () => iconCacheDir());
ipcMain.handle('fs:toUrl', (e, p) => pathToFileURL(p).href);
ipcMain.handle('fs:stat', async (e, p) => { const st = await fsp.stat(p); return { isDirectory: st.isDirectory(), size: st.size, mtime: st.mtimeMs }; });

ipcMain.handle('dialog:openFiles', async (e, opts = {}) => {
  const filters = opts.lyrics
    ? [{ name: '歌词文件', extensions: ['lrc', 'txt'] }, { name: '所有文件', extensions: ['*'] }]
    : [
        { name: '全部支持的音频', extensions: ['mp3', 'flac', 'wav', 'm4a', 'aac', 'ogg', 'ape', 'opus', 'wma', 'aiff'] },
        { name: 'MP3 文件', extensions: ['mp3'] },
        { name: 'FLAC 无损', extensions: ['flac'] },
        { name: '所有文件', extensions: ['*'] }
      ];
  const { canceled, filePaths } = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender) || windows.main, {
    title: opts.lyrics ? '选择歌词文件' : '打开音乐文件', filters, properties: ['openFile', 'multiSelections']
  });
  return canceled ? [] : filePaths;
});
ipcMain.handle('dialog:openFolder', async (e) => {
  const { canceled, filePaths } = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender) || windows.main, {
    title: '选择音乐文件夹', properties: ['openDirectory']
  });
  return canceled ? '' : filePaths[0];
});
ipcMain.handle('fs:scanFolder', async (e, dir) => {
  const files = await scanFolderRecursive(dir);
  const res = [];
  for (const f of files) { try { res.push(await readMeta(f)); } catch {} }
  return res;
});
// 拖入播放列表 / 媒体库：音频按拖入顺序追加到列表结尾，不打断当前播放
ipcMain.handle('library:drop', async (e, paths, target) => {
  const audio = [], dirs = [];
  for (const p of paths || []) {
    try {
      if ((await fsp.stat(p)).isDirectory()) dirs.push(p);
      else if (AUDIO_EXTS.has(path.extname(p).toLowerCase())) audio.push(p);
    } catch {}
  }
  for (const d of dirs) audio.push(...(await scanFolderRecursive(d)));
  if (!audio.length) {
    broadcast('toast', '未找到可导入的音频文件');
    return 0;
  }
  const metas = await addFiles(audio, target === 'library' ? 'library' : 'queue', false);
  return metas.length;
});
ipcMain.handle('fs:readLyrics', async (e, audioPath) => {
  const base = audioPath.replace(/\.[^.]+$/, '');
  for (const p of [`${base}.lrc`, `${base}.LRC`, `${base}.txt`, `${base}.lrc.txt`]) {
    try { return { path: p, content: decodeLrcBuffer(await fsp.readFile(p)) }; } catch {}
  }
  return null;
});
ipcMain.handle('fs:readLrcFile', async (e, p) => {
  try { return { path: p, content: decodeLrcBuffer(await fsp.readFile(p)) }; } catch { return null; }
});
ipcMain.handle('fs:writeLyrics', async (e, audioPath, content) => {
  const p = audioPath.replace(/\.[^.]+$/, '') + '.lrc';
  await fsp.writeFile(p, content, 'utf8');
  return p;
});
ipcMain.handle('fs:exists', async (e, p) => fs.existsSync(p));
ipcMain.handle('fs:reveal', (e, p) => { if (fs.existsSync(p)) shell.showItemInFolder(p); });
ipcMain.handle('fs:openPath', (e, p) => { if (fs.existsSync(p)) shell.openPath(p); });
ipcMain.handle('fs:iconFor', async (e, p) => { try { return await generateMusicIcon(p); } catch { return ''; } });

ipcMain.handle('fs:organize', async (e, files, targetDir) => {
  if (!targetDir) return { ok: false, error: '未指定目标目录' };
  await fsp.mkdir(targetDir, { recursive: true });
  let moved = 0, skipped = 0;
  for (const f of files) {
    try {
      const src = f.path || f;
      const m = await readMeta(src);
      const artist = (m.artist || '未知艺术家').replace(/[\\/:*?"<>|]/g, '_').trim();
      const album = (m.album || '未知专辑').replace(/[\\/:*?"<>|]/g, '_').trim();
      const num = String(m.track || '').padStart(2, '0');
      const title = (m.title || path.basename(src, path.extname(src))).replace(/[\\/:*?"<>|]/g, '_').trim();
      const dir = path.join(targetDir, artist, album);
      await fsp.mkdir(dir, { recursive: true });
      let dest = path.join(dir, `${num ? num + ' ' : ''}${title}${path.extname(src).toLowerCase()}`);
      let i = 1;
      while (fs.existsSync(dest)) dest = path.join(dir, `${num ? num + ' ' : ''}${title} (${i++})${path.extname(src).toLowerCase()}`);
      await fsp.copyFile(src, dest);
      const lrc = src.replace(/\.[^.]+$/, '') + '.lrc';
      if (fs.existsSync(lrc)) await fsp.copyFile(lrc, dest.replace(/\.[^.]+$/, '') + '.lrc');
      moved++;
    } catch { skipped++; }
  }
  return { ok: true, moved, skipped, targetDir };
});

ipcMain.handle('assoc:apply', async (e, exts) => {
  const exe = process.execPath;
  const cmd = app.isPackaged ? `"${exe}" "%1"` : `"${exe}" "${app.getAppPath()}" "%1"`;
  const list = Array.isArray(exts) && exts.length ? exts : ['mp3', 'flac', 'wav', 'm4a', 'ogg', 'ape', 'lrc'];
  const runReg = args => new Promise(resolve => execFile('reg.exe', args, { windowsHide: true }, () => resolve()));
  for (const ext of list) {
    const dot = '.' + ext.replace(/^\./, '').toLowerCase();
    const prog = `TTPlayerClassic.${ext}`;
    const ico = app.isPackaged
      ? path.join(process.resourcesPath, 'app.asar.unpacked', 'build', 'assets', `file-${ext}.ico`)
      : asset(`file-${ext}.ico`);
    const fallback = path.join(__dirname, 'build', 'icon.ico');
    await runReg(['add', `HKCU\\Software\\Classes\\${dot}`, '/ve', '/d', prog, '/f']);
    await runReg(['add', `HKCU\\Software\\Classes\\${prog}\\DefaultIcon`, '/ve', '/d', fs.existsSync(ico) ? ico : fallback, '/f']);
    await runReg(['add', `HKCU\\Software\\Classes\\${prog}\\shell\\open\\command`, '/ve', '/d', cmd, '/f']);
    await runReg(['add', `HKCU\\Software\\Classes\\${prog}\\shell\\open`, '/ve', '/d', '用千千静听播放', '/f']);
  }
  await runReg(['add', 'HKCU\\Software\\Classes\\SystemFileAssociations\\audio\\shell\\TTPlayerClassic', '/ve', '/d', '用千千静听播放', '/f']);
  await runReg(['add', 'HKCU\\Software\\Classes\\SystemFileAssociations\\audio\\shell\\TTPlayerClassic\\command', '/ve', '/d', cmd, '/f']);
  execFile('powershell.exe', ['-NoProfile', '-Command',
    "Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public class SH{[DllImport(\"shell32.dll\")]public static extern void SHChangeNotify(int e,int f,IntPtr a,IntPtr b);}';[SH]::SHChangeNotify(0x08000000,0,[IntPtr]::Zero,[IntPtr]::Zero)"],
    { windowsHide: true }, () => {});
  state.associations = list;
  saveState();
  return list;
});
ipcMain.handle('assoc:status', () => state.associations || []);
