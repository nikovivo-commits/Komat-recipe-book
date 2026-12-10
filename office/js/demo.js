/* The demo (office/?demo): a back office filled with made-up numbers, so every page can be tried before the real
   files are brought in. The drinks and the dishes are the printed menu that comes with the floor book; the sales,
   the waiters, the deliveries, the suppliers and the events are invented here and are nobody's real figures.
   It is rebuilt every day from the date, so "yesterday" in the demo is always yesterday. */
(function () {
  'use strict';
  const K = window.K;
  /* the same numbers for the same day, on every phone */
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const hash = (s) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; };
  const pad = (n) => String(n).padStart(2, '0');
  const price = (v) => { const n = parseFloat(String(v || '').replace(',', '.')); return n > 0 ? n : 0; };
  const WAITERS = [['Mila', 1.25, 1.2], ['Boris', 0.9, 1.0], ['Yana', 1.1, 1.1], ['Petar', 0.8, 0.9], ['Elena', 1.0, 1.0], ['Dara', 1.05, 0.8]];   /* name, how well they sell drinks, how many tables they take */
  const DAYS = 120, BASE = [20, 24, 28, 34, 50, 56, 32];   /* bills on a usual Monday … Sunday */
  /* what the hotel's guests are given in the morning, with no price */
  const BREAKFAST = [['Breakfast plate', 'Breakfast'], ['Omelette', 'Breakfast'], ['Yoghurt and granola', 'Breakfast'], ['Eggs on toast', 'Breakfast'], ['Breakfast coffee', 'Breakfast'], ['Breakfast tea', 'Breakfast'], ['Breakfast juice', 'Breakfast'], ['Pastry basket', 'Breakfast']];

  K.demoSeed = function (docs, house) {
    const R0 = rng(20260101), now = Date.now(), day = (n) => K.day(n);
    const wines = [], stockIds = [];
    Object.keys(house.docs || {}).forEach((p) => {
      if (p.indexOf('wines/') !== 0) return;
      const d = house.docs[p], id = p.slice(6);
      /* only what the stock and the costs need: the long texts stay in the floor book */
      const w = { name: d.name, producer: d.producer || '', vintage: d.vintage || '', colour: d.colour, style: d.style || '', glassPrice: d.glassPrice || '', bottlePrice: d.bottlePrice || '', measure: d.measure || '', glassCl: d.glassCl || (d.colour === 'sweet' ? 7.5 : ''), size: d.size || '', par: d.par == null ? 3 : d.par, order: d.order || 0, nostock: !!d.nostock, country: d.country || '', region: d.region || '' };
      docs[p] = w;
      const n = K.normWine(Object.assign({ id: id }, w));
      wines.push(n);
      if (!n.nostock && !n.off) stockIds.push(id);
    });
    const byId = {}; wines.forEach((w) => { byId[w.id] = w; });

    /* ---------- what is on sale ---------- */
    const food = { Mezze: [], Starters: [], Mains: [], Finish: [] };
    (house.menu || []).forEach((m) => { const p = price(m.price); if (p && food[m.section]) food[m.section].push({ name: m.en || m.menuName, price: p, cat: 'Food' }); });
    if (!food.Mains.length) { food.Mezze.push({ name: 'Hummus', price: 11, cat: 'Food' }); food.Starters.push({ name: 'Grilled octopus', price: 17, cat: 'Food' }); food.Mains.push({ name: 'Lamb shoulder', price: 28, cat: 'Food' }); food.Finish.push({ name: 'Baklava', price: 11, cat: 'Food' }); }
    const isWine = (w) => ['red', 'white', 'rose', 'orange', 'sparkling', 'sweet'].includes(w.colour);
    const bottles = wines.filter((w) => isWine(w) && price(w.bottlePrice)).map((w) => ({ name: K.wineTitle(w), price: price(w.bottlePrice), cat: 'Wine' }));
    const glasses = wines.filter((w) => isWine(w) && price(w.glassPrice)).map((w) => ({ name: K.wineTitle(w) + ' (glass)', price: price(w.glassPrice), cat: 'Wine' }));
    const of = (cols, cat) => wines.filter((w) => cols.includes(w.colour) && price(w.glassPrice)).map((w) => ({ name: w.name, price: price(w.glassPrice), cat: cat }));
    const spirits = of(['spirit', 'liqueur'], 'Spirits'), beers = of(['beer'], 'Beer'), softs = of(['soft'], 'Soft drinks'), hots = of(['hot'], 'Coffee and tea');
    if (!glasses.length && bottles.length) bottles.slice(0, 6).forEach((b) => glasses.push({ name: b.name + ' (glass)', price: Math.round(b.price / 4.5), cat: 'Wine' }));
    /* cheaper bottles sell more often; a few favourites sell most */
    const weigh = (list) => { const fav = rng(hash('fav' + list.length)); return list.map((x) => ({ x: x, w: (1 / Math.pow(x.price, 0.7)) * (fav() < 0.15 ? 4 : 1) })); };
    const pools = { Mezze: weigh(food.Mezze), Starters: weigh(food.Starters), Mains: weigh(food.Mains), Finish: weigh(food.Finish), bottles: weigh(bottles), glasses: weigh(glasses), spirits: weigh(spirits), beers: weigh(beers), softs: weigh(softs), hots: weigh(hots) };
    const pick = (pool, r) => { if (!pool.length) return null; let t = 0; pool.forEach((p) => { t += p.w; }); let v = r() * t; for (const p of pool) { v -= p.w; if (v <= 0) return p.x; } return pool[pool.length - 1].x; };
    const count = (mean, r) => { let n = Math.floor(mean); if (r() < mean - n) n++; return n; };

    /* ---------- one business day of bills ---------- */
    function dayRows(ds, idx) {
      const r = rng(hash(ds)), wd = (K.parseYmd(ds).getDay() + 6) % 7, rows = [];
      const trend = 0.9 + 0.18 * (idx / DAYS), bills = Math.max(6, Math.round(BASE[wd] * trend * (0.85 + r() * 0.3)));
      /* who is on: three on a weekday, four at the weekend, turning through the team */
      const team = WAITERS.map((w, i) => ({ w: w, k: (hash(ds + i) % 1000) / 1000 })).sort((a, b) => a.k - b.k).slice(0, wd >= 4 ? 4 : 3).map((x) => x.w);
      for (let b = 0; b < bills; b++) {
        const lunch = r() < 0.28, big = r() < (wd >= 4 ? 0.035 : 0.015) && !lunch;
        const c = r(), covers = big ? 8 + Math.floor(r() * 7) : c < 0.08 ? 1 : c < 0.58 ? 2 : c < 0.72 ? 3 : c < 0.92 ? 4 : 5 + Math.floor(r() * 2);
        let tw = 0; team.forEach((w) => { tw += w[2]; });
        let v = r() * tw, who = team[0]; for (const w of team) { v -= w[2]; if (v <= 0) { who = w; break; } }
        const start = lunch ? 12 * 60 + Math.floor(r() * 180) : 18 * 60 + Math.floor(Math.pow(r(), 0.8) * 300);
        const at = (late) => { const m = (start + Math.floor(late * (lunch ? 70 : 110))) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
        const id = String(20000 + idx * 100 + b), table = big ? String(30 + (b % 2)) : String(1 + Math.floor(r() * 22)), pay = big && r() < 0.3 ? 'Bank transfer' : r() < 0.73 ? 'Card' : 'Cash';
        const got = {};
        const add = (x, late) => { if (!x) return; const k = x.name; if (got[k]) { got[k][3] += 1; got[k][4] = Math.round((got[k][4] + x.price) * 100) / 100; } else { got[k] = [at(late), id, x.name, 1, x.price, who[0], '', x.cat, table, pay]; rows.push(got[k]); } };
        const many = (pool, mean, late) => { for (let i = count(mean, r); i > 0; i--) add(pick(pool, r), late + r() * 0.2); };
        const s = who[1];
        many(pools.softs, covers * 0.45, 0);
        if (!lunch || r() < 0.4) { many(pools.bottles, covers >= 2 ? covers * 0.3 * s * (lunch ? 0.4 : 1) : 0, 0.05); many(pools.glasses, covers * 0.45 * s * (lunch ? 0.6 : 1), 0.1); }
        many(pools.spirits, covers * (lunch ? 0.05 : 0.28) * s, 0.15);
        many(pools.beers, covers * 0.16, 0.05);
        many(pools.Mezze, covers * 0.55, 0.1);
        many(pools.Starters, covers * 0.5, 0.2);
        many(pools.Mains, covers * (lunch ? 0.7 : 0.88), 0.4);
        many(pools.Finish, covers * 0.33, 0.75);
        many(pools.hots, covers * (lunch ? 0.6 : 0.25), 0.85);
        /* now and then something is rung up and taken off again */
        if (r() < 0.03) { const x = pick(pools.Starters, r); if (x) { rows.push([at(0.3), id, x.name, 1, x.price, who[0], '', x.cat, table, pay]); rows.push([at(0.35), id, x.name, -1, -x.price, who[0], '', x.cat, table, pay]); } }
      }
      /* the hotel's guests have breakfast in the morning: rung up with no price, the hotel pays at the end of the
         month. Its own dice, so the evening's bills stay the same. */
      const rb = rng(hash(ds + 'breakfast')), rooms = 5 + Math.floor(rb() * 8) + (wd >= 4 ? 3 : 0);
      for (let b = 0; b < rooms; b++) {
        const m = 7 * 60 + 10 + Math.floor(rb() * 215), t = pad(Math.floor(m / 60)) + ':' + pad(m % 60), id = String(20000 + idx * 100 + 80 + b), got = {};
        for (let g = rb() < 0.3 ? 1 : 2; g > 0; g--) {
          [BREAKFAST[Math.floor(rb() * 4)], BREAKFAST[4 + Math.floor(rb() * 3)]].concat(rb() < 0.35 ? [BREAKFAST[7]] : []).forEach((x) => {
            if (got[x[0]]) got[x[0]][3] += 1; else { got[x[0]] = [t, id, x[0], 1, 0, team[0][0], 'Hotel', x[1], '', '']; rows.push(got[x[0]]); }
          });
        }
      }
      return rows.sort((a, b) => { const x = a[0] < '05:00' ? '3' + a[0] : a[0], y = b[0] < '05:00' ? '3' + b[0] : b[0]; return x.localeCompare(y); });
    }

    /* ---------- the days, summed up the way an import sums them ---------- */
    const weeks = {}, cal = {};
    for (let i = DAYS; i >= 1; i--) {
      const ds = day(-i), rows = dayRows(ds, DAYS - i), s = K.summarise(ds, rows);
      docs['hypedays/' + ds] = { day: ds, total: s.total, bills: s.bills, lines: s.lines, qty: s.qty, voids: s.voids, voidSum: s.voidSum, at: now - (i - 1) * 86400000, by: 'Demo', json: JSON.stringify(s.x) };
      /* what the week sold, to make up its deliveries from */
      const wk = K.ymd(K.mondayOf(K.parseYmd(ds))), w = weeks[wk] || (weeks[wk] = { food: 0, drink: 0, last: ds });
      rows.forEach((x) => { if (x[7] === 'Food') w.food += x[4]; else w.drink += x[4]; });
      w.last = ds;
      /* the lines themselves are kept for the last days only: enough to open a bill */
      if (i <= 4) rows.forEach((x) => { const c = x[0] < '05:00' ? K.ymd(K.addDays(K.parseYmd(ds), 1)) : ds; (cal[c] = cal[c] || []).push(x); });
    }
    Object.keys(cal).forEach((c) => { const l = cal[c].sort((a, b) => a[0].localeCompare(b[0])); docs['hypesales/' + c] = { day: c, at: now, by: 'Demo', n: l.length, json: JSON.stringify(l) }; });

    /* ---------- what a bottle costs ---------- */
    const costs = {};
    stockIds.forEach((id, i) => {
      const w = byId[id];
      if (i % 13 === 7) return;   /* a few are left without, as in life */
      const f = R0();
      if (isWine(w)) { const p = price(w.bottlePrice) || price(w.glassPrice) * 4.5; if (p) costs[id] = Math.round((p / 1.2) * (i % 17 === 3 ? 0.44 : 0.2 + f * 0.09) * 100) / 100; }
      else {
        const p = price(w.glassPrice), m = String(w.measure || '').match(/(\d+)\s*ml/i), pours = m ? (K.bottleL(w) * 1000) / +m[1] : 1;
        if (p) costs[id] = Math.round((p / 1.2) * pours * (m ? 0.16 + f * 0.1 : 0.24 + f * 0.1) * 100) / 100;
      }
    });
    docs['bosettings/costs'] = { json: JSON.stringify(costs), at: now, by: 'Demo' };
    docs['bosettings/main'] = { vat: 20, dayStart: 5, foodTarget: 30, drinkTarget: 25, at: now };

    /* ---------- deliveries: a few suppliers, every week ---------- */
    const SUP = { food: [['Green Valley Produce', 0.34], ['Balkan Fish', 0.2], ['Stara Planina Dairy', 0.16], ['Sofia Meat Co.', 0.3]], drink: [['Vinoteka Trade', 0.55], ['Spirits & Co.', 0.3], ['Craft Beer Bulgaria', 0.15]] };
    let pn = 0;
    const buy = (date, supplier, kind, amount, note) => { docs['purchases/demo' + ++pn] = { date: date, supplier: supplier, kind: kind, amount: Math.round(amount * 100) / 100, note: note || '', at: K.parseYmd(date).getTime() + 36000000, by: 'Demo' }; };
    Object.keys(weeks).sort().forEach((wk, i) => {
      const w = weeks[wk], r = rng(hash('buy' + wk)), inWeek = (n) => { const d = K.ymd(K.addDays(K.parseYmd(wk), n)); return d > w.last ? w.last : d; };
      const foodCost = (w.food / 1.2) * (0.29 + r() * 0.05), drinkCost = (w.drink / 1.2) * (0.22 + r() * 0.05);
      SUP.food.forEach((s, j) => { buy(inWeek(j % 2 ? 1 : 3), s[0], 'food', foodCost * s[1] * 0.55, 'Invoice ' + (4100 + i * 10 + j)); buy(inWeek(j % 2 ? 4 : 5), s[0], 'food', foodCost * s[1] * 0.45, 'Invoice ' + (4105 + i * 10 + j)); });
      SUP.drink.forEach((s, j) => buy(inWeek(2 + j), s[0], 'drink', drinkCost * s[1], 'Invoice ' + (7200 + i * 10 + j)));
      if (i % 2 === 0) buy(inWeek(1), 'CleanPro', 'other', 120 + r() * 80, 'Cleaning and paper');
    });

    /* ---------- the shelf: two counts, a month apart ---------- */
    const t2 = K.parseYmd(day(-6)).getTime() + 15 * 3600000, t1 = K.parseYmd(day(-34)).getTime() + 15 * 3600000;
    const n2 = {}, n1 = {};
    stockIds.forEach((id, i) => {
      const w = byId[id], f = R0();
      const n = i % 19 === 5 ? 0 : i % 11 === 4 ? Math.min(w.par || 1, 1 + Math.floor(f * 2)) : isWine(w) ? 3 + Math.floor(f * 12) : w.colour === 'beer' || w.colour === 'soft' ? 12 + Math.floor(f * 36) : 1 + Math.floor(f * 4);
      n2[id] = n; n1[id] = n;
      docs['cellar/' + id] = { n: n, at: t2 + i * 20000, by: 'demo', name: i % 2 ? 'Mila' : 'Boris' };
    });
    /* the first count is set so that what left the shelf in between comes to a believable share of the drinks sold */
    let sold = 0, bought = 0;
    Object.keys(docs).forEach((p) => {
      const d = docs[p];
      if (p.indexOf('purchases/') === 0 && d.kind === 'drink' && d.date >= day(-34) && d.date <= day(-7)) bought += d.amount;
    });
    for (let i = 34; i >= 7; i--) { const s = docs['hypedays/' + day(-i)]; if (s) { const x = JSON.parse(s.json); Object.keys(x.items).forEach((n) => { if (x.items[n][2] !== 'Food') sold += x.items[n][1]; }); } }
    let gap = (sold / 1.2) * 0.268 - bought;
    const priced = stockIds.filter((id) => costs[id]);
    for (let i = 0; gap > 0 && i < 4000 && priced.length; i++) { const id = priced[(i * 7) % priced.length]; n1[id] += 1; gap -= costs[id]; }
    const snap = (at, ns, name) => { const rows = stockIds.map((id) => [id, byId[id].stockOnly ? byId[id].name : K.wineTitle(byId[id]), byId[id].colour, ns[id], costs[id] || 0, null, null]); return { at: at - 5400000, done: at, name: name, endName: name, n: rows.length, json: JSON.stringify(rows), saved: at }; };
    docs['bocounts/' + (t1 - 5400000)] = snap(t1, n1, 'Boris');
    docs['bocounts/' + (t2 - 5400000)] = snap(t2 + stockIds.length * 20000 + 60000, n2, 'Mila');
    /* the tasting menu's pairing wines, so a pairing sold takes its pours off them */
    if (house.tasting) { const tw = {}; (house.tasting.courses || []).forEach((c, i) => { if (c.wine) tw['c' + i] = c.wine; }); docs['fohsettings/tasting'] = { welcome: house.tasting.welcome || null, wines: tw }; }
    docs['fohsettings/stocktake'] = { at: t2 - 5400000, name: 'Mila', done: t2 + stockIds.length * 20000 + 60000, endName: 'Mila', zeroed: 0 };

    /* ---------- events ---------- */
    const dish = (name, qty) => ({ name: name, link: '', qty: String(qty) });
    const main = (food.Mains[0] || { name: 'Lamb shoulder' }).name, starter = (food.Starters[0] || { name: 'Grilled octopus' }).name, sweet = (food.Finish[0] || { name: 'Baklava' }).name;
    const EV = [
      [2, 'Company dinner, Arda Tech', '19:30', 'Group', 24, 'confirmed', 'Vera Koleva', '+359 88 000 0101', 'The back room, tables 10 to 14', 'One long table. Speech at 20:15, hold the mains until it is over. Two guests are vegetarian.', 'Welcome glass of sparkling, then one white and one red chosen by us, water on the table.', [dish(starter, 24), dish(main, 22), dish(sweet, 24)], { price: 68, total: 0, deposit: 500, paid: true, note: 'Invoice to the company, rest by bank transfer' }],
      [5, 'Birthday dinner, the Petrovi family', '20:00', 'Private dinner', 12, 'confirmed', 'Ivan Petrov', '+359 88 000 0102', 'Tables 6 and 7 together', 'They bring their own cake: plates and a candle at about 22:00.', 'Open choice from the list.', [dish(starter, 12), dish(main, 12)], { price: 55, total: 0, deposit: 200, paid: false, note: '' }],
      [9, 'Wine club tasting', '18:30', 'Group', 16, 'pending', 'Sofia Wine Circle', '+359 88 000 0103', 'The bar side', 'Six wines, a short talk for each. Waiting for their final number.', 'Six tasting pours a guest, from the Bulgarian reds.', [], { price: 0, total: 960, deposit: 0, paid: false, note: 'Price agreed for the whole evening' }],
      [16, 'Team breakfast, Lumen Studio', '09:00–11:00', 'Breakfast event', 30, 'confirmed', 'Dimitar Iliev', '+359 88 000 0104', 'The whole room', 'Buffet on the bar, coffee from 8:45.', 'Filter coffee, tea, fresh juice.', [], { price: 22, total: 0, deposit: 0, paid: false, note: '' }],
      [24, 'Wedding lunch', '13:00', 'Private dinner', 42, 'confirmed', 'Maria and Georgi', '+359 88 000 0105', 'The whole restaurant', 'Closed for other guests until 18:00. Seating plan comes a week before.', 'Sparkling on arrival, two wines, an open bar until 17:00.', [dish(starter, 42), dish(main, 42), dish(sweet, 42)], { price: 0, total: 4600, deposit: 1500, paid: true, note: 'Second payment a week before' }],
      [40, 'Embassy reception', '18:00', 'Catering', 60, 'pending', 'Protocol office', '+359 88 000 0106', 'At their place', 'Finger food only; two waiters go along.', 'Their own drinks.', [], { price: 0, total: 0, deposit: 0, paid: false, note: '' }],
      [-6, 'Product launch, Nova Books', '19:00', 'Group', 35, 'confirmed', 'Kalina Stoyanova', '+359 88 000 0107', 'The whole room', 'Standing reception.', 'Two wines and a signature cocktail.', [dish(starter, 35)], { price: 0, total: 2100, deposit: 600, paid: true, note: 'Paid in full' }],
      [-20, 'Anniversary dinner', '20:00', 'Private dinner', 10, 'confirmed', 'The Dimovi family', '+359 88 000 0108', 'Table 12', '', '', [dish(main, 10)], { price: 60, total: 0, deposit: 0, paid: false, note: '' }],
      [-45, 'Tasting evening', '19:00', 'Group', 18, 'cancelled', 'A wine importer', '', '', 'Cancelled a week before.', '', [], { price: 0, total: 0, deposit: 0, paid: false, note: '' }],
    ];
    EV.forEach((e, i) => {
      const id = 'edemo' + (i + 1);
      docs['events/' + id] = { title: e[1], date: day(e[0]), time: e[2], kind: e[3], guests: String(e[4]), status: e[5], contact: e[6], phone: e[7], area: e[8], floorNotes: e[9], drinks: e[10], cooks: '', when: '', before: '', menu: i === 0 ? 'Sharing mezze to start, then plated.' : '', notes: i === 0 ? 'Two vegetarian mains.' : '', dishes: e[11], tasks: i === 0 ? [{ id: 't1', text: 'Portion the mains for the company dinner', station: 'hot', before: 1 }] : [], created: now, updated: now, source: 'office' };
      const m = e[12];
      if (m.price || m.total || m.deposit || m.note) docs['evmoney/' + id] = Object.assign({ at: now, by: 'Demo' }, m);
    });
  };
})();
