/* Today: one day of the restaurant on one page. What was taken, how it compares with a usual day of that weekday,
   who sold it, the biggest bills and the dearest things rung up, and what the manager should know about tomorrow
   (an event, drinks that ran out). The day is a business day: a bill at one in the morning belongs to the evening. */
(function () {
  'use strict';
  const K = window.K, h = K.h, D = K.D, ui = K.ui, C = K.chart;
  const longDate = (ds) => K.prettyDate(ds, { weekday: 'long', day: 'numeric', month: 'long' });
  const shift = (ds, n) => K.ymd(K.addDays(K.parseYmd(ds), n));
  const goImport = () => { ui.imp = null; K.go('import'); };
  /* Refresh: the restaurant computer reads the day off Hype (osync.js). Today, unless another day was picked.
     Nothing shows where no restaurant computer has been set up. */
  const syncBar = (ds) => (ui.day && ds < K.bizDay() ? K.hypeBar('sales', ds, shift(ds, 1), 'Read this day again') : K.hypeBar('sales'));

  /* the day the page shows: the one picked, else today when it is in the book, else the last day that is */
  function shownDay() {
    const today = K.bizDay();
    if (ui.day) return ui.day;
    return D.days[today] ? today : K.lastDay() || today;
  }
  function stepper(ds) {
    const today = K.bizDay(), set = (v) => { ui.day = v === today && D.days[today] ? '' : v; K.render(); window.scrollTo(0, 0); };
    return h('div', { class: 'o-step' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'The day before', onclick: () => set(shift(ds, -1)) }, K.icon('back')),
      h('input', { class: 'input o-date', type: 'date', id: 'day-pick', value: ds, max: today, 'aria-label': 'Go to a day', onchange: (e) => { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) set(e.target.value); } }),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'The day after', disabled: ds >= today ? true : null, onclick: () => set(shift(ds, 1)) }, K.icon('next')));
  }
  /* a bill in a list: tap it to see what was on it */
  K.billRow = function (b, day, withDay) {
    return h('button', { type: 'button', class: 'o-row', onclick: () => { ui.sheet = { type: 'bill', day: day, id: b.id }; K.render(); } },
      h('span', { class: 'o-row-ico' }, K.icon('receipt')),
      h('span', { class: 'to-txt' }, h('b', null, 'Bill ' + b.id + (b.table ? ' · table ' + b.table : '')),
        h('span', { class: 'muted' }, [withDay ? K.shortDate(day) : '', b.t, b.op, b.n + (b.n === 1 ? ' line' : ' lines'), b.cust].filter(Boolean).join(' · '))),
      h('b', { class: 'o-row-v' }, K.eur(b.total)));
  };
  const topBills = (d) => d.x.top.map((b) => ({ id: b[0], total: b[1], op: b[2], t: b[3], n: b[4], cust: b[5] || '', table: b[6] || '' }));

  /* the hours of a business day in the order they happen, from the first bill to the last */
  K.hourCols = function (hours, bills, per) {
    const start = +D.office.dayStart || 0, order = [];
    for (let i = 0; i < 24; i++) order.push((start + i) % 24);
    const first = order.findIndex((hr) => hours[hr] > 0);
    if (first < 0) return [];
    let last = first;
    order.forEach((hr, i) => { if (hours[hr] > 0) last = i; });
    return order.slice(first, last + 1).map((hr) => ({ label: String(hr).padStart(2, '0') + ':00', short: String(hr), value: hours[hr] / (per || 1),
      tip: [String(hr).padStart(2, '0') + ':00 to ' + String((hr + 1) % 24).padStart(2, '0') + ':00', K.eur(hours[hr] / (per || 1)) + (per > 1 ? ' on average' : ''), bills ? K.num(bills[hr] / (per || 1)) + (per > 1 ? ' bills opened on average' : bills[hr] === 1 ? ' bill opened' : ' bills opened') : ''].filter(Boolean) }));
  };

  /* ---------- the hotel's breakfast, and what else went out with no price ---------- */
  K.things = (n) => K.num(n) + (n === 1 ? ' thing' : ' things');
  /* what was given, most first: [{name, qty, cost}], from a day's {name: [qty, cost]} or a stretch's {name: {…}} */
  K.givenList = (items) => Object.keys(items || {}).map((n) => (Array.isArray(items[n]) ? { name: n, qty: items[n][0], cost: items[n][1] || 0 } : items[n]))
    .filter((x) => x.qty > 0).sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));
  K.givenBars = (list, withCost) => C.bars(list.map((x) => ({ name: x.name, value: x.qty, note: withCost && x.cost ? 'cost ' + K.eur(x.cost, 2) : '',
    tip: [x.name, K.num(x.qty) + ' given', withCost && x.cost ? 'Cost ' + K.eur(x.cost, 2) + ' by Hype’s cost prices' : ''].filter(Boolean) })), { fmt: K.num });
  /* A line of words for what was given free outside the breakfast hours. Hype also rings up things with no price
     that nobody was given: the kitchen's course markers, the steps of a tasting menu. Those carry no cost, so only
     what has a cost is named here. */
  K.giftNote = function (g, money) {
    const list = K.givenList(g.items).filter((x) => x.cost > 0), qty = list.reduce((s, x) => s + x.qty, 0);
    if (!list.length) return null;
    return h('p', { class: 'o-note span' }, K.icon('alert'), h('span', null,
      h('b', null, qty === 1 ? 'One thing with a cost was rung up with no price' : K.num(qty) + ' things with a cost were rung up with no price'),
      ' outside the breakfast hours, cost ' + money(list.reduce((s, x) => s + x.cost, 0)) + ': ' + list.slice(0, 6).map((x) => x.name + (x.qty !== 1 ? ' × ' + K.num(x.qty) : '')).join(', ') + (list.length > 6 ? ' and ' + (list.length - 6) + ' more' : '') + '. They add nothing to the takings.'));
  };

  /* the day in words, to paste into a message */
  function report(d) {
    const k = K.kindsOfDay(d), usual = K.usual(d.day), lines = [];
    lines.push('Komat · ' + longDate(d.day));
    lines.push('Takings without VAT: ' + K.eur(K.net(d.total)) + ' (' + K.eur(d.total) + ' with VAT)' + (usual ? ' · a usual ' + K.prettyDate(d.day, { weekday: 'long' }) + ' is ' + K.eur(K.net(usual)) : ''));
    lines.push('Bills: ' + d.bills + ' · average ' + K.eur(d.bills ? d.total / d.bills : 0));
    if (d.x.bf && d.x.bf.qty > 0) lines.push('Hotel breakfast: ' + K.things(d.x.bf.qty) + ' on ' + d.x.bf.bills + (d.x.bf.bills === 1 ? ' bill' : ' bills') + (d.x.bf.cost ? ' · cost ' + K.eur(d.x.bf.cost, 2) : ''));
    if (d.total > 0) lines.push('Food ' + K.eur(k.food) + ' (' + K.pct((k.food / d.total) * 100, 0) + ') · Drinks ' + K.eur(k.drink) + ' (' + K.pct((k.drink / d.total) * 100, 0) + ')' + (k.other > 0.5 ? ' · Other ' + K.eur(k.other) : ''));
    if (d.x.ops.length) { lines.push(''); lines.push('Waiters'); d.x.ops.forEach((o) => lines.push('- ' + o[0] + ': ' + K.eur(o[1]) + ' · ' + o[2] + ' bills · average ' + K.eur(o[2] ? o[1] / o[2] : 0))); }
    const top = topBills(d).slice(0, 3);
    if (top.length) { lines.push(''); lines.push('Biggest bills'); top.forEach((b) => lines.push('- ' + K.eur(b.total) + ' · bill ' + b.id + ' · ' + [b.t, b.op].filter(Boolean).join(' · '))); }
    const dear = d.x.dear.slice(0, 3);
    if (dear.length) { lines.push(''); lines.push('Dearest things sold'); dear.forEach((x) => lines.push('- ' + x[0] + ': ' + K.eur(x[1], 2) + (x[2] !== 1 ? ' × ' + K.num(x[2]) : ''))); }
    return lines.join('\n');
  }

  K.V.today = function () {
    const body = h('div', { class: 'wrap page o-page' }), ds = shownDay(), today = K.bizDay(), d = D.days[ds];
    body.append(K.pageTop(K.dayName(ds), longDate(ds), stepper(ds)));
    if (!D.daysLoaded) { body.append(K.loadingBox('Loading the sales')); return { body: body, solid: true }; }
    const bar = syncBar(ds);
    if (bar) body.append(bar);

    /* nothing in the book at all: what to do first */
    if (!K.lastDay()) {
      body.append(h('section', { class: 'o-first' },
        h('h2', null, 'No sales here yet'),
        h('p', null, bar ? 'Press Refresh and the restaurant computer reads today off Hype. A file works too: the report “Detailed sales data”, saved with its CSV button.' : 'The numbers come from Hype as a file: the report “Detailed sales data”, saved with its CSV button. Open it here and this page fills in: the day’s takings, each waiter, the biggest bills.'),
        K.canEdit() ? h('button', { type: 'button', class: 'btn light wide', onclick: goImport }, K.icon('upload'), 'Bring in the first file') : null,
        K.demo ? null : h('a', { class: 'linkish', href: 'office/?demo' }, 'See how it looks with made-up numbers')));
      sideCards(body, ds);
      return { body: body, solid: true };
    }
    if (!d) {
      const near = K.daysList().filter((x) => x < ds).pop();
      body.append(h('div', { class: 'empty' }, h('strong', null, ds === today ? 'Today is not in the book yet' : 'No sales for this day'),
        ds === today ? (bar ? 'Press Refresh above and the restaurant computer reads today off Hype.' : 'Export today from Hype when the last table has paid, and open the file here.') : 'It was not brought in from Hype, or the restaurant was closed.',
        h('div', { class: 'btns center' },
          K.canEdit() ? h('button', { class: 'btn' + (bar ? '' : ' primary'), type: 'button', onclick: goImport }, K.icon('upload'), 'Bring in a file') : null,
          near ? h('button', { class: 'btn', type: 'button', onclick: () => { ui.day = near; K.render(); } }, 'Show ' + K.shortDate(near)) : null)));
      sideCards(body, ds);
      return { body: body, solid: true };
    }
    if (ds !== today && !ui.day) body.append(h('p', { class: 'o-note' }, K.icon('clock'), h('span', null, 'Today is not in the book yet. This is the last day that is. '),
      K.canEdit() && !bar ? h('button', { type: 'button', class: 'linkish', onclick: goImport }, 'Bring in today') : null));

    /* the day's takings, and how it stands against a usual day of that weekday */
    const usual = K.usual(ds), k = K.kindsOfDay(d), avg = d.bills ? d.total / d.bills : 0;
    const wd = K.prettyDate(ds, { weekday: 'long' });
    body.append(h('section', { class: 'o-hero' },
      /* the big number is the one without VAT: it is the one the bonuses are worked out on */
      h('span', { class: 'o-tile-l' }, 'Takings, without VAT'),
      h('b', { class: 'o-hero-v' }, K.eur(K.net(d.total))),
      C.delta(C.versus(d.total, usual, 'on a usual ' + wd + ' (' + K.eur(K.net(usual)) + ')')) || h('span', { class: 'o-delta' }, 'Not enough ' + wd + 's yet to compare with'),
      h('span', { class: 'o-hero-n' }, K.eur(d.total) + ' with VAT')));
    const best = d.x.hours.indexOf(Math.max.apply(null, d.x.hours));
    body.append(h('div', { class: 'o-tiles' },
      C.tile('Bills', K.num(d.bills), null, d.x.zb ? '+ ' + K.num(d.x.zb) + ' with nothing to pay' : ''),
      C.tile('Average bill', K.eur(avg)),
      C.tile('Things per bill', K.num(d.bills ? K.soldQty(d) / d.bills : 0)),
      C.tile('Busiest hour', d.x.hours[best] > 0 ? String(best).padStart(2, '0') + ':00' : '–', null, d.x.hours[best] > 0 ? K.eur(d.x.hours[best]) : '')));

    const grid = h('div', { class: 'o-grid' });
    body.append(grid);

    grid.append(C.card('t-split', 'Food and drinks', 'What the takings were made of', C.split([{ key: 'food', name: 'Food', value: k.food }, { key: 'drink', name: 'Drinks', value: k.drink }, { key: 'other', name: 'Other', value: k.other }].filter((p) => p.key !== 'other' || p.value > 0.5)), null));

    /* who sold it */
    if (d.x.ops.length) {
      const ops = d.x.ops;
      grid.append(C.card('t-ops', 'Waiters', 'What each one rang up, without VAT', C.bars(ops.map((o) => ({ name: o[0], value: K.net(o[1]), note: o[2] + (o[2] === 1 ? ' bill' : ' bills') + ' · average ' + K.eur(o[2] ? o[1] / o[2] : 0),
        tip: [o[0], K.eur(K.net(o[1])) + ' without VAT · ' + K.pct(d.total ? (o[1] / d.total) * 100 : 0, 0) + ' of the day', o[2] + ' bills, average ' + K.eur(o[2] ? o[1] / o[2] : 0), 'Drinks ' + K.pct(o[1] ? (o[5] / o[1]) * 100 : 0, 0) + ' of their sales', o[6] ? o[6] + ' lines taken back' : ''].filter(Boolean) })), { fmt: K.eur }),
        { head: ['Waiter', 'Takings, without VAT', 'Bills', 'Average bill', 'Drinks', 'Taken back'], num: [1, 2, 3, 4, 5], rows: ops.map((o) => [o[0], K.eur(K.net(o[1])), String(o[2]), K.eur(o[2] ? o[1] / o[2] : 0), K.pct(o[1] ? (o[5] / o[1]) * 100 : 0, 0), String(o[6])]) }));
    }

    /* the big tables: Hype's file has the bill, not the table, so the biggest bills stand in for them */
    const top = topBills(d).slice(0, 5);
    if (top.length) grid.append(h('section', { class: 'o-card' }, h('div', { class: 'o-card-h' }, h('div', null, h('h2', null, 'Biggest bills'), h('p', { class: 'muted' }, 'The big tables of the day. Tap one to see what was on it.'))),
      h('div', { class: 'o-rows' }, top.map((b) => K.billRow(b, ds)))));

    const dear = d.x.dear.slice(0, 5);
    if (dear.length) grid.append(h('section', { class: 'o-card' }, h('div', { class: 'o-card-h' }, h('div', null, h('h2', null, 'Dearest things sold'), h('p', { class: 'muted' }, 'By the price of one'))),
      h('div', { class: 'o-rows' }, dear.map((x) => h('div', { class: 'o-row plain' }, h('span', { class: 'o-row-ico' }, K.icon(K.kindOf(x[0], (d.x.items[x[0]] || [])[2]) === 'drink' ? 'glass' : 'plate')),
        h('span', { class: 'to-txt' }, h('b', null, x[0]), h('span', { class: 'muted' }, 'sold ' + K.num(x[2]) + (x[2] === 1 ? ' time' : ' times'))), h('b', { class: 'o-row-v' }, K.eur(x[1], 2)))))));

    const cols = K.hourCols(d.x.hours, d.x.hb);
    if (cols.length > 1) grid.append(C.card('t-hours', 'Through the day', 'Takings by the hour the article was rung up', C.columns(cols, { fmt: K.eur, every: cols.length > 9 ? 2 : 1 }),
      { head: ['Hour', 'Takings', 'Bills opened'], num: [1, 2], rows: cols.map((c) => [c.label, K.eur(c.value), String(d.x.hb[parseInt(c.label, 10)])]) }));

    /* how the bills were paid, when the file says so */
    const pays = Object.keys(d.x.pay || {}).map((n) => ({ name: n, value: d.x.pay[n] })).filter((p) => p.value > 0).sort((a, b) => b.value - a.value);
    if (pays.length > 1) grid.append(C.card('t-pay', 'How the guests paid', '', C.bars(pays.map((p) => ({ name: p.name, value: p.value, tip: [p.name, K.eur(p.value), K.pct(d.total ? (p.value / d.total) * 100 : 0, 0) + ' of the day'] })), { fmt: K.eur }),
      { head: ['Paid by', 'Sum'], num: [1], rows: pays.map((p) => [p.name, K.eur(p.value)]) }));

    /* the hotel guests' breakfast: rung up with no price in the morning, paid by the hotel at the end of the month */
    const bf = d.x.bf;
    if (bf && bf.qty > 0) {
      const list = K.givenList(bf.items), money = bf.cost != null && bf.cost > 0;
      grid.append(C.card('t-bf', 'Hotel breakfast', 'Rung up with no price between ' + K.bfSpan() + '. The hotel pays for it, not the guest.',
        h('div', { class: 'stack' },
          h('div', { class: 'o-tiles' }, C.tile('Things given', K.num(bf.qty)), C.tile('Bills', K.num(bf.bills)), money ? C.tile('What it cost', K.eur(bf.cost, 2), null, 'by Hype’s cost prices') : null),
          K.givenBars(list.slice(0, ui.bfAll ? 60 : 8), money),
          list.length > 8 ? h('button', { type: 'button', class: 'to-more', onclick: () => { ui.bfAll = !ui.bfAll; K.render(); } }, ui.bfAll ? 'Show the first eight' : 'Show all ' + list.length) : null),
        { head: ['Article', 'Given'].concat(money ? ['Cost'] : []), num: [1, 2], rows: list.map((x) => [x.name, K.num(x.qty)].concat(money ? [K.eur(x.cost, 2)] : [])) }));
    }
    if (d.x.gift && d.x.gift.qty > 0) { const gn = K.giftNote(d.x.gift, (v) => K.eur(v, 2)); if (gn) grid.append(gn); }

    /* what came off the bills again (a line with a minus: a void or a return), and who rang it */
    if (d.voids) {
      const who = d.x.ops.filter((o) => o[6]).map((o) => o[0] + ' ' + o[6]).join(', ');
      grid.append(h('p', { class: 'o-note span' }, K.icon('alert'), h('span', null, h('b', null, d.voids === 1 ? 'One line was taken back off a bill' : d.voids + ' lines were taken back off bills'),
        ', worth ' + K.eur(Math.abs(d.voidSum), 2) + '. ' + (who ? 'Rung by: ' + who + '.' : ''))));
    }

    sideCards(grid, ds);

    body.append(h('div', { class: 'o-foot' },
      h('span', { class: 'muted' }, 'From Hype' + (d.at ? ', brought in ' + K.prettyDate(K.ymd(new Date(d.at)), { day: 'numeric', month: 'short' }) + ' at ' + K.hm(d.at) : '') + (d.by ? ' by ' + d.by : '') + ' · ' + d.lines + ' lines'),
      h('div', { class: 'btns' },
        h('button', { type: 'button', class: 'btn small', onclick: () => K.copyText(report(d)) }, K.icon('copy'), 'Copy the day’s report'),
        K.canEdit() ? h('button', { type: 'button', class: 'btn small', onclick: goImport }, K.icon('upload'), 'Bring in a file') : null,
        K.canEdit() ? h('button', { type: 'button', class: 'btn small', onclick: () => { ui.sheet = { type: 'dayremove', day: ds }; K.render(); } }, K.icon('trash'), 'Remove this day') : null)));
    return { body: body, solid: true };
  };

  /* what else the manager should know: events today and tomorrow, drinks that ran out, a count that is waiting */
  function sideCards(into, ds) {
    const t = K.day(0), ev = D.events.filter((e) => K.isLive(e) && e.date >= t && e.date <= K.day(2)).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
    if (ev.length) into.append(h('section', { class: 'o-card' }, h('div', { class: 'o-card-h' }, h('div', null, h('h2', null, 'Events'), h('p', { class: 'muted' }, 'Today and the next two days'))),
      h('div', { class: 'o-rows' }, ev.map((e) => h('button', { type: 'button', class: 'o-row', onclick: () => { ui.calSel = e.date; ui.calMonth = e.date.slice(0, 7); K.go('events'); } },
        h('span', { class: 'o-row-ico' }, K.icon('rota')),
        h('span', { class: 'to-txt' }, h('b', null, e.title || 'Event'), h('span', { class: 'muted' }, [e.date === t ? 'Today' : e.date === K.day(1) ? 'Tomorrow' : K.prettyDate(e.date, { weekday: 'long' }), e.time, e.guests ? e.guests + ' guests' : '', e.status === 'pending' ? 'not confirmed yet' : ''].filter(Boolean).join(' · '))),
        K.icon('next'))))));
    if (!D.winesLoaded) return;
    const list = K.takeList(), out = list.filter((w) => K.stockState(w) === 'out'), low = list.filter((w) => K.stockState(w) === 'low'), take = K.takeOn(), due = K.countDue();
    const known = list.some((w) => K.stockState(w) !== 'none');
    if (!list.length) return;
    const line = take ? 'A count is running: ' + list.filter((w) => K.countedIn(w, take)).length + ' of ' + list.length + ' counted'
      : !known ? 'The bar has not been counted yet. The first count sets the real numbers.'
        : due && !due.never ? 'The last count was ' + due.days + ' days ago'
          : out.length || low.length ? '' : 'Nothing is out and nothing is low.';
    into.append(h('section', { class: 'o-card' }, h('div', { class: 'o-card-h' }, h('div', null, h('h2', null, 'The bar'), line ? h('p', { class: 'muted' }, line) : null)),
      known ? h('div', { class: 'o-pair' },
        h('button', { type: 'button', class: 'st-tile t-out', onclick: () => { ui.stockF = 'out'; K.go('stock'); } }, h('b', null, String(out.length)), h('span', null, 'Out')),
        h('button', { type: 'button', class: 'st-tile t-low', onclick: () => { ui.stockF = 'low'; K.go('stock'); } }, h('b', null, String(low.length)), h('span', null, 'Running low'))) : null,
      out.length ? h('p', { class: 'o-list-line' }, out.slice(0, 6).map((w) => (w.stockOnly ? w.name : K.wineTitle(w))).join(' · ') + (out.length > 6 ? ' · and ' + (out.length - 6) + ' more' : '')) : null,
      h('button', { type: 'button', class: 'btn wide', onclick: () => K.go(take || !known ? 'count' : 'stock') }, take ? 'Keep counting' : !known ? 'Start the first count' : 'Open the stock')));
  }

  /* one bill, line by line; the lines are fetched from the database the first time */
  K.SHEETS.bill = function (S) {
    const rows = D.rows[S.day], R = K.ROW;
    if (!rows) {
      if (!S.asked) { S.asked = true; K.loadRows(S.day).then(() => K.render(), () => { S.failed = true; K.render(); }); }
      return K.sheet('Bill ' + S.id, h('p', { class: 'muted' }, S.failed ? 'The lines of this day could not be read. Check the connection.' : 'Fetching the lines…'));
    }
    const mine = rows.filter((r) => String(r[R.bill]) === String(S.id)), total = mine.reduce((s, r) => s + (+r[R.total] || 0), 0), f = mine[0] || [];
    const times = mine.map((r) => String(r[R.t] || '')).filter(Boolean).sort();
    return K.sheet('Bill ' + S.id, h('div', { class: 'stack' },
      h('p', { class: 'muted' }, [K.prettyDate(S.day, { weekday: 'long', day: 'numeric', month: 'long' }), times.length ? times[0] + (times[times.length - 1] !== times[0] ? ' to ' + times[times.length - 1] : '') : '', f[R.op], f[R.table] ? 'table ' + f[R.table] : '', f[R.cust], f[R.pay]].filter(Boolean).join(' · ')),
      mine.length ? K.chart.table(['Article', 'Qty', 'Sum'], mine.map((r) => [r[R.item], K.num(r[R.qty]), K.eur(r[R.total], 2)]), [1, 2]) : h('p', { class: 'muted' }, 'No lines were found for this bill.'),
      h('div', { class: 'o-total' }, h('span', null, 'Total'), h('b', null, K.eur(total, 2)))), { wide: true });
  };
  /* taking a day out again: asked twice, because the file would have to be opened again to get it back */
  K.SHEETS.dayremove = function (S) {
    return K.sheet('Remove this day', h('div', { class: 'stack' },
      h('p', null, 'The sales of ', h('b', null, longDate(S.day)), ' are taken out of the back office. Hype itself is not touched: open the file again to bring the day back.'),
      h('button', { class: 'btn danger wide', type: 'button', disabled: S.busy ? true : null, onclick: () => { S.busy = true; K.render(); K.deleteDay(S.day).then(() => { ui.sheet = null; ui.day = ''; K.render(); K.toast('The day was removed'); }, (e) => { ui.sheet = null; K.writeFailed(e); }); } }, S.busy ? 'Removing…' : 'Remove the day'),
      h('button', { class: 'btn wide', type: 'button', onclick: () => { ui.sheet = null; K.render(); } }, 'Keep it')));
  };
})();
