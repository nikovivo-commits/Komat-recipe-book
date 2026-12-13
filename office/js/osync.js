/* Refresh: ask the restaurant's computer for fresh numbers from Hype.
   A manager presses Refresh on any phone. That writes a request; the computer that stays in the restaurant (Chrome
   with Hype's back office open and signed in, this back office open in "restaurant computer" mode, and the Komat
   station extension) sees it, reads the sales lines or the stock off Hype's own pages, saves them here and writes
   back when it is done. It works the same way as Refresh in the floor book, which reads the reservations.
   It reads only when asked. It never signs in to Hype and never changes anything there.
   The same door is open to whoever sits at that computer: K.takeHype() takes rows handed over by hand. */
(function () {
  'use strict';
  const K = window.K, h = K.h, D = K.D, ui = K.ui;
  /* Hype shows its lists one screen at a time, so reading a busy day takes a few minutes */
  const WAIT = 6 * 60000, ACK = 90000, QUIET = 20 * 60000;
  D.hypeSync = null;
  /* one browser is the restaurant computer for both books: the floor book's switch is this one too */
  const isStation = () => !!K.store.get('fohStation', false);
  const ref = () => K.db.doc('bosettings/hypesync');
  const clock = (ms) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const stamp = (ms) => (K.ymd(new Date(ms)) === K.day(0) ? '' : K.prettyDate(K.ymd(new Date(ms)), { day: 'numeric', month: 'short' }) + ', ') + clock(ms);
  const shift = (ds, n) => K.ymd(K.addDays(K.parseYmd(ds), n));
  const cutHour = () => String(+D.office.dayStart || 0).padStart(2, '0') + ':00';
  let working = 0, giveUp = null, beatT = null, extSeen = false, extHype = false, extAt = 0, noteAt = 0, lone = 0;
  K.ICONS.monitor = '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8.5 20h7M12 16.5V20"/>';

  /* odata.js hands the request over whenever it changes */
  K.setHypeSync = function (doc) {
    const d = Object.assign({}, doc || {});
    delete d.id;
    D.hypeSync = d;
    station();
    histOn();
  };
  function putSync(patch, quiet) {
    const d = Object.assign({}, D.hypeSync || {}, patch);
    D.hypeSync = d;
    K.refresh(!quiet);
    return ref().set(d).catch(K.writeFailed);
  }
  /* A request is open until the restaurant computer names it as answered (`for`). The two are matched by the
     request's own number, never by comparing clocks: the phone's and the computer's may be minutes apart.
     The computer says at once that it has seen a request (`seen`); if it has not within a minute and a half,
     it is not there, and nobody is kept waiting for the full time a reading may take. */
  const waiting = (g) => !!(g && g.ask && g.for !== g.ask);
  const busy = (g) => waiting(g) && (Date.now() - g.ask < ACK || (g.seen === g.ask && Date.now() - g.ask < WAIT));
  const wants = (g, kind) => !g.want || g.want === 'all' || g.want === kind;

  /* ---------- asking ---------- */
  /* `want` is 'sales', 'stock' or 'all'; the days are calendar days. Left out, they are the business day that is
     running now: after midnight that is yesterday and today. */
  K.askHype = function (want, from, to) {
    const today = K.day(0);
    from = from || K.bizDay(); to = to || today;
    if (to > today) to = today;
    if (from > to) from = to;
    putSync({ ask: Date.now(), by: K.myName(), want: want || 'all', from: from, to: to, err: '', note: '' });
    setTimeout(() => K.refresh(), ACK + 1000);
    setTimeout(() => K.refresh(), WAIT + 2000);
    if (K.demo) demoAnswer();
  };
  /* ---------- the history: many months, read piece by piece ---------- */
  /* A year or two of sales is too much for one request: the restaurant computer would be turning Hype's pages
     for longer than a request may take. So the device that asks for the history asks for half a month at a time,
     newest first, and waits for each answer before the next. A piece that is already in the book is passed over,
     so a run that was stopped (the page closed, the computer off) picks up where it left off when asked again.
     It ends by itself where Hype has nothing older: four empty pieces in a row. */
  const EMPTY = /No sales lines were found|holds no sales lines/;
  let hist = null, histT = null;
  K.histState = () => hist;
  function pieces(months) {
    const out = [], t = K.parseYmd(K.day(0));
    for (let m = 0; m < months; m++) {
      const first = new Date(t.getFullYear(), t.getMonth() - m, 1), last = new Date(first.getFullYear(), first.getMonth() + 1, 0), mid = new Date(first.getFullYear(), first.getMonth(), 15);
      [[new Date(first.getFullYear(), first.getMonth(), 16), last], [first, mid]].forEach((p) => { if (K.ymd(p[0]) <= K.day(0)) out.push({ from: K.ymd(p[0]), to: K.ymd(p[1]) > K.day(0) ? K.day(0) : K.ymd(p[1]) }); });
    }
    return out;
  }
  const inBook = (p) => { let n = 0, all = 0; for (let d = p.from; d <= p.to; d = shift(d, 1)) { all++; if (D.days[d]) n++; } return n >= Math.min(10, all); };
  const histEnd = (msg, bad) => { clearInterval(histT); hist = Object.assign({}, hist, { on: false, msg: msg, bad: !!bad, ask: 0 }); K.refresh(true); };
  function histNext() {
    if (!hist || !hist.on) return;
    while (hist.i < hist.list.length && inBook(hist.list[hist.i])) { hist.i++; hist.skipped++; }
    if (hist.i >= hist.list.length) { histEnd('The history is here: ' + K.num(hist.lines) + ' sales lines read' + (hist.skipped ? ', ' + hist.skipped + ' pieces were here already' : '') + '.'); return; }
    const p = hist.list[hist.i];
    K.askHype('sales', p.from, p.to);
    hist.ask = D.hypeSync.ask;
    K.refresh(true);
  }
  function histOn() {
    const g = D.hypeSync;
    if (!hist || !hist.on || !hist.ask || !g || g.ask !== hist.ask) return;
    if (g.for === g.ask) {
      hist.ask = 0;
      if (g.n) { hist.lines += g.n; hist.empty = 0; }
      else if (EMPTY.test(g.err || '')) { if (++hist.empty >= 4) { histEnd('The history is here: ' + K.num(hist.lines) + ' sales lines read. Hype has nothing older than ' + K.prettyDate(hist.list[Math.max(0, hist.i - 3)].from, { month: 'long', year: 'numeric' }) + '.'); return; } }
      else { histEnd('The history stopped at ' + K.shortDate(hist.list[hist.i].from) + ': ' + (g.err || 'no answer') + ' Ask again and it goes on from there.', true); return; }
      hist.i++;
      setTimeout(histNext, 1500);
    } else if (!busy(g)) histEnd('The history stopped: the restaurant computer did not answer. Ask again and it goes on from there.', true);
  }
  K.readHistory = function (months) {
    if ((hist && hist.on) || busy(D.hypeSync)) return;
    /* the days that are in the book already, as far back as the history goes */
    K.watchDays(months * 31 + 40);
    hist = { on: true, months: months, list: pieces(months), i: 0, lines: 0, skipped: 0, empty: 0, ask: 0, msg: '' };
    K.refresh(true);
    clearInterval(histT);
    histT = setInterval(histOn, 5000);
    setTimeout(histNext, 4000);
  };
  K.stopHistory = function () { if (hist && hist.on) histEnd('Stopped. ' + K.num(hist.lines) + ' sales lines were read; ask again and it goes on from there.'); };
  K.histLine = function () {
    if (!hist) return '';
    if (!hist.on) return hist.msg;
    const p = hist.list[Math.min(hist.i, hist.list.length - 1)];
    return 'Reading the history: ' + K.shortDate(p.from) + ' to ' + K.shortDate(p.to) + ' · piece ' + Math.min(hist.i + 1, hist.list.length) + ' of ' + hist.list.length + ' · ' + K.num(hist.lines) + ' lines so far. Keep this page open; it takes a while.';
  };

  /* what stands beside a Refresh button. `kind` is what that page shows: the sales or the stock. */
  K.hypeLine = function (kind) {
    const g = D.hypeSync;
    if (!g) return '';
    if (!g.station) return 'No restaurant computer is set up yet.';
    if (waiting(g)) {
      if (!busy(g)) return 'The restaurant computer did not answer. Is it on, with Chrome open?';
      return g.note || (wants(g, kind) ? 'Asking the restaurant computer…' : 'The restaurant computer is reading the ' + (g.want === 'stock' ? 'stock' : 'sales') + '…');
    }
    const quiet = Date.now() - g.station > QUIET ? 'The restaurant computer last checked in at ' + stamp(g.station) + '. Is it on, with Chrome open?' : '';
    if (!g.done || !wants(g, kind)) return quiet || 'The restaurant computer is ready.';
    const got = kind === 'stock' ? (g.stockN ? K.num(g.stockN) + ' products read' : '') : (g.n ? K.num(g.n) + ' sales lines read' + (g.days > 1 ? ' for ' + g.days + ' days' : '') : '');
    if (!got) return g.err ? 'The last refresh failed: ' + g.err : quiet || 'The restaurant computer is ready.';
    return 'Refreshed at ' + stamp(g.done) + ' · ' + got + (quiet ? ' · ' + quiet : '');
  };
  /* the button and its line; nothing at all where no restaurant computer has ever checked in */
  K.hypeBar = function (kind, from, to, label) {
    const g = D.hypeSync;
    if (!g || !g.station || !K.canEdit()) return null;
    return h('div', { class: 'o-sync' },
      h('button', { type: 'button', class: 'btn small', disabled: busy(g) ? true : null, onclick: () => K.askHype(kind, from, to) }, K.icon('refresh'), label || 'Refresh'),
      h('span', { class: 'muted', role: 'status' }, K.hypeLine(kind)));
  };
  K.hasStation = () => !!(D.hypeSync && D.hypeSync.station);
  K.hypeAsking = () => busy(D.hypeSync);

  /* ---------- rows into sales lines ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const local = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  /* a cell as text. A moment written for another clock ("…T19:38:00Z") becomes this computer's own time, which is
     the restaurant's; so does a moment written as a count of milliseconds. */
  function cellText(v, key) {
    if (v == null) return '';
    if (typeof v === 'number' && v > 1e12 && v < 4e12 && /date|time|created|opened|closed|paid|at$/i.test(key || '')) return local(new Date(v));
    if (typeof v === 'object') return Array.isArray(v) ? v.filter((x) => x == null || typeof x !== 'object').join(', ') : '';
    const s = String(v).trim();
    if (/^\d{4}-\d\d-\d\dT\d\d:\d\d.*(Z|[+-]\d\d:?\d\d)$/.test(s)) { const d = new Date(s); if (!isNaN(d)) return local(d); }
    return s;
  }
  /* records as a page's own data has them ({productName: …, operator: {name: …}}) laid out as a table with headings */
  function flat(o, pre, out, depth) {
    Object.keys(o || {}).forEach((k) => {
      const v = o[k], key = pre + k;
      if (v && typeof v === 'object' && !Array.isArray(v)) { if (depth < 2) flat(v, key + ' ', out, depth + 1); }
      else out[key] = cellText(v, k);
    });
    return out;
  }
  function tableOf(part) {
    if (part && typeof part.csv === 'string') return K.hypeTest.table(part.csv);
    const rows = part && Array.isArray(part.rows) ? part.rows : Array.isArray(part) ? part : [];
    if (!rows.length) return [];
    if (Array.isArray(rows[0])) return rows.map((r) => (Array.isArray(r) ? r : []).map((c) => cellText(c))).filter((r) => r.some(Boolean));
    const recs = rows.filter((r) => r && typeof r === 'object').map((r) => flat(r, '', {}, 0)), keys = [];
    recs.forEach((r) => Object.keys(r).forEach((k) => { if (!keys.includes(k)) keys.push(k); }));
    /* "productName" reads as "product Name", so the words in it are found */
    return [keys.map((k) => k.replace(/([a-zа-я0-9])([A-ZА-Я])/g, '$1 $2').replace(/_/g, ' '))].concat(recs.map((r) => keys.map((k) => r[k] || '')));
  }
  const fail = (msg, diag) => Object.assign(new Error(msg), { said: true, diag: diag || [] });
  /* the rows as an import file would have them: {f, lines by calendar day} or a plain reason why not */
  function readSales(part, from, to) {
    const rows = tableOf(part).slice(0, 60001);
    if (rows.length < 2) throw fail('No sales lines were found on the Hype page.');
    const f = Object.assign({ name: 'Hype', rows: rows }, K.importTest.detect(rows));
    /* the columns a manager chose for a file with these headings count here too */
    const kept = D.importMaps[f.sig];
    if (kept && typeof kept === 'object') f.map = Object.assign({}, kept);
    const diag = ['Sales: ' + (rows.length - 1) + ' rows. Headings: ' + f.head.filter(Boolean).slice(0, 40).join(' | ')];
    const need = [];
    if (!(f.map.item >= 0)) need.push('the article');
    if (!(f.map.total >= 0) && !(f.map.price >= 0)) need.push('the sum');
    if (need.length) throw fail('The Hype page was read, but no column for ' + need.join(' or ') + ' was found in it.', diag);
    const dated = f.map.date >= 0, timed = f.map.time >= 0 || dated;
    /* a list of products has an article and a price too. What makes a row a sale is when it was rung up. */
    if (!timed) throw fail('The rows have no date and no time in them, so they are not sales lines.', diag);
    if (!dated && !from) throw fail('The sales lines have no date in them, and no day was asked for.', diag);
    if (!dated && from !== to && !(timed && to === shift(from, 1))) throw fail('The sales lines have no date in them, so only one day can be read at a time.', diag);
    const r = K.importTest.toLines(f, dated ? '' : from), byCal = {};
    r.lines.forEach((l) => {
      /* no date in the lines, and the day asked for runs past midnight: the small hours are the next morning's */
      const day = !dated && from !== to && l.row[0] && l.row[0] < cutHour() ? to : l.day;
      (byCal[day] = byCal[day] || []).push(l.row);
    });
    if (!r.lines.length) throw fail('The Hype page was read, but it holds no sales lines with an article and a sum.', diag);
    return { f: f, byCal: byCal, lines: r.lines.length, diag: diag };
  }
  async function takeSales(part, from, to) {
    const s = readSales(part, from, to);
    const out = await K.saveSales(s.byCal);
    return { lines: s.lines, days: out.length, from: out[0] || '', to: out[out.length - 1] || '', diag: s.diag };
  }

  /* ---------- rows into Hype's stock ---------- */
  /* looked for in this order, so "Баркод" is not taken for a name */
  const SCOLS = [['bar', /barcode|баркод/i], ['cat', /categ|катег|група|group/i], ['wh', /warehouse|склад|обект/i], ['unit', /unit|мерна|мярка|ед\.?\s*изм/i],
    ['qty', /quant|qty|stock|balance|колич|налич|к-во|остат|салдо/i], ['name', /name|product|article|артикул|наимен|име|продукт|стока/i]];
  async function takeStock(part) {
    const rows = tableOf(part);
    if (rows.length < 2) throw fail('No products were found on the Hype page.');
    let hi = 0, best = 0;
    rows.slice(0, 20).forEach((r, i) => { const n = r.filter((c) => c && c.length < 40 && SCOLS.some((x) => x[1].test(c))).length; if (n > best) { best = n; hi = i; } });
    const head = rows[hi], col = {}, used = {};
    SCOLS.forEach((s) => { const i = head.findIndex((c, j) => !used[j] && c && s[1].test(c) && !/\bid\b|raw|код|code/i.test(c.replace(/barcode|баркод/i, ''))); if (i >= 0) { col[s[0]] = i; used[i] = 1; } });
    const diag = ['Stock: ' + (rows.length - hi - 1) + ' rows. Headings: ' + head.filter(Boolean).slice(0, 30).join(' | ')];
    if (col.name == null || col.qty == null) throw fail('The Hype page was read, but no column for ' + (col.name == null ? 'the product' : 'the quantity') + ' was found in it.', diag);
    const cell = (r, k) => (col[k] == null ? '' : String(r[col[k]] == null ? '' : r[col[k]]).trim());
    const list = rows.slice(hi + 1).map((r) => [cell(r, 'name'), cell(r, 'wh'), cell(r, 'qty'), cell(r, 'unit'), cell(r, 'cat'), cell(r, 'bar')]).filter((r) => r[0] && K.parseQty(r[2], r[3])[0] != null).slice(0, 8000);
    if (!list.length) throw fail('The Hype page was read, but it holds no product with a quantity.', diag);
    const now = Date.now(), doc = { at: now, modified: 0, exported: now, exportedRaw: '', bar: !!(part && part.drinksOnly), by: K.myName(), src: 'station', rows: list };
    K.setHypeStock(doc);
    const saved = Object.assign({}, doc, { json: JSON.stringify(list) });
    delete saved.rows;
    await K.db.doc('fohsettings/hypestock').set(saved);
    K.refresh();
    return { products: list.length, drinks: (D.hypeRows || []).length, diag: diag };
  }

  /* ---------- handed over by hand ---------- */
  /* For whoever sits at the restaurant computer with rows read off Hype: K.takeHype({ sales: { rows }, stock: { rows },
     save: true }). Rows are a table (the headings first) or records. With `save` the sales are saved at once, as
     Refresh does; without it they open on the "Check what was read" page for a manager to look at and save.
     It answers with what it understood, in numbers only. */
  K.takeHype = async function (d) {
    d = d || {};
    const out = { ok: true, errors: [] };
    if (!K.me || K.mode === 'pending' || ui.auth || !K.officeOK() || !K.canEdit()) return { ok: false, errors: ['The back office is not open as a manager in this tab.'] };
    if (d.stock) { try { const r = await takeStock(d.stock); out.stock = { products: r.products, drinks: r.drinks }; } catch (e) { out.errors.push('Stock: ' + said(e)); } }
    if (d.sales) {
      try {
        if (d.save) { const r = await takeSales(d.sales, d.from || '', d.to || d.from || ''); out.sales = { lines: r.lines, days: r.days, from: r.from, to: r.to }; }
        else {
          const rows = tableOf(d.sales);
          if (rows.length < 2) throw fail('No sales lines were handed over.');
          const f = Object.assign({ name: 'Hype, handed over', rows: rows }, K.importTest.detect(rows)), kept = D.importMaps[f.sig];
          if (kept && typeof kept === 'object') f.map = Object.assign({}, kept);
          ui.imp = { step: 'check', files: [f], day: d.from || K.bizDay() };
          K.go('import');
          out.sales = { lines: rows.length - 1, check: true };
        }
      } catch (e) { out.errors.push('Sales: ' + said(e)); }
    }
    out.ok = !out.errors.length;
    return out;
  };
  const said = (e) => (e && e.said ? e.message : e && e.code === 'invalid_argument' ? 'the database turned it away. Is this a manager’s account, and are the new database rules published?' : 'saving failed (' + ((e && e.message) || 'unknown') + ').');

  /* ---------- the restaurant computer's side ---------- */
  /* one Refresh is tried twice at most: once, and once more if that failed quickly. The count is kept by the
     browser, so every back office tab on the restaurant computer shares it. */
  const TRIES = 2;
  const triesOf = (id) => { const t = K.store.get('hypeTries', null); return t && t.id === id ? t.n || 0 : 0; };
  function finish(id, res, err, diag) {
    clearTimeout(giveUp); working = 0;
    if (err && !(res.n || res.stockN) && triesOf(id) === 1 && Date.now() - id < 150000) {
      putSync({ note: 'The first try failed. Trying once more…' }, true);
      setTimeout(station, 3000);
      return Promise.resolve();
    }
    /* The first answer to a request stands. More than one page may answer the same request: two browsers set up
       as the restaurant computer (the one in the restaurant, and one where the reading of Hype is being tried
       out), or a tab that cannot reach the extension. A later failure says nothing new and would wipe the first
       answer's numbers or its account of what went wrong. Only numbers may take the place of a failure. */
    const g = D.hypeSync || {}, good = !!(res.n || res.stockN);
    if (g.for === id && (g.n || g.stockN || !good)) return Promise.resolve();
    return putSync({ done: Date.now(), for: id, n: res.n || 0, days: res.days || 0, stockN: res.stockN || 0, err: err || '', note: '',
      diag: (diag || []).slice(0, 24).map((x) => String(x).slice(0, 500)), station: Date.now() });
  }
  /* The switch "this browser is the restaurant computer" is kept by the browser, so every back office tab in it
     has it on. Only one of them may pass a request on to the extension: two would each load the Hype tab afresh
     under the other's reading. The one that does holds a lock the browser keeps for it (`lead`); the others stand
     in line and one of them takes over when that tab is closed. Only a tab that hears the extension lines up: a
     tab opened before the extension was installed hears nothing until it is loaded again, and must not be the one. */
  const LOCK = 'komat-hype-station', locks = navigator.locks;
  let lead = !locks, inLine = false, drop = null;
  const extOK = () => extSeen && extHype && Date.now() - extAt < 70000;
  function lineUp() {
    if (!locks || lead || inLine || !isStation() || !extOK()) return;
    inLine = true;
    locks.request(LOCK, () => new Promise((release) => { lead = true; drop = release; K.refresh(); station(); }))
      .then(() => { inLine = false; }, () => { inLine = false; });
  }
  function stepDown() { if (drop) { const d = drop; drop = null; lead = false; d(); K.refresh(); } }
  const led = () => (locks && locks.query ? locks.query().then((q) => (q.held || []).some((l) => l.name === LOCK), () => false) : Promise.resolve(false));
  function station() {
    if (!isStation() || K.mode !== 'firebase' || !K.canEdit() || !D.hypeSync) return;
    if (!beatT) beatT = setInterval(station, 60000);
    /* the extension has gone quiet under this tab (it was updated): let a tab that still hears it take over */
    if (locks && lead && !extOK()) stepDown();
    lineUp();
    if (lead) { serve(); return; }
    if (extOK()) return;
    led().then((yes) => { if (!yes && !lead && !extOK()) alone(); });
  }
  /* the tab that passes requests on */
  function serve() {
    const g = D.hypeSync;
    if (!g.station || Date.now() - g.station > 9 * 60000) putSync({ station: Date.now() }, true);
    /* a request left open long ago (the computer was off) is not answered hours later */
    if (waiting(g) && g.ask !== working && Math.abs(Date.now() - g.ask) < 15 * 60000 && triesOf(g.ask) < TRIES) {
      working = g.ask;
      K.store.set('hypeTries', { id: g.ask, n: triesOf(g.ask) + 1 });
      putSync({ seen: g.ask, station: Date.now(), note: triesOf(g.ask) > 1 ? 'The first try failed. Trying once more…' : '' }, true);
      window.postMessage({ type: 'komat-hype-fetch', id: g.ask, want: { sales: g.want !== 'stock' ? { from: g.from, to: g.to } : null, stock: g.want !== 'sales' } }, location.origin);
      giveUp = setTimeout(() => finish(g.ask, {}, 'The Hype tab did not answer in time.'), WAIT - 45000);
    }
  }
  /* No tab of this browser hears an extension that can read Hype. The phone that asked is told why, after the
     time the extension would have needed to say hello, and only if nothing has turned up by then. */
  function alone() {
    const g = D.hypeSync;
    if (!g.station || Date.now() - g.station > 9 * 60000) putSync({ station: Date.now() }, true);
    if (!waiting(g) || g.ask === lone || Math.abs(Date.now() - g.ask) > 15 * 60000) return;
    const id = lone = g.ask;
    setTimeout(() => {
      if (lead || extOK()) return;
      led().then((yes) => {
        if (yes || lead || extOK()) return;
        finish(id, {}, extSeen ? 'The Komat station extension on the restaurant computer is an older one that cannot read Hype. Install the new one.' : 'The Komat station extension on the restaurant computer is not on, or is an older one that does not know the back office. Install the new one.');
      });
    }, 24000);
  }
  async function fromStation(d) {
    const id = d.id, g = D.hypeSync || {};
    if (!working || id !== working) return;
    clearTimeout(giveUp);
    giveUp = setTimeout(() => finish(id, {}, 'Saving took too long. Check the connection of the restaurant computer.'), 90000);
    const res = {}, errs = [], diag = (d.diag || []).slice(0, 14);
    if (d.error) errs.push(String(d.error));
    if (g.want !== 'stock' && !d.error) {
      const p = d.sales || {};
      if (p.error) errs.push(String(p.error));
      else { try { const r = await takeSales(p, g.from, g.to); res.n = r.lines; res.days = r.days; diag.push.apply(diag, r.diag); } catch (e) { errs.push(g.want === 'all' ? 'Sales: ' + said(e) : cap(said(e))); diag.push.apply(diag, (e && e.diag) || []); } }
    }
    if (g.want !== 'sales' && !d.error) {
      const p = d.stock || {};
      if (p.error) errs.push(String(p.error));
      else { try { const r = await takeStock(p); res.stockN = r.products; diag.push.apply(diag, r.diag); } catch (e) { errs.push(g.want === 'all' ? 'Stock: ' + said(e) : cap(said(e))); diag.push.apply(diag, (e && e.diag) || []); } }
    }
    if (working === id) finish(id, res, errs.join(' '), diag);
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || e.origin !== location.origin || !d) return;
    if (d.type === 'komat-station-ext') { const hy = !!d.hype, was = extOK(); extAt = Date.now(); if (!extSeen || hy !== extHype || !was) { extSeen = true; extHype = hy; K.refresh(); } station(); return; }
    /* how far the reading is, for the phone that asked: at most one note every eight seconds */
    if (d.type === 'komat-hype-progress' && isStation() && working && d.id === working) { if (Date.now() - noteAt > 8000 && d.text) { noteAt = Date.now(); putSync({ note: String(d.text).slice(0, 120) }, true); } return; }
    if (d.type !== 'komat-hype') return;
    if (d.station) { if (isStation()) fromStation(d); return; }
    K.takeHype(d).then((r) => window.postMessage(Object.assign({ type: 'komat-hype-received' }, r), location.origin));
  });

  /* ---------- the restaurant computer, in Settings ---------- */
  K.SHEETS.station = function () {
    const g = D.hypeSync || {}, on = isStation(), fire = K.mode === 'firebase';
    const flip = () => { K.store.set('fohStation', !on); if (on) stepDown(); else station(); K.render(); };
    const ext = extSeen && extHype;
    return K.sheet('The restaurant computer', h('div', { class: 'stack' },
      h('p', { class: 'muted' }, 'One computer that stays on in the restaurant answers Refresh. A manager presses Refresh on any phone, and that computer reads the sales or the stock off its open Hype page and saves them here. It reads only when asked, and never changes anything in Hype.'),
      h('p', null, on ? h('b', null, 'This browser is the restaurant computer. Keep this page open.') : g.station ? 'A restaurant computer last checked in at ' + stamp(g.station) + '.' : 'None is set up yet.'),
      on && fire ? h('p', { class: ext ? 'muted' : 'banner bad', role: 'status' }, ext ? 'The station extension is on and can read Hype.' : extSeen ? 'The station extension in this browser is an older one that cannot read Hype. Install the new one from the set-up page.' : 'The station extension is not on in this tab. If it was installed or updated after this page was opened, load this page again.') : null,
      on && fire && ext && !lead ? h('p', { class: 'muted' }, 'Another tab of this browser is doing the restaurant computer’s work. This one takes over if that tab is closed.') : null,
      on && fire ? h('p', { class: 'hint' }, 'It needs Chrome with Hype’s back office open and signed in, this page open, and the Komat station extension. The same computer answers Refresh in the floor book.') : null,
      fire ? null : h('p', { class: 'hint' }, K.demo ? 'In the demo, Refresh only pretends: there is no restaurant computer behind it.' : 'This copy keeps everything on this device, so there is nothing for a restaurant computer to answer.'),
      g.done || g.err ? h('p', { class: 'muted', role: 'status' }, 'The last refresh: ' + (g.err ? g.err : 'done at ' + stamp(g.done) + '.') + (g.by ? ' Asked by ' + g.by + '.' : '')) : null,
      h('div', { class: 'btns' },
        fire && K.canEdit() ? h('button', { type: 'button', class: 'btn', onclick: flip }, on ? 'Stop being the restaurant computer' : 'Make this browser the restaurant computer') : null,
        h('a', { class: 'btn', href: 'floor/station/', target: '_blank', rel: 'noopener' }, 'How to set it up')),
      g.diag && g.diag.length ? h('details', { class: 'gst-diag' }, h('summary', null, 'What the last refresh saw'), h('p', { class: 'hint' }, 'Headings and counts only, never a sale or a name.'), h('pre', null, g.diag.join('\n'))) : null,
      h('button', { class: 'btn wide', type: 'button', onclick: () => { ui.sheet = { type: 'settings' }; K.render(); } }, 'Back')));
  };

  /* ---------- the demo: a restaurant computer that only pretends ---------- */
  function demoAnswer() {
    const id = D.hypeSync.ask, g = D.hypeSync;
    setTimeout(() => {
      if (!D.hypeSync || D.hypeSync.ask !== id) return;
      const d = D.days[K.bizDay()] || D.days[K.lastDay()];
      putSync({ done: Date.now(), for: id, n: g.want === 'stock' ? 0 : (d && d.lines) || 0, days: g.want === 'stock' ? 0 : 1, stockN: g.want === 'sales' ? 0 : (D.hypeRows || []).length || K.takeList().length, err: '', station: Date.now() });
    }, 1600);
  }
  K.demoStation = function () { if (K.demo && D.hypeSync && !D.hypeSync.station) D.hypeSync = Object.assign({}, D.hypeSync, { station: Date.now() }); };
})();
