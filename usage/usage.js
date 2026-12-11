/* How the three books are used. Reads the usage numbers the books keep (js/usage.js: one record a day for each
   device and app, with no name in it) and says what they show: how many people, how long, which pages, at what
   hours. A page of its own, apart from the books, for whoever looks after the product.
   Only the head chef, the sous chefs and devs can read the numbers: sign in to one of the books in this browser
   first. usage/?demo shows the page with made-up numbers. */
(function () {
  'use strict';
  const K = window.K, h = K.h, C = K.chart, ui = K.ui;
  const root = document.getElementById('app');
  const S = { status: 'wait', docs: [], period: '28', app: 'all' };
  const APPS = [['kitchen', 'Kitchen book'], ['floor', 'Floor book'], ['office', 'Back office']], APPNAME = { kitchen: 'Kitchen book', floor: 'Floor book', office: 'Back office' };
  const PERIODS = [['7', '7 days'], ['28', '4 weeks'], ['91', '3 months']];
  const ROLES = { cook: 'Cooks', sous: 'Sous chefs', admin: 'Head chef', owner: 'Owner', dev: 'Developers', waiter: 'Waiters', manager: 'Floor managers', viewer: 'Viewers' };
  const KINDS = [['phone', 'Phones'], ['tablet', 'Tablets'], ['computer', 'Computers']];
  const WD = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  /* the pages by the names people know them by; any other page shows under its own name */
  const PAGES = { recipes: 'Recipes', recipe: 'A recipe', mise: 'Mise en place', prep: 'Prep list', orders: 'Orders', schedule: 'Rota', events: 'Events', more: 'More', home: 'Home', today: 'Today', sales: 'Sales', stock: 'Stock',
    costs: 'Costs', count: 'Stock count', order: 'To order', hypelist: 'Everything Hype has', import: 'Bring in sales', tonight: 'Tonight', food: 'Food', wine: 'Wine list', pairing: 'Pairing', quiz: 'Quiz', guests: 'Guests', admin: 'Settings', settings: 'Settings' };
  const nice = (k) => PAGES[k] || k.charAt(0).toUpperCase() + k.slice(1);
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parse = (s) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  const shift = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
  const pretty = (s, o) => parse(s).toLocaleDateString('en-GB', o || { weekday: 'short', day: 'numeric', month: 'short' });
  /* a stretch of time a person can read: 45 s, 12 min, 3 h 20 min */
  const dur = (s) => { s = Math.round(s || 0); if (s < 60) return s + ' s'; const m = Math.round(s / 60); if (m < 60) return m + ' min'; const hh = Math.floor(m / 60), mm = m % 60; return hh + ' h' + (mm ? ' ' + mm + ' min' : ''); };
  const people = (n) => n + (n === 1 ? ' person' : ' people');
  const uniq = (l) => Object.keys(l.reduce((m, x) => { m[x] = 1; return m; }, {})).length;
  const sum = (l, f) => l.reduce((s, x) => s + (f(x) || 0), 0);

  /* ---------- the numbers ---------- */
  function demo() {
    const out = [], P = [['cook', 'kitchen', 'phone'], ['cook', 'kitchen', 'phone'], ['cook', 'kitchen', 'phone'], ['cook', 'kitchen', 'tablet'], ['sous', 'kitchen', 'phone'], ['admin', 'kitchen', 'phone'],
      ['waiter', 'floor', 'phone'], ['waiter', 'floor', 'phone'], ['waiter', 'floor', 'phone'], ['waiter', 'floor', 'phone'], ['manager', 'floor', 'phone'], ['manager', 'office', 'computer'], ['sous', 'office', 'phone'], ['admin', 'office', 'computer']];
    const V = { kitchen: [['recipes', 5], ['recipe', 9], ['mise', 6], ['prep', 4], ['orders', 2], ['schedule', 1.5], ['events', .4], ['more', .3]], floor: [['tonight', 6], ['wine', 5], ['food', 4], ['pairing', 2], ['stock', 1.2], ['quiz', 1.5], ['guests', 1], ['schedule', .8], ['events', .2]],
      office: [['today', 5], ['sales', 4], ['stock', 3], ['costs', 1.5], ['events', 1], ['count', .6], ['import', .3], ['order', .2]] };
    const SH = { kitchen: ['cook', 'scale', 'note', 'photo', 'order'], floor: ['count', 'dish', 'winefacts', 'open'], office: ['drink', 'bill', 'pours', 'event', 'costedit'] };
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 100; i++) {
      const day = shift(-i), wd = (parse(day).getDay() + 6) % 7;
      P.forEach((p, n) => {
        if (rnd() < (wd === 0 ? .7 : .3) || (i > 60 && n % 3 === 0)) return;
        const busy = (wd >= 4 ? 1.4 : 1) * (.5 + rnd()) * (p[1] === 'office' ? .7 : 1) * (i > 45 ? .7 : 1);
        const d = { day: day, app: p[1], dev: 'demo' + pad(n) + 'x', role: p[0], kind: p[2], home: n % 4 !== 0, secs: 0, opens: 1 + Math.floor(rnd() * 5), views: {}, hits: {}, sheets: {}, hours: {} };
        V[p[1]].forEach((v) => { if (rnd() < .2) return; const s = Math.round(v[1] * 60 * busy * (.4 + rnd())); d.views[v[0]] = s; d.hits[v[0]] = 1 + Math.floor((s / 60) * (.5 + rnd())); d.secs += s; });
        SH[p[1]].forEach((s, k) => { if (rnd() < .6) d.sheets[s] = 1 + Math.floor(rnd() * (5 - k)); });
        const hrs = p[1] === 'kitchen' ? [9, 10, 11, 14, 15, 16, 17, 21] : p[1] === 'floor' ? [16, 17, 18, 19, 20, 21, 22] : [10, 11, 15, 23, 0];
        let left = d.secs; hrs.forEach((hr, k) => { const s = k === hrs.length - 1 ? left : Math.round(left * rnd() * .5); d.hours[hr] = s; left -= s; });
        if (d.secs) out.push(d);
      });
    }
    return out;
  }
  function start() {
    if (window.KOMAT_DEMO) { S.docs = demo(); S.status = 'ok'; S.demo = true; draw(); return; }
    const F = window.FB, cfg = window.KOMAT_FIREBASE;
    if (!F || !cfg || !cfg.apiKey) { S.status = 'nofb'; draw(); return; }
    const app = F.initializeApp(cfg);
    const auth = F.initializeAuth(app, { persistence: [F.indexedDBLocalPersistence, F.browserLocalPersistence] });
    const fs = F.initializeFirestore(app, { localCache: F.memoryLocalCache() });
    if (cfg.emulators) { F.connectAuthEmulator(auth, cfg.emulators.auth, { disableWarnings: true }); const hp = cfg.emulators.firestore.split(':'); F.connectFirestoreEmulator(fs, hp[0], +hp[1]); }
    F.onAuthStateChanged(auth, (u) => {
      if (!u) { S.status = 'signin'; draw(); return; }
      S.status = 'wait'; draw();
      F.getDocs(F.query(F.collection(fs, 'usage'), F.where('day', '>=', shift(-200)))).then((q) => { S.docs = q.docs.map((x) => x.data()).filter((d) => d && d.day && d.app); S.status = 'ok'; draw(); },
        (e) => { S.status = e && e.code === 'permission-denied' ? 'denied' : 'error'; draw(); });
    });
  }

  /* ---------- what they say ---------- */
  function stats(list) {
    const a = { secs: sum(list, (d) => d.secs), opens: sum(list, (d) => d.opens), devs: uniq(list.map((d) => d.dev)), devdays: uniq(list.map((d) => d.day + d.dev)), days: uniq(list.map((d) => d.day)),
      views: {}, sheets: {}, hours: new Array(24).fill(0), wd: [0, 1, 2, 3, 4, 5, 6].map(() => ({ secs: 0, days: {} })), roles: {}, kinds: {}, apps: {}, home: {}, byDay: {} };
    list.forEach((d) => {
      Object.keys(d.views || {}).forEach((k) => { const v = a.views[d.app + '/' + k] || (a.views[d.app + '/' + k] = { app: d.app, key: k, secs: 0, hits: 0, devs: {} }); v.secs += d.views[k] || 0; v.hits += (d.hits || {})[k] || 0; v.devs[d.dev] = 1; });
      Object.keys(d.sheets || {}).forEach((k) => { const v = a.sheets[d.app + '/' + k] || (a.sheets[d.app + '/' + k] = { app: d.app, key: k, n: 0, devs: {} }); v.n += d.sheets[k] || 0; v.devs[d.dev] = 1; });
      Object.keys(d.hours || {}).forEach((k) => { if (+k >= 0 && +k < 24) a.hours[+k] += d.hours[k] || 0; });
      const w = a.wd[(parse(d.day).getDay() + 6) % 7]; w.secs += d.secs || 0; w.days[d.day] = 1;
      const r = a.roles[d.role || 'other'] || (a.roles[d.role || 'other'] = { secs: 0, devs: {}, dd: 0 }); r.secs += d.secs || 0; r.devs[d.dev] = 1; r.dd++;
      const k = a.kinds[d.kind || 'phone'] || (a.kinds[d.kind || 'phone'] = { secs: 0, devs: {} }); k.secs += d.secs || 0; k.devs[d.dev] = 1;
      const p = a.apps[d.app] || (a.apps[d.app] = { secs: 0, devs: {}, dd: 0, opens: 0 }); p.secs += d.secs || 0; p.devs[d.dev] = 1; p.dd++; p.opens += d.opens || 0;
      if (d.home) a.home[d.dev] = 1;
      const b = a.byDay[d.day] || (a.byDay[d.day] = { secs: 0, devs: {} }); b.secs += d.secs || 0; b.devs[d.dev] = 1;
    });
    a.perDD = a.devdays ? a.secs / a.devdays : 0;
    return a;
  }
  const count = (o) => Object.keys(o).length;
  /* a column chart in minutes, or in hours once the columns are tall: the axis shows plain numbers */
  function timeCols(cols, opts) {
    const max = Math.max.apply(null, cols.map((c) => c.value).concat([0])), inH = max >= 3 * 3600;
    return { unit: inH ? 'hours' : 'minutes', el: C.columns(cols.map((c) => Object.assign({}, c, { value: c.value / (inH ? 3600 : 60) })), Object.assign({ fmt: (v) => dur(v * (inH ? 3600 : 60)) }, opts || {})) };
  }

  function inShort(a, b, n, list) {
    const out = [], say = (t, text) => out.push(h('li', null, h('b', null, t + ' '), text));
    const move = (now, was) => { if (!was) return ''; const d = ((now - was) / was) * 100; return Math.abs(d) < 3 ? 'about the same as' : Math.round(Math.abs(d)) + '% ' + (d > 0 ? 'more than' : 'less than'); };
    say('People.', people(a.devs) + ' used ' + (S.app === 'all' ? 'the apps' : 'the ' + APPNAME[S.app].toLowerCase()) + ' in these ' + n + ' days' + (b.devs ? ', against ' + b.devs + ' in the ' + n + ' days before.' : '.') + ' On a day it is used, about ' + K.num(a.days ? a.devdays / a.days : 0) + ' people open it.');
    say('Time.', dur(a.secs) + ' on screen in all. A person who opens it spends about ' + dur(a.perDD) + ' a day in it' + (b.perDD ? ', ' + move(a.perDD, b.perDD) + ' before.' : '.') + (a.devdays ? ' They come back about ' + K.num(a.opens / a.devdays) + ' times a day.' : ''));
    if (S.app === 'all') {
      const ap = APPS.map((x) => ({ name: x[1], s: a.apps[x[0]] })).filter((x) => x.s).sort((x, y) => y.s.secs - x.s.secs);
      if (ap.length > 1) say('The three apps.', ap.map((x) => x.name + ': ' + dur(x.s.secs) + ', ' + people(count(x.s.devs))).join('. ') + '.');
      const none = APPS.filter((x) => !a.apps[x[0]]).map((x) => x[1]);
      if (none.length) say('Not opened at all.', none.join(' and ') + '.');
    }
    const vs = Object.keys(a.views).map((k) => a.views[k]).sort((x, y) => y.secs - x.secs), nm = (v) => (S.app === 'all' ? APPNAME[v.app] + ' · ' : '') + nice(v.key);
    if (vs.length) say('Most used.', vs.slice(0, 3).map((v) => nm(v) + ' (' + Math.round((v.secs / a.secs) * 100) + '% of the time)').join(', ') + '.');
    const rare = vs.filter((v) => v.secs / a.secs < 0.02).sort((x, y) => x.secs - y.secs).slice(0, 4);
    if (rare.length) say('Hardly used.', rare.map((v) => nm(v) + ' (' + dur(v.secs) + ', ' + people(count(v.devs)) + ')').join(', ') + '. Worth asking why: not needed, or hard to find?');
    let hi = 0; a.hours.forEach((v, i) => { if (v > a.hours[hi]) hi = i; });
    if (a.hours[hi] > 0) say('When.', 'The busiest hour is ' + hi + ':00 to ' + ((hi + 1) % 24) + ':00.' + (() => { const w = a.wd.map((x, i) => ({ i: i, v: count(x.days) ? x.secs / count(x.days) : 0 })).sort((x, y) => y.v - x.v); return w[0].v ? ' ' + WD[w[0].i] + ' is the busiest day of the week.' : ''; })());
    /* people who came in the first half of the stretch and not in the second */
    if (n >= 14) {
      const mid = shift(-Math.floor(n / 2)), early = {}, late = {};
      list.forEach((d) => { (d.day < mid ? early : late)[d.dev] = 1; });
      const gone = Object.keys(early).filter((k) => !late[k]).length, fresh = Object.keys(late).filter((k) => !early[k]).length;
      if (gone || fresh) say('Coming and going.', (gone ? people(gone) + ' used it in the first half of these days and not since. ' : '') + (fresh ? people(fresh) + ' started in the second half.' : ''));
    }
    const hm = count(a.home);
    say('Devices.', KINDS.filter((k) => a.kinds[k[0]]).map((k) => { const c = count(a.kinds[k[0]].devs); return c + ' ' + (c === 1 ? k[1].slice(0, -1) : k[1]).toLowerCase(); }).join(', ') + '. ' + hm + ' of ' + a.devs + ' have the app on the home screen.');
    return h('section', { class: 'o-card o-short' }, h('h2', null, 'In short'), h('ul', null, out));
  }

  function csv(list) {
    const rows = [['Day', 'App', 'Device', 'Role', 'Kind of device', 'On the home screen', 'Seconds on screen', 'Visits', 'Page', 'Seconds on the page', 'Times opened']];
    list.slice().sort((x, y) => (x.day + x.app + x.dev < y.day + y.app + y.dev ? -1 : 1)).forEach((d) => Object.keys(d.views || {}).forEach((k) => rows.push([d.day, d.app, d.dev, d.role || '', d.kind || '', d.home ? 'yes' : 'no', d.secs || 0, d.opens || 0, k, d.views[k] || 0, (d.hits || {})[k] || 0])));
    const text = '﻿' + rows.map((r) => r.map((c) => { const s = String(c == null ? '' : c); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(';')).join('\r\n');
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })), download: 'komat-usage-' + shift(0) + '.csv' });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  /* ---------- the page ---------- */
  const msg = (title, text, more) => h('div', { class: 'u-wrap' }, h('div', { class: 'empty u-msg' }, h('strong', null, title), text, more || null));
  const books = () => h('div', { class: 'btns center' }, h('a', { class: 'btn primary', href: 'office/' }, 'Open the back office'), h('a', { class: 'btn', href: 'usage/?demo' }, 'See it with made-up numbers'));
  function draw() {
    root.textContent = '';
    if (S.status === 'wait') { root.append(msg('Reading the usage numbers', 'One moment.')); return; }
    if (S.status === 'nofb') { root.append(msg('No shared database here', 'This copy of the site keeps everything on one device, so there are no usage numbers to read.', books())); return; }
    if (S.status === 'signin') { root.append(msg('Sign in first', 'This page reads the numbers with your own account. Sign in to the back office in this browser, then open this page again.', books())); return; }
    if (S.status === 'denied') { root.append(msg('These numbers are closed to this account', 'Only the head chef, the sous chefs and devs can read them. If that is you, the new database rules have not been published yet in the Firebase console (Firestore → Rules).', books())); return; }
    if (S.status === 'error') { root.append(msg('The numbers could not be read', 'Check the connection and open the page again.', books())); return; }
    const n = +S.period, from = shift(-(n - 1)), pFrom = shift(-(2 * n - 1));
    const mine = (d) => S.app === 'all' || d.app === S.app;
    const list = S.docs.filter((d) => d.day >= from && mine(d)), a = stats(list), b = stats(S.docs.filter((d) => d.day >= pFrom && d.day < from && mine(d)));
    const body = h('div', { class: 'u-wrap o-page' });
    root.append(body);
    body.append(h('div', { class: 'o-top' }, h('div', { class: 'o-top-txt' }, h('h1', { class: 'ptitle' }, 'Usage'), h('p', { class: 'psub' }, 'How the kitchen book, the floor book and the back office are used · ' + pretty(from, { day: 'numeric', month: 'short' }) + ' to ' + pretty(shift(0), { day: 'numeric', month: 'short' }))),
      h('button', { type: 'button', class: 'btn', onclick: () => csv(list) }, K.icon('download'), 'Download the numbers')));
    if (S.demo) body.append(h('p', { class: 'o-note' }, K.icon('alert'), h('span', null, 'Made-up numbers, to show the page. Nothing here is the restaurant’s.')));
    /* one row of filters, above everything it changes */
    body.append(h('div', { class: 'chips filters o-filters' }, K.seg(PERIODS, S.period, (v) => { S.period = v; draw(); }, { class: 'seg small-seg', 'aria-label': 'Period' }),
      K.seg([['all', 'All three']].concat(APPS), S.app, (v) => { S.app = v; draw(); }, { class: 'seg small-seg', 'aria-label': 'Which app' })));
    if (!list.length) {
      body.append(h('div', { class: 'empty' }, h('strong', null, 'No usage in these days'), S.docs.length ? 'Choose a longer stretch, or another app.' : 'The books start keeping these numbers once their new version is on the phones and the new database rules are published. Come back after a day of service.'));
      return;
    }
    body.append(inShort(a, b, n, list));
    body.append(h('div', { class: 'o-tiles' },
      C.tile('People', String(a.devs), b.devs ? C.versus(a.devs, b.devs, 'on the ' + n + ' days before') : null, 'Counted by device, with no names'),
      C.tile('Time on screen', dur(a.secs), b.secs ? C.versus(a.secs, b.secs, 'on the ' + n + ' days before') : null),
      C.tile('A person, a day', dur(a.perDD), b.perDD ? C.versus(a.perDD, b.perDD, 'before') : null, 'On the days they open it'),
      C.tile('Visits, a person a day', K.num(a.devdays ? a.opens / a.devdays : 0), null, 'Back after half an hour away is a new visit')));
    const grid = h('div', { class: 'o-grid' }), wide = (el) => { el.classList.add('span'); return el; };
    body.append(grid);

    /* day by day */
    const days = []; for (let i = n - 1; i >= 0; i--) days.push(shift(-i));
    const show = n <= 10 ? () => true : (d, i) => parse(d.day).getDay() === 1 || i === 0;
    const dcols = days.map((ds) => { const x = a.byDay[ds]; return { day: ds, label: pretty(ds), short: n <= 10 ? pretty(ds, { weekday: 'short' }) : String(parse(ds).getDate()) + (parse(ds).getDate() === 1 ? ' ' + pretty(ds, { month: 'short' }) : ''), value: x ? x.secs : 0, n: x ? count(x.devs) : 0,
      tip: [pretty(ds, { weekday: 'long', day: 'numeric', month: 'long' }), x ? dur(x.secs) + ' on screen' : 'Not used', x ? people(count(x.devs)) : ''].filter(Boolean) }; });
    const tc = timeCols(dcols, { showLabel: show });
    grid.append(wide(C.card('u-time', 'Time on screen', 'Day by day, in ' + tc.unit, tc.el, { head: ['Day', 'Time on screen', 'People'], num: [1, 2], rows: dcols.map((c) => [c.label, dur(c.value), String(c.n)]) })));
    grid.append(wide(C.card('u-people', 'People a day', 'How many devices opened it each day', C.columns(dcols.map((c) => ({ label: c.label, short: c.short, day: c.day, value: c.n, tip: [c.tip[0], people(c.n)] })), { showLabel: show }),
      { head: ['Day', 'People'], num: [1], rows: dcols.map((c) => [c.label, String(c.n)]) })));

    /* the three apps side by side */
    if (S.app === 'all') grid.append(C.card('u-apps', 'The three apps', 'Share of the time on screen',
      C.split(APPS.map((x, i) => ({ key: ['food', 'drink', 'other'][i], name: x[1], value: a.apps[x[0]] ? a.apps[x[0]].secs : 0 })), { fmt: dur }),
      { head: ['App', 'Time', 'People', 'A person, a day', 'Visits a day'], num: [1, 2, 3, 4], rows: APPS.map((x) => { const s = a.apps[x[0]]; return [x[1], s ? dur(s.secs) : '–', s ? String(count(s.devs)) : '0', s ? dur(s.secs / s.dd) : '–', s ? K.num(s.opens / s.dd) : '–']; }) }));

    /* who */
    const roles = Object.keys(a.roles).map((k) => Object.assign({ key: k }, a.roles[k])).sort((x, y) => y.secs - x.secs);
    grid.append(C.card('u-roles', 'Who uses it', 'Time on screen by role',
      C.bars(roles.map((r) => ({ name: ROLES[r.key] || nice(r.key), value: r.secs, note: people(count(r.devs)) + ' · ' + dur(r.secs / r.dd) + ' a person a day', tip: [ROLES[r.key] || nice(r.key), dur(r.secs), people(count(r.devs)), dur(r.secs / r.dd) + ' a person a day'] })), { fmt: dur }),
      { head: ['Role', 'Time', 'People', 'A person, a day'], num: [1, 2, 3], rows: roles.map((r) => [ROLES[r.key] || nice(r.key), dur(r.secs), String(count(r.devs)), dur(r.secs / r.dd)]) }));

    /* the pages */
    const vs = Object.keys(a.views).map((k) => a.views[k]).sort((x, y) => y.secs - x.secs), nm = (v) => (S.app === 'all' ? APPNAME[v.app] + ' · ' : '') + nice(v.key);
    const vrow = (v) => ({ name: nm(v), value: v.secs, note: people(count(v.devs)) + ' · opened ' + K.num(v.hits) + ' times' + (v.hits ? ' · ' + dur(v.secs / v.hits) + ' a time' : ''), tip: [nm(v), dur(v.secs) + ' on screen', K.pct((v.secs / a.secs) * 100) + ' of the time', people(count(v.devs))] });
    const vtable = (l) => ({ head: ['Page', 'Time', 'Opened', 'People'], num: [1, 2, 3], rows: l.map((v) => [nm(v), dur(v.secs), K.num(v.hits), String(count(v.devs))]) });
    grid.append(wide(C.card('u-pages', 'Most used pages', 'Where the time goes', C.bars(vs.slice(0, 12).map(vrow), { fmt: dur }), vtable(vs))));
    if (vs.length > 12) { const low = vs.slice(12).reverse().slice(0, 10); grid.append(C.card('u-rare', 'Least used pages', 'The least time first. Not needed, or hard to find?', C.bars(low.map(vrow), { fmt: dur }), vtable(low))); }
    const sh = Object.keys(a.sheets).map((k) => a.sheets[k]).sort((x, y) => y.n - x.n), sn = (v) => (S.app === 'all' ? APPNAME[v.app] + ' · ' : '') + nice(v.key);
    if (sh.length) grid.append(C.card('u-tools', 'Tools and forms opened', 'What people do on the pages: the sheets that open over them, by their names in the code',
      C.bars(sh.slice(0, 12).map((v) => ({ name: sn(v), value: v.n, note: people(count(v.devs)), tip: [sn(v), 'Opened ' + K.num(v.n) + ' times', people(count(v.devs))] })), { fmt: (v) => K.num(v) + '×' }),
      { head: ['Tool', 'Opened', 'People'], num: [1, 2], rows: sh.map((v) => [sn(v), K.num(v.n), String(count(v.devs))]) }));

    /* when */
    const hc = timeCols(a.hours.map((v, i) => ({ label: i + ':00', short: String(i), value: v, tip: [i + ':00 to ' + ((i + 1) % 24) + ':00', dur(v) + ' on screen'] })), { every: 3 });
    grid.append(C.card('u-hours', 'Hours of the day', 'When it is on screen, in ' + hc.unit, hc.el, { head: ['Hour', 'Time'], num: [1], rows: a.hours.map((v, i) => [i + ':00', dur(v)]) }));
    const wd = a.wd.map((x, i) => ({ i: i, v: count(x.days) ? x.secs / count(x.days) : 0, n: count(x.days) }));
    const wc = timeCols(wd.map((w) => ({ label: WD[w.i], short: WD[w.i].slice(0, 3), value: w.v, tip: [WD[w.i], w.n ? dur(w.v) + ' on an average ' + WD[w.i] : 'No ' + WD[w.i] + ' in these days'] })), { every: 1 });
    grid.append(C.card('u-wd', 'Days of the week', 'An average day, in ' + wc.unit, wc.el, { head: ['Day', 'Time on an average day'], num: [1], rows: wd.map((w) => [WD[w.i], dur(w.v)]) }));

    /* on what */
    grid.append(C.card('u-kinds', 'On what', count(a.home) + ' of ' + a.devs + ' devices have it on the home screen',
      C.split(KINDS.map((k, i) => ({ key: ['food', 'drink', 'other'][i], name: k[1], value: a.kinds[k[0]] ? a.kinds[k[0]].secs : 0 })), { fmt: dur }),
      { head: ['Device', 'Time', 'How many'], num: [1, 2], rows: KINDS.map((k) => [k[1], a.kinds[k[0]] ? dur(a.kinds[k[0]].secs) : '–', a.kinds[k[0]] ? String(count(a.kinds[k[0]].devs)) : '0']) }));

    body.append(h('p', { class: 'u-foot' }, h('b', null, 'What is counted. '), 'Each device keeps one record a day for each app: how long each page was on screen, how often it was opened, at which hours, the role of the person and the kind of device. There is no name and no account in it; a person with two devices counts twice. Time counts while the app is on screen and was touched in the last five minutes. Only the head chef, the sous chefs and devs can read these numbers.'));
  }
  K.usageRender = draw;
  start();
})();
