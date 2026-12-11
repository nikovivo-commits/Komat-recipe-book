/* Usage numbers, for the three books (kitchen, floor, back office): how long each page is on screen, how often it
   is opened, at which hours, on what kind of device. They are there to see what is used and what is not, so the
   apps can be made better.
   What is kept: one record a day for each device and app. It holds the role (cook, waiter…), never a name or an
   account, and a random word for the device so that the same phone counts as one. Nothing typed and nothing
   looked at is kept, only the names of the pages.
   Time counts while the page is on screen and somebody touched it in the last five minutes: a recipe read at the
   stove counts, a tablet left on overnight does not.
   The numbers are read on the page usage/. Only the stand-alone site with the shared database keeps them: the
   demos and a book that lives on one device keep none. */
(function () {
  'use strict';
  const K = window.K;
  if (!K || window.top !== window) return;
  const APP = /\/floor\//.test(location.pathname) ? 'floor' : /\/office\//.test(location.pathname) ? 'office' : 'kitchen';
  const IDLE = 5 * 60000, SAVE = 60000, VISIT = 30 * 60000, MAXKEYS = 50, KEY = 'komat.usage.' + APP;
  const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const word = (s) => { s = String(s || '').toLowerCase().replace(/[^a-z0-9_-]/g, ''); return s ? s.slice(0, 24) : 'other'; };
  const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private window: the numbers of this visit are still sent */ } };
  /* the same word in all three books on this device */
  function dev() { let d = get('komat.usage.dev'); if (!/^[a-z0-9]{6,12}$/.test(d || '')) { d = (Math.random().toString(36) + '00000000').slice(2, 10); put('komat.usage.dev', d); } return d; }
  const media = (q) => { try { return window.matchMedia(q).matches; } catch (e) { return false; } };
  const kind = () => (!media('(pointer: coarse)') ? 'computer' : Math.min(screen.width, screen.height) < 600 ? 'phone' : 'tablet');
  const home = () => media('(display-mode: standalone)') || navigator.standalone === true;

  let cur = null, dirty = false, off = false, lastTouch = Date.now(), lastTick = Date.now(), lastSave = 0, lastStore = 0, lastView = '', lastSheet = '';
  const fresh = (day) => ({ v: 1, day: day, app: APP, dev: dev(), role: '', kind: kind(), home: home(), secs: 0, opens: 0, views: {}, hits: {}, sheets: {}, hours: {}, at: 0 });
  function load(day) { try { const s = JSON.parse(get(KEY) || 'null'); if (s && s.day === day && s.app === APP && s.dev === dev()) return s; } catch (e) { /* start afresh */ } return null; }
  const store = () => { lastStore = Date.now(); if (cur) put(KEY, JSON.stringify(cur)); };
  /* signed in to the shared book; nothing is kept before that, on the join screen */
  const ready = () => K.mode === 'firebase' && !K.demo && K.Fire && K.Fire.quiet && K.me && K.me.id;
  const add = (map, k, n) => { if (k in map || Object.keys(map).length < MAXKEYS) map[k] = (map[k] || 0) + n; };
  const whole = (map) => { const o = {}; Object.keys(map).forEach((k) => { o[k] = Math.round(map[k]); }); return o; };

  function send() {
    if (!cur || !dirty || off || !ready()) return;
    lastSave = Date.now(); dirty = false; store();
    const d = Object.assign({}, cur, { secs: Math.min(90000, Math.round(cur.secs)), views: whole(cur.views), hours: whole(cur.hours) });
    /* refused: the database rules for these numbers are not published yet. Nothing more is tried on this visit. */
    try { K.Fire.quiet('usage/' + d.day + '_' + d.app + '_' + d.dev, d).catch((e) => { if (e && e.code === 'permission-denied') off = true; }); } catch (e) { off = true; }
  }
  function tick() {
    const now = Date.now(), dt = Math.min(now - lastTick, 5000);
    lastTick = now;
    if (off || !ready() || document.visibilityState !== 'visible' || now - lastTouch > IDLE) return;
    const day = ymd(new Date(now));
    if (!cur || cur.day !== day) { send(); cur = load(day) || fresh(day); }
    cur.role = word(K.me.role || 'cook');
    cur.kind = kind(); cur.home = home();
    /* a visit: back after half an hour away */
    if (now - (cur.at || 0) > VISIT) cur.opens++;
    const s = dt / 1000, v = word((K.ui && K.ui.view) || 'home');
    cur.secs += s; add(cur.views, v, s); add(cur.hours, String(new Date(now).getHours()), s);
    if (v !== lastView) { add(cur.hits, v, 1); lastView = v; }
    /* a sheet opened over the page: a tool, a form, a detail */
    const sh = K.ui && K.ui.sheet && K.ui.sheet.type ? word(K.ui.sheet.type) : '';
    if (sh && sh !== lastSheet) add(cur.sheets, sh, 1);
    lastSheet = sh;
    cur.at = now; dirty = true;
    if (now - lastStore > 10000) store();
    if (now - lastSave > SAVE) send();
  }
  const touched = () => { lastTouch = Date.now(); };
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((t) => window.addEventListener(t, touched, { passive: true, capture: true }));
  window.addEventListener('scroll', touched, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') send(); else { lastTick = Date.now(); touched(); } });
  window.addEventListener('pagehide', send);
  setInterval(tick, 1000);
  K.usage = { now: () => cur, send: send };
})();
