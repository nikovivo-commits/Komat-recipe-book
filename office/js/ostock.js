/* Stock: the wine, the spirits, the beer and the soft drinks: the last count, plus what was booked in, minus
   what was sold since (summed from the sales lines by opours.js, never Hype's own stock number). The numbers, the count and the order list are the floor book's own (the same drinks, the same
   bottles); the office adds what the shelf is worth and the file that puts Hype's own stock right after a count.
   Hype's stock numbers drift, so they are never the stock here: a count sets the number, Hype's sales move it. */
(function () {
  'use strict';
  const K = window.K, h = K.h, D = K.D, ui = K.ui, C = K.chart;
  const GROUPS = [['wine', 'Wine', ['red', 'white', 'rose', 'orange', 'sparkling', 'sweet']], ['spirit', 'Spirits and liqueurs', ['spirit', 'liqueur']], ['beer', 'Beer', ['beer']], ['soft', 'Soft and hot drinks', ['soft', 'hot']]];
  K.STOCK_GROUPS = GROUPS;
  const title = (w) => (w.stockOnly ? w.name : K.wineTitle(w));
  const when = (t) => { const d = K.ymd(new Date(t)); return (d === K.day(0) ? 'today' : d === K.day(-1) ? 'yesterday' : K.prettyDate(d, { day: 'numeric', month: 'short' })) + ' at ' + K.hm(t); };
  const age = (t) => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 60 ? m + ' min ago' : m < 48 * 60 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' days ago'; };
  const open = (type, extra) => () => { ui.sheet = Object.assign({ type: type }, extra || {}); K.render(); };
  const readHype = () => {
    ui.hypeBusy = true; K.render();
    K.refreshHype().then((d) => { ui.hypeBusy = false; K.render(); K.toast('Hype’s stock read again: ' + d.rows.length + ' products'); },
      (e) => { ui.hypeBusy = false; K.render(); K.toast(e && e.message === 'nolink' ? 'The Hype sheet is not connected yet.' : 'The sheet could not be read. Check the connection.', { tone: 'bad' }); });
  };

  K.V.stock = function () {
    const body = h('div', { class: 'wrap page o-page' });
    body.append(K.pageTop('Stock', 'Wine, spirits, beer and soft drinks'));
    if (!D.winesLoaded) { body.append(K.loadingBox('Loading the stock')); return { body: body, solid: true }; }
    const all = K.takeList(), take = K.takeOn(), last = D.take && D.take.done ? D.take : null;
    if (!all.length) {
      body.append(h('div', { class: 'empty' }, h('strong', null, 'No drinks to keep stock of yet'), 'The drinks list lives in the floor book. Add the wines and drinks there and their bottles show here.',
        h('div', { class: 'btns center' }, h('a', { class: 'btn primary', href: '../floor/#wine' }, 'Open the floor book'))));
      return { body: body, solid: true };
    }
    const by = { out: [], low: [], none: [], ok: [] };
    all.forEach((w) => by[K.stockState(w)].push(w));
    const counted = all.length - by.none.length, done = take ? all.filter((w) => K.countedIn(w, take)).length : 0;

    /* the inventory: what is really on the shelf */
    body.append(h('section', { class: 'mg-count' },
      h('div', { class: 'mg-count-h' }, K.icon('clipboard'), h('div', null, h('h2', null, 'Inventory'),
        h('span', null, take ? 'Running since ' + when(take.at) + ' · ' + done + ' of ' + all.length + ' counted' : last ? 'The last count ended ' + when(last.done) + (last.endName ? ' · ' + last.endName : '') : 'Nothing has been counted yet'))),
      take ? h('div', { class: 'mg-bar', role: 'img', 'aria-label': done + ' of ' + all.length + ' counted' }, h('span', { style: 'width:' + (all.length ? Math.round((done / all.length) * 100) : 0) + '%' })) : null,
      !take && !last ? h('p', { class: 'mg-why' }, 'The stock starts from your own count: walk the shelves, type what is there, and what nobody found goes to zero. From then on a delivery booked in adds to it, and every bottle, glass and measure sold is taken off by itself.') : null,
      h('button', { type: 'button', class: 'btn light wide', onclick: () => K.go('count') }, take ? 'Keep counting' : last ? 'Start a new count' : 'Start the first count'),
      /* a count made on paper goes in as a file (opours.js) */
      K.canEdit() ? h('button', { type: 'button', class: 'btn wide mg-file', onclick: open('countfile') }, 'Bring in a count made on paper') : null));
    const due = K.countDue();
    if (due && !due.never) body.append(h('p', { class: 'o-note' }, K.icon('clock'), h('span', null, 'The last count was ' + due.days + ' days ago. A count every week shows what went missing while it can still be explained.')));

    /* what the shelf holds and what it is worth */
    const val = K.stockValue(all);
    const tile = (st, label) => h('button', { type: 'button', class: 'st-tile t-' + st, 'aria-pressed': ui.stockF === st ? 'true' : 'false', onclick: () => { ui.stockF = ui.stockF === st ? '' : st; K.render(); } }, h('b', null, String(by[st].length)), h('span', null, label));
    body.append(h('div', { class: 'o-tiles' },
      C.tile('Worth at cost', val.priced ? K.eur(val.value) : '–', null, val.priced ? (val.priced < val.counted ? val.priced + ' of ' + val.counted + ' counted drinks have a cost price' : 'Without VAT') : 'Add the cost prices on the Costs page'),
      C.tile('Counted', counted + ' of ' + all.length, null, by.none.length ? by.none.length + ' still without a number' : 'Every drink has a number')));
    body.append(h('div', { class: 'st-tiles', role: 'group', 'aria-label': 'Show' }, tile('out', 'Out'), tile('low', 'Running low'), tile('ok', 'In stock')));
    if (D.sold) {
      body.append(h('div', { class: 'mg-hype' }, h('span', { class: 'st-dot', 'aria-hidden': 'true' }),
        h('span', { class: 'to-txt' }, h('b', null, D.sold.upto ? 'Sales taken off up to ' + when(D.sold.upto) : 'No sales since the count yet'), h('span', { class: 'muted' }, 'Count, plus bottles booked in, minus what was sold. Refresh the sales to bring it up to now.'))));
    } else if (D.hypeStock) {
      const hs = D.hypeStock, t = hs.exported || hs.modified || hs.at, old = K.hypeOld();
      body.append(h('div', { class: 'mg-hype' + (old ? ' old' : '') }, h('span', { class: 'st-dot', 'aria-hidden': 'true' }),
        h('span', { class: 'to-txt' }, h('b', null, 'Hype’s sales read ' + when(t)), h('span', { class: 'muted' }, old ? 'More than 12 hours ago: what sold since is not taken off yet' : age(t))),
        D.hypeUrl ? h('button', { type: 'button', class: 'btn small', disabled: ui.hypeBusy ? true : null, onclick: readHype }, ui.hypeBusy ? 'Reading…' : K.hasStation() ? 'Read the sheet' : 'Read again') : null));
    }
    /* Refresh: the restaurant computer reads Hype's stock off its own page (osync.js) */
    const bar = K.hypeBar('stock');
    if (bar) body.append(bar);

    /* the drinks, group by group */
    body.append(K.searchBox('sq', ui.sq || '', 'Search a drink, in English or Bulgarian', (v) => { ui.sq = v; K.render(); }));
    const shown = (w) => K.matches([title(w), w.hype, w.grapes, w.style, K.COL[w.colour], w.supplier].join(' '), ui.sq) && (!ui.stockF || K.stockState(w) === ui.stockF);
    const filtering = !!(ui.sq || ui.stockF);
    let any = false;
    GROUPS.forEach((g) => {
      const mine = all.filter((w) => g[2].includes(w.colour)), rows = mine.filter(shown);
      if (!mine.length || (filtering && !rows.length)) return;
      any = true;
      const v = K.stockValue(mine), bottles = mine.reduce((s, w) => s + Math.max(0, K.stockOf(w.id) || 0), 0);
      const out = mine.filter((w) => K.stockState(w) === 'out').length, low = mine.filter((w) => K.stockState(w) === 'low').length;
      const isOpen = filtering || (ui.stockOpen || {})[g[0]];
      body.append(h('section', { class: 'o-card o-group' },
        h('button', { type: 'button', class: 'o-group-h', 'aria-expanded': isOpen ? 'true' : 'false', onclick: () => { ui.stockOpen = Object.assign({}, ui.stockOpen, { [g[0]]: !isOpen }); K.render(); } },
          h('span', { class: 'to-txt' }, h('h2', null, g[1]), h('span', { class: 'muted' }, [mine.length + ' drinks', K.num(bottles) + ' bottles', v.priced ? K.eur(v.value) : '', out ? out + ' out' : '', low ? low + ' low' : ''].filter(Boolean).join(' · '))),
          K.icon(isOpen ? 'up' : 'down')),
        isOpen ? h('div', { class: 'st-list' }, rows.slice().sort((a, b) => title(a).localeCompare(title(b))).map(row)) : null));
    });
    if (!any) body.append(h('div', { class: 'empty' }, h('strong', null, ui.sq ? 'No drink like that' : 'Nothing here'), ui.sq ? 'Try the other language.' : 'Tap the number again to see everything.'));

    /* the manager's tools */
    if (K.canEdit()) {
      const need = all.filter((w) => K.stockOf(w.id) != null && (w.par || 0) > 0 && K.stockOf(w.id) <= w.par).length, paired = all.filter((w) => K.hypeRow(w)).length;
      const item = (icon, name, note, onclick) => h('button', { type: 'button', class: 'mg-row', onclick: onclick }, K.icon(icon), h('span', { class: 'to-txt' }, h('b', null, name), h('span', { class: 'muted' }, note)), K.icon('next'));
      body.append(h('h2', { class: 'group-title o-tools-h' }, 'Tools'), h('div', { class: 'mg-list' },
        item('truck', 'To order', need ? need + (need === 1 ? ' drink is' : ' drinks are') + ' at or under the minimum' : 'Nothing is under its minimum', () => K.go('order')),
        item('glass', 'What a sale takes off', (() => { const a = K.pourArticles(), n = a.filter((x) => x.state === 'none').length, g = a.filter((x) => x.state === 'guess').length; return n || g ? [n ? n + ' not matched' : '', g ? g + ' guessed, to check' : ''].filter(Boolean).join(' · ') : 'Every drink article has its rule'; })(), open('pours')),
        item('clipboard', 'A count from a file', 'A count made on paper, with the hour it was made', open('countfile')),
        item('scale', 'What the count found', 'Missing bottles and extra ones, against what was sold', open('diffs')),
        item('download', 'The count as a file for Hype', 'To put Hype’s own stock right: every counted drink in Hype’s units', exportCount),
        item('sliders', 'Minimums and suppliers', 'How many to keep, who delivers it', open('memo', { f: {} })),
        item('coins', 'Cost prices', 'What a bottle costs to buy: the worth of the shelf and the beverage cost use it', () => { K.go('costs'); ui.sheet = { type: 'costedit', q: '' }; K.render(); }),
        D.hypeStock ? item('link', 'Match with Hype', paired + ' of ' + all.length + ' drinks matched with their Hype product', open('hype', { fromSheet: true }))
          : item('link', 'Connect Hype’s stock', 'Read what Hype sells from the Google Sheet', open('hypesheet')),
        D.hypeStock ? item('list', 'Everything Hype has', (D.hypeRows || []).length + ' products, ' + (D.hypeRows || []).filter((r) => r.qty < 0).length + ' below zero', () => K.go('hypelist')) : null,
        item('swap', 'Bottles in and out', 'Every change, newest first', open('moves'))));
    }
    return { body: body, solid: true };
  };
  function row(w) {
    const n = K.stockOf(w.id), st = K.stockState(w), says = K.hypeSays(w), cost = K.costOf(w);
    const right = st === 'none' ? h('span', { class: 'st-n none', 'aria-label': 'not counted' }, '–', says != null ? h('small', null, 'Hype ' + K.qtyText(says)) : null)
      : n < 0 ? h('span', { class: 'st-n neg' }, K.qtyText(n), h('small', null, 'below zero'))
        : st === 'out' ? h('span', { class: 'to-tag out' }, 'Out')
          : h('span', { class: 'st-n ' + st }, String(n), st === 'low' ? h('small', null, 'keep ' + w.par) : cost ? h('small', null, K.eur(n * cost)) : null);
    return h('button', { type: 'button', class: 'st-row', onclick: open('drink', { id: w.id }) }, K.wineLabel(w),
      h('span', { class: 'to-txt' }, h('b', null, title(w)), h('span', { class: 'muted' }, [K.COL[w.colour], w.supplier, w.hype && !w.stockOnly ? w.hype : ''].filter(Boolean).join(' · '))), right);
  }

  /* one drink: where its number comes from, what it costs, and the way to count it or book bottles in and out */
  K.SHEETS.drink = function (S) {
    const w = K.wine(S.id);
    if (!w) return null;
    const c = D.cellar[w.id], hr = K.hypeRow(w), sold = K.soldSince(w), says = K.hypeSays(w), n = K.stockOf(w.id);
    const fact = (label, value) => h('div', { class: 'o-fact' }, h('span', { class: 'muted' }, label), h('b', null, value));
    if (S.cost == null) S.cost = K.costOf(w) ? String(K.costOf(w)) : '';
    const saveCost = () => {
      const v = K.hypeTest.num(S.cost), m = Object.assign({}, D.costs);
      if (v == null || v <= 0) delete m[w.id]; else m[w.id] = K.cents(v);
      K.saveCosts(m); K.toast(v > 0 ? 'Cost price saved' : 'Cost price removed');
    };
    return K.sheet(title(w), h('div', { class: 'stack' },
      h('div', { class: 'count-now' }, K.wineLabel(w), h('div', null, h('span', { class: 'label' }, 'On the shelf now'), K.stockBadge(w, true))),
      h('div', { class: 'o-facts' },
        fact('Last counted', c ? K.num(c.n) + ' · ' + when(c.at) + (c.name ? ' · ' + c.name : '') : 'Never'),
        sold != null ? fact('Sold since the count', K.qtyText(sold) + ' bottles') : null,
        says != null ? fact('Hype’s own number (not used)', K.qtyText(says) + (hr && hr.unit === 'L' ? ' bottles (' + K.qtyText(hr.qty, 'L') + ')' : '')) : null,
        fact('Keep at least', String(w.par || 0)),
        w.supplier ? fact('Supplier', w.supplier) : null,
        n != null && K.costOf(w) ? fact('Worth at cost', K.eur(Math.max(0, n) * K.costOf(w))) : null),
      /* where "sold since the count" comes from, article by article */
      sold == null || !K.soldWhy ? null : K.soldWhy[w.id] ? h('div', { class: 'o-why' }, h('span', { class: 'label' }, 'What the sales took off since the count'),
        h('ul', null, Object.keys(K.soldWhy[w.id]).map((a) => ({ a: a, q: K.soldWhy[w.id][a][0], p: K.soldWhy[w.id][a][1] })).sort((x, y) => y.q * y.p - x.q * x.p).map((x) => h('li', null,
          h('span', null, K.num(Math.round(x.q * 100) / 100) + ' × ' + x.a, h('small', { class: 'muted' }, Math.abs(x.p - 1) < 0.001 ? ' · a bottle each' : ' · ' + Math.round(x.p * K.bottleL(w) * 1000) + ' ml each')),
          h('b', null, K.qtyText(Math.round(x.q * x.p * 100) / 100))))),
        h('p', { class: 'hint' }, 'A line that is wrong here is fixed under “What a sale takes off”.'))
        : h('p', { class: 'hint' }, 'No sale since the count was matched to this drink. If it was sold, look for its article under “What a sale takes off”, in “Not matched”.'),
      K.canEdit() ? h('form', { class: 'o-inline', onsubmit: (e) => { e.preventDefault(); saveCost(); } },
        K.field('Cost of one bottle, without VAT', h('input', { class: 'input mono', id: 'dr-cost', inputmode: 'decimal', value: S.cost, placeholder: 'e.g. 12,40', oninput: (e) => { S.cost = e.target.value; } })),
        h('button', { class: 'btn', type: 'submit' }, 'Save')) : null,
      K.canWrite() ? h('button', { class: 'btn primary wide', type: 'button', onclick: open('count', { id: w.id }) }, hr ? 'Count this drink' : 'Count it, or book bottles in and out') : null,
      h('a', { class: 'linkish', href: '../floor/#w.' + encodeURIComponent(w.id) }, 'Its page in the floor book', K.icon('next'))));
  };

  /* After a count: every counted drink that has a Hype product, in Hype's own unit, as a file. Hype cannot be
     written to from here, so this is the list a person types (or imports) into Hype's stock revision. */
  function exportCount() {
    const t = D.take, rows = [['Hype product', 'Warehouse', 'Counted', 'Unit', 'Counted in bottles', 'Drink', 'Counted on']];
    K.takeList().forEach((w) => {
      const c = D.cellar[w.id], hr = K.hypeRow(w);
      if (!c || !w.hype || (t && t.at && c.at < t.at)) return;
      const inL = hr && hr.unit === 'L';
      rows.push([w.hype, hr ? hr.wh : '', String(inL ? Math.round(c.n * K.bottleL(w) * 1000) / 1000 : c.n).replace('.', ','), inL ? 'л' : 'бр', String(c.n).replace('.', ','), title(w), K.ymd(new Date(c.at))]);
    });
    if (rows.length < 2) { K.toast('Nothing to export yet: count the drinks first, and match them with their Hype products.', { tone: 'bad' }); return; }
    K.downloadCsv('komat-count-' + K.day(0) + '.csv', rows);
    K.toast((rows.length - 1) + ' drinks in the file');
  }
  /* a file Excel opens with the Cyrillic intact */
  K.downloadCsv = function (name, rows) {
    const text = '﻿' + rows.map((r) => r.map((c) => { const s = String(c == null ? '' : c); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(';')).join('\r\n');
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })), download: name });
    document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  };
})();
