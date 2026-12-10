/* On Hype's back office page. When the Komat back office asks (a manager pressed Refresh), reads the sales lines
   and the stock off the page's own lists the way a person would: opens the list, sets the days, and turns its
   pages one by one. It is read-only: it presses nothing but a list's own page buttons, types nothing but the days
   into the sales report's two date boxes, types no password, and sends no request of its own to Hype. What it read
   goes to the back office's page on this same computer and nowhere else.

   WHAT THIS RESTS ON. Hype's pages were looked at on 10 December 2026, by hand, and described in words; this file
   was written from that description and has not itself been run against Hype. From the look:
   - the sales lines are the report Информация > "Детайлни данни за продажби", newest first, fifty to a screen,
     with two text boxes "Период от" and "Период до" holding "DD.MM.YYYY HH:MM". Typing a whole date and time
     into a box makes the list load again by itself about two seconds later;
   - the products are the Products page, twenty to a screen;
   - both lists end in the same group: a counter such as "1 - 50 от 125" and the buttons "Назад" and "Напред",
     each switched off at its end of the list.
   The lists are found by Angular Material's names where the page has them (mat-row, .mat-paginator-range-label)
   and by what the page says about itself otherwise (table rows, the buttons' names, the counter's wording).
   README.md in this folder says what the back office needs and in which shape. */
