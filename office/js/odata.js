/* The back office's data: the sales read from Hype's export files, what was bought, the cost of each drink, the
   inventory counts and the money side of events. It shares the database with the kitchen book and the floor book:
   the drinks and their bottle counts are the floor's own (fdata.js, loaded just before this file), the events are
   the kitchen's. Everything that is money sits in collections only managers and owners can open.
   Loaded before cloud.js, which reads the settings below. */
(function () {
  'use strict';
  const K = window.K, D = K.D, ui = K.ui;

  /* cloud.js: which collections a backup of this book holds, and who runs it. Nobody joins the back office with a
     code: it opens for the owner, the head chef, the sous chefs and the floor managers, on the account they
     already have. */
  K.APP = 'office';
  K.BOOK = ['hypedays', 'hypesales', 'bosettings', 'purchases', 'bocounts', 'evmoney'];
  K.OFFICE_ROLES = ['manager', 'sous', 'admin', 'owner', 'dev'];
  K.FULL_ROLES = K.OFFICE_ROLES;
  K.VIEW_ROLES = ['viewer', 'cook', 'waiter'];
  K.officeOK = () => K.mode !== 'firebase' || !!(K.me && K.OFFICE_ROLES.includes(K.me.role));

  /* VAT in the prices Hype rings up; the hour a business day turns over (a bill at 01:30 belongs to the evening
     before); the cost targets the meters are read against; the hours of the hotel's breakfast */
  const DEF = { vat: 20, dayStart: 5, foodTarget: 30, drinkTarget: 25, bfFrom: 7, bfTo: 11 };
  Object.assign(D, {
    days: {}, daysLoaded: false, span: 0, rows: {}, events: [], eventsLoaded: false, money: {}, purchases: [], counts: [],
    office: Object.assign({}, DEF), kinds: {}, costs: {}, importMaps: {}, officeLoaded: false,
  });
  Object.assign(ui, { view: 'today', day: '', period: '28', costPeriod: 'month', calSel: '', calMonth: '' });

  /* ---------- words and numbers ---------- */
  /* "4 280 €", "38,40 €": whole euros for big sums, cents where they matter */
  K.eur = function (n, dec) {
    n = +n || 0;
    const neg = n < -0.004, a = Math.abs(n);
    const p = a.toFixed(dec == null ? (a < 100 && Math.round(a * 100) % 100 ? 2 : 0) : dec).split('.');
    return (neg ? '−' : '') + p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (p[1] ? ',' + p[1] : '') + ' €';
  };
  K.num = (n) => String(Math.round((+n || 0) * 10) / 10).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  K.pct = (x, dec) => (isFinite(x) ? (+x).toFixed(dec == null ? 1 : dec).replace(/\.0$/, '') : '–') + '%';
  K.cents = (n) => Math.round((+n || 0) * 100) / 100;
  /* what a sum is without its VAT */
  K.net = (gross) => gross / (1 + (+D.office.vat || 0) / 100);
  /* the business day a moment belongs to */
  K.bizDay = function (d) { d = d || new Date(); return K.ymd(d.getHours() < (+D.office.dayStart || 0) ? K.addDays(d, -1) : d); };
  K.dayName = function (ds) {
    const t = K.bizDay();
    return ds === t ? 'Today' : ds === K.ymd(K.addDays(K.parseYmd(t), -1)) ? 'Yesterday' : K.prettyDate(ds, { weekday: 'long' });
  };
  K.shortDate = (ds) => K.prettyDate(ds, { day: 'numeric', month: 'short' });
  K.wdIdx = (ds) => (K.parseYmd(ds).getDay() + 6) % 7;

  /* ---------- food or drink ---------- */
  /* Hype's file may or may not say which group an article is in. The manager's own choice comes first, then the
     group in the file, then the drinks the stock knows by that name, then what the name itself suggests. */
  /* a word on its own: JavaScript's \b does not know Cyrillic letters, so the edges are spelled out */
  const B = '(?:^|[^а-яёa-z0-9])', E = '(?![а-яёa-z0-9])';
  const CAT_OTHER = /услуг|друг|бакшиш|ваучер|депозит|куверт|service|other|tip\b|voucher|deposit|cover/i;
  const CAT_DRINK = new RegExp('напитк|вин[оа]|алкохол|бира|раки|уиски|джин|водка|коняк|бренди|' + B + 'ром' + E + '|ликьор|анасон|коктейл|кафе|чай|топли|' + B + 'бар' + E + '|drink|wine|beer|spirit|cocktail|coffee|\\btea\\b|beverage|\\bbar\\b', 'i');
  const CAT_FOOD = /храна|кухня|ястия|салат|десерт|предяст|основн|мезе|хляб|food|kitchen|dish|starter|main|dessert|mezze/i;
  const NAME_DRINK = new RegExp('вино|wine|бира|beer|ракия|rakia|уиски|whisk|джин|\\bgin\\b|водка|vodka|коняк|cognac|' + B + 'ром' + E + '|\\brum\\b|ликьор|текила|tequila|кафе|еспресо|espresso|капучино|cappuccino|' + B + 'чай' + E + '|\\btea\\b|' + B + 'вода' + E + '|water|' + B + 'сок' + E + '|juice|кола|cola|тоник|tonic|лимонада|lemonade|коктейл|cocktail|шампан|champagne|просеко|prosecco|аперол|aperol|кампари|campari|негрони|negroni|\\d\\s?(?:мл|ml|cl)' + E + '|' + B + 'чаша' + E + '|бутилка', 'i');
  let drinkNames = null, drinkSrc = null;
  function knownDrinks() {
    if (drinkNames && drinkSrc === D.wines) return drinkNames;
    drinkNames = {}; drinkSrc = D.wines;
    D.wines.forEach((w) => { if (w.hype) drinkNames[w.hype] = 1; drinkNames[w.name] = 1; drinkNames[K.wineTitle(w)] = 1; });
    return drinkNames;
  }
  K.KINDS = [['food', 'Food'], ['drink', 'Drinks'], ['other', 'Other']];
  K.kindGuess = function (name, cat) {
    if (cat) { if (CAT_OTHER.test(cat)) return 'other'; if (CAT_DRINK.test(cat)) return 'drink'; if (CAT_FOOD.test(cat)) return 'food'; }
    if (knownDrinks()[name]) return 'drink';
    return NAME_DRINK.test(name) ? 'drink' : 'food';
  };
  K.kindOf = (name, cat) => D.kinds[name] || K.kindGuess(name, cat);

  /* ---------- one day of sales, summed up ---------- */
  /* A line as it is kept: [time 'HH:MM', bill, article, quantity, sum, operator, customer, group, table, payment, cost].
     The summary of a day is small enough to keep a year of them on the phone; the lines stay in the database and
     are fetched when a bill is opened. */
  const R = { t: 0, bill: 1, item: 2, qty: 3, total: 4, op: 5, cust: 6, cat: 7, table: 8, pay: 9, cost: 10 };
  K.ROW = R;
  /* The hotel's breakfast. The guests of the hotel eat in the morning and do not pay at the table: the hotel pays
     for them at the end of the month. In Hype their breakfast is rung up with no price. So a line with no price
     between the two hours of Settings (07:00 to 11:00 unless changed) is counted as hotel breakfast, and a line
     with no price at any other hour as given free. Neither adds to the takings; both are kept apart from what was
     sold, so that the breakfast can be set against what the hotel pays. */
  K.SUMV = 3;   /* the summary of a day as it is made now; an older one is summed again from its lines */
  K.bfHours = function () { const a = +D.office.bfFrom, b = +D.office.bfTo; return a >= 0 && b > a && b <= 24 && !(a % 1) && !(b % 1) ? [a, b] : [DEF.bfFrom, DEF.bfTo]; };
  K.bfSpan = function () { const x = K.bfHours(), two = (n) => String(n).padStart(2, '0') + ':00'; return two(x[0]) + ' and ' + two(x[1]); };
  K.summarise = function (day, rows) {
    const c = K.cents, ops = {}, bills = {}, items = {}, hours = new Array(24).fill(0), hb = new Array(24).fill(0), pay = {};
    const bfh = K.bfHours(), given = () => ({ n: 0, qty: 0, cost: 0, bills: {}, items: {} }), bf = given(), gift = given();
    let total = 0, qty = 0, voids = 0, voidSum = 0, cost = 0, hasCost = false, markers = 0;
    rows.forEach((r) => {
      const t = String(r[R.t] || ''), bill = String(r[R.bill] || ''), item = String(r[R.item] || ''), q = +r[R.qty] || 0, sum = +r[R.total] || 0, op = String(r[R.op] || '') || 'No name';
      const hr = parseInt(t, 10);
      /* rung up with no price; one taken off again carries a minus and takes itself off the count */
      const nil = sum === 0 && q !== 0, morning = hr >= bfh[0] && hr < bfh[1];
      /* A line with no price and no cost outside the breakfast hours is no thing at all: it is the floor telling
         the kitchen to send the next course (the "fire" marker, the steps of a tasting menu). It stays on its
         bill and is left out of every count. Told apart by Hype's cost where it came with the lines; the "fire" marker also by its name, at any hour. */
      const marker = nil && (/\bfire\b|next course/i.test(item) || (!morning && r[R.cost] != null && r[R.cost] !== '' && !(+r[R.cost] > 0)));
      total += sum;
      if (!marker) qty += q;
      if (sum < 0 || q < 0) { voids++; voidSum += sum; }
      if (hr >= 0 && hr < 24) hours[hr] += sum;
      if (nil && !marker) {
        const g = morning ? bf : gift, gi = g.items[item] || (g.items[item] = [0, 0]);
        if (q > 0) { g.n++; g.bills[bill] = 1; }
        g.qty += q; gi[0] += q;
        if (r[R.cost] != null && r[R.cost] !== '') { g.cost += +r[R.cost] || 0; gi[1] += +r[R.cost] || 0; }
      }
      let b = bills[bill];
      if (!b) { b = bills[bill] = { id: bill, total: 0, n: 0, op: op, t: t, cust: String(r[R.cust] || ''), table: String(r[R.table] || ''), pay: String(r[R.pay] || '') }; if (hr >= 0 && hr < 24) hb[hr]++; }
      b.total += sum; b.n++;
      const o = ops[op] || (ops[op] = { total: 0, bills: {}, lines: 0, qty: 0, drink: 0, voids: 0 });
      o.total += sum; o.bills[bill] = 1; o.lines++;
      if (!nil) o.qty += q;
      if (marker) { markers++; return; }
      if (K.kindOf(item, r[R.cat]) === 'drink') o.drink += sum;
      if (sum < 0 || q < 0) o.voids++;
      const it = items[item] || (items[item] = [0, 0, String(r[R.cat] || ''), 0]);
      it[0] += q; it[1] += sum;
      if (r[R.cost] != null && r[R.cost] !== '') { hasCost = true; it[3] += +r[R.cost] || 0; cost += +r[R.cost] || 0; }
    });
    const bl = Object.keys(bills).map((k) => bills[k]);
    bl.forEach((b) => { if (b.pay) pay[b.pay] = c((pay[b.pay] || 0) + b.total); });
    /* A bill that came to nothing (a hotel guest's breakfast, a bill taken back whole) is not counted with the
       bills: it would pull the average bill down without a guest having paid less. */
    const paid = (b) => Math.abs(b.total) >= 0.005, paying = bl.filter(paid).length;
    const keep = (g) => {
      if (!g.n) return null;
      const its = {};
      Object.keys(g.items).forEach((n) => { if (g.items[n][0] > 0) its[n] = hasCost ? [c(g.items[n][0]), c(g.items[n][1])] : [c(g.items[n][0])]; });
      return { n: g.n, qty: c(g.qty), bills: Object.keys(g.bills).length, cost: hasCost ? c(g.cost) : null, items: its };
    };
    /* the dearest things rung up: one line per article, by the price of one */
    const dear = Object.keys(items).filter((n) => items[n][0] > 0 && items[n][1] > 0).map((n) => [n, c(items[n][1] / items[n][0]), c(items[n][0])])
      .sort((a, b) => b[1] - a[1]).slice(0, 10);
    Object.keys(items).forEach((n) => { const it = items[n]; it[0] = c(it[0]); it[1] = c(it[1]); if (hasCost) it[3] = c(it[3]); else it.length = 3; });
    return {
      day: day, total: c(total), bills: paying, lines: rows.length, qty: c(qty), voids: voids, voidSum: c(voidSum),
      x: {
        ops: Object.keys(ops).map((n) => [n, c(ops[n].total), Object.keys(ops[n].bills).filter((k) => paid(bills[k])).length, ops[n].lines, c(ops[n].qty), c(ops[n].drink), ops[n].voids]).sort((a, b) => b[1] - a[1]),
        hours: hours.map(c), hb: hb,
        top: bl.sort((a, b) => b.total - a.total).slice(0, 12).map((b) => [b.id, c(b.total), b.op, b.t, b.n, b.cust, b.table]),
        dear: dear, items: items, pay: pay, cost: hasCost ? c(cost) : null,
        bf: keep(bf), gift: keep(gift), zb: bl.length - paying, mk: markers, v: K.SUMV,
      },
    };
  };
  /* a summary as the database holds it: the lists travel as one text (it takes no list of lists) */
  const packDay = (s) => ({ day: s.day, total: s.total, bills: s.bills, lines: s.lines, qty: s.qty, voids: s.voids, voidSum: s.voidSum, at: Date.now(), by: K.myName(), json: JSON.stringify(s.x) });
  function openDay(doc) {
    let x = null;
    try { x = JSON.parse(doc.json || 'null'); } catch (e) { x = null; }
    x = x || {};
    return {
      day: doc.day || doc.id, total: +doc.total || 0, bills: +doc.bills || 0, lines: +doc.lines || 0, qty: +doc.qty || 0, voids: +doc.voids || 0, voidSum: +doc.voidSum || 0, at: doc.at || 0, by: doc.by || '',
      x: { ops: x.ops || [], hours: x.hours || new Array(24).fill(0), hb: x.hb || new Array(24).fill(0), top: x.top || [], dear: x.dear || [], items: x.items || {}, pay: x.pay || {}, cost: x.cost == null ? null : x.cost, bf: x.bf || null, gift: x.gift || null, zb: +x.zb || 0, v: +x.v || 1 },
    };
  }
  K.dayOf = (ds) => D.days[ds] || null;
  /* the things of a day that were sold at a price: the breakfast and what was given free are left out */
  K.soldQty = (d) => d.qty - (d.x.bf ? d.x.bf.qty : 0) - (d.x.gift ? d.x.gift.qty : 0);
  K.daysList = () => Object.keys(D.days).sort();
  K.lastDay = () => { const l = K.daysList(); return l.length ? l[l.length - 1] : ''; };
  K.daysIn = (from, to) => K.daysList().filter((d) => d >= from && d <= to).map((d) => D.days[d]);
  /* food, drinks and the rest of one day, by today's food-or-drink list */
  let kindMemo = new WeakMap(), kindVer = null;
  K.kindsOfDay = function (d) {
    if (kindVer !== D.kinds || kindMemo.src !== D.wines) { kindMemo = new WeakMap(); kindMemo.src = D.wines; kindVer = D.kinds; }
    let k = kindMemo.get(d);
    if (!k) {
      k = { food: 0, drink: 0, other: 0 };
      Object.keys(d.x.items).forEach((n) => { k[K.kindOf(n, d.x.items[n][2])] += d.x.items[n][1]; });
      kindMemo.set(d, k);
    }
    return k;
  };
  /* many days as one: totals, each waiter, each hour, each article, each weekday, the biggest bills */
  K.agg = function (list) {
    const a = { total: 0, bills: 0, lines: 0, qty: 0, voids: 0, voidSum: 0, days: list.length, food: 0, drink: 0, other: 0, cost: 0, costDays: 0,
      hours: new Array(24).fill(0), hb: new Array(24).fill(0), items: {}, top: [], dear: {}, pay: {}, best: null, worst: null, sold: 0, zb: 0,
      bf: { days: 0, n: 0, qty: 0, bills: 0, cost: 0, hasCost: false, items: {} }, gift: { days: 0, n: 0, qty: 0, bills: 0, cost: 0, hasCost: false, items: {} },
      wd: [0, 1, 2, 3, 4, 5, 6].map(() => ({ total: 0, bills: 0, n: 0 })) };
    const ops = {};
    list.forEach((d) => {
      a.total += d.total; a.bills += d.bills; a.lines += d.lines; a.qty += d.qty; a.voids += d.voids; a.voidSum += d.voidSum;
      a.sold += K.soldQty(d); a.zb += d.x.zb || 0;
      const k = K.kindsOfDay(d);
      a.food += k.food; a.drink += k.drink; a.other += k.other;
      if (d.x.cost != null) { a.cost += d.x.cost; a.costDays++; }
      const w = a.wd[K.wdIdx(d.day)];
      w.total += d.total; w.bills += d.bills; w.n++;
      if (!a.best || d.total > a.best.total) a.best = d;
      if (!a.worst || d.total < a.worst.total) a.worst = d;
      d.x.hours.forEach((v, i) => { a.hours[i] += v; });
      d.x.hb.forEach((v, i) => { a.hb[i] += v; });
      d.x.ops.forEach((o) => {
        const x = ops[o[0]] || (ops[o[0]] = { name: o[0], total: 0, bills: 0, lines: 0, qty: 0, drink: 0, voids: 0, days: 0 });
        x.total += o[1]; x.bills += o[2]; x.lines += o[3]; x.qty += o[4]; x.drink += o[5]; x.voids += o[6]; x.days++;
      });
      Object.keys(d.x.items).forEach((n) => {
        const s = d.x.items[n], it = a.items[n] || (a.items[n] = { name: n, qty: 0, total: 0, cat: s[2] || '', cost: 0 });
        it.qty += s[0]; it.total += s[1]; it.cost += s[3] || 0;
      });
      /* the hotel's breakfast and what else went out with no price; "free" on an article is the cost of those */
      ['bf', 'gift'].forEach((k) => {
        const g = d.x[k], t = a[k];
        if (!g) return;
        t.days++; t.n += g.n; t.qty += g.qty; t.bills += g.bills;
        if (g.cost != null) { t.cost += g.cost; t.hasCost = true; }
        Object.keys(g.items).forEach((n) => {
          const s = g.items[n], it = t.items[n] || (t.items[n] = { name: n, qty: 0, cost: 0 });
          it.qty += s[0]; it.cost += s[1] || 0;
          if (a.items[n]) a.items[n].free = (a.items[n].free || 0) + (s[1] || 0);
        });
      });
      d.x.top.forEach((b) => a.top.push({ day: d.day, id: b[0], total: b[1], op: b[2], t: b[3], n: b[4], cust: b[5] || '', table: b[6] || '' }));
      d.x.dear.forEach((x) => { const e = a.dear[x[0]]; if (!e) a.dear[x[0]] = { name: x[0], unit: x[1], qty: x[2] }; else { e.unit = Math.max(e.unit, x[1]); e.qty += x[2]; } });
      Object.keys(d.x.pay).forEach((p) => { a.pay[p] = (a.pay[p] || 0) + d.x.pay[p]; });
    });
    a.ops = Object.keys(ops).map((n) => ops[n]).sort((x, y) => y.total - x.total);
    a.top.sort((x, y) => y.total - x.total);
    a.dear = Object.keys(a.dear).map((n) => a.dear[n]).sort((x, y) => y.unit - x.unit);
    a.avg = a.bills ? a.total / a.bills : 0;
    return a;
  };
  /* the usual takings of that weekday: the average of the same weekday over the eight weeks before */
  K.usual = function (ds) {
    let sum = 0, n = 0;
    for (let i = 1; i <= 8; i++) { const d = D.days[K.ymd(K.addDays(K.parseYmd(ds), -7 * i))]; if (d) { sum += d.total; n++; } }
    return n >= 2 ? sum / n : null;
  };

  /* ---------- the lines of one business day ---------- */
  const nextDay = (ds) => K.ymd(K.addDays(K.parseYmd(ds), 1));
  const prevDay = (ds) => K.ymd(K.addDays(K.parseYmd(ds), -1));
  const cut = () => String(+D.office.dayStart || 0).padStart(2, '0') + ':00';
  function parseRows(doc) { try { const l = JSON.parse((doc && doc.json) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
  const calRows = (ds) => K.db.doc('hypesales/' + ds).get().then((s) => (s.exists ? parseRows(s.data()) : []));
  K.calRows = calRows;
  /* a business day is the calendar day from the turn-over hour, plus the small hours of the next one */
  const bizRows = (own, next) => own.filter((r) => String(r[0]) >= cut()).concat(next.filter((r) => String(r[0]) < cut()));
  K.loadRows = function (ds) {
    if (D.rows[ds]) return Promise.resolve(D.rows[ds]);
    return Promise.all([calRows(ds), calRows(nextDay(ds))]).then((l) => { D.rows[ds] = bizRows(l[0], l[1]); K.refresh(); return D.rows[ds]; });
  };

  /* Save what an import read. `byCal` is {calendar day: [lines]}. A day already in the book keeps the lines outside
     the hours the new file covers and takes the new ones inside them, so a file can be read twice, and a file that
     stops at midnight and one that runs into the night both come out right. Then the business days touched are
     summed again. */
  K.saveSales = async function (byCal) {
    const cals = Object.keys(byCal).sort(), merged = {}, touched = {};
    for (const c of cals) {
      const fresh = byCal[c].slice().sort((a, b) => String(a[0]).localeCompare(String(b[0])));
      const lo = String(fresh[0][0]), hi = String(fresh[fresh.length - 1][0]);
      /* What the new lines take the place of. Where the lines carry Hype's bill numbers, a bill is replaced as a
         whole and every other bill of the day is kept: Hype lists a bill under the day it was closed, so the
         lines of one day can arrive in two readings (most with their own day, a bill closed after midnight or
         days later with a later one), and neither may wipe the other. Lines without bill numbers are replaced
         for the hours the new ones cover, as a file of one evening always was. */
      const numbered = fresh.every((r) => /^\d+$/.test(String(r[1]))), mine = {};
      fresh.forEach((r) => { mine[String(r[1])] = 1; });
      const old = (await calRows(c)).filter((r) => (numbered ? !mine[String(r[1])] : String(r[0]) < lo || String(r[0]) > hi));
      merged[c] = old.concat(fresh).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
      await K.db.doc('hypesales/' + c).set({ day: c, at: Date.now(), by: K.myName(), n: merged[c].length, json: JSON.stringify(merged[c]) });
      touched[c] = 1; touched[prevDay(c)] = 1;
    }
    const get = async (c) => merged[c] || (merged[c] = await calRows(c));
    const out = [];
    for (const b of Object.keys(touched).sort()) {
      const rows = bizRows(await get(b), await get(nextDay(b)));
      delete D.rows[b];
      if (!rows.length) { if (D.days[b]) { delete D.days[b]; await K.db.doc('hypedays/' + b).delete(); } continue; }
      const s = K.summarise(b, rows), doc = packDay(s);
      D.days = Object.assign({}, D.days, { [b]: openDay(doc) });
      await K.db.doc('hypedays/' + b).set(doc);
      out.push(b);
    }
    K.refresh(true);
    return out;
  };
  /* sum every day again from its lines: after the turn-over hour changes */
  K.rebuildDays = async function () {
    const snap = await K.db.collection('hypesales').get(), cal = {};
    snap.docs.forEach((x) => { cal[x.id] = parseRows(x.data()); });
    const biz = {};
    Object.keys(cal).forEach((c) => { biz[c] = 1; biz[prevDay(c)] = 1; });
    let n = 0;
    for (const b of Object.keys(biz).sort()) {
      const rows = bizRows(cal[b] || [], cal[nextDay(b)] || []);
      if (!rows.length) { if (D.days[b]) await K.db.doc('hypedays/' + b).delete(); continue; }
      await K.db.doc('hypedays/' + b).set(packDay(K.summarise(b, rows)));
      n++;
    }
    D.rows = {};
    return n;
  };
  /* Summaries made before the hotel's breakfast was counted are summed again from their lines: once, by the first
     device of someone who may write that opens the office after the update. A device that has tried does not try
     again, so a day whose lines are gone does not set this off every time. */
  let upgraded = false;
  K.upgradeDays = function () {
    if (upgraded || K.demo || !D.daysLoaded || !D.officeLoaded || !K.canEdit()) return;
    if (!Object.keys(D.days).some((k) => D.days[k].x.v < K.SUMV)) return;
    upgraded = true;
    /* at most once a day on a device: an old page left open somewhere may still save a day the old way */
    const mark = K.SUMV + ':' + K.day(0);
    let tried = '';
    try { tried = localStorage.getItem('officeSumV') || ''; } catch (e) { /* no storage: once a visit then */ }
    if (tried === mark) return;
    K.rebuildDays().then(() => { try { localStorage.setItem('officeSumV', mark); } catch (e) { /* as above */ } K.refresh(true); }, () => { /* no connection: the next visit tries again */ });
  };
  K.deleteDay = async function (ds) {
    /* the business day's lines sit in two calendar days: each keeps what belongs to its other business day */
    const own = (await calRows(ds)).filter((r) => String(r[0]) < cut()), nx = (await calRows(nextDay(ds))).filter((r) => String(r[0]) >= cut());
    const put = (c, rows) => (rows.length ? K.db.doc('hypesales/' + c).set({ day: c, at: Date.now(), by: K.myName(), n: rows.length, json: JSON.stringify(rows) }) : K.db.doc('hypesales/' + c).delete());
    await put(ds, own); await put(nextDay(ds), nx);
    await K.db.doc('hypedays/' + ds).delete();
    const next = Object.assign({}, D.days); delete next[ds]; D.days = next; delete D.rows[ds];
    K.refresh(true);
  };

  /* ---------- settings, the food-or-drink list, what a bottle costs ---------- */
  const asJson = (o) => ({ json: JSON.stringify(o), at: Date.now(), by: K.myName() });
  K.saveOffice = function (patch) {
    D.office = Object.assign({}, D.office, patch);
    K.refresh(true);
    return K.db.doc('bosettings/main').set(Object.assign({}, D.office, { at: Date.now() })).catch(K.writeFailed);
  };
  K.saveKinds = function (map) { D.kinds = map; K.refresh(true); return K.db.doc('bosettings/articles').set(asJson(map)).catch(K.writeFailed); };
  K.saveCosts = function (map) { D.costs = map; K.refresh(true); return K.db.doc('bosettings/costs').set(asJson(map)).catch(K.writeFailed); };
  K.saveImportMaps = function (map) { D.importMaps = map; return K.db.doc('bosettings/import').set(asJson(map)).catch(K.writeFailed); };
  /* what one bottle costs to buy, without VAT; 0 when nobody has said */
  K.costOf = (w) => +D.costs[w.id] || 0;
  K.stockValue = function (list) {
    let v = 0, known = 0, n = 0;
    (list || K.takeList()).forEach((w) => { const s = K.stockOf(w.id), c = K.costOf(w); if (s == null) return; n++; if (c) { known++; v += Math.max(0, s) * c; } });
    return { value: v, counted: n, priced: known };
  };

  /* ---------- what was bought ---------- */
  K.savePurchase = function (p) {
    const id = p.id || K.uid(), doc = { date: p.date, supplier: String(p.supplier || '').trim(), kind: p.kind || 'food', amount: K.cents(p.amount), note: String(p.note || '').trim(), at: Date.now(), by: K.myName() };
    D.purchases = D.purchases.filter((x) => x.id !== id).concat([Object.assign({ id: id }, doc)]);
    K.refresh(true);
    return K.db.doc('purchases/' + id).set(doc).catch(K.writeFailed);
  };
  K.deletePurchase = function (id) {
    D.purchases = D.purchases.filter((x) => x.id !== id);
    K.refresh(true);
    return K.db.doc('purchases/' + id).delete().catch(K.writeFailed);
  };
  K.bought = function (from, to) {
    const o = { food: 0, drink: 0, other: 0, n: 0 };
    D.purchases.forEach((p) => { if (p.date >= from && p.date <= to) { o[p.kind === 'drink' || p.kind === 'other' ? p.kind : 'food'] += +p.amount || 0; o.n++; } });
    return o;
  };
  K.suppliersBought = () => { const o = []; D.purchases.forEach((p) => { if (p.supplier && !o.includes(p.supplier)) o.push(p.supplier); }); K.suppliers().forEach((s) => { if (!o.includes(s)) o.push(s); }); return o.sort((a, b) => a.localeCompare(b)); };

  /* ---------- inventory: what a finished count found, kept for the cost sums ---------- */
  /* The count itself is the floor book's (start, count, finish). When one is finished, the first manager to open
     the back office keeps a copy of it here with what each bottle cost that day: two of them, with what was bought
     in between, give the real beverage cost. */
  K.snapCount = function () {
    const t = D.take;
    if (!t || !t.done || !K.canEdit() || !D.winesLoaded || !D.countsLoaded || !D.cellarLoaded || !D.officeLoaded) return;
    const id = String(t.at);
    if (D.counts.some((c) => c.id === id) || K.snapCount.busy === id) return;
    K.snapCount.busy = id;
    const rows = [];
    K.takeList().forEach((w) => { const c = D.cellar[w.id]; if (c && c.at >= t.at) rows.push([w.id, w.stockOnly ? w.name : K.wineTitle(w), w.colour, +c.n || 0, K.costOf(w), c.was == null ? null : c.was, c.sold == null ? null : c.sold]); });
    if (!rows.length) return;
    const doc = { at: t.at, done: t.done, name: t.name || '', endName: t.endName || '', n: rows.length, json: JSON.stringify(rows), saved: Date.now() };
    D.counts = D.counts.concat([openCount(Object.assign({ id: id }, doc))]);
    K.db.doc('bocounts/' + id).set(doc).catch(K.writeFailed);
  };
  function openCount(doc) {
    let rows = [];
    try { rows = JSON.parse(doc.json || '[]'); } catch (e) { rows = []; }
    return { id: doc.id, at: +doc.at || 0, done: +doc.done || 0, name: doc.name || '', endName: doc.endName || '', rows: Array.isArray(rows) ? rows : [] };
  }
  /* what a kept count is worth: each bottle at its cost that day, or today's cost where none was known then */
  K.countValue = function (c) {
    let v = 0, priced = 0;
    c.rows.forEach((r) => { const cost = +r[4] || +D.costs[r[0]] || 0; if (cost) { priced++; v += (+r[3] || 0) * cost; } });
    return { value: v, priced: priced, n: c.rows.length };
  };

  /* ---------- events: the kitchen's calendar, with the front of house's side and the money ---------- */
  K.isLive = (e) => e.status !== 'cancelled';
  K.eventsOn = (ds) => D.events.filter((e) => e.date === ds);
  K.upcomingEvents = () => { const t = K.day(0); return D.events.filter((e) => e.date >= t).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || ''))); };
  K.EVENT_FIELDS = ['title', 'date', 'time', 'kind', 'guests', 'contact', 'phone', 'status', 'area', 'floorNotes', 'drinks'];
  /* A new event is written whole, with the empty food and prep lists the kitchen book expects. An event that is
     already there only has the office's fields changed, so the kitchen's dishes and prep tasks are never touched. */
  K.saveEvent = function (id, f) {
    const have = D.events.find((x) => x.id === id), patch = { updated: Date.now() };
    K.EVENT_FIELDS.forEach((k) => { patch[k] = String(f[k] == null ? '' : f[k]).trim(); });
    if (have) {
      D.events = D.events.map((x) => (x.id === id ? Object.assign({}, x, patch) : x));
      K.refresh(true);
      return K.db.doc('events/' + id).update(patch).then(() => K.toast('Event saved'), K.writeFailed);
    }
    const body = Object.assign({ cooks: '', when: '', before: '', menu: '', notes: '', dishes: [], tasks: [], created: Date.now(), source: 'office' }, patch);
    D.events = D.events.concat([Object.assign({ id: id }, body)]);
    K.refresh(true);
    return K.db.doc('events/' + id).set(body).then(() => K.toast('Event saved. The kitchen and the floor see it too.'), K.writeFailed);
  };
  K.deleteEvent = function (id) {
    D.events = D.events.filter((x) => x.id !== id);
    const m = Object.assign({}, D.money); delete m[id]; D.money = m;
    K.refresh(true);
    K.db.doc('evmoney/' + id).delete().catch(() => {});
    return K.db.doc('events/' + id).delete().then(() => K.toast('Event deleted'), K.writeFailed);
  };
  K.saveMoney = function (id, m) {
    const doc = { price: K.cents(m.price), total: K.cents(m.total), deposit: K.cents(m.deposit), paid: !!m.paid, note: String(m.note || '').trim(), at: Date.now(), by: K.myName() };
    D.money = Object.assign({}, D.money, { [id]: doc });
    return K.db.doc('evmoney/' + id).set(doc).catch(K.writeFailed);
  };
  /* what an event is worth: the agreed total, or the price per guest times the guests */
  K.eventWorth = function (e) { const m = D.money[e.id]; if (!m) return 0; return +m.total || (+m.price || 0) * (parseInt(e.guests, 10) || 0); };

  /* ---------- write errors ---------- */
  K.writeFailed = function (e) {
    if (e && e.code === 'viewer') { K.toast('View only: nothing is changed.'); K.refresh(true); return; }
    if (e && e.code === 'invalid_argument') { K.toast('Not saved: this needs a manager, or the new database rules are not published yet.', { tone: 'bad' }); K.refresh(true); }
    else if (e && e.code === 'quota_exceeded') K.toast('The database is full for today. Try again tomorrow.', { tone: 'bad' });
    else K.toast('Not saved. Check your connection and try again.', { tone: 'bad' });
  };

  /* ---------- live data ---------- */
  /* the day summaries: four months to start with, more when a longer period is asked for */
  let daysUnsub = null;
  K.watchDays = function (span) {
    if (!K.db || (D.span && span <= D.span)) return;
    D.span = span;
    if (daysUnsub) daysUnsub();
    daysUnsub = K.db.collection('hypedays').where('day', '>=', K.day(-span)).onSnapshot((s) => {
      const m = {};
      s.docs.forEach((x) => { const d = openDay(Object.assign({ id: x.id }, x.data() || {})); m[d.day] = d; });
      D.days = m; D.daysLoaded = true;
      /* sales read on another device: the stock is summed again */
      if (K.pourSoon) K.pourSoon(true);
      K.upgradeDays();
      K.refresh();
    }, (e) => { D.denied = D.denied || (e && e.code === 'invalid_argument'); D.daysLoaded = true; K.refresh(); });
  };
  let subscribed = false;
  K.subscribe = function () {
    /* someone who is not a manager gets no data at all: the page only tells them so */
    if (subscribed || !K.officeOK()) { D.loaded = true; K.refresh(true); return; }
    subscribed = true;
    const db = K.db;
    const list = (coll, fn, q) => (q || db.collection(coll)).onSnapshot((s) => { fn(s.docs.map((x) => Object.assign(K.clone(x.data() || {}), { id: x.id }))); K.refresh(); }, (e) => { D.denied = D.denied || (e && e.code === 'invalid_argument'); K.refresh(); });
    const byId = (l) => { const m = {}; l.forEach((x) => { m[x.id] = x; }); return m; };
    const json = (doc, d) => { try { return JSON.parse((doc && doc.json) || 'null') || d; } catch (e) { return d; } };
    D.loaded = true;
    /* the floor's drinks, bottle counts and the read of Hype's stock */
    list('wines', (l) => { D.wines = l.map(K.normWine); D.winesLoaded = true; if (K.pourSoon) K.pourSoon(); });
    list('cellar', (l) => { D.cellar = byId(l); D.cellarLoaded = true; K.snapCount(); if (K.pourSoon) K.pourSoon(); });
    list('cellarmoves', (l) => { D.moves = l; }, db.collection('cellarmoves').where('at', '>=', Date.now() - 92 * 86400000));
    list('fohsettings', (l) => {
      const m = byId(l);
      D.take = m.stocktake || null;
      /* the tasting menu, for the wines its pairing pours (opours.js) */
      D.tasting = m.tasting || null;
      D.hypeUrl = (m.hype && m.hype.url) || '';
      if (m.hypestock && (!D.hypeStock || (m.hypestock.at || 0) >= (D.hypeStock.at || 0))) K.setHypeStock(m.hypestock);
      /* what the sales have taken off since each count: a fresher sum made in this tab is not replaced by an older saved one */
      if (!D.sold || !m.sold || (+m.sold.at || 0) >= D.sold.at) K.setSold(m.sold || null);
      D.settingsLoaded = true;
      K.snapCount();
      if (K.pourSoon) K.pourSoon();
    });
    /* the kitchen's events */
    list('events', (l) => { D.events = l; D.eventsLoaded = true; });
    /* the office's own */
    K.watchDays(125);
    list('bosettings', (l) => {
      const m = byId(l);
      D.office = Object.assign({}, DEF, m.main || {});
      delete D.office.id;
      D.kinds = json(m.articles, {}); D.costs = json(m.costs, {}); D.importMaps = json(m.import, {}); D.pours = json(m.pours, {});
      D.officeLoaded = true;
      if (K.pourSoon) K.pourSoon();
      K.upgradeDays();
      /* the Refresh request and the restaurant computer's answer (osync.js) */
      if (K.setHypeSync) K.setHypeSync(m.hypesync);
      if (K.demoStation) K.demoStation();
      K.snapCount();
    });
    list('purchases', (l) => { D.purchases = l; }, db.collection('purchases').where('date', '>=', K.day(-800)));
    list('bocounts', (l) => { D.counts = l.map(openCount).sort((a, b) => a.at - b.at); D.countsLoaded = true; K.snapCount(); });
    list('evmoney', (l) => { D.money = byId(l); });
  };
  K.resubscribe = function () { if (!subscribed && K.db && K.officeOK()) K.subscribe(); };
  K.subscribeBugs = function () { /* the kitchen book keeps the problem reports */ };
})();
