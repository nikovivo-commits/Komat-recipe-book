/* Events: the house's event calendar, as the floor sees it. The same events (the `events` collection, read as
   they change): this week at a glance, tonight's event first, a month calendar, and what is coming up with the
   date, the time, how many guests, who booked, the food and the notes. The floor reads here. A booking is taken
   in the back office, which also writes what the floor has to know (where they sit, how the evening runs, the
   drinks agreed); the kitchen book adds the food. The money of an event is never shown here. */
(function () {
  'use strict';
  const K = window.K, h = K.h, D = K.D, ui = K.ui;
  /* the demo has no kitchen behind it: three sample events around today */
  let demo = null;
  const sample = () => demo || (demo = [
    { id: 'demo-e1', date: K.day(0), time: '19:00 welcome drink · 19:30 dinner · 22:00 cake', title: 'Birthday dinner', kind: 'Private dinner', guests: '18', contact: 'Maria P.', status: 'confirmed',
      dishes: [{ name: 'Tasting menu', qty: '16' }, { name: 'Vegan tasting menu', qty: '2' }], menu: 'Wine pairing for 12. Their own cake: plates and candles at 22:00.', notes: 'One guest with a nut allergy, seat 4.',
      phone: '+359 88 000 0000', area: 'The long table by the window', floorNotes: 'One bill, paid by the host. Two children: high chairs.', drinks: 'A glass of sparkling on arrival, then the wine pairing.' },
    { id: 'demo-e2', date: K.day(3), time: '09:00–11:00', title: 'Company breakfast', kind: 'Breakfast event', guests: '40', contact: 'Office of Ivanov & Co', status: 'confirmed',
      dishes: [{ name: 'Shakshuka', qty: '40' }, { name: 'Banitsa', qty: '40' }], menu: 'Coffee and juice on the tables from 08:45.', notes: '' },
    { id: 'demo-e3', date: K.day(9), time: '20:00', title: 'Wine club evening', kind: 'Group', guests: '24', contact: '', status: 'pending', dishes: [], menu: 'Five Bulgarian wines, each with a small plate.', notes: '' },
  ]);
  const all = () => (K.demo && !D.events.length ? sample() : D.events);
  const isLive = (e) => e.status !== 'cancelled';
  const on = (ds) => all().filter((e) => e.date === ds);
  const upcoming = () => { const t = K.day(0); return all().filter((e) => e.date >= t).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || ''))); };
  const countdown = (e) => { const d = K.daysUntil(e.date); return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : d > 1 ? 'In ' + d + ' days' : K.prettyDate(e.date, { day: 'numeric', month: 'short' }); };
  const dishesOf = (e) => (Array.isArray(e.dishes) ? e.dishes.filter((d) => d && d.name) : []);
  const guestsOf = (e) => (e.guests ? (String(e.guests) === '1' ? '1 guest' : e.guests + ' guests') : '');
  K.floorEvents = all;
  K.eventsTonight = () => on(K.day(0)).filter(isLive);

  function eventCard(e) {
    const d = K.daysUntil(e.date), dishes = dishesOf(e);
    const when = [countdown(e), d > 1 ? K.prettyDate(e.date, { weekday: 'short', day: 'numeric', month: 'short' }) : '', e.time || ''].filter(Boolean);
    const card = h('article', { class: 'evt card' + (d === 0 ? ' today' : d > 0 && d <= 3 ? ' soon' : '') + (e.status === 'cancelled' ? ' cancelled' : '') },
      h('div', { class: 'evt-head' },
        h('div', { class: 'evt-when-box' }, h('span', { class: 'evt-day mono' }, String(K.parseYmd(e.date).getDate())), h('span', { class: 'evt-mon' }, K.prettyDate(e.date, { month: 'short' }))),
        h('div', { class: 'evt-txt' },
          h('span', { class: 'evt-when' }, when.map((x, i) => [i ? ' · ' : '', x])),
          h('h3', { class: 'evt-title' }, e.title || 'Event'),
          h('span', { class: 'evt-meta' }, [e.kind, guestsOf(e), e.contact].filter(Boolean).map((x, i) => [i ? ' · ' : '', x])),
          e.status === 'cancelled' || e.status === 'pending' ? h('span', { class: 'evt-badges' },
            e.status === 'cancelled' ? h('span', { class: 'ebadge bad' }, 'Cancelled') : null,
            e.status === 'pending' ? h('span', { class: 'ebadge warn' }, 'Awaiting confirmation') : null) : null)));
    /* what the back office wrote for the floor: where they sit, how it runs, the drinks agreed, a number to call */
    if (e.area) card.append(h('div', { class: 'evt-block' }, h('span', { class: 'label' }, 'Where'), h('p', { class: 'prose' }, e.area)));
    if (e.floorNotes) card.append(h('div', { class: 'evt-block' }, h('span', { class: 'label' }, 'For the floor'), h('p', { class: 'prose' }, e.floorNotes)));
    if (e.drinks) card.append(h('div', { class: 'evt-block' }, h('span', { class: 'label' }, 'Drinks agreed'), h('p', { class: 'prose' }, e.drinks)));
    if (e.phone) card.append(h('div', { class: 'evt-block' }, h('span', { class: 'label' }, 'Booked by'),
      h('p', { class: 'prose' }, e.contact ? e.contact + ' · ' : '', h('a', { class: 'linkish', href: 'tel:' + String(e.phone).replace(/[^\d+]/g, '') }, e.phone))));
    if (dishes.length) card.append(h('div', { class: 'evt-block' }, h('span', { class: 'label' }, 'Food'),
      h('ul', { class: 'evt-dishes' }, dishes.map((x) => h('li', null, h('span', null, x.name), x.qty ? h('span', { class: 'muted' }, ' · ', x.qty + ' portions') : null)))));
    if (e.menu) card.append(h('div', { class: 'evt-block' }, h('span', { class: 'label' }, 'Menu notes'), h('p', { class: 'prose' }, e.menu)));
    if (e.notes) card.append(h('div', { class: 'evt-block' }, h('span', { class: 'label' }, 'Notes'), h('p', { class: 'prose' }, e.notes)));
    if (e.emailNotes) card.append(h('details', { class: 'evt-block' }, h('summary', { class: 'label' }, 'From the booking email'), h('p', { class: 'prose' }, e.emailNotes)));
    return card;
  }

  function calendar() {
    const ym = ui.calMonth || K.day(0).slice(0, 7), p = ym.split('-'), first = new Date(+p[0], +p[1] - 1, 1);
    const start = K.mondayOf(first), today = K.day(0), sel = ui.calSel || '';
    const weeks = Math.ceil(((first.getDay() + 6) % 7 + new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) / 7);
    const shift = (n) => { const d = new Date(first.getFullYear(), first.getMonth() + n, 1); ui.calMonth = K.ymd(d).slice(0, 7); ui.calSel = ''; K.render(); };
    const cells = [], dow = [];
    for (let i = 0; i < weeks * 7; i++) cells.push(K.addDays(start, i));
    for (let i = 0; i < 7; i++) dow.push(K.addDays(start, i).toLocaleDateString(K.locale || 'en-GB', { weekday: 'narrow' }));
    return h('section', { class: 'cal card' },
      h('div', { class: 'cal-head' },
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Previous month', onclick: () => shift(-1) }, K.icon('back')),
        h('h2', null, first.toLocaleDateString(K.locale || 'en-GB', { month: 'long', year: 'numeric' })),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Next month', onclick: () => shift(1) }, K.icon('next'))),
      h('div', { class: 'cal-grid' }, dow.map((x) => h('span', { class: 'cal-dow' }, x)),
        cells.map((d) => {
          const ds = K.ymd(d), ev = on(ds).filter(isLive), out = d.getMonth() !== first.getMonth();
          return h('button', { type: 'button', class: 'cal-day' + (out ? ' out' : '') + (ds === today ? ' today' : '') + (ds === sel ? ' sel' : '') + (ev.length ? ' has' : ''),
            'aria-pressed': ds === sel ? 'true' : 'false', onclick: () => { ui.calSel = ds === sel ? '' : ds; K.render(); } },
          h('span', { class: 'cal-n mono' }, String(d.getDate())),
          ev.slice(0, 2).map((e) => h('span', { class: 'cal-ev' }, e.title || 'Event')),
          ev.length > 2 ? h('span', { class: 'cal-ev more' }, '+' + (ev.length - 2)) : null);
        })));
  }
  /* this week as seven buttons: today ringed, a dot under days with an event */
  function weekStrip() {
    const mon = K.mondayOf(K.kitchenNow()), today = K.day(0), sel = ui.calSel || '';
    return h('div', { class: 'wkstrip', role: 'group', 'aria-label': 'This week' }, Array.from({ length: 7 }, (_, i) => {
      const d = K.addDays(mon, i), ds = K.ymd(d), n = on(ds).filter(isLive).length;
      return h('button', { type: 'button', class: 'wk' + (ds === today ? ' today' : '') + (ds === sel ? ' sel' : ''), 'aria-pressed': ds === sel ? 'true' : 'false',
        onclick: () => { ui.calSel = ds === sel ? '' : ds; ui.calMonth = ds.slice(0, 7); K.render(); } },
        h('span', { class: 'wk-d' }, d.toLocaleDateString(K.locale || 'en-GB', { weekday: 'short' })), h('b', { class: 'mono' }, String(d.getDate())), h('i', { class: n ? 'on' : '' }));
    }));
  }
  /* tonight's event first: how many, and the run of the evening read out of its time line */
  function tonightHero(e) {
    const times = [], re = /(\d{1,2})[:.](\d{2})\s*([^·,;|\d]*)/g;
    let m;
    while ((m = re.exec(e.time || ''))) times.push({ t: m[1].padStart(2, '0') + ':' + m[2], what: m[3].replace(/[–-]\s*$/, '').trim() });
    return h('section', { class: 'tnhero' },
      h('p', { class: 'tnh-kick mono' }, 'Today'),
      h('h2', { class: 'tnh-title' }, e.title || 'Event'),
      h('p', { class: 'tnh-meta' }, [guestsOf(e), e.kind || '', e.status === 'pending' ? 'Awaiting confirmation' : ''].filter(Boolean).map((x, i) => [i ? ' · ' : '', x])),
      times.length ? h('ol', { class: 'tnh-line' }, times.map((x) => h('li', null, h('b', { class: 'mono' }, x.t), x.what ? ' ' + x.what : ''))) : e.time ? h('p', { class: 'tnh-meta' }, e.time) : null,
      h('button', { class: 'btn light wide', type: 'button', onclick: () => { ui.calSel = e.date; ui.calMonth = e.date.slice(0, 7); K.render(); } }, 'Open the event', K.icon('next')));
  }
  K.V.events = function () {
    const up = upcoming().filter(isLive), sel = ui.calSel;
    const body = h('div', { class: 'page' });
    body.append(K.pageHead('Events', up.length ? (up.length === 1 ? '1 coming up' : up.length + ' coming up') : 'Groups, breakfast events and private dinners', null, '', 'events-head'));
    const w = h('div', { class: 'wrap events' });
    body.append(w);
    w.append(weekStrip());
    const tonight = K.eventsTonight()[0];
    if (tonight && !sel) w.append(tonightHero(tonight));
    const grid = h('div', { class: 'events-grid' });
    w.append(grid);
    grid.append(h('div', null, calendar()));
    const list = h('div', { class: 'evlist' });
    grid.append(list);
    if (sel) {
      const evs = on(sel);
      list.append(h('div', { class: 'block-top' }, h('h2', { class: 'block-title' }, K.prettyDate(sel)), h('button', { class: 'link-btn', type: 'button', onclick: () => { ui.calSel = ''; K.render(); } }, 'Show all coming up')));
      if (!evs.length) list.append(h('p', { class: 'none' }, 'No events this day.'));
      evs.forEach((e) => list.append(eventCard(e)));
    } else {
      list.append(h('h2', { class: 'block-title' }, 'Coming up'));
      const coming = upcoming();
      if (!coming.length) list.append(h('p', { class: 'none' }, 'No events booked yet. They show up here as soon as the kitchen adds them.'));
      coming.forEach((e) => list.append(eventCard(e)));
      const past = all().filter((e) => e.date < K.day(0) && e.date >= K.day(-30)).sort((a, b) => b.date.localeCompare(a.date));
      if (past.length) list.append(h('details', { class: 'past' }, h('summary', null, 'Last 30 days', ' · ' + past.length), past.map(eventCard)));
    }
    w.append(h('p', { class: 'hint ev-from' }, 'Events are booked in the back office; the kitchen adds the food in the kitchen book.'));
    return { body: body };
  };
})();
