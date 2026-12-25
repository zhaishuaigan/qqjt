/* 独立均衡器窗口：10段滑块、频响曲线与预设 */
(function () {
  const S = TT.state;
  const EQ_FREQS = [60, 170, 310, 600, 1000, 3000, 6000, 12000, 14000, 16000];
  const PRESETS = {
    flat:      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    pop:       [0, 1.5, 3, 4.5, 4.5, 3, 1.5, 0, 0, 0],
    rock:      [5, 4, 2, -1, -2, 1, 3, 5, 5, 4],
    classical: [3, 2.5, 1.5, 1, -1, -1, 0.5, 2, 3, 3],
    jazz:      [3, 2, 0.5, 1, -1, -1, 0.5, 2, 3, 3],
    electronic:[5, 4, 2, 0, -2, 1, 3, 4, 4, 3],
    vocal:     [-2, -1, 1, 3, 5, 5, 3, 1, -1, -2],
    bass:      [7, 6, 4, 2, 0, -1, -1, 0, 0, 0]
  };
  let renderNodes = [], setPreamp = null;

  function commit() { TT.send('eq:changed', Object.assign({}, S.eq)); }

  function drawEqCurve() {
    const c = TT.$('eq-curve');
    const ctx = c.getContext('2d');
    const r = c.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.max(1, Math.round(r.width * dpr));
    c.height = Math.max(1, Math.round(r.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = r.width, h = r.height;
    ctx.clearRect(0, 0, w, h);
    const glow = getComputedStyle(document.documentElement).getPropertyValue('--t-lcd-glow').trim() || '#7be9ff';
    ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) { const y = h * i / 4; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const x = (i + 0.5) / 10 * w;
      const db = S.eq.enabled ? S.eq.bands[i] + S.eq.preamp * 0.4 : 0;
      const y = h / 2 - db / 24 * h * 0.85;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.strokeStyle = glow; ctx.lineWidth = 2; ctx.shadowColor = glow; ctx.shadowBlur = 7; ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.lineTo(w, h / 2); ctx.lineTo(0, h / 2); ctx.closePath();
    ctx.fillStyle = glow; ctx.globalAlpha = 0.14; ctx.fill(); ctx.globalAlpha = 1;
  }

  function refreshAll() {
    renderNodes.forEach(fn => fn());
    if (setPreamp) setPreamp((S.eq.preamp + 12) / 24);
    TT.$('eq-enable').checked = !!S.eq.enabled;
    TT.$('eq-preset').value = S.eq.preset || 'flat';
    TT.$('eq-status').textContent = S.eq.enabled ? (S.eq.preset === 'custom' ? '自定义' : '已启用') : '未启用';
    drawEqCurve();
  }

  function initSliders() {
    const container = TT.$('eq-sliders');
    const scale = document.createElement('div');
    scale.className = 'eq-scale';
    scale.innerHTML = ['+12', '+6', '0', '-6', '-12'].map(x => `<span>${x}</span>`).join('');
    container.appendChild(scale);
    renderNodes = [];

    EQ_FREQS.forEach((freq, i) => {
      const col = document.createElement('div');
      col.className = 'eq-col';
      col.innerHTML = `<div class="eq-vslider" title="${freq}Hz · 双击归零"><div class="vfilled"></div><div class="vthumb"></div></div>
        <div class="eq-freq">${freq >= 1000 ? (freq / 1000) + 'k' : freq}</div>`;
      container.appendChild(col);
      const slider = col.querySelector('.eq-vslider');
      const render = () => {
        const db = S.eq.bands[i] || 0;
        slider.querySelector('.vthumb').style.top = ((12 - db) / 24 * 100) + '%';
        const filled = slider.querySelector('.vfilled');
        if (db >= 0) { filled.style.bottom = '50%'; filled.style.height = (db / 12 * 50) + '%'; }
        else { filled.style.bottom = (50 + db / 12 * 50) + '%'; filled.style.height = (-db / 12 * 50) + '%'; }
      };
      const setVal = e => {
        const r = slider.getBoundingClientRect();
        let db = 12 - (e.clientY - r.top) / r.height * 24;
        db = Math.max(-12, Math.min(12, Math.round(db * 2) / 2));
        S.eq.bands[i] = db; S.eq.preset = 'custom';
        TT.$('eq-preset').value = 'custom';
        render(); drawEqCurve(); commit();
      };
      slider.addEventListener('pointerdown', e => {
        slider.setPointerCapture(e.pointerId); setVal(e);
        const move = ev => setVal(ev);
        const up = () => { slider.removeEventListener('pointermove', move); slider.removeEventListener('pointerup', up); };
        slider.addEventListener('pointermove', move); slider.addEventListener('pointerup', up);
      });
      slider.addEventListener('dblclick', () => { S.eq.bands[i] = 0; S.eq.preset = 'custom'; render(); drawEqCurve(); commit(); });
      renderNodes.push(render);
    });
    setPreamp = TT.bindHSlider(TT.$('eq-preamp'), v => {
      S.eq.preamp = Math.round((v * 24 - 12) * 2) / 2;
      setPreamp((S.eq.preamp + 12) / 24);
      drawEqCurve(); commit();
    });
  }

  TT.onBus(({ event, data }) => {
    if (event === 'eq:changed' || event === 'state:init') { S.eq = Object.assign({}, S.eq, data && (event === 'state:init' ? data.eq : data)); refreshAll(); }
  });

  document.addEventListener('DOMContentLoaded', async () => {
    const initial = await window.tt.state();
    TT.initCommon(initial);
    S.eq = Object.assign({}, S.eq, initial.eq || {});
    initSliders();
    refreshAll();
    TT.$('eq-enable').onchange = e => { S.eq.enabled = e.target.checked; refreshAll(); commit(); };
    TT.$('eq-preset').onchange = e => {
      const v = e.target.value; S.eq.preset = v;
      if (PRESETS[v]) S.eq.bands = PRESETS[v].slice();
      if (v !== 'custom') S.eq.enabled = true;
      refreshAll(); commit();
    };
    TT.$('eq-reset').onclick = () => {
      S.eq.bands = [0,0,0,0,0,0,0,0,0,0]; S.eq.preamp = 0; S.eq.preset = 'flat';
      refreshAll(); commit();
    };
    window.addEventListener('resize', drawEqCurve);
  });
})();
