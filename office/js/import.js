/* Sales from Hype, the till. Hype has no feed, so the sales come over as a file a person exports in Hype's back
   office (the "Detailed sales data" report: one line per article sold) and opens here. Where a restaurant computer
   is set up, the same lines are read off Hype's open page when a manager presses Refresh (osync.js); they go
   through the same reading of columns as a file does.
   The file may be CSV, an HTML table saved as .xls, or a real Excel file. Nobody outside Hype has a list of its
   columns, so the page finds them by their headings, shows what it understood, and lets the manager put a column
   right; the choice is remembered for the next file with the same headings. Nothing is saved until Save. */
(function () {
  'use strict';
  const K = window.K, h = K.h, D = K.D, ui = K.ui;

  /* ---------- reading a file into rows of cells ---------- */
  function decodeText(u) {
    if (u[0] === 0xFF && u[1] === 0xFE) return new TextDecoder('utf-16le').decode(u);
    if (u[0] === 0xFE && u[1] === 0xFF) return new TextDecoder('utf-16be').decode(u);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u); } catch (e) { return new TextDecoder('windows-1251').decode(u); }
  }
  const pad = (n) => String(n).padStart(2, '0');
  /* Excel keeps a date as the number of days since the end of 1899, and a time as a part of a day */
  function serial(v) {
    const ms = Math.round((v - 25569) * 86400000), d = new Date(ms);
    const time = pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds());
    return v < 1 ? time : d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + (v % 1 ? ' ' + time : '');
  }
  /* an Excel file is a zip of XML: the pieces are found through the list at its end and unpacked by the browser */
  async function unzip(u) {
    const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), out = {};
    let e = u.length - 22;
    while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('zip');
    let p = dv.getUint32(e + 16, true);
    const n = dv.getUint16(e + 10, true);
    for (let i = 0; i < n && dv.getUint32(p, true) === 0x02014b50; i++) {
      const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), at = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(u.subarray(p + 46, p + 46 + nl));
      if (/^xl\/(sharedStrings|styles|workbook)\.xml$|^xl\/worksheets\/sheet\d+\.xml$/.test(name)) {
        const start = at + 30 + dv.getUint16(at + 26, true) + dv.getUint16(at + 28, true), raw = u.subarray(start, start + size);
        out[name] = method === 0 ? raw : new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      }
      p += 46 + nl + xl + cl;
    }
    return out;
  }
  const xml = (bytes) => new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml');
  const kids = (el, name) => Array.from(el.getElementsByTagName(name));
  async function xlsx(u) {
    const z = await unzip(u), strings = [], dateXf = [];
    if (z['xl/sharedStrings.xml']) kids(xml(z['xl/sharedStrings.xml']), 'si').forEach((si) => strings.push(kids(si, 't').filter((t) => t.parentNode.nodeName !== 'rPh').map((t) => t.textContent).join('')));
    if (z['xl/styles.xml']) {
      const st = xml(z['xl/styles.xml']), custom = {};
      kids(st, 'numFmt').forEach((f) => { custom[f.getAttribute('numFmtId')] = /[dmyhs]/i.test(String(f.getAttribute('formatCode') || '').replace(/"[^"]*"|\[[^\]]*\]/g, '')); });
      const xfs = st.getElementsByTagName('cellXfs')[0];
      if (xfs) kids(xfs, 'xf').forEach((x) => { const id = +x.getAttribute('numFmtId'); dateXf.push((id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58) || !!custom[id]); });
    }
    const first = Object.keys(z).filter((k) => /worksheets\/sheet\d+\.xml$/.test(k)).sort((a, b) => parseInt(a.replace(/\D/g, ''), 10) - parseInt(b.replace(/\D/g, ''), 10))[0];
    if (!first) throw new Error('sheet');
    const rows = [];
    kids(xml(z[first]), 'row').forEach((r) => {
      const row = [];
      kids(r, 'c').forEach((c) => {
        const ref = (c.getAttribute('r') || '').replace(/\d/g, '');
        let col = 0;
        for (let i = 0; i < ref.length; i++) col = col * 26 + ref.charCodeAt(i) - 64;
        const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0];
        let val = '';
        if (t === 's') val = strings[+(v && v.textContent)] || '';
        else if (t === 'inlineStr') val = kids(c, 't').map((x) => x.textContent).join('');
        else if (v) { val = v.textContent; if (t !== 'str' && t !== 'b' && dateXf[+c.getAttribute('s')] && /^\d+(\.\d+)?$/.test(val)) val = serial(+val); }
        row[col ? col - 1 : row.length] = String(val).trim();
      });
      rows.push(Array.from(row, (x) => x || ''));
    });
    return rows.filter((r) => r.some(Boolean));
  }
  /* the older "XML Spreadsheet" some back offices save as .xls */
  function spreadsheetMl(text) {
    const doc = new DOMParser().parseFromString(text, 'application/xml'), rows = [];
    Array.from(doc.getElementsByTagName('*')).filter((n) => n.localName === 'Row').forEach((r) => {
      const row = [];
      Array.from(r.children).filter((c) => c.localName === 'Cell').forEach((c) => {
        const idx = c.getAttribute('ss:Index') || c.getAttributeNS('urn:schemas-microsoft-com:office:spreadsheet', 'Index');
        if (idx) while (row.length < +idx - 1) row.push('');
        row.push(String(c.textContent || '').trim());
      });
      rows.push(row);
    });
    return rows.filter((r) => r.some(Boolean));
  }
  async function readTable(file) {
    const u = new Uint8Array(await file.arrayBuffer());
    if (u[0] === 0x50 && u[1] === 0x4B) return xlsx(u);
    if (u[0] === 0xD0 && u[1] === 0xCF) throw Object.assign(new Error('old'), { code: 'old_xls' });
    const text = decodeText(u).replace(/^﻿/, '');
    if (/<Workbook[\s>]/.test(text.slice(0, 2000)) && /<Row[\s>]/.test(text)) return spreadsheetMl(text);
    return K.hypeTest.table(text);
  }

  /* ---------- which column is what ---------- */
  /* a word on its own: JavaScript's \b does not know Cyrillic letters, so the edges are spelled out */
  const B = '(?:^|[^а-яёa-z0-9])', E = '(?![а-яёa-z0-9])';
  const rx = (src) => new RegExp(src, 'i');
  /* in the order they are looked for: the plain ones first, so "Име на клиент" is the customer and not the article */
  const ROLES = [
    ['cust', 'Customer', /клиент|customer|client|контрагент/i],
    ['op', 'Waiter (operator)', /оператор|сервит|operator|waiter|служител|потребител|\buser|персонал|продавач|staff|касиер|cashier/i],
    ['table', 'Table', rx(B + 'маса|table')],
    ['pay', 'Payment', /плащан|payment|начин/i],
    ['cost', 'Cost of the line', /себест|достав|\bcost/i],
    ['cat', 'Group of the article', rx('категори|група|category|group|' + B + 'тип' + E + '|' + B + 'вид' + E)],
    ['date', 'Date', /дата|date|created|timestamp/i],
    ['time', 'Time', rx(B + 'час' + E + '|time|време')],
    ['bill', 'Bill number', rx('сметка|' + B + 'бон|bill|receipt|' + B + 'чек|поръчка|order|документ|\\bdoc|№|номер|number|\\bno\\b')],
    ['qty', 'Quantity', rx('кол|к-во|qty|quant|' + B + 'брой')],
    ['price', 'Price of one', /цена|price/i],
    ['total', 'Sum of the line', /сума|стойност|общо|total|amount|оборот|value/i],
    ['item', 'Article', rx('артикул|наименование|продукт|стока|рецепт|item|article|product|recipe|name|' + B + 'име')],
  ];
  /* the order they are shown in */
  const SHOWN = ['date', 'time', 'bill', 'item', 'qty', 'price', 'total', 'op', 'table', 'cust', 'cat', 'pay', 'cost'];
  const LABEL = {}; ROLES.forEach((r) => { LABEL[r[0]] = r[1]; });
  /* a column of sums the guest did not pay: without the VAT, the VAT alone, a discount. "с ДДС" is with it. */
  const WITH_VAT = rx(B + '(?:с|със|with|incl\\w*|вкл\\w*)\\.?\\s*\\(?\\s*(?:ддс|vat)');
  const notGross = (c) => /без|excl|нето|\bnet\b|отстъп|discount/i.test(c) || (/ддс|vat/i.test(c) && !WITH_VAT.test(c));
  /* "Total price", "Обща цена": the sum of the line, not the price of one */
  const TOTALISH = /total|amount|sum|сума|стойност|общ/i;
  /* Hype's "Детайлни данни за продажби" has no column called a sum. Its "Продажна цена с ДДС" is what the line
     came to, quantity times price, not the price of one (looked up in Hype, 10 Dec 2026). */
  const SALE_PRICE = /продажна\s+цена/i;
  function detect(rows) {
    let hi = 0, best = 0;
    rows.slice(0, 25).forEach((r, i) => { const n = r.filter((c) => c && c.length < 40 && ROLES.some((x) => x[2].test(c))).length; if (n > best) { best = n; hi = i; } });
    const head = (rows[hi] || []).map((c) => String(c || '').trim()), map = {}, used = {};
    ROLES.forEach((role) => {
      const hits = head.map((c, i) => i).filter((i) => !used[i] && head[i] && role[2].test(head[i]) && !(role[0] === 'price' && TOTALISH.test(head[i])));
      if (!hits.length) return;
      /* two columns of sums: the one with the VAT in it, which is what the guest paid */
      const pick = (role[0] === 'total' || role[0] === 'price') ? hits.find((i) => !notGross(head[i])) : null;
      const i = pick != null ? pick : hits[0];
      map[role[0]] = i; used[i] = 1;
    });
    /* a sale price and no sum beside it: the sale price is the sum (see SALE_PRICE) */
    if (map.total == null && map.price != null && SALE_PRICE.test(head[map.price])) { map.total = map.price; delete map.price; }
    return { hi: hi, head: head, map: map, sig: head.join('|').toLowerCase() };
  }

  /* ---------- a day and a time out of whatever the file wrote ---------- */
  function parseWhen(ds, ts) {
    const s = String(ds == null ? '' : ds).trim();
    let m, y = 0, mo = 0, d = 0, hh = null, mi = null;
    if ((m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2}))?/))) { y = +m[1]; mo = +m[2]; d = +m[3]; if (m[4] != null) { hh = +m[4]; mi = +m[5]; } }
    else if ((m = s.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?:\D*?(\d{1,2}):(\d{2}))?/))) {
      d = +m[1]; mo = +m[2]; y = +m[3]; if (y < 100) y += 2000;
      /* 12/25/2026 can only be month first */
      if (mo > 12 && d <= 12) { const x = d; d = mo; mo = x; }
      if (m[4] != null) { hh = +m[4]; mi = +m[5]; }
    } else if (/^\d{5}(\.\d+)?$/.test(s)) return parseWhen(serial(+s), ts);
    const t = String(ts == null ? '' : ts).trim();
    if (t) {
      const tm = t.match(/(\d{1,2}):(\d{2})/);
      if (tm) { hh = +tm[1]; mi = +tm[2]; if (/pm/i.test(t) && hh < 12) hh += 12; if (/am/i.test(t) && hh === 12) hh = 0; }
      else if (/^0?\.\d+$/.test(t)) { const x = serial(+t).split(':'); hh = +x[0]; mi = +x[1]; }
    } else if (hh != null && /pm/i.test(s) && hh < 12) hh += 12;
    const okDay = y > 2000 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31;
    return { day: okDay ? y + '-' + pad(mo) + '-' + pad(d) : '', t: hh != null && hh < 24 && mi < 60 ? pad(hh) + ':' + pad(mi) : '' };
  }

  /* ---------- the file's rows as sales lines ---------- */
  const num = (v) => K.hypeTest.num(v);
  const SUMROW = /^(общо|всичко|итог|total|sum|сума)(?![а-яёa-z])/i;
  /* Bulgaria changed from the lev to the euro on 1 January 2026, at 1.95583 leva for a euro. Hype lists what was
     sold before that day in leva and says so nowhere in its export, so the office turns it into euro here: a sum
     written in leva, or one with no currency written on it and a date before 2026. */
  const LEV = 1.95583;
  const inLeva = (text, day) => /лв|лев|bgn/i.test(text) || (!/€|eur/i.test(text) && day < '2026-01-01');
  /* -> {lines: [{day, row}], skipped, noDate} */
  function toLines(f, fallbackDay) {
    const c = f.map, cell = (r, k) => (c[k] != null && c[k] >= 0 ? String(r[c[k]] == null ? '' : r[c[k]]).trim() : '');
    const out = [], lastOf = {};
    let skipped = 0, noDate = 0;
    f.rows.slice(f.hi + 1).forEach((r) => {
      const item = cell(r, 'item');
      if (!item || SUMROW.test(item) || (num(item) !== null && !/[a-zа-я]/i.test(item))) { if (r.some(Boolean)) skipped++; return; }
      const w = parseWhen(cell(r, 'date'), cell(r, 'time'));
      const day = w.day || fallbackDay || '';
      if (!day) { noDate++; return; }
      const q = cell(r, 'qty') === '' ? 1 : num(cell(r, 'qty'));
      const price = num(cell(r, 'price')), tot = num(cell(r, 'total'));
      let sum = tot != null ? tot : price != null ? price * (q == null ? 1 : q) : 0;
      let cost = c.cost != null && c.cost >= 0 ? num(cell(r, 'cost')) : null;
      if (inLeva(cell(r, tot != null ? 'total' : 'price'), day)) sum /= LEV;
      if (cost != null && inLeva(cell(r, 'cost'), day)) cost /= LEV;
      const bill = cell(r, 'bill') || (cell(r, 'op') + ' ' + (w.t || '')).trim() || 'no number';
      const row = [w.t, bill, item, K.cents(q == null ? 1 : q), K.cents(sum), cell(r, 'op'), cell(r, 'cust'), cell(r, 'cat'), cell(r, 'table'), cell(r, 'pay')];
      if (cost != null) row.push(K.cents(cost));
      else while (row.length > 6 && row[row.length - 1] === '') row.pop();
      out.push({ day: day, row: row });
      lastOf[day] = 1;
    });
    return { lines: out, skipped: skipped, noDate: noDate };
  }
  K.importTest = { detect: detect, parseWhen: parseWhen, toLines: toLines, readTable: readTable, serial: serial };

  /* ---------- the import page ---------- */
  const I = () => (ui.imp = ui.imp || { step: 'pick', files: [], day: '' });
  const cutHour = () => pad(+D.office.dayStart || 0) + ':00';
  const bizOf = (day, t) => (t && t < cutHour() ? K.ymd(K.addDays(K.parseYmd(day), -1)) : day);
  async function take(files) {
    const S = I();
    S.busy = true; S.err = ''; K.render();
    const got = [];
    for (const file of files) {
      try {
        const rows = await readTable(file);
        if (rows.length < 2) { S.err = '“' + file.name + '” has nothing to read in it.'; continue; }
        const f = Object.assign({ name: file.name, rows: rows }, detect(rows));
        /* the columns chosen the last time a file had these headings */
        const kept = D.importMaps[f.sig];
        if (kept && typeof kept === 'object') f.map = Object.assign({}, kept);
        /* a file of one day with no date in it: the day in its name, if it has one */
        const nm = parseWhen(file.name.replace(/_/g, '-'), '');
        if (nm.day && !S.day) S.day = nm.day;
        got.push(f);
      } catch (e) {
        S.err = e && e.code === 'old_xls' ? '“' + file.name + '” is an old Excel file (.xls) that a browser cannot open. In Hype, press the CSV button instead.' : '“' + file.name + '” could not be read. Try the CSV button in Hype.';
      }
    }
    S.busy = false;
    if (got.length) { S.files = got; S.step = 'check'; if (!S.day) S.day = K.bizDay(); }
    K.render();
  }
  /* everything the files hold, by calendar day; a day two files both cover takes the later file's lines for its hours */
  function gather(S) {
    const byCal = {};
    let skipped = 0, noDate = 0, n = 0;
    S.files.forEach((f) => {
      const r = toLines(f, f.map.date != null && f.map.date >= 0 ? '' : S.day), mine = {};
      skipped += r.skipped; noDate += r.noDate;
      r.lines.forEach((l) => { (mine[l.day] = mine[l.day] || []).push(l.row); });
      Object.keys(mine).forEach((c) => {
        const ts = mine[c].map((x) => String(x[0])).sort(), lo = ts[0], hi = ts[ts.length - 1];
        byCal[c] = (byCal[c] || []).filter((x) => String(x[0]) < lo || String(x[0]) > hi).concat(mine[c]);
      });
    });
    const biz = {};
    Object.keys(byCal).forEach((c) => byCal[c].forEach((row) => { n++; const b = bizOf(c, row[0]); (biz[b] = biz[b] || []).push(row); }));
    return { byCal: byCal, biz: biz, skipped: skipped, noDate: noDate, n: n };
  }
  /* Rows copied from a table or a sheet and pasted on this page are read as if they were a file: the quick way
     from a report on the screen, with no file in between. Only on the first step, and never while typing. */
  document.addEventListener('paste', (e) => {
    const S = ui.imp, a = document.activeElement, tg = a && a.tagName;
    if (ui.view !== 'import' || ui.sheet || (S && S.step !== 'pick') || !K.canEdit() || tg === 'INPUT' || tg === 'TEXTAREA') return;
    const text = (e.clipboardData && e.clipboardData.getData('text/plain')) || '';
    if (text.split(/\r?\n/).filter((l) => /[\t;,]/.test(l)).length < 2) return;
    e.preventDefault();
    take([new File([text], 'Pasted rows', { type: 'text/plain' })]);
  });
  const openFiles = () => K.pickFile('.csv,.txt,.xls,.xlsx,.xml,.html,.htm,text/csv,text/plain,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', true, take);

  K.V.import = function () {
    const S = I(), body = h('div', { class: 'wrap page o-page o-imp' });
    const top = K.subbar('Today', () => { ui.imp = null; K.back('today'); }, null, 'Sales from Hype');
    if (!K.canEdit()) { body.append(h('p', { class: 'banner' }, 'Only managers bring in the sales.')); return { top: top, body: body, tabs: false }; }
    if (S.step === 'pick') pick(body, S); else check(body, S);
    return { top: top, body: body, tabs: false };
  };
  function pick(body, S) {
    const last = K.lastDay();
    body.append(h('h1', { class: 'ptitle' }, 'Bring in the sales'),
      h('p', { class: 'psub' }, K.hasStation() ? 'Refresh on the Today page reads the day off Hype by itself. A file works too, and is the quick way to bring in a whole month.' : 'Hype has no live feed, so the sales come over as a file. It takes a minute, once a day or once a week.'));
    const drop = h('div', { class: 'o-drop', ondragover: (e) => { e.preventDefault(); e.currentTarget.classList.add('over'); }, ondragleave: (e) => e.currentTarget.classList.remove('over'),
      ondrop: (e) => { e.preventDefault(); e.currentTarget.classList.remove('over'); const f = Array.from((e.dataTransfer && e.dataTransfer.files) || []); if (f.length) take(f); } },
      h('ol', { class: 'o-steps' },
        h('li', null, 'In Hype’s back office open the report ', h('b', null, 'Detailed sales data'), ': one line for every article sold, with its time, bill and operator.'),
        h('li', null, 'Choose the day, or a whole week or month, and press ', h('b', null, 'CSV'), ' (or XLS) to save the file.'),
        h('li', null, 'Open that file here. Several files at once is fine.')),
      h('button', { class: 'btn primary wide big', type: 'button', disabled: S.busy ? true : null, onclick: openFiles }, K.icon('upload'), S.busy ? 'Reading…' : 'Open the Hype file'),
      h('p', { class: 'hint' }, 'You see what was understood before anything is saved. A day that is already here is replaced for the hours the new file covers, so the same file can be opened twice without counting anything double.'),
      h('p', { class: 'hint' }, 'Rows copied from a table or a sheet, headings included, can be pasted on this page as well (Ctrl+V).'));
    body.append(drop);
    if (S.err) body.append(h('p', { class: 'banner bad', role: 'alert' }, S.err));
    /* no file at all: the restaurant computer reads the lines off its open Hype page (osync.js) */
    if (K.hasStation()) {
      const biz = K.bizDay(), back = (n) => K.ymd(K.addDays(K.parseYmd(biz), -n)), off = K.hypeAsking() ? true : null;
      const hs = K.histState(), run = !!(hs && hs.on);
      const ask = (label, from, to) => h('button', { type: 'button', class: 'btn', disabled: off || run ? true : null, onclick: () => K.askHype('sales', from, to) }, label);
      const far = (label, months) => h('button', { type: 'button', class: 'btn', disabled: off || run ? true : null, onclick: () => K.readHistory(months) }, label);
      body.append(h('section', { class: 'o-card' },
        h('div', { class: 'o-card-h' }, h('div', null, h('h2', null, 'Or ask the restaurant computer'), h('p', { class: 'muted' }, 'It reads the lines off its open Hype page and saves them here. A day that is already here is read again.'))),
        h('div', { class: 'btns' }, ask('Today'), ask('Yesterday', back(1), biz), ask('The last 7 days', back(6))),
        h('p', { class: 'muted o-sync-line', role: 'status' }, K.hypeLine('sales')),
        /* the years before: read half a month at a time by this page, which has to stay open meanwhile */
        K.demo ? null : h('div', { class: 'stack' },
          h('p', { class: 'muted' }, 'The history, for the statistics: read half a month at a time, newest first. What is here already is passed over. It can take half an hour for two years; keep this page open and the screen on.'),
          h('div', { class: 'btns' }, far('The last 12 months', 12), far('The last 2 years', 24), run ? h('button', { type: 'button', class: 'btn', onclick: K.stopHistory }, 'Stop') : null),
          hs ? h('p', { class: hs.bad ? 'banner bad' : 'muted o-sync-line', role: 'status' }, K.histLine()) : null)));
    }
    body.append(coverage(last));
  }
  /* the last five weeks: which days are in the book */
  function coverage(last) {
    const today = K.bizDay(), cells = [];
    for (let i = 34; i >= 0; i--) { const ds = K.ymd(K.addDays(K.parseYmd(today), -i)); cells.push({ ds: ds, d: D.days[ds] }); }
    const miss = cells.filter((c) => !c.d && c.ds < today).length;
    return h('section', { class: 'o-card' },
      h('div', { class: 'o-card-h' }, h('div', null, h('h2', null, 'What is already here'), h('p', { class: 'muted' }, last ? 'The last day in the book is ' + K.prettyDate(last, { weekday: 'long', day: 'numeric', month: 'long' }) + '.' : 'No sales have been brought in yet.'))),
      h('div', { class: 'o-cover', role: 'img', 'aria-label': (35 - miss) + ' of the last 35 days are in the book' }, cells.map((c) => h('span', { class: 'o-cov' + (c.d ? ' on' : '') + (c.ds === today ? ' today' : ''), title: K.prettyDate(c.ds, { weekday: 'short', day: 'numeric', month: 'short' }) + (c.d ? ': ' + K.eur(c.d.total) : ': not here') }, String(K.parseYmd(c.ds).getDate())))),
      h('p', { class: 'hint' }, miss ? miss + ' of the last 35 days are missing. A day the restaurant was closed stays empty.' : 'Every one of the last 35 days is here.'));
  }
  function check(body, S) {
    const f0 = S.files[0], g = gather(S), days = Object.keys(g.biz).sort();
    const need = [];
    if (!(f0.map.item >= 0)) need.push('the article');
    if (!(f0.map.total >= 0) && !(f0.map.price >= 0)) need.push('the sum or the price');
    const noDateCol = !(f0.map.date >= 0);
    body.append(h('h1', { class: 'ptitle' }, 'Check what was read'),
      h('p', { class: 'psub' }, S.files.map((f) => f.name).join(', ') + ' · ' + g.n + ' lines'));
    if (S.err) body.append(h('p', { class: 'banner bad', role: 'alert' }, S.err));
    if (need.length) body.append(h('p', { class: 'banner bad', role: 'alert' }, h('b', null, 'The file’s columns were not all found. '), 'Choose ' + need.join(' and ') + ' below.'));
    if (noDateCol) body.append(h('div', { class: 'banner' }, h('b', null, 'This file has no date in it. '), 'Which day is it for?',
      h('input', { class: 'input', type: 'date', id: 'imp-day', value: S.day, 'aria-label': 'The day of this file', onchange: (e) => { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) { S.day = e.target.value; K.render(); } } })));
    if (!(f0.map.op >= 0)) body.append(h('p', { class: 'banner warn' }, h('b', null, 'No waiter column was found. '), 'The sales per waiter stay empty unless you choose it below.'));
    if (!(f0.map.bill >= 0)) body.append(h('p', { class: 'banner warn' }, h('b', null, 'No bill number was found. '), 'Bills are then told apart by waiter and time, which is close but not exact.'));

    /* the days as the file has them. A day that is already in the book keeps its lines from the hours this file does
       not cover, so the last column says what is here now and promises no more than that. */
    if (days.length) {
      const rows = days.map((b) => { const s = K.summarise(b, g.biz[b]); return [K.prettyDate(b, { weekday: 'short', day: 'numeric', month: 'short' }), String(s.lines), String(s.bills), K.eur(s.total), D.days[b] ? 'Here now: ' + K.eur(D.days[b].total) : 'New']; });
      body.append(h('section', { class: 'o-card' }, h('div', { class: 'o-card-h' }, h('div', null, h('h2', null, days.length === 1 ? 'One day' : days.length + ' days'), h('p', { class: 'muted' }, 'A bill before ' + cutHour() + ' counts for the evening before.'))),
        K.chart.table(['Day', 'Lines', 'Bills', 'Takings', ''], rows.slice(0, 62), [1, 2, 3])));
    } else body.append(h('div', { class: 'empty' }, h('strong', null, 'No sales lines were found'), 'Choose the columns below: the article and its sum are needed.'));
    if (g.skipped || g.noDate) body.append(h('p', { class: 'hint' }, [g.skipped ? (g.skipped === 1 ? 'One row' : g.skipped + ' rows') + ' without an article ' + (g.skipped === 1 ? 'was' : 'were') + ' left out (headings and totals).' : '', g.noDate ? (g.noDate === 1 ? 'One line has' : g.noDate + ' lines have') + ' no date that could be read.' : ''].filter(Boolean).join(' ')));

    /* the first lines, as understood */
    const sample = days.length ? g.biz[days[0]].slice(0, 5) : [];
    if (sample.length) body.append(h('section', { class: 'o-card' }, h('div', { class: 'o-card-h' }, h('div', null, h('h2', null, 'The first lines'), h('p', { class: 'muted' }, 'Do the waiter, the article and the sum sit in the right place?'))),
      h('ul', { class: 'o-rows o-lines' }, sample.map((r) => h('li', { class: 'o-row' },
        h('span', { class: 'to-txt' }, h('b', null, r[2]), h('span', { class: 'muted' }, [r[0] || 'no time', 'bill ' + r[1], r[5] || 'no waiter'].join(' · '))),
        h('span', { class: 'o-line-v' }, h('b', null, K.eur(r[4], 2)), h('span', { class: 'muted' }, K.num(r[3]) + ' ×')))))));

    /* the columns */
    const opts = [['-1', 'Not in the file']].concat(f0.head.map((c, i) => [String(i), (c || 'Column ' + (i + 1)) + sampleOf(f0, i)]));
    body.append(h('details', { class: 'o-card o-cols', open: need.length || !days.length ? true : null },
      h('summary', null, h('h2', null, 'The columns'), h('span', { class: 'muted' }, 'Something in the wrong place? Put it right here.')),
      h('div', { class: 'o-colgrid' }, SHOWN.map((k) => K.field(LABEL[k], K.select(opts, String(f0.map[k] == null ? -1 : f0.map[k]), (v) => {
        const i = +v;
        S.files.forEach((f) => { if (f.sig === f0.sig) { Object.keys(f.map).forEach((x) => { if (i >= 0 && f.map[x] === i && x !== k) f.map[x] = -1; }); f.map[k] = i; } });
        S.touched = true; K.render();
      }), null, 'imp-' + k)))));

    const ok = days.length && !need.length && !S.busy;
    body.append(h('div', { class: 'o-imp-foot' },
      h('button', { class: 'btn primary wide big', type: 'button', disabled: ok ? null : true, onclick: () => save(S, g, days) }, S.busy ? 'Saving…' : 'Save ' + (days.length === 1 ? 'this day' : 'these ' + days.length + ' days')),
      h('button', { class: 'btn wide', type: 'button', disabled: S.busy ? true : null, onclick: () => { ui.imp = null; K.render(); } }, 'Another file')));
  }
  /* an example of what a column holds, beside its heading */
  function sampleOf(f, i) {
    const r = f.rows.slice(f.hi + 1).find((x) => x[i]);
    return r ? ' · e.g. ' + String(r[i]).slice(0, 24) : '';
  }
  function save(S, g, days) {
    S.busy = true; S.err = ''; K.render();
    const maps = Object.assign({}, D.importMaps);
    S.files.forEach((f) => { maps[f.sig] = f.map; });
    /* the headings of the last few kinds of file are enough to remember */
    Object.keys(maps).slice(0, -6).forEach((k) => delete maps[k]);
    K.saveSales(g.byCal).then(() => {
      K.saveImportMaps(maps);
      ui.imp = null; ui.day = days[days.length - 1];
      K.toast((days.length === 1 ? 'One day' : days.length + ' days') + ' of sales saved', { tone: 'good' });
      K.go('today');
    }, (e) => { S.busy = false; S.err = e && e.code === 'invalid_argument' ? 'Not saved: the database turned it away. The new database rules have to be published first (Settings explains how).' : 'Not saved. Check the connection and try again.'; K.render(); });
  }
})();
