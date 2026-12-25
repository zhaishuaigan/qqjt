const { contextBridge, ipcRenderer } = require('electron');
const { pathToFileURL } = require('url');

const call = (channel, ...args) => ipcRenderer.invoke(channel, ...args);
const on = (channel, fn) => {
  const listener = (e, ...args) => fn(...args);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('tt', {
  send: (event, data) => call('bus:send', event, data),
  state: () => call('bus:state'),
  onBus: fn => on('bus:event', fn),
  info: () => call('app:info'),
  argv: () => call('app:argv'),
  iconCache: () => call('app:iconCache'),
  toUrl: p => pathToFileURL(p).href,
  stat: p => call('fs:stat', p),
  openFiles: opts => call('dialog:openFiles', opts),
  openFolder: () => call('dialog:openFolder'),
  scanFolder: dir => call('fs:scanFolder', dir),
  readLyrics: audioPath => call('fs:readLyrics', audioPath),
  readLrcFile: p => call('fs:readLrcFile', p),
  writeLyrics: (audioPath, content) => call('fs:writeLyrics', audioPath, content),
  exists: p => call('fs:exists', p),
  reveal: p => call('fs:reveal', p),
  openPath: p => call('fs:openPath', p),
  organize: (files, targetDir) => call('fs:organize', files, targetDir),
  iconFor: p => call('fs:iconFor', p),
  applyAssociations: exts => call('assoc:apply', exts),
  getAssociations: () => call('assoc:status')
});
