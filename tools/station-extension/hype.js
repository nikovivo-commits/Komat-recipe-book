/* On Hype's back office page. When the Komat back office asks (a manager pressed Refresh), reads the sales lines
   and the stock off the page's own lists the way a person would: opens the list and turns its pages one by one.
   It is read-only: it presses nothing but a list's own page buttons, types no password, and sends no request of
   its own to Hype. What it read goes to the back office's page on this same computer and nowhere else.

   WHAT IS KNOWN AND WHAT IS NOT. This file was written without sight of Hype. Known, from the Products page being
   read by hand: Hype's lists are Angular Material tables (mat-row, mat-cell) with a paginator
   (.mat-paginator-navigation-next, .mat-paginator-range-label such as "1 - 20 от 1480"), twenty rows to a screen,
   and the Products page lives at #/back-office/products-section/products. Not known: the address of the report
   that lists the sales lines, and how its days are chosen. Those are the two marked places just below. Until they
   are filled in, the stock can be read and a request for the sales is answered with a plain reason.
   README.md in this folder says what the back office needs and in which shape. */
(function () {
  'use strict';
  if (window.top !== window) return;

  /* ---------- 1. where Hype keeps what ---------- */
  /* the part of the address after the page's own, as the address bar shows it on that page */
  const PAGES = {
    /* every product with its warehouse and its quantity */
    stock: { hash: '#/back-office/products-section/products' },
    /* one line for every article sold, with its date, time, bill and operator ("Detailed sales data").
       NOT KNOWN YET: put the address here once the report has been opened and looked at. */
    sales: { hash: '' },
  };
  /* ---------- 2. choosing the days of the sales report ---------- */
  /* NOT WRITTEN YET: the report's date boxes have not been seen. `from` and `to` are calendar days ('2026-12-09').
     Answer true when the report now lists those days, false when it was left as it stood. */
  async function setDays(from, to) { void from; void to; return false; }

  /* ---------- the page's lists ---------- */
  const Q = {
    table: 'mat-table, table.mat-table, table[mat-table], .mat-mdc-table',
    row: 'mat-row, tr.mat-row, tr[mat-row], tr.mat-mdc-row',
    head: 'mat-header-cell, th',
    cell: 'mat-cell, td',
    next: '.mat-paginator-navigation-next, .mat-mdc-paginator-navigation-next',
    first: '.mat-paginator-navigation-first, .mat-mdc-paginator-navigation-first',
    label: '.mat-paginator-range-label, .mat-mdc-paginator-range-label',
  };
  const txt = (el) => String((el && (el.innerText || el.textContent)) || '').replace(/\s+/g, ' ').trim();
  /* the list on the screen: Hype's own kind of table, else the biggest plain one */
  function list() {
    const mat = Array.from(document.querySelectorAll(Q.table)).sort((a, b) => b.querySelectorAll(Q.row).length - a.querySelectorAll(Q.row).length)[0];
    return mat || Array.from(document.querySelectorAll('table')).sort((a, b) => b.rows.length - a.rows.length)[0] || null;
  }
  function rowEls() {
    const t = list();
    if (!t) return [];
    const mat = Array.from(t.querySelectorAll(Q.row));
    return mat.length ? mat : Array.from(t.querySelectorAll('tbody tr')).filter((r) => r.querySelector('td'));
  }
  /* a cell the page cut short ("Безалкохолни на...") often keeps the whole text in its title */
  const cellText = (c) => { const t = txt(c), full = c.getAttribute('title') || (c.firstElementChild && c.firstElementChild.getAttribute('title')) || ''; return /(\.\.\.|…)$/.test(t) && full ? full.trim() : t; };
  const cells = (r) => Array.from(r.querySelectorAll(Q.cell)).map(cellText);
  const heads = () => { const t = list(); return t ? Array.from(t.querySelectorAll(Q.head)).map(txt) : []; };
  const rowsSig = () => rowEls().map((r) => txt(r)).join('\u241e');
  const labelText = () => txt(document.querySelector(Q.label));
  /* "1 - 20 от 1480": the number at the end is how many rows the whole list has */
  const totalOf = (s) => { const m = String(s || '').match(/(\d[\d\s.,]*)\s*$/); return m ? parseInt(m[1].replace(/\D/g, ''), 10) : null; };
  const off = (b) => !b || b.disabled || b.getAttribute('aria-disabled') === 'true' || /disabled/.test(b.className || '');
  const signedOut = () => /login|signin|sign-in/i.test(location.hash + location.pathname) || !!document.querySelector('input[type="password"]');

  /* Waiting without a clock: Chrome slows the timers of a tab nobody is looking at down to one a second or worse,
     but a page still redraws when its data arrives. So this watches the page change, and only keeps a slow timer
     for the case that nothing changes at all. */
  function until(cond, ms) {
    return new Promise((done) => {
      if (cond()) { done(true); return; }
      let over = false;
      const end = (v) => { if (over) return; over = true; mo.disconnect(); clearInterval(iv); clearTimeout(to); done(v); };
      const mo = new MutationObserver(() => { if (cond()) end(true); });
      mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true });
      const iv = setInterval(() => { if (cond()) end(true); }, 500);
      const to = setTimeout(() => end(cond()), ms);
    });
  }
  /* a breath between two screens, also without a clock */
  const breath = () => new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => ok(); c.port2.postMessage(0); });

  /* every row of the list on the screen, screen after screen */
  async function readList(say, what) {
    const shown = await until(() => rowEls().length > 0 || totalOf(labelText()) === 0, 20000);
    if (!shown) return { error: 'No list appeared on the Hype page.' };
    /* back to its first screen, if it was left on another */
    const first = document.querySelector(Q.first);
    if (first && !off(first)) { const was = rowsSig(); first.click(); await until(() => rowsSig() !== was, 15000); }
    const head = heads(), out = [];
    let total = null, partial = '';
    for (let screen = 1; screen <= 3000; screen++) {
      rowEls().forEach((r) => out.push(cells(r)));
      total = totalOf(labelText());
      say(what + (total ? ': ' + Math.min(out.length, total) + ' of ' + total : ': ' + out.length + ' rows'));
      const next = document.querySelector(Q.next);
      if (off(next)) break;
      const lb = labelText(), was = rowsSig();
      next.click();
      /* the next screen is there when the counter has moved on and the rows are other rows */
      const turned = await until(() => (!lb || labelText() !== lb) && rowsSig() !== was, 20000);
      if (!turned) { partial = 'The list stopped turning its pages after ' + out.length + ' rows.'; break; }
      await breath();
    }
    if (!partial && total != null && out.length !== total) partial = 'Read ' + out.length + ' rows where the list counts ' + total + '.';
    return { head: head, rows: out, total: total, partial: partial };
  }
  async function open(hash) {
    if (location.hash.split('?')[0] !== hash) {
      const was = rowsSig();
      location.hash = hash;
      await until(() => rowEls().length > 0 && rowsSig() !== was, 20000);
    }
  }

  /* ---------- one kind of data ---------- */
  async function part(kind, days, say, diag) {
    const page = PAGES[kind], name = kind === 'sales' ? 'sales' : 'stock';
    if (!page || !page.hash) return { rows: [], error: 'The Komat station extension does not know yet which Hype page lists the ' + (kind === 'sales' ? 'sales lines' : 'products') + '.' };
    await open(page.hash);
    if (signedOut()) return { rows: [], error: 'Hype is asking to sign in on the restaurant computer.' };
    if (days && !(await setDays(days.from, days.to))) diag.push('Sales: the days were not chosen, the report was read as it stood.');
    const r = await readList(say, 'Reading the ' + name);
    if (r.error) return { rows: [], error: r.error };
    diag.push('Hype ' + name + ' page ' + page.hash + ': ' + r.rows.length + ' rows' + (r.total != null ? ' of ' + r.total : '') + ', ' + r.head.filter(Boolean).length + ' headings');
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
    if (want.sales) out.sales = await part('sales', want.sales, say, out.diag);
    if (want.stock) out.stock = await part('stock', null, say, out.diag);
    (await answersSeen()).forEach((l) => out.diag.push('Data answer ' + l));
    /* leave the tab on the page it was on */
    if (back && location.hash !== back) location.hash = back;
    return out;
  }
  let running = null;
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (!msg || msg.type !== 'hype-collect') return;
    if (running != null) { reply(running === msg.id ? { started: true } : { error: 'Hype is still being read for an earlier Refresh. Try again in a minute.' }); return; }
    running = msg.id;
    reply({ started: true });
    collect(msg).then((result) => result, (e) => ({ error: 'Reading Hype failed: ' + ((e && e.message) || 'unknown') }))
      .then((result) => { running = null; send({ type: 'hype-done', id: msg.id, result: result }); });
  });
})();
