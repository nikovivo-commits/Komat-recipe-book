/* Costs: what the food and the drinks cost against what they sold for.
   Three ways to the same question, each as good as the numbers behind it:
   - what was bought in a stretch against what was sold in it (the deliveries written down here);
   - for the drinks, the real thing: the shelf at one count, plus what was bought, minus the shelf at the next;
   - Hype's own cost prices, when the sales file carries them.
   Everything is without VAT: the sales have theirs taken off, the deliveries are written without it. */
(function () {
  'use strict';
  const K = window.K, h = K.h, D = K.D, ui = K.ui, C = K.chart;
  const PERIODS = [['month', 'This month'], ['lastmonth', 'Last month'], ['91', '3 months'], ['365', '12 months']];
  const KIND = { food: 'Food', drink: 'Drinks', other: 'Other' };
  const num = (v) => K.hypeTest.num(v);
  const title = (w) => (w.stockOnly ? w.name : K.wineTitle(w));
  const shift = (ds, n) => K.ymd(K.addDays(K.parseYmd(ds), n));
  const open = (type, extra) => () => { ui.sheet = Object.assign({ type: type }, extra || {}); K.render(); };
  const ratio = (cost, sales) => (cost > 0 && sales > 0 ? (cost / sales) * 100 : null);
  const wide = (el) => { el.classList.add('span'); return el; };

  /* the last months, each with its sales and its deliveries */
  function months(n) {
    const out = [], t = K.parseYmd(K.bizDay());
    for (let i = n - 1; i >= 0; i--) {
      const first = new Date(t.getFullYear(), t.getMonth() - i, 1), from = K.ymd(first), to = K.ymd(new Date(first.getFullYear(), first.getMonth() + 1, 0));
      const s = { food: 0, drink: 0, other: 0, n: 0 };
      K.daysIn(from, to).forEach((d) => { const k = K.kindsOfDay(d); s.food += k.food; s.drink += k.drink; s.other += k.other; s.n++; });
      const b = K.bought(from, to);
      out.push({ name: first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }), short: first.toLocaleDateString('en-GB', { month: 'short' }), sales: s, bought: b,
        food: ratio(b.food, K.net(s.food)), drink: ratio(b.drink, K.net(s.drink)) });
    }
    return out;
  }

  /* ---------- what one drink costs to pour ---------- */
  /* -> {cost, bottle: {price, pct} | null, pour: {name, price, cost, pct} | null, worst} for a drink with a cost price */
  K.pourCost = function (w) {
    const cost = K.costOf(w);
    if (!cost) return null;
    const o = { cost: cost, bottle: null, pour: null, worst: null };
    const bp = num(w.bottlePrice), gp = num(w.glassPrice);
    if (K.isDrink(w)) {
      /* a spirit is sold by its measure, a beer or a soft drink by the bottle */
      const m = String(w.measure || '').match(/(\d+(?:[.,]\d+)?)\s*(ml|мл|cl|сл)/i);
      const ml = m ? parseFloat(m[1].replace(',', '.')) * (/c|с/i.test(m[2]) ? 10 : 1) : 0;
      const part = ml ? Math.min(1, ml / (K.bottleL(w) * 1000)) : 1;
      if (gp > 0) o.pour = { name: ml ? w.measure : 'bottle', price: gp, cost: cost * part, pct: ((cost * part) / K.net(gp)) * 100 };
    } else {
      if (bp > 0) o.bottle = { price: bp, pct: (cost / K.net(bp)) * 100 };
      if (gp > 0) { const part = K.glassMl(w) / (K.bottleL(w) * 1000); o.pour = { name: 'glass', price: gp, cost: cost * part, pct: ((cost * part) / K.net(gp)) * 100 }; }
    }
    o.worst = Math.max(o.bottle ? o.bottle.pct : 0, o.pour ? o.pour.pct : 0) || null;
    return o;
  };

  /* ---------- between two counts ---------- */
  /* A count finished before the evening belongs to the day before it: that evening's sales come after it. */
  const SERVICE = 17;
  function between(c1, c2) {
    const d1 = new Date(c1.done || c1.at), d2 = new Date(c2.done || c2.at);
    const from = d1.getHours() < SERVICE ? K.ymd(d1) : K.ymd(K.addDays(d1, 1)), to = d2.getHours() < SERVICE ? K.ymd(K.addDays(d2, -1)) : K.ymd(d2);
    const v1 = K.countValue(c1), v2 = K.countValue(c2), b = K.bought(from, to);
    let drink = 0, n = 0;
    K.daysIn(from, to).forEach((d) => { drink += K.kindsOfDay(d).drink; n++; });
    const used = v1.value + b.drink - v2.value;
    return { from: from, to: to, opening: v1, closing: v2, bought: b.drink, used: used, sales: K.net(drink), days: n, pct: ratio(used, K.net(drink)) };
  }

  K.V.costs = function () {
    const body = h('div', { class: 'wrap page o-page' });
    const P = K.periodOf(ui.costPeriod);
    K.watchDays(Math.max(200, P.span));
    body.append(K.pageTop('Costs', P.name + ' · ' + K.shortDate(P.from) + ' to ' + K.shortDate(P.to),
      K.canEdit() ? h('button', { type: 'button', class: 'btn primary', onclick: open('purchase', { f: null }) }, K.icon('plus'), 'Add a delivery') : null));
    body.append(h('div', { class: 'chips filters o-filters' }, K.seg(PERIODS, ui.costPeriod, (v) => { ui.costPeriod = v; K.render(); }, { class: 'seg small-seg', 'aria-label': 'Period' })));
    if (!D.daysLoaded) { body.append(K.loadingBox('Loading the numbers')); return { body: body, solid: true }; }

    const list = K.daysIn(P.from, P.to), a = K.agg(list), b = K.bought(P.from, P.to);
    const sales = { food: K.net(a.food), drink: K.net(a.drink), other: K.net(a.other) }, net = K.net(a.total), spent = b.food + b.drink + b.other;
    const food = ratio(b.food, sales.food), drink = ratio(b.drink, sales.drink);
    const why = (kind, bought, sold) => (!list.length ? 'No sales in these days yet: bring in the files from Hype.' : !(bought > 0) ? 'No ' + kind + ' deliveries written down in these days.' : 'Bought for ' + K.eur(bought) + ', sold for ' + K.eur(sold) + ' without VAT.');

    /* the two numbers the page is for */
    body.append(h('div', { class: 'o-meters' },
      C.meter('Food cost', food, +D.office.foodTarget || 30, why('food', b.food, sales.food)),
      C.meter('Beverage cost', drink, +D.office.drinkTarget || 25, why('drinks', b.drink, sales.drink))));
    body.append(h('p', { class: 'o-note' }, K.icon('info'), h('span', null, 'Bought against sold is honest over a whole month or more: a big delivery at the end of a short stretch makes it look worse than it is. For the drinks, two counts give the real number, further down.')));

    body.append(h('div', { class: 'o-tiles' },
      C.tile('Sold, without VAT', K.eur(net), null, list.length + (list.length === 1 ? ' day' : ' days') + ' in the book'),
      C.tile('Bought', K.eur(spent), null, b.n + (b.n === 1 ? ' delivery' : ' deliveries')),
      C.tile('Left after the deliveries', net > 0 ? K.eur(net - spent) : '–', null, net > 0 && spent > 0 ? K.pct(((net - spent) / net) * 100, 0) + ' of what was sold' : 'Before wages, rent and the rest'),
      C.tile('Bought, of every 100 € sold', net > 0 && spent > 0 ? K.eur((spent / net) * 100, 0) : '–', null, 'Food, drinks and the rest together')));

    const grid = h('div', { class: 'o-grid' });
    body.append(grid);

    /* month by month: the same measure twice, side by side, never two scales on one chart */
    const ms = months(6), known = ms.filter((m) => m.food != null || m.drink != null);
    if (known.length >= 2) {
      const cols = (key, target) => C.columns(ms.map((m) => ({ label: m.name, short: m.short, value: m[key] || 0,
        tip: [m.name, m[key] == null ? 'Not enough numbers' : K.pct(m[key]) + ' (target ' + K.pct(target) + ')', m[key] == null ? '' : 'Bought ' + K.eur(m.bought[key]) + ', sold ' + K.eur(K.net(m.sales[key]))].filter(Boolean) })), { fmt: (v) => K.pct(v), every: 1 });
      grid.append(wide(C.card('costmonths', 'Month by month', 'What was bought as a share of what was sold, without VAT',
        h('div', { class: 'o-duo' },
          h('div', { class: 'o-duo-in ch-as-food' }, h('h3', { class: 'o-duo-h' }, h('span', { class: 'ch-key c-food', 'aria-hidden': 'true' }), 'Food cost'), cols('food', +D.office.foodTarget || 30)),
          h('div', { class: 'o-duo-in ch-as-drink' }, h('h3', { class: 'o-duo-h' }, h('span', { class: 'ch-key c-drink', 'aria-hidden': 'true' }), 'Beverage cost'), cols('drink', +D.office.drinkTarget || 25))),
        { head: ['Month', 'Food bought', 'Food sold', 'Food cost', 'Drinks bought', 'Drinks sold', 'Beverage cost'], num: [1, 2, 3, 4, 5, 6],
          rows: ms.map((m) => [m.name, K.eur(m.bought.food), K.eur(K.net(m.sales.food)), m.food == null ? '–' : K.pct(m.food), K.eur(m.bought.drink), K.eur(K.net(m.sales.drink)), m.drink == null ? '–' : K.pct(m.drink)]) })));
    }

    /* the drinks, measured on the shelf */
    const halves = [countsCard()];

    /* Hype's own cost of what was sold */
    const withCost = list.filter((d) => d.x.cost != null);
    if (withCost.length) {
      const hk = { food: [0, 0], drink: [0, 0], other: [0, 0] };
      /* the cost of what was sold at a price: the hotel's breakfast and what was given free bring no sales in Hype */
      Object.keys(a.items).forEach((n) => { const it = a.items[n]; if (it.cost) { const k = hk[K.kindOf(n, it.cat)]; k[0] += it.cost - (it.free || 0); k[1] += it.total; } });
      halves.push(h('section', { class: 'o-card' },
        h('div', { class: 'o-card-h' }, h('div', null, h('h2', null, 'By Hype’s cost prices'), h('p', { class: 'muted' }, 'The cost Hype wrote on each line it sold, ' + withCost.length + ' of ' + list.length + ' days'))),
        h('div', { class: 'o-meters one' },
          C.meter('Food', ratio(hk.food[0], K.net(hk.food[1])), +D.office.foodTarget || 30),
          C.meter('Drinks', ratio(hk.drink[0], K.net(hk.drink[1])), +D.office.drinkTarget || 25)),
        h('p', { class: 'hint' }, 'Only as right as the delivery prices and recipes kept in Hype. It leaves out what was wasted, spilled or given away, and the hotel’s breakfast' + (a.bf.hasCost ? ' (' + K.eur(a.bf.cost) + ' in these days, on the Sales page)' : '') + ', so the real cost is this or higher.')));
    }

    /* what was bought */
    const mine = D.purchases.filter((p) => p.date >= P.from && p.date <= P.to).sort((x, y) => (y.date + y.at).localeCompare(x.date + x.at));
    const bySup = {};
    mine.forEach((p) => { const s = p.supplier || 'No supplier'; bySup[s] = (bySup[s] || 0) + (+p.amount || 0); });
    const sups = Object.keys(bySup).map((s) => ({ name: s, value: bySup[s], tip: [s, K.eur(bySup[s]), K.pct(spent ? (bySup[s] / spent) * 100 : 0, 0) + ' of what was bought'] })).sort((x, y) => y.value - x.value);
    const shown = ui.buyAll ? mine : mine.slice(0, 8);
    const deliveries = C.card('bought', 'Deliveries', mine.length ? mine.length + ' in these days, ' + K.eur(spent) + ' without VAT' : 'Nothing written down in these days',
      !mine.length ? h('div', { class: 'o-first' }, h('p', { class: 'muted' }, 'Write down each delivery (the supplier, the day, the sum without VAT) and the food cost and the beverage cost count themselves.'),
        K.canEdit() ? h('button', { type: 'button', class: 'btn primary', onclick: open('purchase', { f: null }) }, K.icon('plus'), 'Add a delivery') : null)
        : h('div', { class: 'stack' },
          C.split([{ key: 'food', name: 'Food', value: b.food }, { key: 'drink', name: 'Drinks', value: b.drink }, { key: 'other', name: 'Other', value: b.other }]),
          h('div', { class: 'o-rows' }, shown.map((p) => h('button', { type: 'button', class: 'o-row', onclick: open('purchase', { id: p.id, f: null }) },
            h('span', { class: 'o-row-ico' }, K.icon(p.kind === 'drink' ? 'glass' : p.kind === 'other' ? 'receipt' : 'plate')),
            h('span', { class: 'to-txt' }, h('b', null, p.supplier || 'No supplier'), h('span', { class: 'muted' }, [K.shortDate(p.date), KIND[p.kind] || 'Food', p.note].filter(Boolean).join(' · '))),
            h('b', { class: 'o-row-v' }, K.eur(p.amount, 2))))),
          mine.length > 8 ? h('button', { type: 'button', class: 'linkish', onclick: () => { ui.buyAll = !ui.buyAll; K.render(); } }, ui.buyAll ? 'Show fewer' : 'Show all ' + mine.length) : null),
      mine.length ? { head: ['Day', 'Supplier', 'What', 'Sum without VAT', 'Note'], num: [3], rows: mine.map((p) => [K.shortDate(p.date), p.supplier || '–', KIND[p.kind] || 'Food', K.eur(p.amount, 2), p.note || '']) } : null);
    if (sups.length > 1) halves.push(C.card('suppliers', 'Who the money went to', 'Suppliers by what was bought from them',
      C.bars(sups.slice(0, 8), { fmt: (v) => K.eur(v) }), { head: ['Supplier', 'Bought'], num: [1], rows: sups.map((s) => [s.name, K.eur(s.value, 2)]) }));
    if (halves.length % 2) wide(halves[halves.length - 1]);
    halves.forEach((c) => grid.append(c));
    grid.append(wide(deliveries));

    /* drink by drink */
    grid.append(wide(poursCard()));

    body.append(h('div', { class: 'o-foot' },
      h('span', { class: 'muted' }, 'Targets: food ' + K.pct(+D.office.foodTarget || 30) + ', drinks ' + K.pct(+D.office.drinkTarget || 25) + ' · VAT ' + K.pct(+D.office.vat || 0)),
      K.canEdit() ? h('button', { type: 'button', class: 'btn small', onclick: open('settings', { at: 'numbers' }) }, K.icon('sliders'), 'Change the targets') : null));
    return { body: body, solid: true };
  };

  function countsCard() {
    const cs = D.counts.filter((c) => c.rows.length), n = cs.length;
    const head = (sub) => h('div', { class: 'o-card-h' }, h('div', null, h('h2', null, 'Beverage cost between two counts'), h('p', { class: 'muted' }, sub)));
    if (n < 2) {
      return h('section', { class: 'o-card' }, head('The real number: what left the shelf against what the drinks sold for'),
        h('div', { class: 'o-first' },
          h('p', { class: 'muted' }, n ? 'One count is kept (' + K.prettyDate(K.ymd(new Date(cs[0].done || cs[0].at)), { day: 'numeric', month: 'long' }) + ', worth ' + K.eur(K.countValue(cs[0]).value) + '). After the next one this card shows what really left the shelf in between: the first count, plus what was bought, minus the second count.'
            : 'Count the bar twice, write down the drinks deliveries in between, and this shows what really left the shelf: the first count, plus what was bought, minus the second count. It catches what bought-against-sold cannot: free pours, breakage, bottles that walked.'),
          h('button', { type: 'button', class: 'btn', onclick: () => K.go('stock') }, K.icon('clipboard'), n ? 'Go to the stock' : 'Start with a count')));
    }
    const B = between(cs[n - 2], cs[n - 1]), target = +D.office.drinkTarget || 25;
    const line = (label, value, cls) => h('div', { class: 'o-sum' + (cls ? ' ' + cls : '') }, h('span', null, label), h('b', null, value));
    const unpriced = B.closing.n - B.closing.priced;
    return h('section', { class: 'o-card' }, head(K.shortDate(B.from) + ' to ' + K.shortDate(B.to) + ' · ' + B.days + (B.days === 1 ? ' day' : ' days') + ' of sales in the book'),
      C.meter('Beverage cost, counted', B.pct, target),
      h('div', { class: 'o-sums' },
        line('The shelf at the first count', K.eur(B.opening.value)),
        line('+ drinks bought in between', K.eur(B.bought)),
        line('− the shelf at the second count', K.eur(B.closing.value)),
        line('= what left the shelf', K.eur(B.used), 'total'),
        line('Drinks sold, without VAT', K.eur(B.sales))),
      unpriced > 0 ? h('p', { class: 'o-note' }, K.icon('alert'), h('span', null, unpriced + ' counted ' + (unpriced === 1 ? 'drink has' : 'drinks have') + ' no cost price, so the shelf is worth more than this says. '), K.canEdit() ? h('button', { type: 'button', class: 'linkish', onclick: open('costedit', { q: '', only: true }) }, 'Add them') : null) : null,
      !(B.bought > 0) ? h('p', { class: 'hint' }, 'No drinks deliveries are written down between these two counts. If bottles came in, add them and the number comes out right.') : null,
      n > 2 ? h('p', { class: 'hint' }, n + ' counts are kept; this is the last two.') : null);
  }

  function poursCard() {
    const all = K.takeList(), rows = [];
    all.forEach((w) => { const p = K.pourCost(w); if (p && p.worst) rows.push({ w: w, p: p }); });
    rows.sort((x, y) => y.p.worst - x.p.worst);
    const target = +D.office.drinkTarget || 25, over = rows.filter((r) => r.p.worst > target + 5).length, missing = all.filter((w) => !K.costOf(w)).length;
    const shown = ui.pourAll ? rows : rows.slice(0, 10);
    const pc = (x) => (x ? K.pct(x.pct, 0) : '–');
    const flag = (r) => (r.p.worst > target + 5 ? h('span', { class: 'o-flag bad' }, K.icon('alert'), 'High') : null);
    return h('section', { class: 'o-card' },
      h('div', { class: 'o-card-h' }, h('div', null, h('h2', null, 'What each drink costs to pour'), h('p', { class: 'muted' }, rows.length ? 'Its cost as a share of its price without VAT, the dearest to pour first' : 'The cost of a bottle against its price on the list')),
        K.canEdit() ? h('button', { type: 'button', class: 'btn small', onclick: open('costedit', { q: '' }) }, K.icon('coins'), 'Cost prices') : null),
      !rows.length ? h('div', { class: 'o-first' }, h('p', { class: 'muted' }, 'No drink has a cost price yet. Add what a bottle costs to buy and this shows which drinks earn well and which are priced too low; the same prices give the worth of the shelf.'),
        K.canEdit() ? h('button', { type: 'button', class: 'btn primary', onclick: open('costedit', { q: '' }) }, K.icon('plus'), 'Add cost prices') : null)
        : h('div', { class: 'stack' },
          h('p', { class: 'muted' }, rows.length + ' of ' + all.length + ' drinks have a cost price' + (over ? ' · ' + over + ' more than 5 points over the ' + K.pct(target) + ' target' : '') + '.'),
          h('div', { class: 'o-rows' }, shown.map((r) => h('button', { type: 'button', class: 'o-row', onclick: () => { ui.sheet = { type: 'drink', id: r.w.id }; K.render(); } },
            K.wineLabel(r.w),
            h('span', { class: 'to-txt' }, h('b', null, title(r.w)), h('span', { class: 'muted' }, ['a bottle costs ' + K.eur(r.p.cost, 2),
              r.p.bottle ? 'by the bottle ' + pc(r.p.bottle) + ' of ' + K.eur(r.p.bottle.price) : '',
              r.p.pour ? (r.p.pour.name === 'bottle' ? 'sold at ' : 'by the ' + (r.p.pour.name === 'glass' ? 'glass ' : 'measure (' + r.p.pour.name + ') ')) + pc(r.p.pour) + ' of ' + K.eur(r.p.pour.price, 2) : ''].filter(Boolean).join(' · '))),
            h('span', { class: 'o-pct' }, h('b', null, K.pct(r.p.worst, 0)), flag(r))))),
          rows.length > 10 ? h('button', { type: 'button', class: 'linkish', onclick: () => { ui.pourAll = !ui.pourAll; K.render(); } }, ui.pourAll ? 'Show the ten dearest' : 'Show all ' + rows.length) : null,
          missing && K.canEdit() ? h('button', { type: 'button', class: 'linkish', onclick: open('costedit', { q: '', only: true }) }, missing + (missing === 1 ? ' drink is' : ' drinks are') + ' still without a cost price', K.icon('next')) : null));
  }

  /* ---------- a delivery ---------- */
  K.SHEETS.purchase = function (S) {
    const have = S.id ? D.purchases.find((p) => p.id === S.id) : null;
    if (S.id && !have) return null;
    const last = D.purchases.slice().sort((x, y) => (y.at || 0) - (x.at || 0))[0];
    if (!S.f) S.f = have ? { date: have.date, supplier: have.supplier, kind: have.kind, amount: String(have.amount).replace('.', ','), note: have.note, gross: false }
      : { date: K.day(0), supplier: '', kind: (last && last.kind) || 'food', amount: '', note: '', gross: false };
    const f = S.f, vat = +D.office.vat || 0;
    const bind = (k) => (e) => { f[k] = e.target.value; };
    const sum = () => { const v = num(f.amount); return v == null ? null : f.gross ? v / (1 + vat / 100) : v; };
    const save = () => {
      const v = sum();
      if (!f.date) { S.err = 'Choose the day of the delivery.'; K.render(); return; }
      if (!(v > 0)) { S.err = 'Type the sum of the delivery.'; K.render(); return; }
      K.savePurchase({ id: S.id, date: f.date, supplier: f.supplier, kind: f.kind, amount: v, note: f.note });
      ui.sheet = null; K.render();
      K.toast('Delivery saved: ' + K.eur(v, 2) + ' without VAT');
    };
    const known = K.suppliersBought();
    return K.sheet(have ? 'Delivery' : 'Add a delivery', h('form', { class: 'stack', onsubmit: (e) => { e.preventDefault(); save(); } },
      K.seg(K.KINDS, f.kind, (v) => { f.kind = v; K.render(); }, { class: 'seg', 'aria-label': 'What was bought' }),
      h('div', { class: 'two' },
        K.field('Day', h('input', { class: 'input', id: 'pu-date', type: 'date', value: f.date, max: K.day(1), oninput: bind('date') })),
        K.field('Sum', h('input', { class: 'input mono', id: 'pu-sum', inputmode: 'decimal', value: f.amount, placeholder: 'e.g. 412,60', oninput: (e) => { f.amount = e.target.value; const el = document.getElementById('pu-net'); if (el) el.textContent = netLine(); } }))),
      h('label', { class: 'o-check' }, h('input', { type: 'checkbox', checked: f.gross ? true : null, onchange: (e) => { f.gross = e.target.checked; K.render(); } }), h('span', null, 'This sum has the VAT in it (' + K.pct(vat) + ')')),
      h('p', { class: 'hint', id: 'pu-net' }, netLine()),
      K.field('Supplier', h('input', { class: 'input', id: 'pu-sup', value: f.supplier, list: 'pu-sups', placeholder: 'Who delivered', autocomplete: 'off', oninput: bind('supplier') })),
      h('datalist', { id: 'pu-sups' }, known.map((s) => h('option', { value: s }))),
      K.field('Note', h('input', { class: 'input', id: 'pu-note', value: f.note, placeholder: 'Invoice number, what it was', oninput: bind('note') })),
      S.err ? h('p', { class: 'banner bad', role: 'alert' }, S.err) : null,
      h('button', { class: 'btn primary wide', type: 'submit' }, 'Save'),
      have ? h('button', { class: 'btn danger wide', type: 'button', onclick: () => { if (!S.sure) { S.sure = true; K.render(); return; } K.deletePurchase(S.id); ui.sheet = null; K.render(); K.toast('Delivery removed'); } }, S.sure ? 'Tap again to remove it' : 'Remove this delivery') : null));
    function netLine() { const v = sum(); return v > 0 ? 'Counts as ' + K.eur(v, 2) + ' without VAT.' : 'The sum as it is on the invoice, without VAT if it shows both.'; }
  };

  /* ---------- what a bottle costs to buy ---------- */
  /* Typed drink by drink, or read from a file that has the products with their delivery price (Hype's products
     export, a supplier's price list): the names are matched with the Hype product each drink is tied to. */
  const NAME_COL = /наименование|артикул|продукт|стока|име|name|product|item/i, COST_COL = /достав|себест|покупн|cost|delivery|purchase/i, UNIT_COL = /мярка|мерна|ед\.|единица|unit/i, PRICE_COL = /цена|price/i;
  async function readCosts(S, file) {
    S.busy = true; S.msg = ''; K.render();
    try {
      const rows = await K.importTest.readTable(file);
      let hi = -1, cn = -1, cc = -1, cu = -1;
      rows.slice(0, 25).some((r, i) => {
        const name = r.findIndex((c) => c && c.length < 40 && NAME_COL.test(c));
        let cost = r.findIndex((c) => c && c.length < 40 && COST_COL.test(c));
        if (cost < 0) cost = r.findIndex((c, j) => j !== name && c && c.length < 40 && PRICE_COL.test(c));
        if (name < 0 || cost < 0) return false;
        hi = i; cn = name; cc = cost; cu = r.findIndex((c) => c && c.length < 30 && UNIT_COL.test(c));
        return true;
      });
      if (hi < 0) throw new Error('cols');
      const byName = {};
      K.takeList().forEach((w) => { [w.hype, title(w), w.name].forEach((n) => { const k = K.normName(n); if (k && !byName[k]) byName[k] = w; }); });
      let hit = 0;
      rows.slice(hi + 1).forEach((r) => {
        const w = byName[K.normName(r[cn])], price = num(r[cc]);
        if (!w || !(price > 0)) return;
        /* a product Hype keeps by the litre has its price by the litre: a bottle is that many litres of it */
        const hr = K.hypeRow(w), perL = cu >= 0 ? /^л|^l/i.test(String(r[cu] || '').trim()) : !!(hr && hr.unit === 'L');
        S.vals[w.id] = String(K.cents(perL ? price * K.bottleL(w) : price)).replace('.', ',');
        hit++;
      });
      S.msg = hit ? hit + (hit === 1 ? ' drink' : ' drinks') + ' priced from “' + rows[hi][cc] + '” in the file. Look them over, then save.' : 'No name in the file matched a drink. The names have to be the Hype products the drinks are matched with.';
      S.bad = !hit;
    } catch (e) {
      S.bad = true;
      S.msg = e && e.code === 'old_xls' ? 'This is an old Excel file (.xls). Open it and save it as .xlsx or .csv, then choose it again.' : 'No column with the product name and one with the delivery price were found in this file.';
    }
    S.busy = false; K.render();
  }
  K.SHEETS.costedit = function (S) {
    if (!S.vals) { S.vals = {}; K.takeList().forEach((w) => { if (K.costOf(w)) S.vals[w.id] = String(K.costOf(w)).replace('.', ','); }); }
    const all = K.takeList(), list = all.filter((w) => K.matches([title(w), w.hype, K.COL[w.colour], w.supplier].join(' '), S.q) && (!S.only || !K.costOf(w)));
    const save = () => {
      const m = {};
      Object.keys(S.vals).forEach((id) => { const v = num(S.vals[id]); if (v > 0) m[id] = K.cents(v); });
      K.saveCosts(m);
      ui.sheet = null; K.render();
      K.toast('Cost prices saved: ' + Object.keys(m).length + ' drinks');
    };
    return K.sheet('Cost prices', h('div', { class: 'stack' },
      h('p', { class: 'muted' }, 'What one bottle costs to buy, without VAT. The worth of the shelf, the beverage cost between counts and the cost of every pour are worked out from these.'),
      h('div', { class: 'btns' },
        h('button', { type: 'button', class: 'btn small', disabled: S.busy ? true : null, onclick: () => K.pickFile('.xlsx,.csv,.txt,.htm,.html,.xml', false, (f) => readCosts(S, f[0])) }, K.icon('upload'), S.busy ? 'Reading…' : 'Read them from a file'),
        h('button', { type: 'button', class: 'btn small', 'aria-pressed': S.only ? 'true' : 'false', onclick: () => { S.only = !S.only; K.render(); } }, S.only ? 'Show every drink' : 'Only those without one')),
      S.msg ? h('p', { class: 'banner' + (S.bad ? ' bad' : ''), role: 'status' }, S.msg) : null,
      K.searchBox('ce-q', S.q || '', 'Search a drink', (v) => { S.q = v; K.render(); }),
      list.length ? h('div', { class: 'o-costs' }, list.slice().sort((x, y) => title(x).localeCompare(title(y))).map((w) => h('label', { class: 'o-cost-row' },
        K.wineLabel(w),
        h('span', { class: 'to-txt' }, h('b', null, title(w)), h('span', { class: 'muted' }, [K.COL[w.colour], w.bottlePrice ? 'bottle ' + K.price(w.bottlePrice) : w.glassPrice ? (w.measure || 'glass') + ' ' + K.price(w.glassPrice) : ''].filter(Boolean).join(' · '))),
        h('input', { class: 'input mono', id: 'ce-' + w.id, inputmode: 'decimal', 'aria-label': 'Cost of one bottle of ' + title(w), value: S.vals[w.id] || '', placeholder: '–', oninput: (e) => { S.vals[w.id] = e.target.value; } }))))
        : h('div', { class: 'empty' }, h('strong', null, S.only && !S.q ? 'Every drink has a cost price' : 'No drink like that'), S.only && !S.q ? 'Nothing left to fill in.' : 'Try the other language.'),
      h('button', { class: 'btn primary wide', type: 'button', onclick: save }, 'Save the cost prices')), { wide: true });
  };
})();
