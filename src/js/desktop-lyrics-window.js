/* 独立桌面歌词窗口 */
(function () {
  const S = TT.state;
  const el = TT.$('desktop-lyrics');
  let lines = [], activeIdx = -1;

  function sync(time) {
    if (!lines.length) { el.textContent = ''; return; }
    const t = (time || 0) + (Number(S.lyricOffset) || 0);
    let idx = 0;
    for (let i = 0; i < lines.length; i++) { if (lines[i].time <= t + 0.05) idx = i; else break; }
    if (idx !== activeIdx) { activeIdx = idx; el.textContent = lines[idx].text; }
  }

  TT.onBus(({ event, data }) => {
    if (event === 'lyrics:update') { lines = data.lines || []; activeIdx = -1; sync(S.time || 0); }
    else if (event === 'player:tick') { S.time = data.time || 0; sync(S.time); }
    else if (event === 'settings:update' && data && typeof data.lyricOffset === 'number') { S.lyricOffset = data.lyricOffset; activeIdx = -1; sync(S.time || 0); }
  });

  document.addEventListener('DOMContentLoaded', async () => {
    const initial = await window.tt.state();
    TT.initCommon(initial);
    lines = initial.lyricsLines || [];
    sync(initial.time || 0);
  });
})();
