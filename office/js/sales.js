/* Sales: the numbers over a stretch of time. How much was taken and how that moved against the stretch before,
   which weekdays and hours are the best, what each waiter sells, and what sells most. Everything here is read from
   the day summaries, so a year opens as fast as a week. */
(function () {
  'use strict';
  const K = window.K, h = K.h, D = K.D, ui = K.ui, C = K.chart;
  const shift = (ds, n) => K.ymd(K.addDays(K.parseYmd(ds), n));
  const WD = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const PERIODS = [['7', '7 days'], ['28', '4 weeks'], ['month', 'This month'], ['lastmonth', 'Last month'], ['91', '3 months'], ['365', '12 months'], ['730', '2 years']];

  /* the stretch asked for and the one before it, to compare with */
  K.periodOf = function (key) {
    const end = K.bizDay(), t = K.parseYmd(end);
    if (key === 'month' || key === 'lastmonth') {
      const first = new Date(t.getFullYear(), t.getMonth() - (key === 'lastmonth' ? 1 : 0), 1);
      const lastOfMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0);
      const to = key === 'month' ? end : K.ymd(lastOfMonth), from = K.ymd(first);
      const pFirst = new Date(first.getFullYear(), first.getMonth() - 1, 1), pLast = new Date(first.getFullYear(), first.getMonth(), 0);
      /* this month so far is set against the same days of the month before */
      const pTo = key === 'month' ? K.ymd(new Date(pFirst.getFullYear(), pFirst.getMonth(), Math.min(t.getDate(), pLast.getDate()))) : K.ymd(pLast);
      return { from: from, to: to, pFrom: K.ymd(pFirst), pTo: pTo, name: first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }), before: key === 'month' ? 'the same days of ' + pFirst.toLocaleDateString('en-GB', { month: 'long' }) : pFirst.toLocaleDateString('en-GB', { month: 'long' }), span: 70 };
    }
    const n = +key || 28;
    /* two years stand alone: there is nothing before them to compare with */
    if (n >= 730) return { from: shift(end, -(n - 1)), to: end, pFrom: shift(end, -(n + 1)), pTo: shift(end, -n), name: 'The last 2 years', before: 'the days before', span: n + 5 };
    return { from: shift(end, -(n - 1)), to: end, pFrom: shift(end, -(2 * n - 1)), pTo: shift(end, -n), name: 'The last ' + (PERIODS.find((p) => p[0] === key) || ['', n + ' days'])[1], before: 'the ' + (PERIODS.find((p) => p[0] === key) || ['', n + ' days'])[1] + ' before', span: 2 * n + 5 };
  };
  const dayCount = (from, to) => Math.round((K.parseYmd(to) - K.parseYmd(from)) / 86400000) + 1;

  /* the stretch cut into columns: a day each up to six weeks, a week each up to four months, then a month each */
  function buckets(P) {
    const n = dayCount(P.from, P.to), out = [];
    if (n <= 42) {
      for (let i = 0; i < n; i++) {
        const ds = shift(P.from, i), d = D.days[ds], dt = K.parseYmd(ds);
        out.push({ days: d ? [d] : [], long: K.prettyDate(ds, { weekday: 'long', day: 'numeric', month: 'long' }), label: K.prettyDate(ds, { weekday: 'short', day: 'numeric', month: 'short' }),
          short: n <= 10 ? K.prettyDate(ds, { weekday: 'short' }) : String(dt.getDate()) + (dt.getDate() === 1 || i === 0 ? ' ' + K.prettyDate(ds, { month: 'short' }) : ''), monday: dt.getDay() === 1 });
      }
      return { list: out, unit: 'day', show: n <= 10 ? () => true : (d, i) => d.monday || i === 0 };
    }
    const byMonth = n > 130, groups = {};
    K.daysIn(P.from, P.to).forEach((d) => { const key = byMonth ? d.day.slice(0, 7) : K.ymd(K.mondayOf(K.parseYmd(d.day))); (groups[key] = groups[key] || []).push(d); });
    /* every week or month of the stretch is there, an empty one too */
    const keys = [];
    if (byMonth) { const a = K.parseYmd(P.from), b = K.parseYmd(P.to); for (let m = new Date(a.getFullYear(), a.getMonth(), 1); m <= b; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) keys.push(K.ymd(m).slice(0, 7)); }
    else for (let m = K.mondayOf(K.parseYmd(P.from)); K.ymd(m) <= P.to; m = K.addDays(m, 7)) keys.push(K.ymd(m));
    keys.forEach((key) => {
      const label = byMonth ? K.parseYmd(key + '-01').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : 'Week of ' + K.prettyDate(key, { day: 'numeric', month: 'short' });
      out.push({ days: groups[key] || [], long: label, label: label, short: byMonth ? K.parseYmd(key + '-01').toLocaleDateString('en-GB', { month: 'short' }) : K.prettyDate(key, { day: 'numeric', month: 'short' }) });
    });
    return { list: out, unit: byMonth ? 'month' : 'week', show: byMonth ? () => true : (d, i) => i % Math.ceil(out.length / 6) === 0 };
  }
  const sumOf = (days, f) => days.reduce((s, d) => s + f(d), 0);
  const unitName = (B) => (B.unit === 'day' ? 'Day' : B.unit === 'week' ? 'Week' : 'Month');
  /* takings over the stretch */
  function timeline(B) {
    return B.list.map((b) => {
      const total = sumOf(b.days, (d) => d.total), bills = sumOf(b.days, (d) => d.bills), n = b.days.length;
      return { label: b.label, short: b.short, value: total, monday: b.monday,
        tip: B.unit === 'day' ? [b.long, n ? K.eur(total) : 'Not in the book', n ? bills + ' bills, average ' + K.eur(bills ? total / bills : 0) : ''].filter(Boolean)
          : [b.label, K.eur(total), n + (n === 1 ? ' day' : ' days') + ' in the book' + (n ? ', ' + K.eur(total / n) + ' a day' : '')] };
    });
  }
  /* the hotel's breakfast over the stretch: the things given, column by column */
  function breakfast(B) {
    return B.list.map((b) => {
      const g = b.days.filter((d) => d.x.bf && d.x.bf.qty > 0), qty = sumOf(g, (d) => d.x.bf.qty), bills = sumOf(g, (d) => d.x.bf.bills), cost = sumOf(g, (d) => d.x.bf.cost || 0);
      return { label: b.label, short: b.short, value: qty, monday: b.monday, bills: bills, cost: cost,
        tip: [b.long, !b.days.length ? 'Not in the book' : qty ? K.things(qty) + ' given' : 'No breakfast rung up', qty ? bills + (bills === 1 ? ' bill' : ' bills') + (cost ? ' · cost ' + K.eur(cost, 2) : '') : '', B.unit !== 'day' && g.length ? g.length + (g.length === 1 ? ' day' : ' days') + ' with breakfast' : ''].filter(Boolean) };
    });
  }

  /* The stretch in plain words, for whoever would rather read than study charts: how it went, against what came
     before, what is strong and weak, and what changed. Every sentence is one of the numbers further down the page. */
  function inShort(P, a, cmp) {
    const out = [], say = (b, text) => out.push(h('li', null, h('b', null, b + ' '), text));
    const move = (now, was) => { if (!was) return ''; const d = ((now - was) / was) * 100; return Math.abs(d) < 2 ? 'about the same as' : Math.round(Math.abs(d)) + '% ' + (d > 0 ? 'more than' : 'less than'); };
    const perDay = a.total / a.days;
    say('Takings.', K.eur(a.total) + ' in ' + a.days + (a.days === 1 ? ' day' : ' days') + ', about ' + K.eur(perDay) + ' a day.' + (cmp ? ' That is ' + move(perDay, cmp.total / cmp.days) + ' ' + P.before + '.' : ''));
    if (a.bills) say('Bills.', K.num(a.bills) + ' paying bills, about ' + K.num(a.bills / a.days) + ' a day, each worth ' + K.eur(a.avg) + ' on average.' + (cmp && cmp.avg ? ' The average bill is ' + move(a.avg, cmp.avg) + ' before' + (cmp.bills ? ', the number of bills a day ' + move(a.bills / a.days, cmp.bills / cmp.days) + ' before.' : '.') : ''));
    const wd = a.wd.map((w, i) => ({ i: i, avg: w.n ? w.total / w.n : 0, n: w.n })).filter((w) => w.n).sort((x, y) => y.avg - x.avg);
    if (wd.length >= 3) say('Days.', WD[wd[0].i] + ' is the strongest day, about ' + K.eur(wd[0].avg) + '; ' + WD[wd[wd.length - 1].i] + ' the weakest, about ' + K.eur(wd[wd.length - 1].avg) + '.'
      + (a.best && a.days > 1 ? ' The best single day was ' + K.prettyDate(a.best.day, { weekday: 'long', day: 'numeric', month: 'long' }) + ' with ' + K.eur(a.best.total) + '.' : ''));
    let hi = 0; a.hours.forEach((v, i) => { if (v > a.hours[hi]) hi = i; });
    if (a.hours[hi] > 0) say('Hours.', 'Most money is rung up between ' + hi + ':00 and ' + ((hi + 1) % 24) + ':00: ' + Math.round((a.hours[hi] / a.total) * 100) + '% of the takings.');
    const fd = a.food + a.drink + a.other;
    if (fd > 0) say('Food and drinks.', 'Food brings ' + Math.round((a.food / fd) * 100) + '% of the money, drinks ' + Math.round((a.drink / fd) * 100) + '%.' + (cmp && cmp.food + cmp.drink > 0 ? ' Before, drinks were ' + Math.round((cmp.drink / (cmp.food + cmp.drink + cmp.other)) * 100) + '%.' : ''));
    const items = Object.keys(a.items).map((n) => a.items[n]).filter((it) => it.qty > 0);
    const top = (kind) => items.filter((it) => K.kindOf(it.name, it.cat) === kind).sort((x, y) => y.total - x.total).slice(0, 3);
    const names = (l) => l.map((it) => it.name + ' (' + K.eur(it.total) + ')').join(', ');
    if (top('food').length) say('Best-selling food.', names(top('food')) + '.');
    if (top('drink').length) say('Best-selling drinks.', names(top('drink')) + '.');
    if (a.ops.length > 1) say('Waiters.', a.ops[0].name + ' rang up the most: ' + K.eur(a.ops[0].total) + ', ' + Math.round((a.ops[0].total / a.total) * 100) + '% of the takings. ' + a.ops.length + ' people rang up sales.');
    /* what changed: the articles that sell clearly more, or clearly less, a day than before */
    if (cmp) {
      const ch = [];
      const seen = Object.assign({}, cmp.items, a.items);
      Object.keys(seen).forEach((n) => {
        const now = a.items[n] ? a.items[n].total / a.days : 0, was = cmp.items[n] ? cmp.items[n].total / cmp.days : 0;
        if (Math.max(now, was) * Math.min(a.days, cmp.days) >= 50) ch.push({ name: n, d: now - was, was: was, now: now });
      });
      const up = ch.filter((x) => x.d > 0 && x.now >= x.was * 1.25).sort((x, y) => y.d - x.d).slice(0, 3), down = ch.filter((x) => x.d < 0 && x.now <= x.was * 0.75).sort((x, y) => x.d - y.d).slice(0, 3);
      const li = (l) => l.map((x) => x.name + (x.was && x.now ? ' (' + (x.d > 0 ? '+' : '−') + Math.round((Math.abs(x.d) / x.was) * 100) + '%)' : x.now ? ' (new)' : ' (not sold now)')).join(', ');
      if (up.length) say('Selling more than before.', li(up) + '.');
      if (down.length) say('Selling less than before.', li(down) + '.');
    }
    if (a.bf.qty > 0) say('Hotel breakfast.', K.things(a.bf.qty) + ' given on ' + a.bf.days + (a.bf.days === 1 ? ' day' : ' days') + (a.bf.hasCost && a.bf.cost ? ', which cost about ' + K.eur(a.bf.cost) + '.' : '.') + ' It is not in the takings: the hotel pays it at the end of the month.');
    if (a.voids) say('Taken off bills.', K.num(a.voids) + ' lines, worth ' + K.eur(Math.abs(a.voidSum)) + '.');
    return h('section', { class: 'o-card o-short' }, h('h2', null, 'In short'), h('ul', null, out));
  }

  K.V.sales = function () {
    const body = h('div', { class: 'wrap page o-page' });
    const P = K.periodOf(ui.period);
    K.watchDays(Math.max(125, P.span));
    body.append(K.pageTop('Sales', P.name + ' · ' + K.shortDate(P.from) + ' to ' + K.shortDate(P.to)));
    /* one row of filters, above everything it changes */
    body.append(h('div', { class: 'chips filters o-filters' }, K.seg(PERIODS, ui.period, (v) => { ui.period = v; K.render(); }, { class: 'seg small-seg', 'aria-label': 'Period' })));
    if (!D.daysLoaded) { body.append(K.loadingBox('Loading the sales')); return { body: body, solid: true }; }
    const list = K.daysIn(P.from, P.to), a = K.agg(list), b = K.agg(K.daysIn(P.pFrom, P.pTo));
    if (!list.length) {
      body.append(h('div', { class: 'empty' }, h('strong', null, 'No sales in these days'), K.lastDay() ? 'The last day in the book is ' + K.prettyDate(K.lastDay(), { day: 'numeric', month: 'long' }) + '. Choose a longer stretch, or bring in the missing days.' : 'Bring in a file from Hype and the statistics start here.',
        K.canEdit() ? h('div', { class: 'btns center' }, h('button', { class: 'btn primary', type: 'button', onclick: () => { ui.imp = null; K.go('import'); } }, K.icon('upload'), 'Bring in a file')) : null));
      return { body: body, solid: true };
    }
    const span = dayCount(P.from, P.to), cmp = b.days >= Math.min(3, a.days) ? b : null;
    /* days are compared like with like: the average day against the average day, when the two stretches hold a different number of days */
    const perDay = a.total / a.days, perDayB = cmp ? cmp.total / cmp.days : 0;
    body.append(inShort(P, a, cmp));
    body.append(h('div', { class: 'o-tiles' },
      C.tile('Takings, without VAT', K.eur(K.net(a.total)), cmp && cmp.days === a.days ? C.versus(a.total, cmp.total, 'on ' + P.before) : null, K.eur(a.total) + ' with VAT'),
      C.tile('An average day', K.eur(perDay), cmp ? C.versus(perDay, perDayB, 'on ' + P.before) : null),
      C.tile('Bills', K.num(a.bills), cmp ? C.versus(a.bills / a.days, cmp.bills / cmp.days, 'a day') : null, a.zb ? '+ ' + K.num(a.zb) + ' with nothing to pay' : ''),
      C.tile('Average bill', K.eur(a.avg), cmp ? C.versus(a.avg, cmp.avg, 'on ' + P.before) : null)));
    /* today is not missing until it is over: its file comes after closing */
    const due = span - (P.to === K.bizDay() && !D.days[P.to] ? 1 : 0);
    if (a.days < due) body.append(h('p', { class: 'o-note' }, K.icon('alert'), h('span', null, a.days + ' of these ' + due + ' days are in the book. The others were not brought in from Hype, or the restaurant was closed; averages count only the days that are here.')));

    const grid = h('div', { class: 'o-grid' });
    body.append(grid);

    /* over time */
    const B = buckets(P), tl = { cols: timeline(B), unit: B.unit, show: B.show };
    grid.append(wide(C.card('s-time', 'Takings', tl.unit === 'day' ? 'Day by day' : tl.unit === 'week' ? 'Week by week, Monday to Sunday' : 'Month by month',
      C.columns(tl.cols, { fmt: K.eur, showLabel: tl.show }),
      { head: [unitName(B), 'Takings'], num: [1], rows: tl.cols.map((c) => [c.label, c.tip[1]]) })));

    /* which days are the best */
    const wd = a.wd.map((w, i) => ({ i: i, avg: w.n ? w.total / w.n : 0, n: w.n, bills: w.n ? w.bills / w.n : 0 })), bestWd = wd.slice().sort((x, y) => y.avg - x.avg)[0];
    const some = wd.filter((w) => w.n).length;
    if (some >= 2) grid.append(C.card('s-wd', 'Best days of the week', bestWd.avg ? WD[bestWd.i] + ' is the best: ' + K.eur(bestWd.avg) + ' on average' : '',
      C.columns(wd.map((w) => ({ label: WD[w.i], short: WD[w.i].slice(0, 3), value: w.avg, tip: [WD[w.i], w.n ? K.eur(w.avg) + ' on average' : 'No ' + WD[w.i] + ' in these days', w.n ? w.n + (w.n === 1 ? ' day' : ' days') + ', ' + K.num(w.bills) + ' bills a day' : ''].filter(Boolean) })), { fmt: K.eur, every: 1 }),
      { head: ['Day', 'Average takings', 'Bills a day', 'Days'], num: [1, 2, 3], rows: wd.map((w) => [WD[w.i], w.n ? K.eur(w.avg) : '–', w.n ? K.num(w.bills) : '–', String(w.n)]) }));

    /* which hours */
    const hc = K.hourCols(a.hours, a.hb, a.days);
    if (hc.length > 1) grid.append(C.card('s-hours', 'Through the day', 'Average takings in each hour', C.columns(hc, { fmt: K.eur, every: hc.length > 9 ? 2 : 1 }),
      { head: ['Hour', 'Average takings', 'Bills opened'], num: [1, 2], rows: hc.map((c) => [c.label, K.eur(c.value), K.num(a.hb[parseInt(c.label, 10)] / a.days)]) }));

    /* how the guests paid, when Hype's file says */
    const pays = Object.keys(a.pay).map((p) => ({ name: p, value: a.pay[p] })).sort((x, y) => y.value - x.value);
    /* food and drinks */
    const splitCard = C.card('s-split', 'Food and drinks', 'What the takings were made of', C.split([{ key: 'food', name: 'Food', value: a.food }, { key: 'drink', name: 'Drinks', value: a.drink }, { key: 'other', name: 'Other', value: a.other }].filter((p) => p.key !== 'other' || p.value > 0.5)), null,
      K.canEdit() ? h('button', { type: 'button', class: 'o-tbl-btn', onclick: () => { ui.sheet = { type: 'kinds', q: '' }; K.render(); } }, K.icon('sliders'), 'Fix') : null);
    /* on its own the split takes the whole width; beside the payments it shares it */
    grid.append(pays.length > 1 ? splitCard : wide(splitCard));
    if (pays.length > 1) grid.append(C.card('s-pay', 'How the guests paid', '', C.bars(pays.map((p) => ({ name: p.name, value: p.value, tip: [p.name, K.eur(p.value), K.pct((p.value / a.total) * 100, 0) + ' of the takings'] })), { fmt: K.eur }), null));

    /* what came off the bills again over the stretch: worth a look when it grows */
    if (a.voids) grid.append(wide(h('p', { class: 'o-note' }, K.icon('alert'), h('span', null, h('b', null, a.voids === 1 ? 'One line was taken back off a bill' : K.num(a.voids) + ' lines were taken back off bills'),
      ', worth ' + K.eur(Math.abs(a.voidSum)) + (a.total ? ' (' + K.pct((Math.abs(a.voidSum) / a.total) * 100, 1) + ' of the takings)' : '') + '. The table of the waiters says who rang them.'))));

    /* The hotel guests' breakfast: rung up with no price in the morning, paid by the hotel at the end of the month.
       Here it is counted over the stretch, to set against what the hotel pays. */
    if (a.bf.qty > 0) {
      const g = a.bf, list = K.givenList(g.items), money = g.hasCost && g.cost > 0, cols = breakfast(B);
      grid.append(wide(C.card('s-bf', 'Hotel breakfast', 'Rung up with no price between ' + K.bfSpan() + ', on ' + g.days + ' of these ' + a.days + ' days. The hotel pays for it, not the guest.',
        h('div', { class: 'stack' },
          h('div', { class: 'o-tiles' },
            C.tile('Things given', K.num(g.qty)),
            C.tile('A breakfast day', K.num(g.qty / g.days), null, K.num(g.bills / g.days) + (g.bills === g.days ? ' bill' : ' bills')),
            C.tile('Bills', K.num(g.bills)),
            money ? C.tile('What it cost', K.eur(g.cost), null, K.eur(g.cost / g.days, 2) + ' a day, by Hype’s cost prices') : null),
          C.columns(cols, { fmt: K.num, showLabel: B.show }),
          h('span', { class: 'label' }, 'What was given'),
          K.givenBars(list.slice(0, ui.bfAll ? 80 : 10), money),
          list.length > 10 ? h('button', { type: 'button', class: 'to-more', onclick: () => { ui.bfAll = !ui.bfAll; K.render(); } }, ui.bfAll ? 'Show the first ten' : 'Show all ' + list.length) : null),
        { head: [unitName(B), 'Things given', 'Bills'].concat(money ? ['Cost'] : []), num: [1, 2, 3], rows: cols.map((c) => [c.label, K.num(c.value), String(c.bills)].concat(money ? [K.eur(c.cost, 2)] : [])) })));
    }
    if (a.gift.qty > 0) { const gn = K.giftNote(a.gift, K.eur); if (gn) grid.append(gn); }

    /* each waiter */
    if (a.ops.length) {
      const ops = a.ops, sortKey = ui.opSort || 'total';
      const val = { total: (o) => o.total, avg: (o) => (o.bills ? o.total / o.bills : 0), shift: (o) => (o.days ? o.total / o.days : 0), drink: (o) => (o.total ? (o.drink / o.total) * 100 : 0) };
      const fmt = { total: K.eur, avg: K.eur, shift: K.eur, drink: (v) => K.pct(v, 0) };
      const sorted = ops.slice().sort((x, y) => val[sortKey](y) - val[sortKey](x));
      grid.append(wide(C.card('s-ops', 'Waiters', { total: 'Everything each one rang up', avg: 'The average bill of each one', shift: 'What each one takes in a day worked', drink: 'How much of their sales is drinks' }[sortKey],
        h('div', { class: 'stack' },
          K.seg([['total', 'Takings'], ['avg', 'Average bill'], ['shift', 'Per day worked'], ['drink', 'Drinks share']], sortKey, (v) => { ui.opSort = v; K.render(); }, { class: 'seg small-seg', 'aria-label': 'Compare the waiters by' }),
          C.bars(sorted.map((o) => ({ name: o.name, value: val[sortKey](o), note: o.days + (o.days === 1 ? ' day' : ' days') + ' · ' + o.bills + (o.bills === 1 ? ' bill' : ' bills'),
            tip: [o.name, K.eur(o.total) + ' in ' + o.days + (o.days === 1 ? ' day' : ' days'), o.bills + (o.bills === 1 ? ' bill' : ' bills') + ', average ' + K.eur(o.bills ? o.total / o.bills : 0), K.num(o.bills ? o.qty / o.bills : 0) + ' things per bill', 'Drinks ' + K.pct(o.total ? (o.drink / o.total) * 100 : 0, 0) + ' of their sales', o.voids ? o.voids + ' lines taken back' : ''].filter(Boolean) })), { fmt: fmt[sortKey] })),
        { head: ['Waiter', 'Takings', 'Days', 'Per day', 'Bills', 'Average bill', 'Things per bill', 'Drinks', 'Taken back'], num: [1, 2, 3, 4, 5, 6, 7, 8],
          rows: ops.map((o) => [o.name, K.eur(o.total), String(o.days), K.eur(o.days ? o.total / o.days : 0), String(o.bills), K.eur(o.bills ? o.total / o.bills : 0), K.num(o.bills ? o.qty / o.bills : 0), K.pct(o.total ? (o.drink / o.total) * 100 : 0, 0), String(o.voids)]) })));
    }

    /* what sells */
    const kind = ui.topKind || 'food', by = ui.topBy || 'total';
    const items = Object.keys(a.items).map((n) => a.items[n]).filter((it) => K.kindOf(it.name, it.cat) === kind && it.qty > 0);
    items.sort((x, y) => (by === 'qty' ? y.qty - x.qty : y.total - x.total));
    const kindTotal = kind === 'food' ? a.food : kind === 'drink' ? a.drink : a.other;
    grid.append(wide(C.card('s-items', 'Best sellers', items.length + (kind === 'food' ? ' dishes' : kind === 'drink' ? ' drinks' : ' other articles') + ' sold in these days',
      h('div', { class: 'stack' },
        h('div', { class: 'o-two-seg' },
          K.seg(K.KINDS.filter((x) => x[0] !== 'other' || a.other > 0.5), kind, (v) => { ui.topKind = v; ui.topAll = false; K.render(); }, { class: 'seg small-seg', 'aria-label': 'Food or drinks' }),
          K.seg([['total', 'By takings'], ['qty', 'By number sold']], by, (v) => { ui.topBy = v; K.render(); }, { class: 'seg small-seg', 'aria-label': 'Order by' })),
        items.length ? C.bars(items.slice(0, ui.topAll ? 60 : 10).map((it) => ({ name: it.name, value: by === 'qty' ? it.qty : it.total, note: by === 'qty' ? K.eur(it.total) : K.num(it.qty) + ' sold',
          tip: [it.name, K.num(it.qty) + ' sold for ' + K.eur(it.total), K.eur(it.qty ? it.total / it.qty : 0, 2) + ' each on average', K.pct(kindTotal ? (it.total / kindTotal) * 100 : 0) + ' of the ' + (kind === 'drink' ? 'drinks' : kind) + ' takings'] })), { fmt: by === 'qty' ? K.num : K.eur })
          : h('p', { class: 'muted' }, 'Nothing here in these days.'),
        items.length > 10 ? h('button', { type: 'button', class: 'to-more', onclick: () => { ui.topAll = !ui.topAll; K.render(); } }, ui.topAll ? 'Show the first ten' : 'Show more, and what sells least') : null,
        ui.topAll && items.length > 14 ? h('div', { class: 'o-least' }, h('span', { class: 'label' }, 'Sold least'), h('p', null, items.slice(-8).reverse().map((it) => it.name + ' (' + K.num(it.qty) + ')').join(' · '))) : null),
      { head: ['Article', 'Sold', 'Takings', 'Each'], num: [1, 2, 3], rows: items.map((it) => [it.name, K.num(it.qty), K.eur(it.total), K.eur(it.qty ? it.total / it.qty : 0, 2)]) })));

    /* the big tables of the stretch */
    const top = a.top.slice(0, 8);
    if (top.length) grid.append(h('section', { class: 'o-card' }, h('div', { class: 'o-card-h' }, h('div', null, h('h2', null, 'Biggest bills'), h('p', { class: 'muted' }, 'Tap one to see what was on it'))),
      h('div', { class: 'o-rows' }, top.map((x) => K.billRow(x, x.day, true)))));

    /* the best and the weakest day */
    if (a.days >= 4) grid.append(h('section', { class: 'o-card' }, h('div', { class: 'o-card-h' }, h('div', null, h('h2', null, 'Best and weakest day'))),
      h('div', { class: 'o-rows' }, [[a.best, 'Best'], [a.worst, 'Weakest']].map((x) => h('button', { type: 'button', class: 'o-row', onclick: () => { ui.day = x[0].day; K.go('today'); } },
        h('span', { class: 'o-row-ico' }, K.icon('sun')), h('span', { class: 'to-txt' }, h('b', null, x[1] + ': ' + K.prettyDate(x[0].day, { weekday: 'long', day: 'numeric', month: 'long' })), h('span', { class: 'muted' }, x[0].bills + ' bills')), h('b', { class: 'o-row-v' }, K.eur(x[0].total)))))));

    return { body: body, solid: true };
  };
  const wide = (el) => { el.classList.add('span'); return el; };

  /* ---------- food, drink or neither: the list the split is made from ---------- */
  K.SHEETS.kinds = function (S) {
    const P = K.periodOf('365'), a = K.agg(K.daysIn(P.from, P.to));
    const all = Object.keys(a.items).map((n) => a.items[n]).sort((x, y) => y.total - x.total);
    const shown = all.filter((it) => K.matches(it.name + ' ' + it.cat, S.q) && (!S.only || K.kindOf(it.name, it.cat) === S.only)).slice(0, 80);
    const set = (it, k) => {
      const m = Object.assign({}, D.kinds);
      if (K.kindGuess(it.name, it.cat) === k) delete m[it.name]; else m[it.name] = k;
      K.saveKinds(m);
    };
    return K.sheet('Food or drink', h('div', { class: 'stack' },
      h('p', { class: 'hint' }, 'Every article Hype rang up, with what the office took it for. Put one right and every number that splits food from drinks follows, for the past as well.'),
      K.searchBox('kq', S.q || '', 'Search an article', (v) => { S.q = v; K.render(); }),
      K.seg([['', 'All']].concat(K.KINDS), S.only || '', (v) => { S.only = v; K.render(); }, { class: 'seg small-seg', 'aria-label': 'Show' }),
      shown.length ? h('div', { class: 'o-kinds' }, shown.map((it) => h('div', { class: 'o-kind-row' },
        h('span', { class: 'to-txt' }, h('b', null, it.name), h('span', { class: 'muted' }, [it.cat, K.eur(it.total)].filter(Boolean).join(' · '))),
        K.seg(K.KINDS.map((k) => [k[0], k[1]]), K.kindOf(it.name, it.cat), (k) => set(it, k), { class: 'seg small-seg', 'aria-label': 'What ' + it.name + ' is' }))))
        : h('p', { class: 'muted' }, all.length ? 'No article like that.' : 'The articles show here once sales are brought in.')), { wide: true });
  };
})();
