/* Kolio mode: the morning shift on an old Nokia. From 8:00 to 11:00 a big "Nokia mode" bubble floats in the
   top right corner, on Kolio's own profile only (the hot section computer). It opens a Nokia drawn over the app: a green
   backlit screen in big pixel letters with the to-do list, who is on, tonight's guests, a torch and Snake.
   Keys: the arrows or 2/8 move, OK or Enter picks, C or Escape goes back. At 11:00 the battery runs out. */
(function () {
  'use strict';
  const K = window.K, D = K.D;
  const KOLIO = ['mKQ8WXbk6bOBUvAY6ej8bI8k7GN2'];
  const FROM = 8, TO = 11;
  const pad = (n) => String(n).padStart(2, '0');
  const now = () => new Date();
  const ALL_DAY = ['2026-12-22', '2026-12-23']; /* days it stays on all day (Ivo's ask: the first day) */
  K.nokiaHours = () => {
    const n = now(), d = n.getFullYear() + '-' + pad(n.getMonth() + 1) + '-' + pad(n.getDate()), h = n.getHours();
    return ALL_DAY.includes(d) || (h >= FROM && h < TO);
  };
  K.nokiaAllowed = () => !!(K.me && KOLIO.includes(K.me.id)) && K.nokiaHours();

  /* ---------- what the phone shows, read from the app ---------- */
  function todo() {
    const st = K.getStation(), out = [];
    try {
      K.dayTasks(st).filter((d) => d.status === 'need' && !String(d.key).startsWith('evt-') && !String(d.key).startsWith('auto-'))
        .forEach((d) => out.push({ name: K.trName(d.name), urgent: !!d.urgent, done: () => K.tDoneTask(st, { key: d.key, name: d.name, note: d.note || '' }, d._id) }));
      K.checkItems(st).filter((it) => K.markState(st, it.id) === 'do' || K.isUrgent(st, it.id))
        .forEach((it) => out.push({ name: K.trName(it.name, it.en), urgent: K.isUrgent(st, it.id), done: () => K.tDoneMark(st, it) }));
    } catch (e) { /* the lists are not ready yet */ }
    return out.sort((a, b) => (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0));
  }
  function crew() { try { return K.onToday().map((x) => K.personName(x.id) + ' ' + x.code); } catch (e) { return []; } }
  function guests() {
    const d = D.kres && D.kres.date === K.day(0) ? D.kres : null;
    if (!d) return null;
    return (d.list || []).filter((r) => !r.seated).map((r) => (r.t || '') + ' ' + (r.p ? r.p + 'p ' : '') + (r.name || '')).slice(0, 30);
  }

  /* ---------- the phone ---------- */
  let root = null, scr = null, state = null, clock = 0, snake = null;
  const MENU = [['To do', 'todo'], ['On today', 'crew'], ['Guests', 'guests'], ['Torch', 'torch'], ['Snake', 'snake'], ['Exit', 'exit']];

  function beep(f) {
    try {
      const A = beep.a || (beep.a = new (window.AudioContext || window.webkitAudioContext)());
      const o = A.createOscillator(), g = A.createGain();
      o.type = 'square'; o.frequency.value = f || 1760; g.gain.value = 0.03;
      o.connect(g); g.connect(A.destination); o.start(); o.stop(A.currentTime + 0.05);
    } catch (e) { /* no sound */ }
  }
  const el = (t, cls, txt) => { const e = document.createElement(t); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

  function bars() {
    const b = el('div', 'nk-bars');
    const sig = el('div', 'nk-sig'); for (let i = 1; i <= 4; i++) { const x = el('i'); x.style.height = (i * 3 + 2) + 'px'; sig.append(x); }
    const bat = el('div', 'nk-bat'); for (let i = 1; i <= 4; i++) { const x = el('i'); x.style.height = (i * 3 + 2) + 'px'; bat.append(x); }
    b.append(sig, el('span', 'nk-time', pad(now().getHours()) + ':' + pad(now().getMinutes())), bat);
    return b;
  }
  function list(title, rows, sel, soft) {
    const box = el('div', 'nk-list');
    box.append(el('div', 'nk-title', title));
    const start = Math.max(0, Math.min(sel - 1, rows.length - 4));
    rows.slice(start, start + 4).forEach((r, k) => { const row = el('div', 'nk-row' + (start + k === sel ? ' on' : ''), r); box.append(row); });
    if (!rows.length) box.append(el('div', 'nk-row', '(empty)'));
    if (rows.length > 4) { const sb = el('div', 'nk-sb'), th = el('i'); th.style.top = Math.round(sel / Math.max(1, rows.length - 1) * 80) + '%'; sb.append(th); box.append(sb); }
    return [box, el('div', 'nk-soft', soft)];
  }

  function draw() {
    if (!scr) return;
    scr.replaceChildren();
    root.classList.toggle('torch', state.v === 'torch');
    if (state.v === 'snake') { scr.append(snake.canvas, el('div', 'nk-soft', snake.dead ? 'Again' : 'Score ' + snake.score)); return; }
    scr.append(bars());
    if (state.v === 'home') {
      scr.append(el('div', 'nk-op', 'KOLIO'), el('div', 'nk-big', pad(now().getHours()) + ':' + pad(now().getMinutes())),
        el('div', 'nk-sub', K.ST[K.getStation()] || ''), el('div', 'nk-soft', 'Menu'));
    } else if (state.v === 'menu') {
      scr.append(...list('Menu', MENU.map((m, i) => (i + 1) + ' ' + m[0]), state.i, 'Select'));
    } else if (state.v === 'todo') {
      state.rows = todo();
      if (state.i >= state.rows.length) state.i = Math.max(0, state.rows.length - 1);
      scr.append(...list('To do ' + state.rows.length, state.rows.map((r) => (r.urgent ? '! ' : '') + r.name), state.i, state.rows.length ? 'Done' : 'Back'));
    } else if (state.v === 'ask') {
      scr.append(el('div', 'nk-msg', state.row.name), el('div', 'nk-msg', 'Done?'), el('div', 'nk-soft', 'Yes'));
    } else if (state.v === 'msg') {
      scr.append(el('div', 'nk-msg big', state.msg), el('div', 'nk-soft', 'OK'));
    } else if (state.v === 'crew') {
      scr.append(...list('On today', crew(), state.i, 'Back'));
    } else if (state.v === 'guests') {
      const g = guests();
      scr.append(...list('Guests', g || ['No list yet'], state.i, 'Back'));
    } else if (state.v === 'torch') {
      scr.append(el('div', 'nk-msg big', 'TORCH ON'), el('div', 'nk-soft', 'Off'));
    } else if (state.v === 'empty') {
      scr.append(el('div', 'nk-msg big', 'Battery'), el('div', 'nk-msg big', 'empty'), el('div', 'nk-soft', 'Bye'));
    }
  }

  function count() {
    if (state.v === 'menu') return MENU.length;
    if (state.v === 'todo') return (state.rows || []).length;
    if (state.v === 'crew') return crew().length;
    if (state.v === 'guests') return (guests() || ['']).length;
    return 0;
  }
  function go(v, i) { state.v = v; state.i = i || 0; draw(); }
  function key(k) {
    if (!root) return;
    beep(k === 'c' ? 1320 : 1760);
    if (state.v === 'snake') { snake.key(k); return; }
    if (state.v === 'empty') { close(); return; }
    if (k === 'up' || k === 'down') { const n = count(); if (n) { state.i = (state.i + (k === 'up' ? n - 1 : 1)) % n; draw(); } return; }
    if (/^[1-9]$/.test(k) && state.v === 'menu' && MENU[+k - 1]) { state.i = +k - 1; k = 'ok'; }
    if (k === 'c') {
      if (state.v === 'home') return close();
      if (state.v === 'ask') return go('todo', state.back);
      if (state.v === 'msg') return go('todo', 0);
      return go(state.v === 'menu' ? 'home' : 'menu', MENU.findIndex((m) => m[1] === state.v) + 1 ? MENU.findIndex((m) => m[1] === state.v) : 0);
    }
    if (k !== 'ok') return;
    if (state.v === 'home') return go('menu');
    if (state.v === 'menu') {
      const w = MENU[state.i][1];
      if (w === 'exit') return close();
      if (w === 'snake') { snake = Snake(); state.v = 'snake'; draw(); return; }
      return go(w);
    }
    if (state.v === 'todo') { const r = (state.rows || [])[state.i]; if (!r) return go('menu', 0); state.row = r; state.back = state.i; return go('ask'); }
    if (state.v === 'ask') { try { state.row.done(); } catch (e) { /* saved later */ } state.msg = 'Done!'; return go('msg'); }
    if (state.v === 'msg') return go('todo', 0);
    if (state.v === 'torch') return go('menu', 3);
    return go('menu', MENU.findIndex((m) => m[1] === state.v));
  }

  /* ---------- Snake, on the 84 by 48 screen ---------- */
  function Snake() {
    const W = 42, H = 20, S = 4, cv = document.createElement('canvas');
    cv.width = W * S; cv.height = H * S; cv.className = 'nk-snake';
    const ink = getComputedStyle(root).getPropertyValue('--nk-ink').trim() || '#1d2b12';
    const g = { canvas: cv, score: 0, dead: false, body: [[10, 10], [9, 10], [8, 10]], dir: [1, 0], next: [1, 0], food: null, t: 0 };
    const put = () => { let p; do { p = [Math.floor(Math.random() * W), Math.floor(Math.random() * H)]; } while (g.body.some((b) => b[0] === p[0] && b[1] === p[1])); g.food = p; };
    put();
    const paint = () => {
      const c = cv.getContext('2d'); c.clearRect(0, 0, cv.width, cv.height); c.fillStyle = ink;
      c.fillRect(0, 0, cv.width, 2); c.fillRect(0, cv.height - 2, cv.width, 2); c.fillRect(0, 0, 2, cv.height); c.fillRect(cv.width - 2, 0, 2, cv.height);
      g.body.forEach((b) => c.fillRect(b[0] * S + 1, b[1] * S + 1, S - 1, S - 1));
      c.fillRect(g.food[0] * S + 1, g.food[1] * S, S - 2, S - 2);
    };
    const step = () => {
      if (g.dead || !root) return;
      g.dir = g.next;
      const h = [(g.body[0][0] + g.dir[0] + W) % W, (g.body[0][1] + g.dir[1] + H) % H];
      if (g.body.some((b) => b[0] === h[0] && b[1] === h[1])) { g.dead = true; beep(440); draw(); paint(); return; }
      g.body.unshift(h);
      if (h[0] === g.food[0] && h[1] === g.food[1]) { g.score += 7; put(); beep(2200); draw(); } else g.body.pop();
      paint(); g.t = setTimeout(step, Math.max(70, 160 - g.score));
    };
    g.key = (k) => {
      const m = { up: [0, -1], '2': [0, -1], down: [0, 1], '8': [0, 1], left: [-1, 0], '4': [-1, 0], right: [1, 0], '6': [1, 0] }[k];
      if (m && !(m[0] === -g.dir[0] && m[1] === -g.dir[1])) g.next = m;
      if (k === 'c') { clearTimeout(g.t); g.dead = true; go('menu', 4); return; }
      if (k === 'ok' && g.dead) { snake = Snake(); draw(); }
    };
    setTimeout(() => { paint(); step(); }, 0);
    return g;
  }

  /* ---------- open and close ---------- */
  function onKey(e) {
    const m = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', ' ': 'ok', Escape: 'c', Backspace: 'c' }[e.key] || (/^[0-9]$/.test(e.key) ? e.key : null);
    if (!m) return;
    e.preventDefault(); key(m);
  }
  K.openNokia = function () {
    if (root) return;
    state = { v: 'home', i: 0 };
    root = el('div', 'nokia');
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Kolio mode');
    const phone = el('div', 'nk-phone');
    const led = el('div', 'nk-led');
    const brand = el('div', 'nk-brand', 'KOMAT');
    const glass = el('div', 'nk-glass'); scr = el('div', 'nk-screen'); glass.append(scr);
    const pad3 = el('div', 'nk-keys');
    const btn = (cls, k, label, aria) => { const b = el('button', 'nk-k ' + cls, label); b.type = 'button'; b.setAttribute('aria-label', aria || label); b.onclick = () => key(k); return b; };
    const nav = el('div', 'nk-nav');
    nav.append(btn('nk-ok', 'ok', '', 'OK'), btn('nk-c', 'c', 'C', 'Back'), btn('nk-up', 'up', '', 'Up'), btn('nk-dn', 'down', '', 'Down'));
    const digits = el('div', 'nk-digits');
    [['1', ''], ['2', 'abc'], ['3', 'def'], ['4', 'ghi'], ['5', 'jkl'], ['6', 'mno'], ['7', 'pqrs'], ['8', 'tuv'], ['9', 'wxyz'], ['*', '+'], ['0', '⎵'], ['#', '⇧']].forEach((d) => {
      const b = btn('nk-d', d[0], '', d[0]); b.append(el('b', null, d[0]), el('small', null, d[1])); digits.append(b);
    });
    pad3.append(nav, digits);
    phone.append(led, brand, glass, pad3);
    const out = el('button', 'nk-exit', '× Back to the app'); out.type = 'button'; out.onclick = close;
    root.append(phone, out);
    document.body.append(root);
    bubble();
    document.addEventListener('keydown', onKey, true);
    draw();
    clock = setInterval(() => {
      if (!K.nokiaHours() && state.v !== 'empty') { state.v = 'empty'; draw(); setTimeout(close, 4000); return; }
      if (state.v === 'home' || state.v === 'menu') draw();
    }, 20000);
  };
  function close() {
    if (!root) return;
    clearInterval(clock); if (snake) clearTimeout(snake.t);
    document.removeEventListener('keydown', onKey, true);
    root.remove(); root = null; scr = null; snake = null;
    K.render();
    bubble();
  }
  K.closeNokia = close;

  /* the big "Nokia mode" bubble in the top right corner, only on Kolio's profile from 8:00 to 11:00 */
  let bub = null;
  function bubble() {
    const want = K.nokiaAllowed() && !root;
    if (want && !bub) {
      bub = el('button', 'nk-bubble');
      bub.type = 'button';
      bub.setAttribute('aria-label', 'Nokia mode');
      bub.append(K.icon('phone'), el('span', null, 'Nokia mode'));
      bub.onclick = () => K.openNokia();
      document.body.append(bub);
    } else if (!want && bub) { bub.remove(); bub = null; }
  }
  K.nokiaBubble = bubble;
  setInterval(bubble, 10000);
  setTimeout(bubble, 1500);
})();
