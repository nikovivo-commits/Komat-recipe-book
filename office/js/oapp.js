/* The back office's shell: boot, routing, header and tab bar, redraws that keep scroll and typing.
   It looks and works like the floor book (same styles, same helpers), with the office's own tabs. */
(function () {
  'use strict';
  const K = window.K, h = K.h, D = K.D, ui = K.ui;
  K.mode = 'pending';
  K.me = { id: '', admin: false, canWrite: null };
  /* the floor's pages translate what they change in place; the office is in English only */
  K.T = K.T || ((s) => s);

  /* icons the office needs on top of the kitchen's */
  Object.assign(K.ICONS, {
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
    coins: '<circle cx="9" cy="9" r="5.5"/><path d="M14.5 9.6a5.5 5.5 0 1 1-4.9 4.9M9 6.5v5M7.2 8h3"/>',
    percent: '<path d="M6 18L18 6"/><circle cx="7.5" cy="7.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/>',
    bottle: '<path d="M10 2.5h4M10.5 2.5v4.3c0 .8-.4 1.3-1 1.8A4 4 0 0 0 8 11.7V20a1.5 1.5 0 0 0 1.5 1.5h5A1.5 1.5 0 0 0 16 20v-8.3a4 4 0 0 0-1.5-3.1c-.6-.5-1-1-1-1.8V2.5"/><path d="M8 13.5h8v4.5H8z"/>',
    glass: '<path d="M7.5 3h9l-.6 6.2a3.9 3.9 0 0 1-7.8 0z"/><path d="M8 7.5h8M12 13.2v7.3M8.5 20.5h7"/>',
    team: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0M16 5.2a3.2 3.2 0 0 1 0 5.6M17.5 14.3A6 6 0 0 1 21 20"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v5h-5"/>',
    sliders: '<path d="M5 7h7M18 7h1M5 12h2M12 12h7M5 17h9M19 17h0"/><circle cx="15" cy="7" r="2"/><circle cx="9.5" cy="12" r="2"/><circle cx="16.5" cy="17" r="2"/>',
    truck: '<path d="M3 6h11v10H3zM14 9h4l3 3.5V16h-7"/><circle cx="7" cy="18" r="1.8"/><circle cx="17.5" cy="18" r="1.8"/>',
    scale: '<path d="M12 4v16M6 20h12M5 8h14M5 8l-2.5 6a3 3 0 0 0 5 0zM19 8l-2.5 6a3 3 0 0 0 5 0z"/>',
    swap: '<path d="M7 4v14M3.5 14.5L7 18l3.5-3.5M17 20V6M13.5 9.5L17 6l3.5 3.5"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    backspace: '<path d="M9 6h10a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 18H9l-6-6z"/><path d="M12 9.5l5 5M17 9.5l-5 5"/>',
    share: '<path d="M12 15V4M8 7.5L12 3.5l4 4M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>',
    clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4.5h6M8.5 10h7M8.5 14h7M8.5 18h4"/>',
    kitchen: '<path d="M7 14.5V20h10v-5.5"/><path d="M7 14.5a4 4 0 0 1-1.6-7.6A4.5 4.5 0 0 1 12 4a4.5 4.5 0 0 1 6.6 2.9A4 4 0 0 1 17 14.5z"/><path d="M7 17h10"/>',
    plate: '<path d="M4 17a8 8 0 0 1 16 0z"/><path d="M2.5 17h19M12 7V5.3M10.3 5.3h3.4M5 20h14"/>',
    table: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M3.5 10h17M3.5 14.5h17M9.5 5v14"/>',
    receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6v.2"/>',
  });

  const TABS = [['today', 'Today', 'sun'], ['sales', 'Sales', 'chart'], ['stock', 'Stock', 'bottle'], ['costs', 'Costs', 'percent'], ['events', 'Events', 'rota']];
  const TAB_OF = { count: 'stock', order: 'stock', hypelist: 'stock', import: 'today' };
  const VIEWS = ['today', 'sales', 'stock', 'costs', 'events', 'count', 'order', 'hypelist', 'import'];
  /* pages of the floor book that the stock code points at: in the office they all lead back to Stock */
  const ALIAS = { manage: 'stock', wine: 'stock', open: 'stock', tonight: 'today' };

  /* ---------- navigation ---------- */
  const hashFor = () => (VIEWS.includes(ui.view) ? ui.view : '');
  function fromHash(hs) {
    hs = String(hs || '').replace(/^#/, '');
    if (VIEWS.includes(hs)) { ui.view = hs; return true; }
    return false;
  }
  /* the page sits under <base href="../">, so history entries name this page's own address */
  const here = (hs) => location.pathname + location.search + (hs ? '#' + hs : '');
  const scrollMem = {};
  K.go = function (view, opts) {
    opts = opts || {};
    /* a drink has no page of its own here: its count and its bottles in and out open as a sheet */
    if (view === 'winepage') { if (K.wine(opts.id)) { ui.sheet = { type: 'drink', id: opts.id }; render(); } return; }
    view = ALIAS[view] || view;
    scrollMem[ui.view] = window.scrollY;
    ui.view = view;
    ui.sheet = null;
    const hs = hashFor();
    try { if (hs && location.hash !== '#' + hs) history.pushState({ k: 1 }, '', here(hs)); } catch (e) { /* file:// */ }
    const draw = () => { render(true); if (opts.restore && scrollMem[ui.view]) window.scrollTo(0, scrollMem[ui.view]); };
    if (K.transition) K.transition(draw); else draw();
  };
  window.addEventListener('popstate', () => {
    ui.sheet = null;
    scrollMem[ui.view] = window.scrollY;
    if (!fromHash(location.hash)) ui.view = 'today';
    render(true);
    if (scrollMem[ui.view]) window.scrollTo(0, scrollMem[ui.view]);
  });
  K.back = function (fallback) {
    if (history.state && history.state.k) { history.back(); return; }
    K.go(ALIAS[fallback] || fallback || TAB_OF[ui.view] || 'today', { restore: true });
  };

  /* ---------- rendering ---------- */
  const app = document.getElementById('app');
  let lastTouch = 0, bgT = null, bgTries = 0;
  ['pointerdown', 'keydown', 'input', 'touchstart'].forEach((n) => document.addEventListener(n, () => { lastTouch = Date.now(); }, true));
  function userBusy() {
    const a = document.activeElement, tg = a && a.tagName;
    return Date.now() - lastTouch < 1500 || ((tg === 'INPUT' || tg === 'TEXTAREA' || tg === 'SELECT') && !a.readOnly);
  }
  /* in the middle of something that a redraw or a reload would spoil: an open sheet, a count, an import, typing */
  K.inTheMiddle = function () {
    const a = document.activeElement, tg = a && a.tagName;
    return !!(ui.sheet || ui.view === 'count' || ui.view === 'import' || ((tg === 'INPUT' || tg === 'TEXTAREA' || tg === 'SELECT') && !a.readOnly));
  };
  K.hold = 0;
  K.release = function () { if (!K.hold) return; K.hold = 0; if (K.held) { K.held = false; K.refresh(); } };
  K.refresh = function (now) {
    if (K.hold) { K.held = true; return; }
    if (now) { clearTimeout(bgT); bgT = null; render(); return; }
    /* live data: records that arrive together draw the screen once, and it waits while somebody is tapping or typing */
    clearTimeout(bgT);
    bgT = setTimeout(function go() {
      bgT = null;
      if (userBusy() && bgTries < 30) { bgTries++; bgT = setTimeout(go, 900); return; }
      bgTries = 0; render();
    }, 80);
  };
  function render(toTop) {
    const ae = document.activeElement, fid = ae && ae.id;
    let sel = null;
    try { if (fid && typeof ae.selectionStart === 'number') sel = [ae.selectionStart, ae.selectionEnd]; } catch (e) { /* not a text field */ }
    const y = window.scrollY, sb = document.querySelector('.sheet-body'), sy = sb ? sb.scrollTop : 0, hadSheet = !!sb;
    const hadOverlay = !!document.querySelector('.sheet-back');
    if (K.chartTipOff) K.chartTipOff();
    app.textContent = '';
    const out = view();
    app.append(out.top || header());
    document.body.classList.remove('over-photo');
    if (K.demo) app.append(h('div', { class: 'viewer-note' }, K.icon('sparkle'), h('span', null, 'Demo with made-up numbers. It lives in this browser only; nothing here is the restaurant’s.')));
    if (out.tabs !== false && D.denied && K.officeOK()) app.append(K.rulesNote());
    app.append(h('main', { id: 'main', class: 'main' + (out.wide ? ' wide' : '') }, out.body));
    if (out.tabs !== false) app.append(tabbar());
    if (out.bar) app.append(h('div', { class: 'actionbar' }, h('div', { class: 'actionbar-in' }, out.bar)));
    document.body.classList.toggle('has-tabs', out.tabs !== false);
    document.body.classList.toggle('has-bar', !!out.bar);
    if (ui.sheet && K.SHEETS[ui.sheet.type]) { const s = K.SHEETS[ui.sheet.type](ui.sheet); if (s) { if (hadOverlay) s.classList.add('still'); app.append(s); } }
    document.body.classList.toggle('locked', !!ui.sheet);
    window.scrollTo(0, toTop ? 0 : y);
    const nsb = document.querySelector('.sheet-body');
    if (nsb && hadSheet) nsb.scrollTop = sy;
    if (fid) {
      const el = document.getElementById(fid);
      if (el && el !== document.activeElement) {
        try { el.focus({ preventScroll: true }); if (sel && typeof el.setSelectionRange === 'function') el.setSelectionRange(sel[0], sel[1]); } catch (e) { /* not focusable */ }
      }
    }
    if (out.after) out.after();
  }
  K.render = render;
  const onScroll = () => document.body.classList.toggle('scrolled', window.scrollY > 24);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  function view() {
    if (K.mode === 'pending') return { body: loading('Opening the back office…'), tabs: false };
    if (K.mode === 'firebase' && ui.auth) return K.V.login();
    if (!K.officeOK()) return K.V.noaccess();
    /* made a manager while the page was open: the data starts coming in */
    K.resubscribe();
    return (K.V[ui.view] || K.V.today)();
  }
  function loading(msg) {
    return h('div', { class: 'boot' }, h('div', { class: 'boot-mark' }, brandMark()), h('p', { class: 'muted' }, msg));
  }
  K.loadingBox = (msg) => h('div', { class: 'empty' }, h('strong', null, msg || 'Loading'), 'One moment.');

  /* ---------- header and tabs ---------- */
  function brandMark() { return h('img', { class: 'logo', src: 'assets/brand/logo.png', alt: 'Komat' }); }
  K.brandMark = brandMark;
  function badge(tab) {
    if (K.mode === 'pending' || ui.auth || !K.officeOK()) return null;
    if (tab === 'stock') { const n = K.takeList().filter((w) => K.stockState(w) === 'out').length; return n ? h('span', { class: 'badge', 'aria-label': n + ' drinks out' }, String(n)) : null; }
    if (tab === 'events') { const n = K.eventsOn(K.day(0)).filter(K.isLive).length; return n ? h('span', { class: 'badge dot', 'aria-label': 'An event today' }) : null; }
    return null;
  }
  function tabButtons(cls) {
    const cur = TAB_OF[ui.view] || ui.view;
    return TABS.map((t) => h('button', { type: 'button', class: cls, 'aria-current': cur === t[0] ? 'page' : null, onclick: () => tabTap(t[0]) },
      h('span', { class: 'tab-ico' }, K.icon(t[2]), badge(t[0])), h('span', { class: 'tab-lbl' }, t[1])));
  }
  function tabTap(tab) {
    if (ui.view !== tab) { K.go(tab); return; }
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function header() {
    return h('header', { class: 'top over' }, h('div', { class: 'top-in' },
      h('button', { type: 'button', class: 'brand', 'aria-label': 'Komat back office', onclick: () => K.go('today') }, brandMark(), h('span', { class: 'floor-tag' }, 'Office')),
      h('nav', { class: 'tabs-desk', 'aria-label': 'Sections' }, tabButtons('dtab')),
      h('span', { class: 'grow' }),
      h('a', { class: 'icon-btn on-dark', href: '../floor/', 'aria-label': 'Open the floor book', title: 'The floor book' }, K.icon('glass')),
      h('a', { class: 'icon-btn on-dark', href: '../', 'aria-label': 'Open the kitchen book', title: 'The kitchen book' }, K.icon('kitchen')),
      h('button', { type: 'button', class: 'icon-btn on-dark', 'aria-label': 'Settings', onclick: () => { ui.sheet = { type: 'settings' }; render(); } }, K.icon('gear'))));
  }
  /* the stock pages are shared with the floor book, where they hang under a page called Manage; here they hang under Stock */
  K.subbar = function (backLabel, onBack, actions, title) {
    return h('header', { class: 'top sub' }, h('div', { class: 'top-in' },
      h('button', { type: 'button', class: 'back-btn', onclick: onBack }, K.icon('back'), h('span', null, backLabel === 'Manage' ? 'Stock' : backLabel)),
      title ? h('span', { class: 'sub-title' }, title) : h('span', { class: 'grow' }),
      h('div', { class: 'sub-acts' }, actions)));
  };
  function tabbar() { return h('nav', { class: 'tabbar', 'aria-label': 'Sections' }, tabButtons('mtab')); }
  /* the search box, the same as the other two books' */
  K.searchBox = function (id, value, placeholder, onInput) {
    const q = h('input', { class: 'search-in', id: id, type: 'search', placeholder: placeholder, 'aria-label': placeholder, value: value,
      autocomplete: 'off', autocapitalize: 'off', spellcheck: false, enterkeyhint: 'search',
      oninput: (e) => onInput(e.target.value), onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } });
    return h('div', { class: 'search-dock' }, h('div', { class: 'search' }, K.icon('search'), q,
      value ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Clear search', onclick: () => { onInput(''); K.render(); const el = document.getElementById(id); if (el) el.focus(); } }, K.icon('close')) : null));
  };
  /* Latin letters find Cyrillic ("mavrud" finds Мавруд) */
  K.matches = function (text, q) {
    text = String(text || '').toLowerCase(); q = String(q || '').trim().toLowerCase();
    if (!q) return true;
    if (text.includes(q)) return true;
    return /[a-z]/.test(q) && K.latin(text).includes(q);
  };
  K.canEdit = () => !!(K.me && K.me.admin);
  K.canWrite = () => !(K.me && K.me.viewer);
  /* the floor's stock rows show a bottle's label; here a dot in the drink's colour is enough */
  K.wineLabel = (w) => h('span', { class: 'o-kind k-' + ((w && w.colour) || 'red'), 'aria-hidden': 'true' });
  /* the page title with what belongs beside it */
  K.pageTop = (title, sub, side) => h('div', { class: 'o-top' }, h('div', { class: 'o-top-txt' }, h('h1', { class: 'ptitle' }, title), sub ? h('p', { class: 'psub' }, sub) : null), side || null);
  /* the new collections are closed until the rules are published in the Firebase console: say so, once, on every page */
  K.rulesNote = () => h('button', { type: 'button', class: 'o-rules', onclick: () => { ui.sheet = { type: 'rules' }; render(); } }, K.icon('lock'),
    h('span', null, h('b', null, 'One step left: publish the new database rules. '), 'Until then sales, costs and event money cannot be read or saved. Tap to see how.'));

  /* ---------- boot ---------- */
  async function boot() {
    render();
    if (K.Fire) {
      K.mode = 'firebase';
      K.db = K.Fire.db;
      K.assets = K.Fire.assets;
      ui.auth = 'wait';
      /* nobody joins the office with a code: the first screen is the email sign-in */
      ui.authWant = 'chef';
      fromHash(location.hash);
      try { history.replaceState({ k: 0 }, '', here(location.hash.slice(1) || hashFor())); } catch (e) { /* file:// */ }
      K.Fire.start();
      render(true);
      return;
    }
    K.mode = 'local';
    K.demo = !!window.KOMAT_DEMO;
    /* the demo is built from the house drinks list that comes with the floor book, plus made-up sales. It is made
       fresh every day, so "today" in the demo is always today. */
    const key = K.demo ? 'komat.office.demo.v2.' + K.day(0) : 'komat.office.db.v1';
    if (K.demo) { try { Object.keys(localStorage).forEach((k) => { if (k.indexOf('komat.office.demo.') === 0 && k !== key) localStorage.removeItem(k); }); } catch (e) { /* private mode */ } }
    const house = K.demo ? await fetch('floor/data/house.json').then((r) => (r.ok ? r.json() : null)).catch(() => null) : null;
    K.db = new K.LocalDB(K.demo && K.demoSeed ? (docs) => K.demoSeed(docs, house || {}) : null, key);
    K.assets = K.LocalAssets;
    K.me = { id: '', admin: true, canWrite: true, role: 'owner', name: K.demo ? 'Demo' : K.store.get('fohName', '') };
    fromHash(location.hash);
    try { history.replaceState({ k: 0 }, '', here(location.hash.slice(1) || hashFor())); } catch (e) { /* file:// */ }
    K.subscribe();
    render(true);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
