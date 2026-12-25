/* 独立音乐文件管理窗口 */
(function () {
  const S = TT.state;
  const exts = ['mp3', 'flac', 'wav', 'm4a', 'ogg', 'ape', 'lrc'];

  function renderFolders() {
    const chips = (S.folders || []).map(f => {
      const short = f.split(/[\\/]/).pop() || f;
      return `<span class="folder-chip" title="${TT.esc(f)}">📁 ${TT.esc(short)}<b data-rm="${TT.esc(f)}" title="移除目录">×</b></span>`;
    }).join('');
    TT.$('mgr-folders').innerHTML = chips || '<span class="hint">尚未添加音乐目录</span>';
  }
  function renderAssoc() {
    const list = S.associations || [];
    TT.$('mgr-assoc-status').textContent = list.length ? '已关联：' + list.map(x => '.' + x).join('、') : '';
  }
  async function organize(files) {
    if (!files || !files.length) { TT.toast('请先导入音乐文件'); return; }
    const dir = await window.tt.openFolder();
    if (!dir) return;
    TT.$('mgr-status').textContent = '正在整理文件...';
    const res = await window.tt.organize(files, dir);
    TT.$('mgr-status').textContent = `整理完成：复制 ${res.moved} 首，跳过 ${res.skipped} 首 → ${dir}`;
    TT.toast(`已整理 ${res.moved} 首歌曲`);
  }

  TT.onBus(({ event, data }) => {
    if (event === 'library:changed' || event === 'state:init') { renderFolders(); renderAssoc(); }
    else if (event === 'settings:update' && data && data.associations) renderAssoc();
  });

  document.addEventListener('DOMContentLoaded', async () => {
    const initial = await window.tt.state();
    TT.initCommon(initial);
    TT.$('mgr-icon-grid').innerHTML = exts.map(e => `<img src="../../build/assets/file-${e}.ico" title=".${e} 文件图标">`).join('');
    renderFolders(); renderAssoc();

    TT.$('mgr-add-folder').onclick = async () => {
      const dir = await window.tt.openFolder();
      if (dir) TT.send('library:addFolder', { dir, target: 'library' });
    };
    TT.$('mgr-scan').onclick = () => TT.send('library:refresh');
    TT.$('mgr-clear-folders').onclick = () => {
      for (const f of (S.folders || [])) TT.send('library:removeFolder', f);
      TT.toast('已清空媒体库目录');
    };
    TT.$('mgr-organize-lib').onclick = () => organize(S.library || []);
    TT.$('mgr-organize-queue').onclick = () => organize(S.queue || []);
    TT.$('mgr-assoc').onclick = async () => {
      await window.tt.applyAssociations();
      TT.toast('音频文件关联设置完成');
    };
    TT.$('mgr-icon-cache').onclick = async () => window.tt.openPath(await window.tt.iconCache());
    TT.$('mgr-folders').onclick = e => {
      const rm = e.target.closest('[data-rm]');
      if (rm) TT.send('library:removeFolder', rm.dataset.rm);
    };
  });
})();
