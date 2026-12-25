/* 千千静听 LCD 频谱分析仪 */
(function () {
  const canvas = TT.$('spectrum');
  const ctx = canvas.getContext('2d');
  const BARS = 32;
  const levels = new Float32Array(BARS);
  const peaks = new Float32Array(BARS);
  let dataProvider = null;
  let t = 0;

  function css(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  function resize() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  function frame() {
    const r = canvas.getBoundingClientRect();
    const w = r.width, h = r.height;
    ctx.clearRect(0, 0, w, h);
    let freq = dataProvider ? dataProvider() : null;
    t += 0.045;

    const cTop = css('--t-lcd-bar1') || '#5cf2ff';
    const cBot = css('--t-lcd-bar2') || '#127cd0';
    const cPeak = css('--t-lcd-peak') || '#e8ffff';

    const grad = ctx.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, cBot);
    grad.addColorStop(0.75, cTop);
    grad.addColorStop(1, cPeak);

    const gap = 1.5;
    const bw = (w - gap * (BARS - 1)) / BARS;
    for (let i = 0; i < BARS; i++) {
      let target = 0;
      if (freq && freq.length) {
        // 对数映射到频段，低频更宽
        const bin = Math.floor(Math.pow(i / BARS, 1.65) * (freq.length * 0.72)) + 1;
        let sum = 0, cnt = 0;
        for (let k = bin; k < Math.min(freq.length, bin + 3); k++) { sum += freq[k]; cnt++; }
        target = Math.min(1, (cnt ? sum / cnt : 0) / 210 * 1.35);
      } else if (TT.state.playing) {
        target = 0.16 + 0.12 * Math.abs(Math.sin(t * 1.3 + i * 0.45));
      }
      levels[i] += (target - levels[i]) * (target > levels[i] ? 0.45 : 0.14);
      if (levels[i] > peaks[i]) peaks[i] = levels[i];
      else peaks[i] = Math.max(levels[i], peaks[i] - 0.012);

      const bh = Math.max(1, levels[i] * (h - 4));
      const x = i * (bw + gap);
      ctx.fillStyle = grad;
      ctx.globalAlpha = 0.86;
      ctx.fillRect(x, h - bh, bw, bh);
      // 高光顶边
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = cPeak;
      ctx.fillRect(x, h - bh, bw, 1);
      // 峰值保持点
      if (peaks[i] > 0.04) {
        ctx.fillStyle = cPeak;
        ctx.globalAlpha = 0.75;
        ctx.fillRect(x, h - peaks[i] * (h - 4) - 1.5, bw, 1.5);
      }
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  TT.spectrum = { setDataProvider: fn => { dataProvider = fn; }, resize };
})();
