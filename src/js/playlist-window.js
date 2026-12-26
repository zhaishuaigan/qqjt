/* 独立播放列表 / 媒体库窗口 */
(function () {
  const S = TT.state;
  const listEl = TT.$('song-list');
  let selected = new Set();
  let scrollAfterChange = false;

  function displayList() { return S.listTab === 'library' ? (S.library || []) : (S.queue || []); }

  function getVisible() {
    let arr = displayList().slice();
    const q = (S.filter || '').trim().toLowerCase();
    if (q) arr = arr.filter(x => [x.title, x.artist, x.album, x.name, x.format].some(v => String(v || '').toLowerCase().includes(q)));
    const k = S.sort && S.sort.key;
    if (k) {
      arr.sort((a, b) => {
        let av = a[k] || '', bv = b[k] || '';
        if (typeof av === 'number' && typeof bv === 'number') return S.sort.asc ? av - bv : bv - av;
        return S.sort.asc ? String(av).localeCompare(String(bv), 'zh-CN') : String(bv).localeCompare(String(av), 'zh-CN');
      });
    }
    return arr;
  }

  function render() {
    const isLib = S.listTab === 'library';
    const arr = getVisible();
    const cur = (S.queue || [])[S.currentIndex];
    const frag = document.createDocumentFragment();
    arr.forEach((item, i) => {
      const row = document.createElement('div');
      row.className = 'song-row';
      if (selected.has(item.path)) row.classList.add('selected');
      if (!isLib && cur && item.path === cur.path) row.classList.add('playing');
      const icon = item.icon ? `<img class="row-icon" src="${window.tt.toUrl(item.icon)}" alt="">` : '♪ ';
      row.innerHTML =
        `<div class="col-idx">${icon}${i + 1}</div>` +
        `<div class="col-title" title="${TT.esc(item.title || item.name)}">${TT.esc(item.title || item.name)}</div>` +
        `<div class="col-artist" title="${TT.esc(item.artist)}">${TT.esc(item.artist || '--')}</div>` +
        `<div class="col-dur">${item.duration ? TT.fmtTime(item.duration) : '--:--'}</div>` +
        `<div class="col-size">${TT.fmtSize(item.size || 0)}</div>`;
      row.dataset.path = item.path;
      frag.appendChild(row);
    });
    listEl.innerHTML = '';
    listEl.appendChild(frag);
    if (!arr.length) {
      const empty = document.createElement('div');
      empty.className = 'list-empty';
      empty.textContent = isLib
        ? '媒体库为空，点击「添加音乐文件夹」导入本地歌曲'
        : '播放列表为空，点击「添加」或拖入音频文件';
      listEl.appendChild(empty);
    }

    const all = displayList();
    const total = all.reduce((s, x) => s + (x.duration || 0), 0);
    TT.$('list-count').textContent = (isLib ? '媒体库 ' : '播放列表 ') + all.length + ' 首歌曲';
    TT.$('list-selected').textContent = selected.size ? `已选 ${selected.size} 首` : '';
    TT.$('list-total-time').textContent = TT.fmtTime(total);
    TT.$('playlist-title').textContent = isLib ? '媒体库' : '播放列表';
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.listtab === S.listTab));
    TT.$('library-bar').style.display = isLib ? 'flex' : 'none';
    document.querySelectorAll('.col-header .sort-arrow').forEach(a => a.textContent = '');
    if (S.sort && S.sort.key) {
      const col = document.querySelector(`.col-header > div[data-sort="${S.sort.key}"] .sort-arrow`);
      if (col) col.textContent = S.sort.asc ? '▲' : '▼';
    }
    renderFolders();
  }

  function updatePlayingHighlight() {
    const cur = (S.queue || [])[S.currentIndex];
    const path = cur ? cur.path : '';
    listEl.querySelectorAll('.song-row').forEach(row => {
      row.classList.toggle('playing', S.listTab !== 'library' && path && row.dataset.path === path);
    });
  }

  function scrollToCurrent() {
    const cur = (S.queue || [])[S.currentIndex];
    if (!cur || S.listTab !== 'playlist') return;
    const row = listEl.querySelector(`.song-row[data-path="${CSS.escape(cur.path)}"]`);
    if (row) row.scrollIntoView({ block: 'nearest' });
  }

  function renderFolders() {
    const chips = (S.folders || []).map(f => {
      const short = f.split(/[\\/]/).pop() || f;
      return `<span class="folder-chip" title="${TT.esc(f)}">📁 ${TT.esc(short)}<b data-rm="${TT.esc(f)}" title="移除目录">×</b></span>`;
    }).join('');
    TT.$('lib-folders').innerHTML = chips || '<span class="hint">尚未添加音乐目录</span>';
    TT.$('lib-hint').textContent = (S.folders || []).length ? `已管理 ${S.folders.length} 个目录，媒体库共 ${(S.library || []).length} 首歌曲` : '点击「添加音乐文件夹」导入并管理本地音乐文件';
  }

  async function addFilesAction() {
    const paths = await window.tt.openFiles();
    if (!paths.length) return;
    TT.send('library:addFiles', {
      paths, target: S.listTab,
      autoplay: true
    });
  }
  async function addFolderAction() {
    const dir = await window.tt.openFolder();
    if (dir) TT.send('library:addFolder', { dir, target: S.listTab });
  }
  function removeSelected() {
    if (!selected.size) return;
    TT.send('library:remove', { paths: [...selected], target: S.listTab });
    selected.clear();
  }
  function showInfo(item) {
    const rows = [
      ['标题', item.title], ['艺术家', item.artist || '--'], ['专辑', item.album || '--'],
      ['文件路径', item.path], ['格式', item.format], ['时长', TT.fmtTime(item.duration)],
      ['比特率', item.bitrate ? item.bitrate + ' kbps' : '--'],
      ['采样率', item.sampleRate ? (item.sampleRate / 1000).toFixed(1) + ' kHz' : '--'],
      ['声道数', item.channels || '--'], ['文件大小', TT.fmtSize(item.size || 0)],
      ['专属图标', item.icon || '生成中...']
    ].map(([k, v]) => `<tr><td>${k}</td><td>${TT.esc(v)}</td></tr>`).join('');
    TT.modal.show('文件信息', `<table class="info-table">${rows}</table>`, [
      { label: '打开所在文件夹', click: () => window.tt.reveal(item.path) },
      { label: '关闭', primary: true, click: () => TT.modal.close() }
    ]);
  }
  function showContextMenu(e, item) {
    e.preventDefault();
    const menu = TT.$('ctx-menu');
    const items = [
      { label: '▶ 立即播放', click: () => TT.send('player:playPath', item.path) },
      { label: '加入播放列表', click: () => TT.send('library:addFiles', { paths: [item.path], target: 'queue', autoplay: false }) },
      { sep: true },
      { label: '查看文件信息', click: () => showInfo(item) },
      { label: '打开所在文件夹', click: () => window.tt.reveal(item.path) },
      { label: '重新生成音乐图标', click: async () => {
        const icon = await window.tt.iconFor(item.path);
        item.icon = icon; render(); TT.toast('音乐图标已生成');
      }},
      { sep: true },
      { label: '从当前列表移除', click: () => TT.send('library:remove', { paths: [item.path], target: S.listTab }) }
    ];
    menu.innerHTML = items.map((it, i) => it.sep ? '<div class="ctx-sep"></div>' : `<div class="ctx-item" data-i="${i}">${it.label}</div>`).join('');
    menu.style.left = Math.min(e.clientX, window.innerWidth - 170) + 'px';
    menu.style.top = Math.min(e.clientY, window.innerHeight - 220) + 'px';
    menu.classList.add('show');
    menu.onclick = ev => {
      const t = ev.target.closest('.ctx-item');
      if (!t) return;
      menu.classList.remove('show');
      const fn = items[Number(t.dataset.i)].click;
      fn && fn();
    };
  }

  function bindEvents() {
    TT.$('pl-add').onclick = addFilesAction;
    TT.$('pl-folder').onclick = addFolderAction;
    TT.$('pl-del').onclick = removeSelected;
    TT.$('pl-clear').onclick = () => TT.send('library:clear', { target: S.listTab });
    TT.$('pl-sort').onclick = () => sortBy('title');
    TT.$('pl-search').oninput = e => TT.send('library:filter', e.target.value);
    TT.$('pl-manager').onclick = () => TT.send('panel:show', 'manager');
    document.querySelectorAll('.tab').forEach(t => t.onclick = () => TT.send('library:tab', t.dataset.listtab));
    document.querySelectorAll('.col-header > div').forEach(h => h.onclick = () => {
      const map = { idx: 'idx', title: 'title', artist: 'artist', duration: 'duration', size: 'size' };
      sortBy(map[h.dataset.sort] || 'title');
    });
    TT.$('lib-add-folder').onclick = async () => {
      const dir = await window.tt.openFolder();
      if (dir) TT.send('library:addFolder', { dir, target: 'library' });
    };
    TT.$('lib-refresh').onclick = () => TT.send('library:refresh');
    TT.$('lib-organize').onclick = async () => {
      if (!(S.library || []).length) { TT.toast('媒体库为空'); return; }
      const dir = await window.tt.openFolder();
      if (!dir) return;
      const res = await window.tt.organize(S.library, dir);
      TT.toast(`已整理 ${res.moved} 首歌曲到 ${dir}`);
    };
    TT.$('lib-folders').onclick = e => {
      const rm = e.target.closest('[data-rm]');
      if (rm) TT.send('library:removeFolder', rm.dataset.rm);
    };

    listEl.addEventListener('click', e => {
      const row = e.target.closest('.song-row');
      if (!row) return;
      const p = row.dataset.path;
      if (e.ctrlKey || e.shiftKey) { selected.has(p) ? selected.delete(p) : selected.add(p); }
      else selected = new Set([p]);
      // 仅更新选中样式，不重建 DOM，否则浏览器不会触发 dblclick
      listEl.querySelectorAll('.song-row').forEach(r => {
        r.classList.toggle('selected', selected.has(r.dataset.path));
      });
      TT.$('list-selected').textContent = selected.size ? `已选 ${selected.size} 首` : '';
    });
    listEl.addEventListener('dblclick', e => {
      const row = e.target.closest('.song-row');
      if (!row) return;
      selected = new Set([row.dataset.path]);
      listEl.querySelectorAll('.song-row').forEach(r => {
        r.classList.toggle('selected', r.dataset.path === row.dataset.path);
      });
      TT.$('list-selected').textContent = '已选 1 首';
      TT.send('player:playPath', row.dataset.path);
    });
    listEl.addEventListener('contextmenu', e => {
      const row = e.target.closest('.song-row');
      if (!row) return;
      const item = displayList().find(x => x.path === row.dataset.path);
      if (item) showContextMenu(e, item);
    });

    // 拖入文件 / 文件夹：追加到当前列表结尾，不打断正在播放的歌曲
    const root = TT.$('win-root');
    let dragDepth = 0;
    const isFileDrag = e => Array.from((e.dataTransfer && e.dataTransfer.types) || []).includes('Files');
    const clearDrag = () => { dragDepth = 0; root.classList.remove('drag-over'); };
    window.addEventListener('dragenter', e => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      dragDepth++;
      root.classList.add('drag-over');
    });
    window.addEventListener('dragover', e => {
      if (!isFileDrag(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      root.classList.add('drag-over');
    });
    window.addEventListener('dragleave', e => {
      if (!isFileDrag(e)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0 || !e.relatedTarget) clearDrag();
    });
    window.addEventListener('drop', async e => {
      e.preventDefault();
      clearDrag();
      const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
      const paths = window.tt.pathsForFiles(files);
      if (!paths.length) return;
      const added = await window.tt.dropToLibrary(paths, S.listTab);
      if (added) scrollAfterChange = true;
    });

    document.addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === 'Delete') removeSelected();
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault(); selected = new Set(displayList().map(x => x.path)); render();
      }
    });
  }

  function sortBy(key) {
    if (S.sort && S.sort.key === key) S.sort.asc = !S.sort.asc;
    else S.sort = { key, asc: true };
    TT.send('library:sort', { key: S.sort.key, asc: S.sort.asc });
    render();
  }

  TT.onBus(({ event, data }) => {
    if (event === 'state:init') { render(); }
    else if (event === 'library:changed') {
      Object.assign(S, { queue: data.queue, library: data.library, folders: data.folders, listTab: data.listTab, sort: data.sort, filter: data.filter });
      if (TT.$('pl-search').value !== (S.filter || '')) TT.$('pl-search').value = S.filter || '';
      render();
      if (scrollAfterChange) { scrollAfterChange = false; listEl.scrollTop = listEl.scrollHeight; }
    }
    else if (event === 'library:tab') { S.listTab = data; render(); }
    else if (event === 'player:tick') {
      S.time = data.time; S.duration = data.duration; S.playing = data.playing; S.currentIndex = data.currentIndex;
      updatePlayingHighlight();
    }
    else if (event === 'player:trackChanged') { S.currentIndex = data; updatePlayingHighlight(); scrollToCurrent(); }
  });

  document.addEventListener('DOMContentLoaded', async () => {
    const initial = await window.tt.state();
    TT.initCommon(initial);
    bindEvents();
    render();
  });
})();
