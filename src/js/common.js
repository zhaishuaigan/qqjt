/* 各独立窗口共享：命名空间、IPC 同步、主题、弹窗与通用控件 */
(function () {
  const THEMES = [
    ['red', '烈焰红', '#d93848'], ['orange', '阳光橙', '#e88424'],
    ['yellow', '柠檬黄', '#e5c02d'], ['green', '青草绿', '#32ab62'],
    ['cyan', '碧海青', '#18a6b8'], ['blue', '经典蓝', '#2f7fe0'],
    ['purple', '梦幻紫', '#9450d6']
  ];

  const TT = {
    state: {},
    $: id => document.getElementById(id),
    esc: s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
    fmtTime: sec => {
      sec = Math.max(0, Math.floor(Number(sec) || 0));
      const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
      return h ? `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`
               : `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
    },
    fmtSize: b => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.round(b / 1024) + ' KB',
    send: (event, data) => window.tt.send(event, data),
    onBus: fn => window.tt.onBus(fn),
    THEMES
  };

  let toastTimer = null;
  TT.toast = function (msg) {
    let el = TT.$('tt-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'tt-toast';
      el.style.cssText = 'position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:99999;' +
        'background:linear-gradient(180deg,#f7fbff,#c9def5);border:1px solid #356299;border-radius:4px;' +
        'padding:5px 12px;color:#153f73;font-size:11px;box-shadow:0 4px 14px rgba(0,0,0,.3);pointer-events:none;white-space:nowrap;';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.style.display = 'none'; }, 2400);
  };

  TT.modal = {
    show(title, html, actions = []) {
      if (!TT.$('modal-backdrop')) return;
      TT.$('modal-title').textContent = title;
      TT.$('modal-body').innerHTML = html;
      const box = TT.$('modal-actions');
      box.innerHTML = '';
      actions.forEach(a => {
        const b = document.createElement('button');
        b.className = 'tt-btn' + (a.primary ? ' pressed' : '');
        b.textContent = a.label;
        b.onclick = a.click;
        box.appendChild(b);
      });
      TT.$('modal-backdrop').classList.add('show');
    },
    close() { const el = TT.$('modal-backdrop'); if (el) el.classList.remove('show'); }
  };

  TT.bindHSlider = function (el, onChange) {
    const set = v => {
      const pct = Math.max(0, Math.min(100, v * 100));
      el.querySelector('.fill').style.width = pct + '%';
      el.querySelector('.thumb').style.left = pct + '%';
    };
    const fromEvt = e => {
      const r = el.getBoundingClientRect();
      return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    };
    el.addEventListener('pointerdown', e => {
      el.setPointerCapture(e.pointerId);
      onChange(fromEvt(e));
      const move = ev => onChange(fromEvt(ev));
      const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
    });
    return set;
  };

  TT.applyTheme = function (name) {
    const found = THEMES.find(t => t[0] === name);
    const theme = found ? name : 'blue';
    TT.state.theme = theme;
    document.documentElement.dataset.theme = theme;
    const icon = `../../build/assets/theme-${theme}.png`;
    document.querySelectorAll('.panel-icon').forEach(el => { el.src = icon; });
    document.querySelectorAll('.theme-swatch').forEach(b => b.classList.toggle('active', b.dataset.theme === theme));
    const nameEl = TT.$('theme-name');
    if (nameEl) nameEl.textContent = found ? found[1] : '经典蓝';
  };

  TT.updateVisibility = function (vis) {
    if (!vis) return;
    for (const [name, shown] of Object.entries(vis)) {
      document.querySelectorAll(`[data-panel-toggle="${name}"]`).forEach(b => b.classList.toggle('pressed', !!shown));
    }
  };

  TT.initCommon = function (initialState) {
    Object.assign(TT.state, initialState || {});
    TT.applyTheme(TT.state.theme || 'blue');
    TT.updateVisibility(TT.state.visibility);

    // 主题圆点
    const swatches = TT.$('theme-swatches');
    if (swatches) {
      swatches.innerHTML = THEMES.map(([key, label, color]) =>
        `<button class="theme-swatch" data-theme="${key}" title="${label}" style="background:radial-gradient(circle at 32% 28%, #fff9, ${color} 62%)"></button>`
      ).join('');
      swatches.onclick = e => {
        const b = e.target.closest('.theme-swatch');
        if (b) TT.send('theme:changed', b.dataset.theme);
      };
    }

    // 窗口按钮
    document.querySelectorAll('[data-win]').forEach(b => {
      b.onclick = () => TT.send('window:control', b.dataset.win);
    });
    // 面板显隐开关
    document.querySelectorAll('[data-panel-toggle]').forEach(b => {
      b.onclick = () => TT.send('panel:toggle', b.dataset.panelToggle);
    });

    const x = TT.$('modal-x');
    if (x) x.onclick = () => TT.modal.close();
    const bd = TT.$('modal-backdrop');
    if (bd) bd.onclick = e => { if (e.target.id === 'modal-backdrop') TT.modal.close(); };

    document.addEventListener('pointerdown', e => {
      if (!e.target.closest('#ctx-menu')) { const m = TT.$('ctx-menu'); if (m) m.classList.remove('show'); }
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') { TT.modal.close(); const m = TT.$('ctx-menu'); if (m) m.classList.remove('show'); }
    });

    TT.onBus(({ event, data }) => {
      if (event === 'state:init') {
        Object.assign(TT.state, data || {});
        TT.applyTheme(TT.state.theme);
        TT.updateVisibility(TT.state.visibility);
      } else if (event === 'theme:changed') {
        TT.applyTheme(data);
      } else if (event === 'panel:visibility') {
        TT.updateVisibility(data);
      } else if (event === 'settings:update') {
        Object.assign(TT.state, data || {});
      } else if (event === 'lyrics:update') {
        TT.state.lyricsRaw = data && data.raw || '';
        TT.state.lyricsPath = data && data.path || '';
        TT.state.lyricsLines = data && data.lines || [];
      } else if (event === 'toast') {
        TT.toast(data);
      }
    });
  };

  window.TT = TT;
})();
