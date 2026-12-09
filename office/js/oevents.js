/* Events: one calendar for the whole house. An event is the same record in all three books: the kitchen adds the
   food and the prep list to it, the floor reads who is coming and what was promised, and the office keeps the
   booking itself and the money. The money (price, deposit) is kept apart, where only managers can read it. */
(function () {
  'use strict';
  const K = window.K, h = K.h, D = K.D, ui = K.ui, C = K.chart;
  /* the same words the kitchen book uses, so an event reads the same in both */
  const KINDS = ['Group', 'Breakfast event', 'Private dinner', 'Catering', 'Other'];
  const STATUS = [['confirmed', 'Confirmed'], ['pending', 'Awaiting confirmation'], ['cancelled', 'Cancelled']];
  const num = (v) => K.hypeTest.num(v);
  const daysTo = (ds) => Math.round((K.parseYmd(ds) - K.parseYmd(K.day(0))) / 86400000);
  const countdown = (ds) => { const d = daysTo(ds); return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : d > 1 ? 'In ' + d + ' days' : d === -1 ? 'Yesterday' : -d + ' days ago'; };
  const guests = (e) => parseInt(e.guests, 10) || 0;
  const edit = (e, date) => () => { ui.sheet = { type: 'oevent', id: e ? e.id : '', date: date || '' }; K.render(); };
  /* what is still to be paid: the worth less the deposit that has come in */
  const owing = (e) => { const m = D.money[e.id]; return m ? Math.max(0, K.eventWorth(e) - (m.paid ? +m.deposit || 0 : 0)) : 0; };

  function calendar() {
    const ym = ui.calMonth || K.day(0).slice(0, 7), p = ym.split('-'), first = new Date(+p[0], +p[1] - 1, 1);
    const start = K.mondayOf(first), today = K.day(0), sel = ui.calSel || '';
    const weeks = Math.ceil(((first.getDay() + 6) % 7 + new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) / 7);
    const shift = (n) => { const d = new Date(first.getFullYear(), first.getMonth() + n, 1); ui.calMonth = K.ymd(d).slice(0, 7); ui.calSel = ''; K.render(); };
    const cells = [];
    for (let i = 0; i < weeks * 7; i++) cells.push(K.addDays(start, i));
    return h('section', { class: 'cal card' },
      h('div', { class: 'cal-head' },
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Previous month', onclick: () => shift(-1) }, K.icon('back')),
        h('h2', null, first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Next month', onclick: () => shift(1) }, K.icon('next'))),
      h('div', { class: 'cal-grid' }, ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((x) => h('span', { class: 'cal-dow' }, x)),
        cells.map((d) => {
          const ds = K.ymd(d), ev = K.eventsOn(ds).filter(K.isLive), out = d.getMonth() !== first.getMonth();
          return h('button', { type: 'button', class: 'cal-day' + (out ? ' out' : '') + (ds === today ? ' today' : '') + (ds === sel ? ' sel' : '') + (ev.length ? ' has' : ''),
            'aria-label': K.prettyDate(ds) + (ev.length ? ', ' + ev.length + (ev.length === 1 ? ' event' : ' events') : ''), 'aria-pressed': ds === sel ? 'true' : 'false',
            onclick: () => { ui.calSel = ds === sel ? '' : ds; K.render(); } },
          h('span', { class: 'cal-n mono' }, String(d.getDate())),
          ev.slice(0, 2).map((e) => h('span', { class: 'cal-ev' + (e.status === 'pending' ? ' wait' : '') }, e.title || 'Event')),
          ev.length > 2 ? h('span', { class: 'cal-ev more' }, '+' + (ev.length - 2)) : null);
        })));
  }

  function card(e) {
    const d = daysTo(e.date), m = D.money[e.id], worth = K.eventWorth(e), dishes = (e.dishes || []).filter((x) => x && (x.name || x.link)), tasks = e.tasks || [];
    const when = countdown(e.date) + (Math.abs(d) > 1 ? ' · ' + K.prettyDate(e.date, { weekday: 'short', day: 'numeric', month: 'short' }) : '') + (e.time ? ' · ' + e.time : '');
    const block = (label, kids) => h('div', { class: 'evt-block' }, h('span', { class: 'label' }, label), kids);
    const out = h('article', { class: 'evt card' + (d === 0 ? ' today' : d > 0 && d <= 3 ? ' soon' : '') + (e.status === 'cancelled' ? ' cancelled' : '') + (d < 0 ? ' past' : '') },
      h('div', { class: 'evt-head' },
        h('div', { class: 'evt-when-box' }, h('span', { class: 'evt-day mono' }, String(K.parseYmd(e.date).getDate())), h('span', { class: 'evt-mon' }, K.prettyDate(e.date, { month: 'short' }))),
        h('div', { class: 'evt-txt' },
          h('span', { class: 'evt-when' }, when),
          h('h3', { class: 'evt-title' }, e.title || 'Event'),
          h('span', { class: 'evt-meta' }, [e.kind, e.guests ? e.guests + ' guests' : '', e.area].filter(Boolean).join(' · ')),
          e.status === 'cancelled' || e.status === 'pending' || e.source === 'email' ? h('span', { class: 'evt-badges' },
            e.status === 'cancelled' ? h('span', { class: 'ebadge bad' }, 'Cancelled') : null,
            e.status === 'pending' ? h('span', { class: 'ebadge warn' }, 'Awaiting confirmation') : null,
            e.source === 'email' ? h('span', { class: 'ebadge' }, 'From the booking email') : null) : null),
        K.canEdit() ? h('button', { class: 'btn small', type: 'button', onclick: edit(e) }, K.icon('edit'), 'Edit') : null));
    if (e.contact || e.phone) out.append(block('Booked by', h('p', { class: 'prose' }, e.contact || '', e.contact && e.phone ? ' · ' : '', e.phone ? h('a', { class: 'o-tel', href: 'tel:' + String(e.phone).replace(/[^\d+]/g, '') }, e.phone) : null)));
    /* the money: only here, never in the other two books */
    if (m && (worth || +m.deposit || m.note)) out.append(block('Money', h('div', { class: 'o-sums' },
      +m.price ? h('div', { class: 'o-sum' }, h('span', null, 'A guest'), h('b', null, K.eur(m.price, 2))) : null,
      worth ? h('div', { class: 'o-sum' }, h('span', null, +m.total ? 'Agreed' : guests(e) + ' guests'), h('b', null, K.eur(worth))) : null,
      +m.deposit ? h('div', { class: 'o-sum' }, h('span', null, 'Deposit'), h('b', null, K.eur(m.deposit), ' ', h('span', { class: 'ebadge' + (m.paid ? '' : ' warn') }, m.paid ? 'Paid' : 'Not paid yet'))) : null,
      worth && K.isLive(e) ? h('div', { class: 'o-sum total' }, h('span', null, 'Still to pay'), h('b', null, K.eur(owing(e)))) : null,
      m.note ? h('p', { class: 'prose' }, m.note) : null)));
    else if (K.canEdit() && K.isLive(e) && d >= 0) out.append(h('button', { type: 'button', class: 'linkish', onclick: edit(e) }, 'Add the price and the deposit', K.icon('next')));
    /* the rest of the card opens on a tap: a day's own events and the ones about to happen come open */
    const more = !!(e.floorNotes || e.drinks || dishes.length || e.menu || e.notes || tasks.length), isOpen = (ui.evOpen || {})[e.id] != null ? ui.evOpen[e.id] : !!ui.calSel || (d >= 0 && d <= 1);
    if (more) out.append(h('button', { type: 'button', class: 'o-more', 'aria-expanded': isOpen ? 'true' : 'false', onclick: () => { ui.evOpen = Object.assign({}, ui.evOpen, { [e.id]: !isOpen }); K.render(); } },
      [e.floorNotes || e.drinks ? 'For the floor' : '', dishes.length ? dishes.length + (dishes.length === 1 ? ' dish' : ' dishes') + ' from the kitchen' : e.menu || e.notes || tasks.length ? 'Kitchen notes' : ''].filter(Boolean).join(' · '), K.icon(isOpen ? 'up' : 'down')));
    if (more && !isOpen) { out.append(acts()); return out; }
    if (e.floorNotes || e.drinks) out.append(block('For the floor', [e.floorNotes ? h('p', { class: 'prose' }, e.floorNotes) : null, e.drinks ? h('p', { class: 'prose' }, h('b', null, 'Drinks: '), e.drinks) : null]));
    if (dishes.length || e.menu || e.notes || tasks.length) out.append(block('From the kitchen', [
      dishes.length ? h('ul', { class: 'evt-dishes' }, dishes.map((x) => h('li', null, h('span', null, x.name || 'Dish'), x.qty ? h('span', { class: 'muted' }, ' · ' + x.qty + ' portions') : null))) : null,
      e.menu ? h('p', { class: 'prose' }, e.menu) : null,
      e.notes ? h('p', { class: 'prose muted' }, e.notes) : null,
      tasks.length ? h('p', { class: 'muted' }, tasks.length + (tasks.length === 1 ? ' prep task' : ' prep tasks') + ' on the kitchen’s list') : null]));
    else if (K.isLive(e) && d >= 0) out.append(h('p', { class: 'hint' }, 'The kitchen has not added the food yet. The dishes and the prep list are set in the kitchen book.'));
    out.append(acts());
    return out;
    function acts() {
      return h('div', { class: 'evt-acts' },
        h('button', { type: 'button', class: 'btn small', onclick: () => K.copyText(brief(e)) }, K.icon('copy'), 'Copy for the team'),
        h('a', { class: 'btn small', href: '../#events' }, K.icon('kitchen'), 'In the kitchen book'));
    }
  }
  /* an event as a message for the team: no money in it */
  function brief(e) {
    const dishes = (e.dishes || []).filter((x) => x && x.name);
    return [(e.title || 'Event') + (e.status === 'pending' ? ' (awaiting confirmation)' : e.status === 'cancelled' ? ' (CANCELLED)' : ''),
      K.prettyDate(e.date) + (e.time ? ', ' + e.time : ''),
      [e.kind, e.guests ? e.guests + ' guests' : '', e.area].filter(Boolean).join(' · '),
      e.contact || e.phone ? 'Booked by: ' + [e.contact, e.phone].filter(Boolean).join(', ') : '',
      e.floorNotes ? 'Floor: ' + e.floorNotes : '', e.drinks ? 'Drinks: ' + e.drinks : '',
      dishes.length ? 'Food: ' + dishes.map((x) => x.name + (x.qty ? ' ×' + x.qty : '')).join(', ') : '', e.menu ? 'Menu: ' + e.menu : ''].filter(Boolean).join('\n');
  }

  K.V.events = function () {
    const body = h('div', { class: 'wrap page o-page' });
    const today = K.day(0), sel = ui.calSel || '';
    body.append(K.pageTop('Events', 'One calendar for the kitchen, the floor and the office',
      K.canEdit() ? h('button', { type: 'button', class: 'btn primary', onclick: edit(null, sel && sel >= today ? sel : '') }, K.icon('plus'), 'New event') : null));
    if (!D.eventsLoaded) { body.append(K.loadingBox('Loading the events')); return { body: body, solid: true }; }

    const up = K.upcomingEvents().filter(K.isLive), soon = up.filter((e) => daysTo(e.date) <= 30), wait = up.filter((e) => e.status === 'pending');
    const worth = up.reduce((s, e) => s + K.eventWorth(e), 0), unpaid = up.filter((e) => { const m = D.money[e.id]; return m && +m.deposit > 0 && !m.paid; });
    body.append(h('div', { class: 'o-tiles' },
      C.tile('Next 30 days', soon.length + (soon.length === 1 ? ' event' : ' events'), null, soon.length ? soon.reduce((s, e) => s + guests(e), 0) + ' guests' : 'Nothing booked'),
      C.tile('Booked ahead', worth ? K.eur(worth) : '–', null, worth ? up.filter((e) => K.eventWorth(e)).length + ' of ' + up.length + ' events have a price' : 'Add the prices to see it'),
      C.tile('Awaiting confirmation', String(wait.length), null, wait.length ? 'Next: ' + (wait[0].title || 'Event') + ', ' + K.shortDate(wait[0].date) : 'Every event is confirmed'),
      C.tile('Deposits not paid', String(unpaid.length), null, unpaid.length ? K.eur(unpaid.reduce((s, e) => s + (+D.money[e.id].deposit || 0), 0)) + ' to come in' : 'Nothing outstanding')));

    const cols = h('div', { class: 'o-ev' });
    body.append(cols);
    const left = h('div', { class: 'o-ev-cal' }, calendar());
    const right = h('div', { class: 'o-ev-list' });
    cols.append(left, right);
    const day = sel ? K.eventsOn(sel) : null, list = day || K.upcomingEvents();
    right.append(h('div', { class: 'block-top' }, h('h2', { class: 'block-title' }, sel ? K.prettyDate(sel) : 'Coming up'),
      sel ? h('button', { type: 'button', class: 'btn small', onclick: () => { ui.calSel = ''; K.render(); } }, 'Show everything coming up') : null));
    if (!list.length) right.append(h('div', { class: 'empty' }, h('strong', null, sel ? 'Nothing on this day' : 'No events coming up'), sel ? 'Add one here, or tap the day again to see what is coming up.' : 'A booking for a group, a private dinner, a catering: add it here and the kitchen and the floor see it at once.',
      K.canEdit() && (!sel || sel >= today) ? h('div', { class: 'btns center' }, h('button', { type: 'button', class: 'btn primary', onclick: edit(null, sel) }, K.icon('plus'), 'New event')) : null));
    else right.append(h('div', { class: 'evlist' }, list.map(card)));

    /* what has been: the last ones, and what the year's events were worth */
    if (!sel) {
      const past = D.events.filter((e) => e.date < today).sort((a, b) => b.date.localeCompare(a.date)), year = today.slice(0, 4);
      const held = past.filter((e) => K.isLive(e) && e.date.slice(0, 4) === year), heldWorth = held.reduce((s, e) => s + K.eventWorth(e), 0);
      if (past.length) right.append(h('details', { class: 'o-past', open: ui.pastOpen ? true : null, ontoggle: (ev) => { ui.pastOpen = ev.target.open; } },
        h('summary', null, h('span', { class: 'block-title' }, 'Past events'), h('span', { class: 'muted' }, held.length + ' held in ' + year + (heldWorth ? ', worth ' + K.eur(heldWorth) : ''))),
        h('div', { class: 'evlist' }, past.slice(0, ui.pastAll ? 200 : 6).map(card)),
        past.length > 6 ? h('button', { type: 'button', class: 'linkish', onclick: () => { ui.pastAll = !ui.pastAll; ui.pastOpen = true; K.render(); } }, ui.pastAll ? 'Show fewer' : 'Show all ' + past.length) : null));
    }
    return { body: body, solid: true };
  };

  /* ---------- the booking ---------- */
  K.SHEETS.oevent = function (S) {
    const have = S.id ? D.events.find((x) => x.id === S.id) : null;
    if (S.id && !have && !S.fresh) return null;
    if (!S.f) {
      const m = (have && D.money[have.id]) || {};
      const str = (v) => (+v ? String(v).replace('.', ',') : '');
      S.f = have ? { title: have.title || '', date: have.date || '', time: have.time || '', kind: have.kind || 'Group', guests: have.guests || '', contact: have.contact || '', phone: have.phone || '', status: have.status || 'confirmed', area: have.area || '', floorNotes: have.floorNotes || '', drinks: have.drinks || '' }
        : { title: '', date: S.date || K.day(0), time: '', kind: 'Group', guests: '', contact: '', phone: '', status: 'confirmed', area: '', floorNotes: '', drinks: '' };
      S.m = { price: str(m.price), total: str(m.total), deposit: str(m.deposit), paid: !!m.paid, note: m.note || '' };
    }
    const f = S.f, m = S.m;
    const inp = (label, key, attrs, hint) => K.field(label, h('input', Object.assign({ class: 'input', id: 'oe-' + key, value: f[key] || '', oninput: (ev) => { f[key] = ev.target.value; worthLine(); } }, attrs || {})), hint);
    const money = (label, key, attrs) => K.field(label, h('input', Object.assign({ class: 'input mono', id: 'oe-m-' + key, inputmode: 'decimal', value: m[key] || '', oninput: (ev) => { m[key] = ev.target.value; worthLine(); } }, attrs || {})));
    const worthText = () => { const t = num(m.total), p = num(m.price), g = parseInt(f.guests, 10) || 0; return t > 0 ? 'Worth ' + K.eur(t) + '.' : p > 0 && g ? g + ' guests × ' + K.eur(p, 2) + ' = ' + K.eur(p * g) + '.' : 'Type a price per guest, or the sum agreed for the whole event.'; };
    function worthLine() { const el = document.getElementById('oe-worth'); if (el) el.textContent = worthText(); }
    const save = (ev) => {
      ev.preventDefault();
      if (!f.title.trim()) { S.err = 'Give the event a name.'; K.render(); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) { S.err = 'Pick a date.'; K.render(); return; }
      const id = S.id || 'e' + K.uid();
      const mm = { price: num(m.price) || 0, total: num(m.total) || 0, deposit: num(m.deposit) || 0, paid: !!m.paid, note: m.note };
      ui.sheet = null; ui.calSel = f.date; ui.calMonth = f.date.slice(0, 7);
      K.saveEvent(id, f);
      if (mm.price || mm.total || mm.deposit || mm.note || D.money[id]) K.saveMoney(id, mm);
      K.render();
    };
    return K.sheet(have ? 'Edit event' : 'New event', h('form', { class: 'stack', onsubmit: save },
      inp('Name', 'title', { placeholder: 'e.g. Company dinner' }),
      h('div', { class: 'two' }, inp('Date', 'date', { type: 'date' }), inp('Time', 'time', { placeholder: 'e.g. 19:00–23:00' })),
      h('div', { class: 'two' },
        K.field('Type', K.select(KINDS.map((x) => [x, x]).concat(KINDS.includes(f.kind) || !f.kind ? [] : [[f.kind, f.kind]]), f.kind || 'Group', (v) => { f.kind = v; }), null, 'oe-kind'),
        inp('Guests', 'guests', { inputmode: 'numeric', placeholder: 'How many' })),
      K.field('Status', K.select(STATUS, f.status || 'confirmed', (v) => { f.status = v; }), 'An event awaiting confirmation shows in the other books as not sure yet.', 'oe-status'),
      h('div', { class: 'two' }, inp('Booked by', 'contact', { placeholder: 'Name or company' }), inp('Phone', 'phone', { type: 'tel', inputmode: 'tel', placeholder: 'To call back' })),

      h('h3', { class: 'o-form-h' }, K.icon('glass'), 'For the floor'),
      inp('Where', 'area', { placeholder: 'e.g. the back room, tables 10 to 14' }),
      K.field('Notes for the floor', h('textarea', { class: 'input', id: 'oe-floor', rows: '3', value: f.floorNotes || '', placeholder: 'Set-up, timings, who to greet, allergies to watch', oninput: (ev) => { f.floorNotes = ev.target.value; } })),
      K.field('Drinks agreed', h('textarea', { class: 'input', id: 'oe-drinks', rows: '2', value: f.drinks || '', placeholder: 'e.g. welcome glass of sparkling, two wines chosen, open bar until 22:00', oninput: (ev) => { f.drinks = ev.target.value; } })),

      h('h3', { class: 'o-form-h' }, K.icon('coins'), 'Money'),
      h('p', { class: 'hint' }, 'Only managers see this. The kitchen and the floor see the event, never its price.'),
      h('div', { class: 'two' }, money('Price per guest', 'price', { placeholder: 'e.g. 65' }), money('Or the whole sum', 'total', { placeholder: 'e.g. 2 400' })),
      h('p', { class: 'hint', id: 'oe-worth' }, worthText()),
      h('div', { class: 'two' }, money('Deposit', 'deposit', { placeholder: 'e.g. 500' }),
        h('label', { class: 'o-check tall' }, h('input', { type: 'checkbox', checked: m.paid ? true : null, onchange: (ev) => { m.paid = ev.target.checked; } }), h('span', null, 'The deposit is paid'))),
      K.field('Money note', h('input', { class: 'input', id: 'oe-m-note', value: m.note || '', placeholder: 'Invoice, how the rest is paid', oninput: (ev) => { m.note = ev.target.value; } })),

      h('p', { class: 'hint' }, K.icon('kitchen'), ' The dishes and the prep list are added in the kitchen book, on the same event.'),
      S.err ? h('p', { class: 'banner bad', role: 'alert' }, S.err) : null,
      h('div', { class: 'btns' }, h('button', { class: 'btn primary', type: 'submit' }, 'Save event'),
        have ? h('button', { class: 'btn danger', type: 'button', onclick: () => { if (!S.del) { S.del = true; K.render(); return; } ui.sheet = null; K.deleteEvent(have.id); } }, S.del ? 'Tap again to delete it for everyone' : 'Delete') : null)), { wide: true });
  };
})();
