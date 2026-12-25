/* 独立主窗口：音频播放、WebAudio 10段均衡、频谱、LCD 与控制 */
(function () {
  const S = TT.state;
  const audio = new Audio();
  audio.preload = 'metadata';
  const EQ_FREQS = [60, 170, 310, 600, 1000, 3000, 6000, 12000, 14000, 16000];
  const MODES = [
    { key: 'loop', label: '列表循环' },
    { key: 'single', label: '单曲循环' },
    { key: 'order', label: '顺序播放' },
    { key: 'shuffle', label: '随机播放' }
  ];
  let actx = null, source = null, preamp = null, filters = [], analyser = null, freqData = null;
  let marqueePos = 0, lastTick = 0;

  function ensureAudioGraph() {
    if (actx) { if (actx.state === 'suspended') actx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      actx = new AC();
      source = actx.createMediaElementSource(audio);
      preamp = actx.createGain();
      filters = EQ_FREQS.map((f, i) => {
        const bq = actx.createBiquadFilter();
        bq.type = 'peaking'; bq.frequency.value = f; bq.Q.value = 1.1;
        bq.gain.value = S.eq && S.eq.enabled ? S.eq.bands[i] : 0;
        return bq;
      });
      analyser = actx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.78;
      freqData = new Uint8Array(analyser.frequencyBinCount);
      source.connect(preamp);
      let node = preamp;
      for (const f of filters) { node.connect(f); node = f; }
      node.connect(analyser);
      analyser.connect(actx.destination);
      applyEq();
      TT.spectrum.setDataProvider(() => {
        if (!analyser) return null;
        analyser.getByteFrequencyData(freqData);
        return freqData;
      });
    } catch (e) { console.warn('AudioContext 初始化失败', e); }
  }

  function applyEq() {
    const eq = S.eq || { enabled: false, preamp: 0, bands: EQ_FREQS.map(() => 0) };
    if (preamp) preamp.gain.value = eq.enabled ? Math.pow(10, eq.preamp / 20) : 1;
    filters.forEach((f, i) => { f.gain.value = eq.enabled ? eq.bands[i] : 0; });
  }

  function tick(force) {
    const now = performance.now();
    if (!force && now - lastTick < 80) return;
    lastTick = now;
    TT.send('player:tick', {
      time: audio.currentTime || 0,
      duration: Number.isFinite(audio.duration) ? audio.duration : 0,
      playing: S.playing,
      currentIndex: S.currentIndex
    });
  }

  function updateLcd() {
    const cur = S.queue[S.currentIndex];
    const titleEl = TT.$('lcd-title');
    const infoEl = TT.$('lcd-info');
    const dur = Number.isFinite(audio.duration) ? audio.duration : (cur ? cur.duration : 0);
    const pos = audio.currentTime || 0;
    TT.$('lcd-time').textContent = `${TT.fmtTime(pos)} / ${TT.fmtTime(dur)}`;
    TT.$('seek-elapsed').textContent = TT.fmtTime(pos);
    TT.$('seek-total').textContent = TT.fmtTime(dur);
    const ratio = dur > 0 ? Math.min(1, pos / dur) : 0;
    TT.$('seek-fill').style.width = (ratio * 100) + '%';
    TT.$('seek-thumb').style.left = (ratio * 100) + '%';

    const text = cur ? `${cur.title || cur.name}${cur.artist ? '  -  ' + cur.artist : ''}` : '欢迎使用千千静听 · 经典复刻版';
    if (titleEl.dataset.text !== text) {
      titleEl.dataset.text = text; titleEl.textContent = text; marqueePos = 0;
    }
    const boxW = titleEl.parentElement.clientWidth;
    const textW = titleEl.scrollWidth;
    if (textW > boxW - 12 && S.playing) {
      titleEl.style.paddingLeft = '0px';
      titleEl.style.transform = `translateX(${-marqueePos}px)`;
      marqueePos += 0.35;
      if (marqueePos > textW - boxW + 26) marqueePos = 0;
    } else {
      titleEl.style.transform = 'translateX(0)';
      titleEl.style.paddingLeft = '0px';
    }
    if (cur) {
      const kbps = cur.bitrate ? `${cur.bitrate}kbps` : '--';
      const khz = cur.sampleRate ? `${(cur.sampleRate / 1000).toFixed(1)}kHz` : '--';
      const ch = cur.channels === 1 ? '单声道' : cur.channels ? '立体声' : '';
      infoEl.textContent = `${kbps}  ${khz}  ${ch}`.trim();
    } else infoEl.textContent = '就绪 · 点击「打开」添加音乐';
  }

  function updatePlayButtons() {
    TT.$('btn-play').querySelector('use').setAttribute('href', S.playing ? '#i-pause' : '#i-play');
    TT.$('btn-play').classList.toggle('pressed', S.playing);
  }

  function setMode(m, notify = true) {
    S.mode = m;
    const item = MODES.find(x => x.key === m) || MODES[0];
    TT.$('btn-mode').textContent = item.label;
    if (notify) TT.send('player:command', { cmd: 'mode', arg: m });
  }
  function cycleMode() {
    const i = MODES.findIndex(x => x.key === S.mode);
    setMode(MODES[(i + 1) % MODES.length].key);
  }
  function renderVolume() {
    const fill = TT.$('vol-fill'), thumb = TT.$('vol-thumb');
    fill.style.width = (S.volume * 100) + '%';
    thumb.style.left = (S.volume * 100) + '%';
    TT.$('vol-icon').querySelector('use').setAttribute('href', (S.muted || S.volume === 0) ? '#i-mute' : '#i-vol');
    TT.$('vol-icon').classList.toggle('muted', S.muted || S.volume === 0);
  }
  function setVolume(v, notify = true) {
    S.volume = Math.min(1, Math.max(0, Number(v)));
    if (S.volume > 0) S.muted = false;
    audio.volume = S.muted ? 0 : S.volume;
    renderVolume();
    if (notify) TT.send('player:command', { cmd: 'volume', arg: { volume: S.volume, muted: S.muted } });
  }
  function toggleMute() { S.muted = !S.muted; setVolume(S.volume); }

  function loadIndex(idx, autoplay) {
    const list = S.queue || [];
    if (idx < 0 || idx >= list.length) {
      audio.pause(); audio.removeAttribute('src');
      S.playing = false; S.currentIndex = -1;
      updatePlayButtons(); updateLcd(); tick(true);
      return;
    }
    S.currentIndex = idx;
    const item = list[idx];
    audio.src = window.tt.toUrl(item.path);
    audio.load();
    if (autoplay) play();
    TT.send('player:trackChanged', idx);
    tick(true);
  }

  function play() {
    if (!S.queue || !S.queue.length) { openAudioFiles(); return; }
    if (S.currentIndex < 0) { loadIndex(0, true); return; }
    ensureAudioGraph();
    const p = audio.play();
    if (p && p.catch) p.catch(err => { console.warn('播放失败', err); TT.toast('无法播放该文件：' + (err.message || err)); });
  }
  function pause() { audio.pause(); S.playing = false; updatePlayButtons(); tick(true); }
  function toggle() { S.playing ? pause() : play(); }
  function stop() {
    audio.pause(); audio.currentTime = 0; S.playing = false;
    updatePlayButtons(); updateLcd(); tick(true);
  }
  function next(manual) {
    if (!S.queue || !S.queue.length) return;
    let i = S.currentIndex;
    if (S.mode === 'shuffle') {
      if (S.queue.length === 1) i = 0;
      else do { i = Math.floor(Math.random() * S.queue.length); } while (i === S.currentIndex);
    } else {
      i = i + 1;
      if (i >= S.queue.length) { if (S.mode === 'order' && !manual) { stop(); return; } i = 0; }
    }
    loadIndex(i, true);
  }
  function prev() {
    if (!S.queue || !S.queue.length) return;
    let i = S.currentIndex - 1;
    if (i < 0) i = S.queue.length - 1;
    loadIndex(i, true);
  }
  async function openAudioFiles() {
    const files = await window.tt.openFiles();
    if (files.length) TT.send('library:addFiles', { paths: files, target: 'queue', autoplay: true });
  }

  audio.addEventListener('play', () => { S.playing = true; ensureAudioGraph(); updatePlayButtons(); tick(true); });
  audio.addEventListener('pause', () => { S.playing = false; updatePlayButtons(); tick(true); });
  audio.addEventListener('ended', () => {
    if (S.mode === 'single') { audio.currentTime = 0; play(); }
    else next(false);
  });
  audio.addEventListener('error', () => { if (S.playing) TT.toast('音频解码失败，请检查文件格式是否受支持'); });
  audio.addEventListener('loadedmetadata', () => {
    const cur = S.queue[S.currentIndex];
    if (cur && Number.isFinite(audio.duration) && audio.duration > 0) cur.duration = audio.duration;
    updateLcd();
  });
  audio.addEventListener('timeupdate', updateLcd);
  setInterval(updateLcd, 120);
  setInterval(() => tick(false), 100);

  try {
    navigator.mediaSession.setActionHandler('play', play);
    navigator.mediaSession.setActionHandler('pause', pause);
    navigator.mediaSession.setActionHandler('previoustrack', prev);
    navigator.mediaSession.setActionHandler('nexttrack', () => next(true));
    navigator.mediaSession.setActionHandler('stop', stop);
  } catch {}

  function applyState(st) {
    if (st.queue) S.queue = st.queue;
    if (typeof st.mode === 'string') setMode(st.mode, false);
    if (typeof st.volume === 'number') setVolume(st.volume, false);
    if (st.eq) { S.eq = st.eq; applyEq(); }
  }

  TT.onBus(({ event, data }) => {
    if (event === 'state:init') { applyState(data || {}); }
    else if (event === 'settings:update') {
      if (data && data.mode) setMode(data.mode, false);
      if (data && typeof data.volume === 'number') setVolume(data.volume, false);
    }
    else if (event === 'eq:changed') { S.eq = data; applyEq(); }
    else if (event === 'library:changed') { if (data && data.queue) S.queue = data.queue; }
    else if (event === 'player:command' && data) {
      switch (data.cmd) {
        case 'toggle': toggle(); break;
        case 'play': play(); break;
        case 'pause': pause(); break;
        case 'stop': stop(); break;
        case 'next': next(true); break;
        case 'prev': prev(); break;
        case 'loadIndex': loadIndex(Number(data.arg), !!data.autoplay); break;
        case 'seek': {
          const d = audio.duration;
          if (Number.isFinite(d) && d > 0) { audio.currentTime = Number(data.arg) * d; tick(true); }
          break;
        }
        case 'volume': setVolume(data.arg, false); break;
        case 'mode': setMode(data.arg, false); break;
        case 'syncQueue': if (S.currentIndex >= S.queue.length) stop(); break;
      }
    }
  });

  document.addEventListener('DOMContentLoaded', async () => {
    const initial = await window.tt.state();
    TT.initCommon(initial);
    applyState(initial);
    updateLcd();
    TT.$('btn-play').onclick = toggle;
    TT.$('btn-pause').onclick = pause;
    TT.$('btn-stop').onclick = stop;
    TT.$('btn-prev').onclick = prev;
    TT.$('btn-next').onclick = () => next(true);
    TT.$('btn-open').onclick = openAudioFiles;
    TT.$('btn-mode').onclick = cycleMode;
    TT.$('vol-icon').onclick = toggleMute;
    TT.bindHSlider(TT.$('vol-slider'), v => setVolume(v));
    TT.bindHSlider(TT.$('seek-slider'), v => {
      const d = audio.duration;
      if (Number.isFinite(d) && d > 0) audio.currentTime = v * d;
    });
    const info = await window.tt.info();
    TT.$('main-version').textContent = 'v' + info.version;

    document.addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT') return;
      if (e.code === 'Space') { e.preventDefault(); toggle(); }
      else if (e.altKey && e.code === 'ArrowRight') next(true);
      else if (e.altKey && e.code === 'ArrowLeft') prev();
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') { e.preventDefault(); openAudioFiles(); }
    });
  });
})();
