/* 独立歌词秀窗口：LRC 同步显示、卡拉OK高亮、时间微调与歌词编辑 */
(function () {
  const S = TT.state;
  const linesEl = TT.$('lyrics-lines');
  const emptyEl = TT.$('lyrics-empty');
  const stageEl = TT.$('lyrics-stage');
  let lines = [], activeIdx = -1, lineNodes = [];

  function renderLines() {
    linesEl.innerHTML = '';
    lineNodes = [];
    emptyEl.style.display = lines.length ? 'none' : 'flex';
    for (const item of lines) {
      const div = document.createElement('div');
      div.className = 'lyric-line';
      div.textContent = item.text;
      linesEl.appendChild(div);
      lineNodes.push(div);
    }
    activeIdx = -1;
    linesEl.style.transform = 'translateY(0px)';
  }

  function updateKaraoke(idx, t) {
    const item = lines[idx];
    if (!item) return;
    const k = lineNodes[idx] && lineNodes[idx].querySelector('.karaoke');
    if (!k) return;
    let p = 0;
    if (item.words && item.words.length) {
      for (let i = 0; i < item.words.length; i++) {
        const w = item.words[i];
        const end = i + 1 < item.words.length ? item.words[i + 1].time : (lines[idx + 1] ? lines[idx + 1].time : w.time + 2);
        if (t >= end) p = (i + 1) / item.words.length;
        else if (t >= w.time) { p = (i + (t - w.time) / Math.max(0.05, end - w.time)) / item.words.length; break; }
        else break;
      }
    } else {
      const end = idx + 1 < lines.length ? lines[idx + 1].time : item.time + 3;
      p = Math.min(1, Math.max(0, (t - item.time) / Math.max(0.15, end - item.time)));
    }
    k.style.clipPath = `inset(0 ${(100 - p * 100).toFixed(1)}% 0 0)`;
  }

  function sync(time) {
    if (!lines.length) return;
    const t = (time || 0) + (Number(S.lyricOffset) || 0);
    let idx = 0;
    for (let i = 0; i < lines.length; i++) { if (lines[i].time <= t + 0.05) idx = i; else break; }
    if (idx === activeIdx) { updateKaraoke(idx, t); return; }
    activeIdx = idx;
    lineNodes.forEach((n, i) => {
      n.style.fontSize = '';
      n.classList.toggle('active', i === idx);
      if (i === idx) n.innerHTML = TT.esc(lines[i].text) + '<div class="karaoke">' + TT.esc(lines[i].text) + '</div>';
      else n.textContent = lines[i].text;
    });
    const node = lineNodes[idx];
    const maxW = node.clientWidth - 8;
    const range = document.createRange();
    range.selectNodeContents(node.firstChild);
    const textW = range.getBoundingClientRect().width;
    if (textW > maxW) {
      node.style.fontSize = Math.max(10, Math.floor(16 * maxW / textW)) + 'px';
    }
    const y = node.offsetTop - stageEl.clientHeight * 0.40 + node.offsetHeight / 2;
    linesEl.style.transform = `translateY(${-Math.max(0, y)}px)`;
    updateKaraoke(idx, t);
  }

  function renderOffset() {
    const v = Number(S.lyricOffset) || 0;
    TT.$('lyr-offset-val').textContent = (v > 0 ? '+' : '') + v.toFixed(1) + 's';
  }
  function adjustOffset(delta) {
    TT.send('lyrics:offset', Math.round(((Number(S.lyricOffset) || 0) + delta) * 10) / 10);
  }

  function openEditor() {
    const cur = (S.queue || [])[S.currentIndex];
    const defaultText = S.lyricsRaw || (cur ? `[00:00.00]${cur.title || ''}\n` : '');
    TT.modal.show(cur ? `${cur.title} - 歌词编辑` : '歌词编辑',
      '<textarea class="lyric-editor" id="lyric-editor-area">' + TT.esc(defaultText) + '</textarea>',
      [
        { label: '保存歌词', primary: true, click: () => {
          TT.send('lyrics:setRaw', { raw: TT.$('lyric-editor-area').value });
          TT.modal.close();
        }},
        { label: '取消', click: () => TT.modal.close() }
      ]);
  }

  TT.onBus(({ event, data }) => {
    if (event === 'lyrics:update') {
      S.lyricsRaw = data.raw || ''; S.lyricsPath = data.path || '';
      lines = data.lines || [];
      renderLines();
      sync(S.time || 0);
    }
    else if (event === 'player:tick') {
      S.time = data.time || 0; S.currentIndex = data.currentIndex;
      sync(S.time);
    }
    else if (event === 'settings:update' && data && typeof data.lyricOffset === 'number') {
      S.lyricOffset = data.lyricOffset; renderOffset(); activeIdx = -1; sync(S.time || 0);
    }
    else if (event === 'state:init') { renderOffset(); }
  });

  document.addEventListener('DOMContentLoaded', async () => {
    const initial = await window.tt.state();
    TT.initCommon(initial);
    lines = initial.lyricsLines || [];
    renderLines();
    renderOffset();
    TT.$('lyr-open').onclick = () => TT.send('lyrics:loadFile');
    TT.$('lyr-edit').onclick = openEditor;
    TT.$('lyr-save').onclick = () => {
      if (!(S.queue || [])[S.currentIndex]) { TT.toast('请先播放一首歌曲'); return; }
      TT.send('lyrics:setRaw', { raw: S.lyricsRaw || '' });
    };
    TT.$('lyr-off-minus').onclick = () => adjustOffset(-0.2);
    TT.$('lyr-off-plus').onclick = () => adjustOffset(0.2);
    TT.$('lyr-off-reset').onclick = () => TT.send('lyrics:offset', 0);
    window.addEventListener('resize', () => { activeIdx = -1; sync(S.time || 0); });
  });
})();