(function () {
  'use strict';
  if (window.top !== window) return;
  /* Hype is reached at its own servers, or, inside the restaurant, at the till's address on the local network.
     The manifest cannot name "any local address", so it names every plain-http page and this line leaves all
     others alone at once. */
  if (location.protocol === 'http:' && !/(^|\.)athype\.net$|^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\.\d/.test(location.hostname)) return;

  /* ---------- 1. where Hype keeps what ---------- */
  /* the part of the address after the page's own, as the address bar shows it on that page */
  const PAGES = {
    /* every product with its warehouse and its quantity */
    stock: { hash: '#/back-office/products-section/products' },
    /* one line for every article sold, with its date, time, bill and operator */
    sales: { hash: '#/back-office/information-section/reports/table-account-elements-detailed' },
  };
  /* ---------- 2. the sales report's two date boxes, by the name the page gives them ---------- */
  const BOX = { from: 'Период от', to: 'Период до' };
  /* ---------- 3. the buttons under a list, by name, where Material's own names are not on the page ---------- */
  const NAMES = { next: ['напред', 'следваща страница', 'next page'], prev: ['назад', 'предишна страница', 'previous page'], first: ['първа страница', 'first page'] };

  /* ---------- the page's lists ---------- */
  const Q = {
    table: 'mat-table, table.mat-table, table[mat-table], .mat-mdc-table',
    row: 'mat-row, tr.mat-row, tr[mat-row], tr.mat-mdc-row',
    head: 'mat-header-cell, th, [role="columnheader"]',
    cell: 'mat-cell, td',
    pager: 'mat-paginator, .mat-paginator, .mat-mdc-paginator',
    next: '.mat-paginator-navigation-next, .mat-mdc-paginator-navigation-next',
    prev: '.mat-paginator-navigation-previous, .mat-mdc-paginator-navigation-previous',
    first: '.mat-paginator-navigation-first, .mat-mdc-paginator-navigation-first',
    label: '.mat-paginator-range-label, .mat-mdc-paginator-range-label',
  };
  /* The words in an element, piece by piece with a space between: a cell that holds the date in one element and
     the time in the next reads "09.12.2026 21:38", not the two run together. The names of icons are not words. */
  function txt(el) {
    if (!el) return '';
    const out = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const p = n.parentElement;
      if (p && p.closest('mat-icon, .mat-icon, .material-icons, script, style')) continue;
      const s = n.nodeValue.replace(/\s+/g, ' ').trim();
      if (s) out.push(s);
    }
    return out.join(' ');
  }
  const most = (els, count) => Array.from(els).map((e) => [e, count(e)]).sort((a, b) => b[1] - a[1]).map((x) => x[0])[0] || null;
  /* the list on the screen: Hype's own kind of table, else the biggest plain one */
  function list() {
    return most(document.querySelectorAll(Q.table), (t) => t.querySelectorAll(Q.row).length)
      || most(document.querySelectorAll('table, [role="table"], [role="grid"]'), (t) => t.querySelectorAll('tr, [role="row"]').length);
  }
  const cellEls = (r) => { const c = Array.from(r.querySelectorAll(Q.cell)); return c.length ? c : Array.from(r.querySelectorAll('[role="cell"], [role="gridcell"]')); };
  function rowEls() {
    const t = list();
    if (!t) return [];
    const mat = Array.from(t.querySelectorAll(Q.row));
    return mat.length ? mat : Array.from(t.querySelectorAll('tbody tr, [role="row"]')).filter((r) => cellEls(r).length);
  }
  /* A cell the page cut short ("Безалкохолни на...") keeps the whole text nearby: as the name or the title of the
     cell or of something in it, or in the note a pointer brings up. The one that begins like the cut text is it. */
  function whole(c, t) {
    const stem = t.replace(/(\.\.\.|…)$/, '').trim().toLowerCase(), seen = [];
    [c].concat(Array.from(c.querySelectorAll('*'))).forEach((el) => {
      ['aria-label', 'title', 'mattooltip', 'ng-reflect-message'].forEach((a) => { const v = el.getAttribute(a); if (v) seen.push(v); });
      ['aria-labelledby', 'aria-describedby'].forEach((a) => String(el.getAttribute(a) || '').split(/\s+/).filter(Boolean).forEach((id) => { const r = document.getElementById(id); if (r) seen.push(r.textContent || ''); }));
    });
    return seen.map((v) => v.replace(/\s+/g, ' ').trim()).find((v) => v.length > stem.length && v.toLowerCase().indexOf(stem) === 0) || t;
  }
  const cellText = (c) => { const t = txt(c); return /(\.\.\.|…)$/.test(t) ? whole(c, t) : t; };
  const cells = (r) => cellEls(r).map(cellText);
  const heads = () => { const t = list(); return t ? Array.from(t.querySelectorAll(Q.head)).map(txt) : []; };
  const rowsSig = () => rowEls().map((r) => txt(r)).join('\u241e');

  /* the group under a list: its counter and its page buttons */
  const RANGE = /\d+\s*[-–]\s*\d+\s+(?:от|of)\s+\d[\d\s.,]*|(?:^|\s)0\s+(?:от|of)\s+0/i;
  const called = (b, names) => [b.getAttribute('aria-label'), b.getAttribute('title'), txt(b)].some((s) => names.includes(String(s || '').trim().toLowerCase()));
  function pager() {
    const mat = document.querySelector(Q.pager);
    if (mat) return mat;
    /* no Material names to go by: the nearest group that holds both a "Напред" button and the counter, so that a
       "Назад" somewhere else on the page is never taken for the list's */
    const nexts = Array.from(document.querySelectorAll('button')).filter((b) => called(b, NAMES.next));
    for (let k = 0; k < nexts.length; k++) {
      let p = nexts[k].parentElement;
      for (let i = 0; p && p !== document.body && i < 6; i++, p = p.parentElement) if (RANGE.test(txt(p))) return p;
    }
    return null;
  }
  const pagerBtn = (kind) => { const p = pager(); return p ? p.querySelector(Q[kind]) || Array.from(p.querySelectorAll('button')).find((b) => called(b, NAMES[kind])) || null : null; };
  function labelText() {
    const p = pager();
    if (!p) return '';
    const el = p.querySelector(Q.label);
    if (el) return txt(el);
    const m = txt(p).match(RANGE);
    return m ? m[0].trim() : '';
  }
  /* "1 - 20 от 1480": the number at the end is how many rows the whole list has */
  const totalOf = (s) => { const m = String(s || '').match(/(\d[\d\s.,]*)\s*$/); return m ? parseInt(m[1].replace(/\D/g, ''), 10) : null; };
  const off = (b) => !b || b.disabled || b.getAttribute('aria-disabled') === 'true' || /disabled/.test(b.className || '');
  const signedOut = () => /login|signin|sign-in/i.test(location.hash + location.pathname) || !!document.querySelector('input[type="password"]');
  /* what the list shows now, to tell later whether it has been drawn anew (the same lines drawn again count too) */
  const state = () => ({ el: rowEls()[0] || null, sig: rowsSig(), label: labelText() });
  const moved = (a) => { const b = state(); return b.el !== a.el || b.sig !== a.sig || b.label !== a.label; };

  /* ---------- waiting ---------- */
  /* What the page itself has asked Hype for: how many of its requests are still out, how many have come back.
     hook.js counts them inside the page and says so here; it tells when a list has finished loading. */
  const net = { on: false, out: 0, back: 0 }, pokes = new Set();
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.type !== 'komat-net') return;
    net.on = true; net.out = +e.data.out || 0; net.back = +e.data.back || 0;
    pokes.forEach((f) => f());
  });
  /* Waiting without a clock: Chrome slows the timers of a tab nobody is looking at down to one a second or worse,
     but a page still redraws when its data arrives. So this watches the page change and its requests come back,
     and only keeps a slow timer for the case that nothing changes at all. */
  function until(cond, ms) {
    return new Promise((done) => {
      if (cond()) { done(true); return; }
      let over = false;
      const check = () => { if (!over && cond()) end(true); };
      const end = (v) => { if (over) return; over = true; mo.disconnect(); pokes.delete(check); clearInterval(iv); clearTimeout(to); done(v); };
      const mo = new MutationObserver(check);
      mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true });
      pokes.add(check);
      const iv = setInterval(check, 500);
      const to = setTimeout(() => end(!!cond()), ms);
    });
  }
  /* a breath between two screens, also without a clock */
  const breath = () => new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => ok(); c.port2.postMessage(0); });
  /* a real pause: the extension's own go-between keeps the time, which Chrome does not slow down */
  const pause = (ms) => new Promise((ok) => {
    let over = false;
    const end = () => { if (!over) { over = true; ok(); } };
    try { chrome.runtime.sendMessage({ type: 'hype-wait', ms: ms }, () => { void chrome.runtime.lastError; end(); }); } catch (e) { /* the timer below */ }
    setTimeout(end, ms + 4000);
  });
  /* the list is at rest: nothing the page asked for is still out, and the rows have stopped changing */
  async function rest(max) {
    const t0 = Date.now();
    for (;;) {
      const a = state(), back = net.back;
      await pause(900);
      const waited = Date.now() - t0;
      if (!moved(a) && net.back === back && (!net.on || net.out === 0 || waited > 12000)) return true;
      if (waited > max) return false;
    }
  }

  /* ---------- the days of the sales report ---------- */
  const nameOf = (i) => {
    const said = [i.getAttribute('placeholder'), i.getAttribute('data-placeholder'), i.getAttribute('aria-label'), i.getAttribute('title')];
    String(i.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean).forEach((id) => said.push(txt(document.getElementById(id))));
    if (i.id) Array.from(document.querySelectorAll('label')).filter((l) => l.getAttribute('for') === i.id).forEach((l) => said.push(txt(l)));
    const field = i.closest('mat-form-field, .mat-form-field, .mat-mdc-form-field');
    if (field) Array.from(field.querySelectorAll('label, mat-label')).forEach((l) => said.push(txt(l)));
    return said.map((s) => String(s || '').replace(/\s*\*\s*$/, '').trim().toLowerCase()).filter(Boolean);
  };
  const box = (name) => Array.from(document.querySelectorAll('input')).find((i) => i.type !== 'hidden' && nameOf(i).includes(name.toLowerCase())) || null;
  /* '2026-12-09' and '00:00' as the box writes them: "09.12.2026 00:00" */
  const stamp = (day, hm) => day.slice(8, 10) + '.' + day.slice(5, 7) + '.' + day.slice(0, 4) + ' ' + hm;
  /* a box's text as a number that grows with time, for telling earlier from later; '' where it is no whole date */
  const order = (s) => { const m = String(s || '').match(/(\d{2})\.(\d{2})\.(\d{4})\D+(\d{1,2}):(\d{2})/); return m ? m[3] + m[2] + m[1] + ('0' + m[4]).slice(-2) + m[5] : ''; };
  /* what a person's typing leaves behind: the text in the box, and the page told that it changed */
  function type(el, text) {
    el.value = text;
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  /* `from` and `to` are calendar days ('2026-12-09'). Answers '' when the report now lists those days, and the
     reason in plain words when it does not. */
  async function setDays(from, to) {
    if (!(await until(() => box(BOX.from) && box(BOX.to), 20000))) return 'Its two date boxes (“' + BOX.from + '” and “' + BOX.to + '”) were not found.';
    /* the report opens on the current month: let that first load end, or its answer would pass for ours */
    await rest(15000);
    const a = box(BOX.from), b = box(BOX.to), want = [stamp(from, '00:00'), stamp(to, '23:59')];
    const holds = (el, text) => !!el && order(el.value) === order(text);
    if (holds(a, want[0]) && holds(b, want[1])) return '';
    const before = state(), back = net.back, t0 = Date.now();
    /* the days the list shows now. Where the days asked for lie inside them, a list that stays as it is can still be
       read: every row is checked against the days asked for further down. Where they do not, only a list seen to
       load again can be trusted to hold them all. */
    const shown = [order(a.value), order(b.value)], inside = !!shown[0] && !!shown[1] && shown[0] <= order(want[0]) && order(want[1]) <= shown[1];
    /* in the order that never puts the start after the end, not even for a moment */
    const steps = order(want[0]) > order(b.value) ? [[b, want[1]], [a, want[0]]] : [[a, want[0]], [b, want[1]]];
    steps.forEach((s) => { if (!holds(s[0], s[1])) type(s[0], s[1]); });
    /* The list loads again by itself, about two seconds after the text is whole: its rows are drawn anew or its
       counter changes. Where it may also stay as it is (see above), an answer back from Hype is enough to go on. */
    const again = await until(() => moved(before) || (inside && net.on && net.back > back && net.out === 0 && Date.now() - t0 > 6000), inside ? 20000 : 45000);
    if (!again && !inside) return 'The list did not load again after the days were typed in.';
    /* not sooner than the page's own two seconds, whatever was seen to change */
    if (Date.now() - t0 < 3500) await pause(3500 - (Date.now() - t0));
    await rest(30000);
    if (!holds(box(BOX.from), want[0]) || !holds(box(BOX.to), want[1])) return 'The date boxes did not keep the days typed in.';
    return '';
  }
  /* a check on every row as it is read: its day is one of the days asked for */
  const dayOf = (s) => { let m = String(s || '').match(/(\d{2})\.(\d{2})\.(\d{4})/); if (m) return m[3] + '-' + m[2] + '-' + m[1]; m = String(s || '').match(/(\d{4})-(\d{2})-(\d{2})/); return m ? m[0] : ''; };
  /* Hype chooses the bills by when they were closed and shows each line by when it was rung up. So a bill opened
     the evening before the first day asked for, and closed inside the days, brings lines of an earlier day with
     it (seen 10 Dec 2026: mostly the evening before, the longest bill ran 14 days). Those lines belong to the
     list. A day after the last one asked for, or more than a month before the first, does not. */
  const monthBefore = (day) => { const d = new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10) - 31), two = (n) => ('0' + n).slice(-2); return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()); };
  const within = (from, to) => (head) => {
    const i = head.findIndex((h) => /дата|date/i.test(h)), low = monthBefore(from);
    return i < 0 ? null : (c) => { const d = dayOf(c[i]); return d && (d < low || d > to) ? 'Hype’s list shows a day that was not asked for (' + d + '), so its days were not set as typed.' : ''; };
  };

  /* ---------- reading a list, screen after screen ---------- */
  /* back to its first screen, if it was left on another */
  async function toFirst() {
    const first = pagerBtn('first');
    if (first && !off(first)) { const was = state(); first.click(); await until(() => moved(was), 15000); return; }
    for (let i = 0; i < 400; i++) {
      const prev = pagerBtn('prev');
      if (off(prev)) return;
      const was = state();
      prev.click();
      if (!(await until(() => moved(was), 15000))) return;
    }
  }
  async function readList(say, what, check) {
    /* Hype draws a list empty, with "0 от 0" under it, before its data arrives (seen on the Products page,
       10 Dec 2026). So an empty list is only believed once the page's requests have come back, the rows have
       stopped changing, and a little more time has brought nothing. */
    await until(() => rowEls().length > 0 || totalOf(labelText()) === 0, 20000);
    await rest(20000);
    if (!rowEls().length) { await until(() => rowEls().length > 0, 6000); if (rowEls().length) await rest(20000); }
    if (!rowEls().length && totalOf(labelText()) !== 0) return { error: 'No list appeared on the Hype page.' };
    await toFirst();
    const head = heads(), out = [], bad = check ? check(head) : null;
    let total = null, partial = '';
    for (let screen = 1; screen <= 3000 && !partial; screen++) {
      const rows = rowEls().map(cells);
      for (let i = 0; bad && i < rows.length && !partial; i++) partial = bad(rows[i]);
      if (partial) break;
      rows.forEach((r) => out.push(r));
      total = totalOf(labelText());
      say(what + (total ? ': ' + Math.min(out.length, total) + ' of ' + total : ': ' + out.length + ' rows'));
      const next = pagerBtn('next');
      if (off(next)) break;
      const lb = labelText(), was = rowsSig();
      next.click();
      /* the next screen is there when the counter has moved on, the rows are other rows, and nothing is still out */
      const turned = await until(() => (!lb || labelText() !== lb) && rowsSig() !== was && rowEls().length > 0 && (!net.on || net.out === 0), 20000);
      if (!turned) { partial = 'The list stopped turning its pages after ' + out.length + ' rows.'; break; }
      await breath();
    }
    if (!partial && total != null && out.length !== total) partial = 'Read ' + out.length + ' rows where the list counts ' + total + '.';
    return { head: head, rows: out, total: total, partial: partial };
  }
  async function open(hash) {
    if (location.hash.split('?')[0] !== hash) {
      const was = state();
      location.hash = hash;
      /* the other page's list is there: its rows, or a counter that says it has none */
      await until(() => (rowEls().length > 0 || totalOf(labelText()) === 0) && moved(was), 20000);
    }
  }

  /* ---------- one kind of data ---------- */
  async function part(kind, days, say, diag) {
    const page = PAGES[kind], name = kind === 'sales' ? 'sales' : 'stock';
    if (!page || !page.hash) return { rows: [], error: 'The Komat station extension does not know yet which Hype page lists the ' + (kind === 'sales' ? 'sales lines' : 'products') + '.' };
    await open(page.hash);
    if (signedOut()) return { rows: [], error: 'Hype is asking to sign in on the restaurant computer.' };
    /* the page is there; its data may still be on the way */
    await rest(20000);
    let check = null;
    if (days) {
      say('Setting the days of the sales report');
      const why = await setDays(days.from, days.to);
      if (signedOut()) return { rows: [], error: 'Hype is asking to sign in on the restaurant computer.' };
      if (why) { diag.push('Sales: the days were not set. ' + why); return { rows: [], error: 'The days could not be set on Hype’s sales report. ' + why }; }
      check = within(days.from, days.to);
    }
    const r = await readList(say, 'Reading the ' + name, check);
    if (r.error) return { rows: [], error: r.error };
    diag.push('Hype ' + name + ' page ' + page.hash + ': ' + r.rows.length + ' rows' + (r.total != null ? ' of ' + r.total : '') + ', ' + r.head.filter(Boolean).length + ' headings, the page’s requests ' + (net.on ? 'watched' : 'not watched'));
    /* half a list is worse than none: it would pass for the whole */
    if (r.partial) return { rows: [], error: 'The ' + name + ' could not be read to the end. ' + r.partial };
    return { rows: [r.head].concat(r.rows) };
  }

  /* what the page's own data answers look like, in field names only: for whoever improves this reader */
  function answersSeen() {
    return new Promise((done) => {
      const id = String(Date.now()), lines = [];
      const kind = (v) => (v == null ? 'empty' : typeof v === 'number' ? 'number' : typeof v === 'boolean' ? 'yes/no' : typeof v === 'object' ? 'more' : /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/.test(v) ? 'date+time' : /^\d{4}-\d\d-\d\d$/.test(v) ? 'date' : 'text');
      const walk = (v, path, depth, url) => {
        if (!v || typeof v !== 'object' || depth > 4) return;
        if (Array.isArray(v)) { if (v.length && v[0] && typeof v[0] === 'object' && !Array.isArray(v[0])) lines.push(url + ' → ' + (path || '(top)') + ' × ' + v.length + ': ' + Object.keys(v[0]).slice(0, 40).map((k) => k + ':' + kind(v[0][k])).join(', ')); return; }
        Object.keys(v).forEach((k) => walk(v[k], path ? path + '.' + k : k, depth + 1, url));
      };
      const end = (kept) => {
        window.removeEventListener('message', on); clearTimeout(t);
        (kept || []).slice(-12).forEach((c) => { let u = String(c.url || ''); try { u = new URL(u, location.href).pathname; } catch (e) { u = u.slice(0, 80); } try { walk(JSON.parse(c.text), '', 0, u); } catch (e) { /* not a data answer */ } });
        done(lines.filter((l, i) => lines.indexOf(l) === i).slice(0, 6));
      };
      const on = (e) => { if (e.source === window && e.data && e.data.type === 'komat-captures' && e.data.id === id) end(e.data.list); };
      const t = setTimeout(() => end([]), 3000);
      window.addEventListener('message', on);
      window.postMessage({ type: 'komat-collect', id: id }, location.origin);
    });
  }

  /* ---------- asked ---------- */
  const send = (m) => { try { chrome.runtime.sendMessage(m, () => void chrome.runtime.lastError); } catch (e) { /* the extension was updated: the next Refresh reloads this tab */ } };
  async function collect(msg) {
    const want = msg.want || {}, back = location.hash, out = { diag: [] };
    let told = 0;
    /* word for the phone that asked, at most every two seconds; it also keeps the extension awake */
    const say = (text) => { if (Date.now() - told > 2000) { told = Date.now(); send({ type: 'hype-progress', id: msg.id, text: text }); } };
    if (signedOut()) return { error: 'Hype is asking to sign in on the restaurant computer.' };
    /* from here on hook.js says when the page's requests come back */
    window.postMessage({ type: 'komat-net-watch' }, location.origin);
    if (want.sales) out.sales = await part('sales', want.sales, say, out.diag);
    if (want.stock) out.stock = await part('stock', null, say, out.diag);
    (await answersSeen()).forEach((l) => out.diag.push('Data answer ' + l));
    /* leave the tab on the page it was on */
    if (back && location.hash !== back) location.hash = back;
    return out;
  }
  /* ---------- which Hype tab ---------- */
  /* Hype may be open in several tabs: one left for this job, others where somebody works. The go-between keeps to
     one of them (background.js). That one says so in a corner, so that nobody is surprised when it loads again
     under their hands, and anybody can send the station to another tab. */
  function badge(on) {
    const old = document.getElementById('komat-station-mark');
    if (old) old.remove();
    if (!on || !document.body) return;
    const el = document.createElement('div'), b = document.createElement('button');
    el.id = 'komat-station-mark';
    el.setAttribute('style', 'position:fixed;left:8px;bottom:8px;z-index:2147483000;max-width:340px;padding:6px 10px;border-radius:8px;background:#221f3d;color:#fff;font:12px/1.35 system-ui,sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.35);opacity:.92');
    el.appendChild(document.createTextNode('Komat station reads this tab when a manager presses Refresh. Work in Hype in another tab. '));
    b.type = 'button'; b.textContent = 'Not this tab';
    b.setAttribute('style', 'margin-left:4px;padding:1px 8px;border:1px solid #a99bff;border-radius:6px;background:transparent;color:#cfc8ff;font:inherit;cursor:pointer');
    b.addEventListener('click', () => { try { chrome.runtime.sendMessage({ type: 'hype-not-this' }, () => { void chrome.runtime.lastError; badge(false); }); } catch (e) { badge(false); } });
    el.appendChild(b);
    document.body.appendChild(el);
  }
  const mine = () => { try { chrome.runtime.sendMessage({ type: 'hype-mine' }, (r) => { void chrome.runtime.lastError; badge(!!(r && r.mine)); }); } catch (e) { /* the extension was updated */ } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mine); else mine();

  let running = null;
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg && msg.type === 'hype-mark') { badge(!!msg.on); return; }
    if (!msg || msg.type !== 'hype-collect') return;
    if (running != null) { reply(running === msg.id ? { started: true } : { error: 'Hype is still being read for an earlier Refresh. Try again in a minute.' }); return; }
    running = msg.id;
    reply({ started: true });
    collect(msg).then((result) => result, (e) => ({ error: 'Reading Hype failed: ' + ((e && e.message) || 'unknown') }))
      .then((result) => { running = null; send({ type: 'hype-done', id: msg.id, result: result }); });
  });
})();
