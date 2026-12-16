/* Guests: who is coming tonight, and what the house remembers about them. A floor manager brings in the
   reservations export (a CSV file); the book groups it by guest (email, then phone, then name), keeps every
   visit, and writes a short briefing for each coming day: who is a regular, who is new, the big tables, the
   notes. Waiters read tonight's briefing; the full guest list, with emails and phones, is for floor managers.
   Guest data lives only in the database, never in the app's code. */
(function () {
  'use strict';
  const K = window.K, h = K.h, D = K.D, ui = K.ui;
  const PACKS = 32, KEEP_NOTE = 300;
  D.guestDay = null; D.guestPack = null;

  /* ---------- reading the file ---------- */
  K.parseCsv = function (text) {
    text = String(text || '').replace(/^﻿/, '');
    const head = text.slice(0, text.indexOf('\n') < 0 ? text.length : text.indexOf('\n'));
    const sep = [',', ';', '\t', '|'].map((c) => [c, head.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true;
      else if (c === sep) { row.push(cur); cur = ''; }
      else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else if (c !== '\r') cur += c;
    }
    if (cur || row.length) { row.push(cur); rows.push(row); }
    return rows.filter((r) => r.some((x) => String(x).trim()));
  };
  /* an Excel file (.xlsx) is a zip of XML: open it and read the first sheet as rows of text */
  K.readXlsx = async function (buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), td = new TextDecoder();
    let eo = u8.length - 22; while (eo >= 0 && dv.getUint32(eo, true) !== 0x06054b50) eo--;
    if (eo < 0) throw new Error('not-xlsx');
    const files = {}; let p = dv.getUint32(eo + 16, true);
    for (let i = 0, n = dv.getUint16(eo + 10, true); i < n; i++) {
      const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
      files[td.decode(u8.subarray(p + 46, p + 46 + nl))] = { method: dv.getUint16(p + 10, true), size: dv.getUint32(p + 20, true), off: dv.getUint32(p + 42, true) };
      p += 46 + nl + el + cl;
    }
    const get = async (name) => { const f = files[name]; if (!f) return '';
      const start = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true), raw = u8.subarray(start, start + f.size);
      return f.method === 0 ? td.decode(raw) : new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text(); };
    const xml = (t) => new DOMParser().parseFromString(t, 'application/xml'), tags = (el, n) => Array.from(el.getElementsByTagName(n));
    const shared = files['xl/sharedStrings.xml'] ? tags(xml(await get('xl/sharedStrings.xml')), 'si').map((si) => tags(si, 't').filter((t) => t.parentNode.nodeName !== 'rPh').map((t) => t.textContent).join('')) : [];
    const sheet = Object.keys(files).filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort((a, b) => a.length - b.length || a.localeCompare(b))[0];
    if (!sheet) throw new Error('not-xlsx');
    const col = (ref) => { const m = String(ref).match(/^[A-Z]+/); if (!m) return -1; let n = 0; for (const ch of m[0]) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
    return tags(xml(await get(sheet)), 'row').map((r) => { const row = [];
      tags(r, 'c').forEach((c) => { const i = col(c.getAttribute('r') || ''), v = c.getElementsByTagName('v')[0], is = c.getElementsByTagName('is')[0];
        let val = v ? v.textContent : is ? is.textContent : ''; if (c.getAttribute('t') === 's') val = shared[+val] || ''; row[i >= 0 ? i : row.length] = val; });
      return Array.from(row, (x) => (x == null ? '' : x)); }).filter((r) => r.some((x) => String(x).trim()));
  };
  K.gridToCsv = (rows) => rows.map((r) => r.map((v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(',')).join('\n');
  const COLS = {
    rid: ['reservationid', 'id', 'bookingid', 'resid', 'reservation', 'number'],
    name: ['име', 'имена', 'гост', 'клиент', 'guestname', 'name', 'guest', 'customer', 'fullname', 'client', 'customername'],
    first: ['firstname', 'first'], last: ['lastname', 'last', 'surname', 'familyname'],
    email: ['имейл', 'емейл', 'поща', 'email', 'mail', 'emailaddress'], phone: ['телефон', 'тел', 'мобилен', 'phone', 'telephone', 'mobile', 'tel', 'phonenumber'],
    date: ['дата', 'date', 'reservationdate', 'day', 'bookingdate'], time: ['час', 'време', 'time', 'hour', 'reservationtime', 'starttime'],
    when: ['datetime', 'start', 'startsat', 'startat', 'dateandtime', 'reservationat', 'reservedfor'],
    party: ['гости', 'брой', 'бройгости', 'души', 'хора', 'места', 'partysize', 'guests', 'people', 'covers', 'pax', 'size', 'persons', 'numberofguests'],
    table: ['маса', 'маси', 'table', 'tables', 'tablenumber', 'tablename'], area: ['зона', 'зала', 'area', 'room', 'section', 'zone'],
    status: ['статус', 'състояние', 'status', 'state'], note: ['бележка', 'бележки', 'коментар', 'коментари', 'забележка', 'забележки', 'guestnote', 'note', 'notes', 'comment', 'comments', 'request', 'specialrequest', 'specialrequests', 'message'],
    ends: ['endat', 'endsat', 'endtime'], seated: ['seatedat', 'seatedtime', 'seated', 'arrivedat', 'настанен', 'настанени'], internal: ['internalnote', 'staffnote', 'restaurantnote', 'internalnotes', 'privatenote'], tags: ['етикети', 'tags', 'tag', 'labels'], occasion: ['повод', 'occasion', 'event'],
  };
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9а-я]/g, '');
  const hash = (str) => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return ((b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0')); };
  const stamp = (s) => { const m = String(s || '').trim().match(/^(\d{10}|\d{13})$/); return m ? new Date(m[1].length === 10 ? +m[1] * 1000 : +m[1]) : null; };
  const two = (n) => String(n).padStart(2, '0');
  /* Excel keeps a date as a day number (46000.8125 is a day and, after the point, the time of day) */
  const serial = (s) => { const m = String(s || '').trim().match(/^(\d{5})(\.\d+)?$/); return m && +m[1] > 30000 && +m[1] < 80000 ? { day: +m[1], frac: m[2] ? +m[2] : null } : null; };
  const dateOf = (s) => { s = String(s || '').trim(); const st = stamp(s); if (st) return st.getFullYear() + '-' + two(st.getMonth() + 1) + '-' + two(st.getDate());
    const xl = serial(s); if (xl) { const d = new Date(Date.UTC(1899, 11, 30) + xl.day * 86400000); return d.getUTCFullYear() + '-' + two(d.getUTCMonth() + 1) + '-' + two(d.getUTCDate()); }
    let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
    m = s.match(/(\d{1,2})[./](\d{1,2})[./](\d{4})/); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : ''; };
  const timeOf = (s) => { const st = stamp(s); if (st) return two(st.getHours()) + ':' + two(st.getMinutes());
    const xl = serial(s), fr = xl ? xl.frac : /^0?\.\d+$/.test(String(s || '').trim()) ? +s : null;
    if (fr != null) { const mins = Math.round(fr * 1440) % 1440; return two(Math.floor(mins / 60)) + ':' + two(mins % 60); }
    if (xl) return '';
    const m = String(s || '').match(/(\d{1,2}):(\d{2})/); return m ? m[1].padStart(2, '0') + ':' + m[2] : ''; };
  /* ok: the guest came (seated or finished; also a file with no status at all) · bk: booked, not marked as come ·
     ns: did not come · cx: cancelled or declined. A label nobody knows is kept as booked and named in the preview. */
  const statusOf = (s, unknown) => { s = String(s || '').trim(); if (!s) return 'ok';
    if (/no.?show|не се яви|не е дош|неявя/i.test(s)) return 'ns';
    if (/cancel|отказ|анулир|отмен|declin|reject/i.test(s)) return 'cx';
    if (/seat|finish|complet|arriv|visited|done|closed|ended|depart|paid|checked|настан|приключ|завърш/i.test(s)) return 'ok';
    if (!/одобр|потвърд|confirm|approv|accept|new|нов|pending|wait|чака|списък|book|request/i.test(s) && unknown && !unknown.includes(s)) unknown.push(s);
    return 'bk'; };
  const short = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, KEEP_NOTE);
  /* the file as reservations: { rid, key, name, email, phone, d, t, p, tb, a, s, nt, in, o, tg } */
  K.parseReservations = function (text) {
    const rows = K.parseCsv(text); if (rows.length < 2) return { list: [], missing: ['date', 'name'] };
    const hd = rows[0].map(norm), at = {};
    Object.keys(COLS).forEach((k) => { const i = hd.findIndex((x) => COLS[k].includes(x)); if (i >= 0) at[k] = i; });
    /* data read off a page has longer names (guest_name, customer.phone): a name that ends like a known one counts,
       unless it is about something else (when it was made, the table's name, who took it) */
    const taken = new Set(Object.keys(at).map((k) => at[k])), OTHER = /creat|updat|modif|birth|cancel|confirm|delet|end|table|area|room|zone|venue|restaurant|user|staff|employee|waiter|place|section|company|status|tag|deposit|payment/;
    Object.keys(COLS).forEach((k) => { if (at[k] != null) return;
      const i = hd.findIndex((x, j) => !taken.has(j) && COLS[k].some((c) => c.length > 2 && x.endsWith(c)) && (['table', 'area', 'status', 'tags'].includes(k) || !OTHER.test(x)) && !(k === 'name' && /first|last|surname|family/.test(x)));
      if (i >= 0) { at[k] = i; taken.add(i); } });
    const missing = []; if (at.date == null && at.when == null && at.time == null) missing.push('date'); if (at.name == null && at.first == null) missing.push('name');
    if (missing.length) return { list: [], missing: missing };
    const g = (r, k) => (at[k] == null ? '' : String(r[at[k]] || '').trim());
    const seatedAt = (r) => { const x = g(r, 'seated'); return !!x && !/^(null|undefined|false|0|-)$/i.test(x); };
    const list = [], unknown = [];
    rows.slice(1).forEach((r) => {
      const name = short(g(r, 'name') || [g(r, 'first'), g(r, 'last')].filter(Boolean).join(' ')).slice(0, 80);
      const d = dateOf(g(r, 'date') || g(r, 'when')) || dateOf(g(r, 'time')); if (!d) return;
      const email = g(r, 'email').toLowerCase(), phone = g(r, 'phone'), digits = phone.replace(/\D/g, '').slice(-9);
      const key = email || (digits.length >= 7 ? 'p' + digits : name ? 'n' + K.normName(name) : ''); if (!key) return;
      const t = timeOf(g(r, 'time') || g(r, 'when') || g(r, 'date')), tb = g(r, 'table').slice(0, 200);
      list.push({ rid: g(r, 'rid') || d + '.' + t + '.' + tb + '.' + hash(key).slice(0, 6), key: key, name: name, email: email, phone: phone.slice(0, 30), d: d, t: t, p: parseInt(g(r, 'party'), 10) || 0, tb: tb, a: g(r, 'area').slice(0, 30),
        /* the reservation tool says a table is seated with the time it sat down (seated_at), its status is only a number */
        e: timeOf(g(r, 'ends')), sc: /^\d{1,3}$/.test(g(r, 'status')) ? g(r, 'status') : '',
        /* the reservation tool's numbers: 10 new, 20 approved, 21 seated, 30s closed (31 cancelled by the guest and the
           like): a closed one that never sat down was cancelled, one that sat down has left */
        s: /^3\d$/.test(g(r, 'status')) && !seatedAt(r) ? 'cx' : seatedAt(r) ? 'ok' : /^[12]\d$/.test(g(r, 'status')) ? 'bk' : statusOf(g(r, 'status'), unknown),
        lf: /^3\d$/.test(g(r, 'status')) && seatedAt(r) ? 1 : 0, sd: seatedAt(r) || (g(r, 'status') && statusOf(g(r, 'status'), []) === 'ok') ? 1 : 0, nt: short(g(r, 'note')), in: short(g(r, 'internal')), o: short(g(r, 'occasion')).slice(0, 60), tg: short(g(r, 'tags')).slice(0, 120) });
    });
    return { list: list, missing: [], unknown: unknown.slice(0, 8) };
  };

  /* ---------- the guest book: 32 packs, each a few hundred guests ---------- */
  const gidOf = (key) => 'g' + hash(key);
  const packOf = (gid) => 'p' + String(parseInt(gid.slice(1, 3), 16) % PACKS).padStart(2, '0');
  const packIds = () => Array.from({ length: PACKS }, (_, i) => 'p' + String(i).padStart(2, '0'));
  K.loadGuests = function (force) {
    if (D.guestPack && !force) return Promise.resolve(D.guestPack);
    if (K.demo && K.mode !== 'firebase') { D.guestPack = demoPack(); return Promise.resolve(D.guestPack); }
    return Promise.all(packIds().map((id) => K.db.doc('guestpack/' + id).get().then((s) => [id, (s.exists !== false && s.data && s.data()) || null]))).then((all) => {
      const pack = {}; all.forEach((x) => { pack[x[0]] = K.clone((x[1] && x[1].g) || {}); });
      D.guestPack = pack; return pack;
    });
  };
  const allGuests = () => { const out = []; Object.keys(D.guestPack || {}).forEach((p) => Object.keys(D.guestPack[p]).forEach((id) => out.push(Object.assign({ id: id }, D.guestPack[p][id])))); return out; };
  /* came: seated or finished, or booked with a bill on their table at their time */
  /* a booking name with no phone and no email that is one word, or that has piled up many bookings, is what staff
     type for a guest they do not know: not one person, so never a returning guest */
  const nobody = (g) => !g.e && !g.ph && (!/\S\s+\S/.test(g.n || '') || (g.v || []).length > 12);
  const came = (g, before) => (nobody(g) ? [] : g.v || []).filter((v) => (v.s === 'ok' || (v.s === 'bk' && v.b)) && v.d < before);
  /* the briefing for one day, written out of the guest book so a waiter's phone reads one small page */
  /* the crown: every guest who has come more than five times */
  const CROWN_OVER = 5, crownMemo = new WeakMap();
  function crowned(pack) {
    if (crownMemo.has(pack)) return crownMemo.get(pack);
    const today = K.day(0), set = new Set();
    Object.keys(pack).forEach((p) => Object.keys(pack[p]).forEach((gid) => { if (came(pack[p][gid], today).length > CROWN_OVER) set.add(gid); }));
    crownMemo.set(pack, set); return set;
  }
  const crown = () => h('span', { class: 'gst-crown', title: 'A regular: more than 5 visits', role: 'img', 'aria-label': 'A regular: more than 5 visits' }, '👑');
  /* three more marks, read off the visits a guest has made: held an event with us (a table of 15 or more),
     ordered the tasting menu, ordered caviar (the last two from the till's bills) */
  const MARKS = { event: ['🎉', 'Event host', 'Held an event with us: 15 or more guests'], tasting: ['🍽️', 'Tasting menu', 'Has ordered the tasting menu'], caviar: ['', 'Caviar', 'Has ordered caviar'], wine: ['', 'Fine wine', 'Has ordered an expensive bottle: offer one again'] };
  const TASTING = /дегустац|tasting/i, CAVIAR = /хайвер|caviar/i;
  /* an expensive bottle: one thing on the bill at this price or more (in euro) that is not the tasting menu or caviar */
  const WINE_OVER = 60, LEV = 1.95583;
  const fine = (i) => (i.p || 0) >= WINE_OVER && !TASTING.test(i.n) && !CAVIAR.test(i.n);
  function marksOf(g) {
    const vs = came(g, K.day(0)), items = (re) => vs.some((v) => ((v.b && v.b.it) || []).some((i) => re.test(i.n)));
    return [vs.some((v) => (v.p || 0) >= 15) ? 'event' : '', items(TASTING) ? 'tasting' : '', items(CAVIAR) ? 'caviar' : '', vs.some((v) => ((v.b && v.b.it) || []).some(fine)) ? 'wine' : ''].filter(Boolean);
  }
  const mark = (k) => h('span', { class: 'gst-mark m-' + k, title: MARKS[k][2], role: 'img', 'aria-label': MARKS[k][2] }, MARKS[k][0]);
  function dayDoc(date, pack) {
    const today = K.day(0), list = [], top = crowned(pack);
    Object.keys(pack).forEach((p) => Object.keys(pack[p]).forEach((gid) => {
      const g = pack[p][gid];
      (g.v || []).forEach((v) => {
        if (v.d !== date || v.s === 'cx') return;
        /* today's briefing is for who is still to come: a table the tool has as seated or finished, or as a
           no-show, is off it */
        /* the floor's briefing leaves out who is seated or finished (tonight() below); the kitchen's list keeps them, marked */
        if (date === today && v.s === 'ns') return;
        const past = came(g, v.d < today ? v.d : today).sort((a, b) => b.d.localeCompare(a.d));
        if (date === today && v.lf) return; /* they have left */
        list.push({ seated: date === today && v.sd ? 1 : 0, e: v.e || '', sc: v.sc || '', gid: gid, rid: v.r, top: top.has(gid), mk: marksOf(g), name: g.n || '', t: v.t || '', p: v.p || 0, tb: v.tb || '', a: v.a || '', nt: v.nt || '', in: v.in || '', o: v.o || '', tg: g.tg || '',
          n: past.length, last: past.length ? past[0].d : '', first: past.length ? past[past.length - 1].d : '', ns: (g.v || []).filter((x) => x.s === 'ns').length,
          fav: favOf(past),
          hist: past.filter((x) => x.nt || x.in || x.o).slice(0, 3).map((x) => ({ d: x.d, nt: [x.o, x.nt, x.in].filter(Boolean).join(' · ').slice(0, 200) })) });
      });
    }));
    list.sort((a, b) => (a.t || '99').localeCompare(b.t || '99'));
    return { date: date, list: list, updated: Date.now() };
  }
  /* bring a file in: merge by reservation, rewrite the packs that changed and the briefings from yesterday on */
  K.importReservations = function (list, say, whole) {
    say = say || (() => {});
    return K.loadGuests(true).then((pack) => {
      crownMemo.delete(pack);
      const dirty = {};
      /* the same person books once with an email and once with only a phone: either one finds them */
      const tel = (x) => { const d = String(x || '').replace(/\D/g, '').slice(-9); return d.length >= 7 ? d : ''; }, byMail = {}, byTel = {}, byName = {}, owner = {};
      const nm = (x) => K.normName(x), known = (id, n) => { if (!n) return; (byName[n] = byName[n] || []).includes(id) || byName[n].push(id); };
      Object.keys(pack).forEach((p) => Object.keys(pack[p]).forEach((id) => { const g = pack[p][id]; if (g.e) byMail[g.e] = id; if (tel(g.ph)) byTel[tel(g.ph)] = id; known(id, nm(g.n)); (g.v || []).forEach((v) => { (owner[v.r] = owner[v.r] || []).push(id); }); }));
      list.forEach((r) => {
        /* no phone and no email: a name only one guest has is that guest */
        const only = !r.email && !tel(r.phone) && (byName[nm(r.name)] || []).length === 1 ? byName[nm(r.name)][0] : '';
        const gid = (tel(r.phone) && byTel[tel(r.phone)]) || (r.email && byMail[r.email]) || only || gidOf(r.key), pid = packOf(gid), g = pack[pid][gid] || (pack[pid][gid] = { n: r.name, e: '', ph: '', tg: '', v: [] });
        if (r.name && (!g.n || r.d >= (g.nd || ''))) { g.n = r.name; g.nd = r.d; }
        if (r.email) g.e = r.email; if (r.phone) g.ph = r.phone; if (r.tg) g.tg = r.tg;
        if (r.email) byMail[r.email] = gid; if (tel(r.phone)) byTel[tel(r.phone)] = gid; known(gid, nm(r.name));
        /* a reservation lives with one guest: a copy an earlier load left with someone else is taken away */
        (owner[r.rid] || []).forEach((old) => { if (old === gid) return; const op = packOf(old), og = pack[op][old]; if (!og) return;
          og.v = (og.v || []).filter((x) => x.r !== r.rid); dirty[op] = true; if (!og.v.length) delete pack[op][old]; });
        owner[r.rid] = [gid];
        const v = { r: r.rid, d: r.d, t: r.t, p: r.p, tb: r.tb, a: r.a, s: r.s, sd: r.sd, e: r.e, sc: r.sc, lf: r.lf, nt: r.nt, in: r.in, o: r.o };
        Object.keys(v).forEach((k) => { if (v[k] === '' || v[k] === 0) delete v[k]; }); v.r = r.rid; v.d = r.d; v.s = r.s;
        const i = g.v.findIndex((x) => x.r === r.rid);
        if (i >= 0) g.v[i] = v; else g.v.push(v);
        dirty[pid] = true;
      });
      /* a Refresh reads the reservation tool's page as it stands, and the tool drops a cancelled booking from
         it. So for today and the coming days the page shows, a booking the book still waits for that the page
         no longer has is cancelled. If it turns up on the page again, the next Refresh brings it back. */
      if (whole) {
        const seen = {}, days = {}, today = K.day(0);
        list.forEach((r) => { seen[r.rid] = true; if (r.d >= today) days[r.d] = (days[r.d] || 0) + 1; });
        const lost = {};
        Object.keys(pack).forEach((p) => Object.keys(pack[p]).forEach((id) => (pack[p][id].v || []).forEach((v) => {
          if (days[v.d] && v.s === 'bk' && !seen[v.r]) (lost[v.d] = lost[v.d] || []).push({ v: v, p: p }); })));
        /* a day that would lose more bookings than the page has for it looks like half a reading: left alone */
        Object.keys(lost).forEach((d) => { if (lost[d].length > days[d]) return; lost[d].forEach((x) => { x.v.s = 'cx'; x.v.gone = 1; dirty[x.p] = true; }); });
      }
      crownMemo.delete(pack);
      const big = Object.keys(dirty).find((pid) => JSON.stringify(pack[pid]).length > 900000);
      if (big) return Promise.reject(new Error('too-big'));
      const from = K.day(-1), dates = {};
      for (let i = -1; i <= 14; i++) dates[K.day(i)] = true;
      list.forEach((r) => { if (r.d >= from) dates[r.d] = true; });
      const jobs = Object.keys(dirty).map((pid) => () => K.db.doc('guestpack/' + pid).set({ g: pack[pid], updated: Date.now() }))
        .concat(Object.keys(dates).sort().map((d) => () => K.db.doc('guestdays/' + d).set(dayDoc(d, pack))));
      let done = 0;
      const run = () => { const j = jobs.shift(); if (!j) return Promise.resolve(); return j().then(() => { say(++done, done + jobs.length); return run(); }); };
      return Promise.all([run(), run(), run(), run()]).then(() => ({ guests: allGuests().length, days: Object.keys(dates).length }));
    });
  };
  /* ---------- what they ordered: the till's bills, matched to visits ----------
     A bills file has one row per item sold: bill, date, time opened, table, item, quantity, total. A bill belongs
     to a visit when the date and the table are the same and it was opened around the booked time. */
  const BCOL = { bill: ['billid', 'bill', 'id', 'check', 'checkid', 'receipt', 'order', 'сметка', 'номер'], date: ['date', 'дата', 'day'], open: ['openedtime', 'opened', 'openedat', 'open', 'time', 'час', 'opentime'],
    table: ['table', 'маса', 'tablename', 'tablenumber'], item: ['itemname', 'item', 'product', 'name', 'article', 'артикул', 'продукт', 'наименование'], qty: ['quantity', 'qty', 'количество', 'бр', 'count'], price: ['itemprice', 'price', 'unitprice', 'цена', 'единичнацена'],
    total: ['billtotal', 'total', 'сума', 'общо', 'amount'] };
  const num = (x) => { const n = parseFloat(String(x || '').replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
  const mins = (t) => { const m = String(t || '').match(/^(\d{2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
  const tname = (x) => String(x || '').toLowerCase().replace(/^(маса|table|tbl|т|t)[\s.№#]*/, '').replace(/[^a-z0-9а-я]/g, '');
  /* the reservation tool and the till name some tables differently: the tool writes the garden and hall tables
     with an extra zero (190 is the till's 19, 2100 its 210) and the bar stools as B1 to B3 (the till's Стол 1 to 3) */
  const tillTable = (x) => { const k = tname(x), n = /^\d+$/.test(k) ? +k : 0, m = k.match(/^b(\d)$/);
    return m ? 'стол' + m[1] : n >= 190 && n % 10 === 0 ? String(n / 10) : k; };
  K.parseBills = function (text) {
    const rows = K.parseCsv(text); if (rows.length < 2) return { bills: [], missing: ['date', 'table', 'item'] };
    const hd = rows[0].map(norm), at = {};
    Object.keys(BCOL).forEach((k) => { const i = hd.findIndex((x) => BCOL[k].includes(x)); if (i >= 0) at[k] = i; });
    const missing = ['date', 'table', 'item'].filter((k) => at[k] == null && !(k === 'date' && at.open != null));
    if (missing.length) return { bills: [], missing: missing };
    const g = (r, k) => (at[k] == null ? '' : String(r[at[k]] || '').trim()), by = {};
    rows.slice(1).forEach((r) => {
      const d = dateOf(g(r, 'date')) || dateOf(g(r, 'open')), tb = g(r, 'table'), item = short(g(r, 'item')).slice(0, 60); if (!d || !tb || !item) return;
      const t = timeOf(g(r, 'open')) || timeOf(g(r, 'date')), id = g(r, 'bill') || d + '.' + tb + '.' + t;
      const b = by[d + '|' + id] || (by[d + '|' + id] = { d: d, t: t, tb: tb, tot: 0, sum: 0, items: {}, price: {} });
      const q = num(g(r, 'qty')) || 1; b.items[item] = (b.items[item] || 0) + q;
      /* the price of one, in euro: the till rang in leva until the end of 2025 */
      const pr = num(g(r, 'price')) / (d < '2026-01-01' ? LEV : 1); if (pr > (b.price[item] || 0)) b.price[item] = pr;
      if (num(g(r, 'total'))) b.tot = num(g(r, 'total'));
    });
    return { bills: Object.keys(by).map((k) => by[k]), missing: [] };
  };
  const favOf = (visits) => { const n = {}; visits.forEach((v) => ((v.b && v.b.it) || []).forEach((i) => { n[i.n] = (n[i.n] || 0) + 1; }));
    return Object.keys(n).filter((k) => n[k] >= 2 || visits.length === 1).sort((a, b) => n[b] - n[a]).slice(0, 3); };
  K.importBills = function (bills, say) {
    say = say || (() => {});
    return K.loadGuests(true).then((pack) => {
      const byDay = {}; bills.forEach((b) => { (byDay[b.d] = byDay[b.d] || []).push(b); b.m = mins(b.t); b.k = tname(b.tb); });
      const dirty = {}; let hit = 0, tried = 0;
      /* every visit with a table against every bill on that table that day; the closest pairs are taken first,
         so two seatings on one table each get their own bill. A day the file covers is matched afresh. */
      const pairs = [];
      Object.keys(pack).forEach((pid) => Object.keys(pack[pid]).forEach((gid) => (pack[pid][gid].v || []).forEach((v) => {
        if (!byDay[v.d]) return;
        if (v.b) { delete v.b; dirty[pid] = true; }
        if (!v.tb || v.s === 'cx' || v.s === 'ns') return;
        tried++;
        const tabs = String(v.tb).split(/\s*[+,;/]\s*/).map(tillTable).filter(Boolean), at = mins(v.t);
        byDay[v.d].forEach((b) => { if (!tabs.includes(b.k)) return; const gap = at == null || b.m == null ? 0 : b.m - at; if (gap >= -45 && gap <= 120) pairs.push({ v: v, b: b, pid: pid, gap: Math.abs(gap) }); });
      })));
      pairs.sort((x, y) => x.gap - y.gap).forEach((x) => {
        if (x.b.used || x.v.b) return;
        x.b.used = true; hit++; dirty[x.pid] = true;
        const it = Object.keys(x.b.items).slice(0, 25).map((k) => { const i = { n: k, q: Math.round(x.b.items[k] * 100) / 100 }; if (x.b.price[k] >= 20) i.p = Math.round(x.b.price[k]); return i; });
        x.v.b = x.b.tot ? { tot: Math.round(x.b.tot * 100) / 100, it: it } : { it: it };
      });
      crownMemo.delete(pack);
      const big = Object.keys(dirty).find((pid) => JSON.stringify(pack[pid]).length > 900000);
      if (big) return Promise.reject(new Error('too-big'));
      const jobs = Object.keys(dirty).map((pid) => () => K.db.doc('guestpack/' + pid).set({ g: pack[pid], updated: Date.now() }));
      for (let i = -1; i <= 14; i++) { const d = K.day(i); jobs.push(() => K.db.doc('guestdays/' + d).set(dayDoc(d, pack))); }
      let done = 0;
      const run = () => { const j = jobs.shift(); if (!j) return Promise.resolve(); return j().then(() => { say(++done, done + jobs.length); return run(); }); };
      return Promise.all([run(), run(), run(), run()]).then(() => ({ hit: hit, tried: tried }));
    });
  };
  K.SHEETS.billimport = function (S) {
    const P = S.parsed, bills = (P && P.bills) || [];
    const pick = (e) => { const f = e.target.files && e.target.files[0]; if (!f) return; const rd = new FileReader();
      if (/\.xlsx$/i.test(f.name)) { rd.onload = () => K.readXlsx(rd.result).then((rows) => { S.parsed = K.parseBills(K.gridToCsv(rows)); K.render(); }, () => K.toast('This Excel file could not be opened. Save it as .xlsx or .csv and try again.', { tone: 'bad' })); rd.readAsArrayBuffer(f); return; }
      rd.onload = () => { S.parsed = K.parseBills(String(rd.result || '')); K.render(); }; rd.readAsText(f); };
    const go = () => { S.busy = 'Matching the bills'; K.render();
      K.importBills(bills, (a, b) => { S.busy = 'Saving ' + a + ' of ' + b; K.render(); }).then((r) => { ui.sheet = null; K.toast('Matched ' + r.hit + ' of ' + r.tried + ' visits that have a table.'); K.render(); },
        (e) => { S.busy = ''; S.err = String((e && (e.message || e.code)) || ''); if (e && e.message === 'too-big') K.toast('This file is too large for the book. Bring it in a year at a time.', { tone: 'bad' }); else K.writeFailed(e); K.render(); }); };
    const dates = bills.map((b) => b.d).sort();
    return K.sheet('Bring in bills', h('div', { class: 'stack' },
      h('p', null, 'Pick the bills file from the till: one row for each item sold, with the bill, the date, the time it was opened, the table, the item and the quantity.'),
      h('p', { class: 'hint' }, 'A bill is given to a visit when the date and the table match and it was opened near the booked time. Bring the reservations in first, with their tables.'),
      S.busy ? h('p', { class: 'gimp-busy' }, S.busy + '…') : h('input', { type: 'file', accept: '.csv,.xlsx,text/csv,text/plain', class: 'gimp-file', 'aria-label': 'The bills file', onchange: pick }),
      P && P.missing.length ? h('p', { class: 'banner bad' }, 'This file cannot be read: no column for the ' + P.missing.join(' and the ') + '.') : null,
      S.err ? h('p', { class: 'banner bad' }, S.err) : null,
      P && !P.missing.length && !bills.length ? h('p', { class: 'banner bad' }, 'No bills found in this file.') : null,
      bills.length ? h('p', { class: 'muted' }, bills.length + ' bills · ' + 'From ' + nice(dates[0]) + ' to ' + nice(dates[dates.length - 1])) : null,
      bills.length && !S.busy ? h('button', { type: 'button', class: 'btn primary wide', onclick: go }, 'Match them to the visits') : null), { wide: true });
  };

  K.forgetGuest = function (gid) {
    const pid = packOf(gid), g = D.guestPack && D.guestPack[pid] && D.guestPack[pid][gid]; if (!g) return Promise.resolve();
    const dates = (g.v || []).map((v) => v.d).filter((d) => d >= K.day(-1));
    delete D.guestPack[pid][gid]; crownMemo.delete(D.guestPack);
    return K.db.doc('guestpack/' + pid).set({ g: D.guestPack[pid], updated: Date.now() })
      .then(() => Promise.all(Array.from(new Set(dates)).map((d) => K.db.doc('guestdays/' + d).set(dayDoc(d, D.guestPack))))).then(() => K.refresh(true), K.writeFailed);
  };

  /* ---------- tonight's page of the book ---------- */
  let watching = '', stop = null;
  function watch() {
    const d = K.day(0); if (watching === d || !K.db) return; watching = d;
    try { if (stop) stop(); stop = K.db.doc('guestdays/' + d).onSnapshot((s) => { D.guestDay = (s.exists !== false && s.data && s.data()) || null; D.guestDenied = false; K.refresh(); }, () => { D.guestDenied = true; K.refresh(); }); } catch (e) { /* no database yet */ }
  }
  /* the briefing is for who is still to come: a table booked more than three hours ago has come and gone, or never came */
  const LATE = 180;
  const tonight = () => { watch(); watchSync(); const doc = D.guestDay && D.guestDay.date === K.day(0) ? D.guestDay : null;
    if (!doc) return K.demo ? demoDay() : null;
    const now = new Date(), at = now.getHours() * 60 + now.getMinutes();
    return Object.assign({}, doc, { list: (doc.list || []).filter((r) => { if (r.seated) return false; const m = mins(r.t); return m == null || m > at - LATE; }) }); };
  K.guestsTonight = tonight;
  const nice = (ds) => K.prettyDate(ds, { day: 'numeric', month: 'short', year: ds.slice(0, 4) === K.day(0).slice(0, 4) ? undefined : 'numeric' });
  const visitLine = (r) => (r.n ? 'Visit no. ' + (r.n + 1) + ' · last here ' + nice(r.last) : 'First visit');
  const where = (r) => [r.t, r.p ? (r.p === 1 ? '1 guest' : r.p + ' guests') : '', r.tb ? 'table ' + r.tb : '', r.a].filter(Boolean).join(' · ');
  const special = (r) => /birthday|рожден|anniv|годишн|юбил|proposal|предложен/i.test([r.o, r.nt, r.in].join(' '));
  const allergy = (r) => /allerg|алерг|celiac|глутен|gluten|vegan|веган|vegetar|вегетар|lactose|лактоз|pregnan|бремен/i.test([r.nt, r.in, r.tg].join(' '));
  function guestRow(r, full) {
    const tags = (r.mk || []).filter((k) => MARKS[k]).map((k) => [MARKS[k][1], 'mk']).concat([r.top ? ['Crown guest', 'top'] : r.n >= 4 ? ['Regular', 'reg'] : null, r.p >= 6 ? ['Group', 'grp'] : null, special(r) ? ['Occasion', 'occ'] : null, allergy(r) ? ['Diet / allergy', 'alg'] : null, r.ns >= 2 ? ['No-shows: ' + r.ns, 'ns'] : null]).filter(Boolean);
    return h('div', { class: 'gst' + (r.n ? ' back' : '') + (r.top ? ' crowned' : '') },
      h('div', { class: 'gst-top' }, h('b', { class: 'gst-name' }, r.name || 'Guest', r.top ? crown() : null, (r.mk || []).filter((k) => MARKS[k]).map(mark)), h('span', { class: 'gst-when mono' }, r.t || '')),
      h('span', { class: 'muted' }, where(Object.assign({}, r, { t: '' }))),
      h('span', { class: 'gst-visit' + (r.n ? ' back' : '') }, visitLine(r)),
      tags.length ? h('span', { class: 'gst-tags' }, tags.map((t) => h('span', { class: 'gtag ' + t[1] }, t[0]))) : null,
      r.o || r.nt ? h('p', { class: 'gst-note' }, [r.o, r.nt].filter(Boolean).join(' · ')) : null,
      r.in ? h('p', { class: 'gst-note in' }, h('span', { class: 'label' }, 'House note'), ' ', r.in) : null,
      r.fav && r.fav.length ? h('p', { class: 'gst-note fav' }, h('span', { class: 'label' }, 'Usually orders'), ' ', r.fav.join(', ')) : null,
      full !== false && r.hist && r.hist.length ? h('ul', { class: 'gst-hist' }, r.hist.map((x) => h('li', null, h('span', { class: 'muted' }, nice(x.d) + ': '), x.nt))) : null,
      full && K.canEdit() && r.gid ? h('button', { type: 'button', class: 'link-btn', onclick: () => { ui.sheet = { type: 'guest', id: r.gid }; K.render(); } }, 'Open the profile') : null);
  }
  /* the card on Tonight: the numbers, then the guests worth a word before service */
  K.guestBrief = function () {
    const doc = tonight();
    if (!doc) return K.canEdit() ? h('button', { type: 'button', class: 'to-card to-link', onclick: () => { ui.guestAll = false; ui.guestQ = ''; K.go('guests'); } }, K.icon('team'),
      h('span', { class: 'to-txt' }, h('b', null, 'Guests tonight'), h('span', { class: 'muted' }, D.guestDenied ? 'Not readable yet: the new database rules are not published.' : 'Bring in the reservations to see who is coming.')), K.icon('next')) : null;
    const list = doc.list || [], covers = list.reduce((a, r) => a + (r.p || 0), 0);
    const back = list.filter((r) => r.n), key = list.filter((r) => r.n >= 2 || r.top || (r.mk || []).length || r.p >= 6 || special(r) || allergy(r) || r.in).sort((a, b) => (a.t || '99').localeCompare(b.t || '99'));
    return h('section', { class: 'to-card to-guests' },
      h('div', { class: 'to-h' }, K.icon('team'), h('h2', null, 'Guests tonight'), h('button', { type: 'button', class: 'to-see', onclick: () => { ui.guestAll = false; ui.guestQ = ''; K.go('guests'); } }, 'See all ' + list.length)),
      list.length ? h('div', { class: 'gst-nums' },
        h('span', null, h('b', { class: 'mono' }, String(list.length)), 'reservations'), h('span', null, h('b', { class: 'mono' }, String(covers)), 'guests'),
        h('span', null, h('b', { class: 'mono' }, String(back.length)), 'returning'), h('span', null, h('b', { class: 'mono' }, String(list.length - back.length)), 'new'))
        : h('p', { class: 'to-fine' }, 'No reservations for tonight yet.'),
      key.length ? h('div', { class: 'gst-list' }, key.slice(0, 6).map((r) => guestRow(r, false))) : null,
      key.length > 6 ? h('button', { type: 'button', class: 'to-more', onclick: () => { ui.guestAll = false; ui.guestQ = ''; K.go('guests'); } }, 'See all ' + list.length + ' reservations') : null,
      K.canWrite() && D.guestSync && D.guestSync.station ? h('div', { class: 'gst-sync' }, refreshBtn('btn small'), h('span', { class: 'muted' }, syncLine())) : null,
      h('p', { class: 'hint gst-age' }, 'Reservations as of ' + new Date(doc.updated || Date.now()).toLocaleString(K.locale || 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })));
  };

  /* ---------- the Guests page ---------- */
  K.V.guests = function () {
    const doc = tonight(), list = (doc && doc.list) || [], edit = K.canEdit();
    const body = h('div', { class: 'page' });
    body.append(K.pageHead('Guests', list.length ? list.length + ' reservations tonight' : 'Who is coming, and what we remember', null, '', 'guests-head'));
    const w = h('div', { class: 'wrap guests' });
    body.append(w);
    if (edit) w.append(h('div', { class: 'btns' },
      h('button', { class: 'btn primary', type: 'button', onclick: () => { ui.sheet = { type: 'guestimport' }; K.render(); } }, K.icon('plus'), 'Bring in reservations'),
      h('button', { class: 'btn', type: 'button', onclick: () => { ui.sheet = { type: 'billimport' }; K.render(); } }, K.icon('list'), 'Bring in bills'),
      h('button', { class: 'btn', type: 'button', onclick: () => { ui.guestAll = !ui.guestAll; if (ui.guestAll) K.loadGuests().then(() => K.render(), K.writeFailed); K.render(); } }, K.icon('search'), ui.guestAll ? 'Tonight' : 'All guests')));
    /* everyone on the floor can ask for fresh reservations; setting the computer up stays with the managers */
    if (!edit && K.canWrite() && K.mode === 'firebase' && D.guestSync && D.guestSync.station) w.append(h('div', { class: 'gst-sync' }, refreshBtn('btn'), h('span', { class: 'muted' }, syncLine())));
    if (edit && K.mode === 'firebase') w.append(h('div', { class: 'gst-sync' }, D.guestSync && D.guestSync.station ? refreshBtn('btn') : null, h('span', { class: 'muted' }, syncLine())), stationBox());
    if (edit && ui.guestAll) { w.append(allList()); return { body: body }; }
    w.append(h('h2', { class: 'block-title' }, 'Tonight'));
    if (!doc) w.append(h('p', { class: 'none' }, D.guestDenied ? 'Not readable yet: the new database rules are not published.' : edit ? 'No reservations brought in yet. Export them from the reservation tool and bring the file in here.' : 'The floor manager has not brought in tonight\'s reservations yet.'));
    else if (!list.length) w.append(h('p', { class: 'none' }, 'No reservations for tonight.'));
    list.forEach((r) => w.append(guestRow(r, true)));
    if (doc) w.append(h('p', { class: 'hint' }, 'Guest details are for looking after the guest. Do not share them outside the restaurant.'));
    return { body: body };
  };
  function allList() {
    if (!D.guestPack) return K.loadingBox('Loading the guests');
    const q = String(ui.guestQ || '').trim(), today = K.day(0);
    let gs = allGuests().map((g) => Object.assign(g, { c: came(g, today).length, l: (g.v || []).reduce((a, v) => (v.s === 'ok' && v.d < today && v.d > a ? v.d : a), '') }));
    const total = gs.length;
    gs = q ? gs.filter((g) => K.matches([g.n, g.e, g.ph].join(' '), q)) : gs;
    gs.sort((a, b) => b.c - a.c || b.l.localeCompare(a.l));
    const tops = crowned(D.guestPack);
    return h('div', { class: 'stack' },
      K.searchBox('guestq', ui.guestQ || '', 'A name, an email, a phone', (v) => { ui.guestQ = v; K.render(); }),
      h('p', { class: 'muted' }, q ? gs.length + ' of ' + total + ' guests' : total + ' guests · the most visits first'),
      h('div', { class: 'to-rows' }, gs.slice(0, 60).map((g) => h('button', { type: 'button', class: 'to-row framed gst-pick', onclick: () => { ui.sheet = { type: 'guest', id: g.id }; K.render(); } },
        h('span', { class: 'gst-count mono' }, String(g.c)),
        h('span', { class: 'to-txt' }, h('b', null, g.n || 'Guest', tops.has(g.id) ? crown() : null, marksOf(g).map(mark)), h('span', { class: 'muted' }, g.l ? 'Last here ' + nice(g.l) : 'Not been yet')), K.icon('next')))));
  }
  K.SHEETS.guest = function (S) {
    const pid = packOf(S.id), g = D.guestPack && D.guestPack[pid] && D.guestPack[pid][S.id];
    if (!g) { K.loadGuests().then(() => { if (!(D.guestPack[pid] || {})[S.id]) ui.sheet = null; K.render(); }, K.writeFailed); return K.sheet('Guest', K.loadingBox('Loading the guest')); }
    const vs = (g.v || []).slice().sort((a, b) => b.d.localeCompare(a.d)), today = K.day(0), n = came(g, today).length;
    const ST = { ok: '', bk: 'Not marked as seated', cx: 'Cancelled', ns: 'No-show' };
    return K.sheet(g.n || 'Guest', h('div', { class: 'stack gprof' },
      crowned(D.guestPack).has(S.id) ? h('p', { class: 'gprof-crown' }, crown(), ' ', 'A regular: more than 5 visits') : null,
      marksOf(g).map((k) => h('p', { class: 'gprof-crown mk' }, mark(k), ' ', MARKS[k][2],
        k === 'wine' ? h('span', { class: 'muted' }, ' · ' + Array.from(new Set([].concat.apply([], came(g, K.day(0)).map((v) => ((v.b && v.b.it) || []).filter(fine).map((i) => i.n))))).slice(0, 4).join(', ')) : null)),
      h('div', { class: 'gst-nums' }, h('span', null, h('b', { class: 'mono' }, String(n)), 'visits'),
        h('span', null, h('b', { class: 'mono' }, String(vs.filter((v) => v.s === 'ns').length)), 'no-shows'), h('span', null, h('b', { class: 'mono' }, String(vs.filter((v) => v.s === 'cx').length)), 'cancelled')),
      g.e || g.ph ? h('p', { class: 'gprof-contact' }, g.e ? h('a', { href: 'mailto:' + g.e }, g.e) : null, g.e && g.ph ? ' · ' : '', g.ph ? h('a', { href: 'tel:' + g.ph.replace(/[^\d+]/g, '') }, g.ph) : null) : null,
      g.tg ? h('p', { class: 'muted' }, g.tg) : null,
      h('h3', { class: 'block-title' }, 'Reservations'),
      h('ul', { class: 'gprof-visits' }, vs.map((v) => h('li', { class: v.s === 'cx' || v.s === 'ns' ? 'off' : v.d >= today ? 'next' : '' },
        h('b', null, K.prettyDate(v.d, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })),
        h('span', { class: 'muted' }, [v.d >= today && (v.s === 'ok' || v.s === 'bk') ? 'Coming up' : v.s === 'bk' && v.b ? '' : ST[v.s], v.t, v.p ? (v.p === 1 ? '1 guest' : v.p + ' guests') : '', v.tb ? 'table ' + v.tb : '', v.a].filter(Boolean).join(' · ')),
        v.o || v.nt ? h('p', null, [v.o, v.nt].filter(Boolean).join(' · ')) : null,
        v.b ? h('p', { class: 'gprof-bill' }, h('span', { class: 'label' }, 'Ordered'), ' ', v.b.it.map((i) => (i.q > 1 && Number.isInteger(i.q) ? i.q + ' × ' : '') + i.n).join(', '), v.b.tot ? h('b', null, ' · ' + (v.d < '2026-01-01' ? String(v.b.tot).replace('.', ',') + ' лв' : K.price(v.b.tot))) : null) : null, v.in ? h('p', { class: 'in' }, h('span', { class: 'label' }, 'House note'), ' ', v.in) : null))),
      h('button', { type: 'button', class: 'btn danger', onclick: () => { if (!S.sure) { S.sure = true; K.render(); return; } ui.sheet = null; K.forgetGuest(S.id).then(() => K.toast('The guest is deleted from the book.')); } }, S.sure ? 'Tap again to delete for good' : 'Delete this guest'),
      h('p', { class: 'hint' }, 'Deleting removes the guest and every visit from the book. Use it when a guest asks for their data to be removed.')), { wide: true });
  };
  K.SHEETS.guestimport = function (S) {
    const P = S.parsed, list = (P && P.list) || [];
    const pick = (e) => { const f = e.target.files && e.target.files[0]; if (!f) return; const rd = new FileReader();
      if (/\.xlsx$/i.test(f.name)) { rd.onload = () => K.readXlsx(rd.result).then((rows) => { S.parsed = K.parseReservations(K.gridToCsv(rows)); S.file = f.name; K.render(); },
        () => { K.toast('This Excel file could not be opened. Save it as .xlsx or .csv and try again.', { tone: 'bad' }); }); rd.readAsArrayBuffer(f); return; }
      rd.onload = () => { S.parsed = K.parseReservations(String(rd.result || '')); S.file = f.name; K.render(); }; rd.readAsText(f); };
    const go = () => { S.busy = 'Reading the book'; K.render();
      K.importReservations(list, (a, b) => { S.busy = 'Saving ' + a + ' of ' + b; K.render(); }).then((r) => { ui.sheet = null; K.toast('Brought in: ' + list.length + ' reservations, ' + r.guests + ' guests in the book.'); K.render(); },
        (e) => { S.busy = ''; if (e && e.message === 'too-big') K.toast('This file is too large for the book. Bring it in a year at a time.', { tone: 'bad' }); else K.writeFailed(e); K.render(); }); };
    const dates = list.map((r) => r.d).sort(), today = K.day(0), keys = new Set(list.map((r) => r.key));
    return K.sheet('Bring in reservations', h('div', { class: 'stack' },
      S.sent ? h('p', { class: 'banner' }, 'Sent from the reservation tool. Check the numbers, then bring them in.') : null,
      h('p', null, 'Export the reservations from the reservation tool as an Excel or CSV file and pick the file here. Bring in the full history once, then a fresh export before service so tonight is up to date.'),
      h('p', { class: 'hint' }, 'The file needs a date and a guest name. It also reads: time, guests, table, area, status, email, phone, notes, occasion, tags. A reservation already in the book is updated, never doubled.'),
      S.busy ? h('p', { class: 'gimp-busy' }, S.busy + '…') : h('input', { type: 'file', accept: '.csv,.xlsx,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', class: 'gimp-file', 'aria-label': 'The reservations file', onchange: pick }),
      P && P.unknown && P.unknown.length ? h('p', { class: 'banner' }, 'Statuses the book does not know, kept as booked: ' + P.unknown.join(', ')) : null,
      P && P.missing.length ? h('p', { class: 'banner bad' }, 'This file cannot be read: no column for the ' + P.missing.join(' and the ') + '.') : null,
      P && !P.missing.length && !list.length ? h('p', { class: 'banner bad' }, 'No reservations found in this file.') : null,
      list.length ? h('div', { class: 'gst-nums' }, h('span', null, h('b', { class: 'mono' }, String(list.length)), 'reservations'), h('span', null, h('b', { class: 'mono' }, String(keys.size)), 'guests'),
        h('span', null, h('b', { class: 'mono' }, String(list.filter((r) => r.d === today && r.s !== 'cx').length)), 'tonight')) : null,
      list.length ? h('p', { class: 'muted' }, 'From ' + nice(dates[0]) + ' to ' + nice(dates[dates.length - 1])) : null,
      list.length && !S.busy ? h('button', { type: 'button', class: 'btn primary wide', onclick: go }, 'Bring them in') : null), { wide: true });
  };

  /* ---------- one button in the reservation tool ----------
     A bookmark the manager presses in their own, signed-in reservation tool tab opens this book and hands it the
     reservations on that screen (a message from that tab, nothing kept in between). The book shows what it got
     and the manager confirms. Only a message from the reservation tool is listened to, and only a floor manager's
     book takes it. */
  const FROM = /^https:\/\/([a-z0-9-]+\.)*reservation\.tools$/;
  K.rowsToCsv = function (rows) {
    const keys = []; rows.forEach((r) => Object.keys(r || {}).forEach((k) => { if (!keys.includes(k)) keys.push(k); }));
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    return [keys.map(q).join(',')].concat(rows.map((r) => keys.map((k) => q(r[k])).join(','))).join('\n');
  };
  K.takeReservations = function (d) {
    const text = typeof d.csv === 'string' ? d.csv : Array.isArray(d.rows) ? K.rowsToCsv(d.rows.slice(0, 50000)) : '';
    if (!text || text.length > 20000000) return -1;
    const P = K.parseReservations(text);
    ui.view = 'guests'; ui.id = null; ui.guestAll = false;
    ui.sheet = { type: 'guestimport', parsed: P, file: 'Reservation.Tools', sent: true };
    K.render();
    return P.list.length;
  };
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || d.type !== 'komat-reservations' || !(FROM.test(e.origin) || (K.guestTestOrigin && e.origin === K.guestTestOrigin))) return;
    /* not signed in yet, or still loading: say nothing, the tab asks again in a second */
    if (!K.me || (K.mode !== 'firebase' && !K.demo) || !K.canEdit()) return;
    if (ui.sheet && ui.sheet.type === 'guestimport' && ui.sheet.sent) { try { e.source.postMessage({ type: 'komat-received', n: (ui.sheet.parsed.list || []).length }, e.origin); } catch (x) { /* the tab is gone */ } return; }
    const n = K.takeReservations(d);
    try { e.source.postMessage({ type: 'komat-received', n: n }, e.origin); } catch (x) { /* the tab is gone */ }
  });

  /* ---------- Refresh: ask the restaurant's computer for fresh reservations ----------
     Anyone on the floor presses Refresh on any phone. That writes a request; the computer that stays in the
     restaurant (a browser with the reservation tool open, this book open in "restaurant computer" mode, and
     the Komat station extension) sees it, reads the reservations off the reservation tool's page, brings them
     in and writes back when it is done. It acts only when asked. */
  D.guestSync = null;
  const isStation = () => !!K.store.get('fohStation', false);
  const syncRef = () => K.db.doc('fohsettings/guestsync');
  let syncOn = false, working = 0, giveUp = null, beatT = null, extSeen = false;
  function watchSync() {
    if (syncOn || !K.db) return; syncOn = true;
    try { syncRef().onSnapshot((s) => { D.guestSync = (s.exists !== false && s.data && s.data()) || {}; K.refresh(); station(); }, () => { D.guestSync = {}; }); } catch (e) { syncOn = false; }
  }
  /* the kitchen computers ask through boards/kresask (cooks can write there): the restaurant computer passes the
     request on as its own, so the kitchen's arrow works like Refresh on the floor */
  let kitchenOn = false;
  function watchKitchen() {
    if (kitchenOn || !K.db || !isStation()) return; kitchenOn = true;
    try { K.db.doc('boards/kresask').onSnapshot((s) => {
      const k = (s && s.exists !== false && s.data && s.data()) || {}, g = D.guestSync || {};
      if (k.ask && k.ask > (g.ask || 0) && Date.now() - k.ask < 10 * 60000 && K.canEdit()) putSync({ ask: k.ask, by: String(k.by || 'Kitchen').slice(0, 40), err: '' });
    }, () => {}); } catch (e) { kitchenOn = false; }
  }
  const putSync = (patch) => { const d = Object.assign({}, D.guestSync || {}, patch); D.guestSync = d; K.refresh(true); return syncRef().set(d).catch(K.writeFailed); };
  K.askGuests = function () { putSync({ ask: Date.now(), by: (K.me && K.me.name) || '', err: '' }); setTimeout(() => K.refresh(true), 95000); };
  const clock = (ms) => new Date(ms).toLocaleTimeString(K.locale || 'en-GB', { hour: '2-digit', minute: '2-digit' });
  /* what the Refresh button says under it */
  function syncLine() {
    const g = D.guestSync; if (!g) return '';
    if (!g.station) return 'No restaurant computer is set up yet.';
    if (g.ask && g.ask > (g.done || 0)) return Date.now() - g.ask < 90000 ? 'Asking the restaurant computer…'
      : g.again === g.ask && Date.now() - g.ask < 200000 ? 'The first try failed. Trying once more…'
      : g.saving && g.saving >= g.ask ? 'The restaurant computer read the page and is still saving. Give it a few minutes.'
        : Date.now() - (g.station || 0) > 12 * 60000 ? 'The restaurant computer is not listening: it last checked in at ' + clock(g.station) + '. Open this app on it, signed in, and keep the tab open.'
          : 'The restaurant computer is on but did not answer. Reload the Komat tab on it.';
    if (g.err) return 'The last refresh failed: ' + g.err;
    return g.done ? 'Refreshed at ' + clock(g.done) + ' · ' + (g.n || 0) + ' reservations read' : 'The restaurant computer is ready.';
  }
  /* one Refresh is tried twice at most on the restaurant computer: once, and once more if that failed. The
     count is kept by the browser, so every tab of this book on that computer shares it. */
  const TRIES = 2;
  const triesOf = (id) => { const t = K.store.get('fohTries', null); return t && t.id === id ? t.n || 0 : 0; };
  const refreshBtn = (cls) => h('button', { type: 'button', class: cls || 'btn', disabled: D.guestSync && D.guestSync.ask > (D.guestSync.done || 0) && Date.now() - D.guestSync.ask < 90000 ? '' : null, onclick: K.askGuests }, K.icon('refresh'), 'Refresh');
  /* the restaurant computer's side */
  const finish = (id, n, err, diag) => { clearTimeout(giveUp); working = 0;
    if (err && triesOf(id) === 1 && Date.now() - id < 4 * 60000) { setTimeout(station, 3000); return Promise.resolve(); }
    return putSync({ done: Date.now(), for: id, n: n, err: err || '', diag: (diag || []).slice(0, 14).map((x) => String(x).slice(0, 400)), station: Date.now() }); };
  function station() {
    if (!isStation() || !K.canEdit() || !D.guestSync) return;
    watchKitchen();
    const g = D.guestSync;
    if (!beatT) beatT = setInterval(() => { if (isStation()) { if (Date.now() - ((D.guestSync || {}).station || 0) > 9 * 60000) putSync({ station: Date.now() }); station(); } }, 60000);
    if (!g.station || Date.now() - g.station > 9 * 60000) putSync({ station: Date.now() });
    if (g.ask && g.ask > (g.done || 0) && g.ask !== working && Date.now() - g.ask < 10 * 60000 && triesOf(g.ask) < TRIES) {
      working = g.ask;
      const nth = triesOf(g.ask) + 1;
      K.store.set('fohTries', { id: g.ask, n: nth });
      if (nth > 1) putSync({ again: g.ask });
      window.postMessage({ type: 'komat-fetch', id: g.ask }, location.origin);
      giveUp = setTimeout(() => finish(g.ask, 0, extSeen ? 'The reservation tool tab did not answer in time.' : 'The Komat station extension is not on in this browser.'), 75000);
    }
  }
  function fromStation(d) {
    const id = d.id, diag = d.diag || [];
    if (!working || id !== working) return;
    try { fromStation2(d, id, diag); } catch (e) { finish(id, 0, 'Reading failed: ' + ((e && e.message) || 'unknown'), diag); }
  }
  function fromStation2(d, id, diag) {
    /* what the page calls its statuses, and how many of each: words of the tool, nothing about a guest */
    try { const cnt = {}; (d.rows || []).forEach((r) => Object.keys(r).forEach((k) => { if (/status|state/i.test(k) && String(r[k]).length < 40) { const x = k + '=' + r[k]; cnt[x] = (cnt[x] || 0) + 1; } }));
      diag = ['Statuses on the page: ' + Object.keys(cnt).slice(0, 30).map((x) => x + ' ×' + cnt[x]).join(' | ')].concat(diag); } catch (e) { /* only a note */ }
    if (!Array.isArray(d.rows) || !d.rows.length) { finish(id, 0, d.error || 'No reservations were found on the reservation tool page.', diag); return; }
    const P = K.parseReservations(K.rowsToCsv(d.rows.slice(0, 50000)));
    if (P.missing.length) { finish(id, 0, 'The page was read, but no ' + P.missing.join(' or ') + ' was found in it.', diag); return; }
    if (!P.list.length) { finish(id, 0, 'The page was read, but it holds no reservations with a date and a guest.', diag); return; }
    clearTimeout(giveUp);
    /* saving can take minutes when the page holds a lot: say so, and give up loudly rather than silently */
    putSync({ saving: Date.now() });
    giveUp = setTimeout(() => finish(id, 0, 'Saving ' + P.list.length + ' reservations took too long.', diag), 8 * 60000);
    K.importReservations(P.list, null, !!d.whole).then(() => finish(id, P.list.length, '', diag), (e) => finish(id, 0, 'Saving failed: ' + ((e && e.message) || 'unknown'), diag));
  }
  function stationBox() {
    const g = D.guestSync || {}, on = isStation();
    return h('details', { class: 'gst-station', open: on || ui.stationOpen ? '' : null, ontoggle: (e) => { ui.stationOpen = e.target.open; } }, h('summary', null, 'The restaurant computer'),
      h('p', { class: 'hint' }, 'One computer that stays on in the restaurant answers Refresh. It needs Chrome with the reservation tool open and signed in, this page open, and the Komat station extension.'),
      h('p', null, on ? 'This browser is the restaurant computer. Keep this page open.' : g.station ? 'A restaurant computer last checked in at ' + clock(g.station) + '.' : 'None is set up yet.'),
      on ? h('p', { class: extSeen ? 'muted' : 'banner bad' }, extSeen ? 'The station extension is on.' : 'The station extension is not on in this browser yet.') : null,
      h('div', { class: 'btns' },
        h('button', { type: 'button', class: 'btn small', onclick: () => { K.store.set('fohStation', !on); if (!on) station(); K.render(); } }, on ? 'Stop being the restaurant computer' : 'Make this browser the restaurant computer'),
        h('a', { class: 'btn small', href: 'floor/station/', target: '_blank', rel: 'noopener' }, 'How to set it up')),
      g.diag && g.diag.length ? h('details', { class: 'gst-diag' }, h('summary', null, 'What the last refresh saw'), h('pre', null, g.diag.join('\n'))) : null);
  }
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || e.origin !== location.origin || !d) return;
    if (d.type === 'komat-station-ext') { if (!extSeen) { extSeen = true; K.refresh(); } return; }
    if (d.type === 'komat-reservations' && d.station && isStation()) fromStation(d);
  });

  /* ---------- the demo: made-up guests ---------- */
  let dDay = null, dPack = null;
  function demoPack() {
    if (dPack) return dPack;
    const mk = (name, visits, extra) => Object.assign({ n: name, e: name.toLowerCase().replace(/[^a-z]+/g, '.') + '@example.com', ph: '+359 88 000 00' + String(10 + visits.length), tg: '', v: visits }, extra || {});
    const v = (r, off, t, p, tb, more) => Object.assign({ r: 'demo' + r, d: K.day(off), t: t, p: p, tb: tb, s: 'ok' }, more || {});
    const gs = [
      mk('Elena Dimitrova', [v(1, 0, '19:30', 2, '4', { nt: 'Window table if possible' }), v(2, -21, '20:00', 2, '4'), v(3, -64, '19:30', 4, '7', { o: 'Birthday', nt: 'Brought their own cake' }), v(4, -130, '20:00', 2, '4'), v(5, -200, '19:00', 2, '3', { in: 'Likes the orange wines' })]),
      mk('Georgi Petrov', [v(6, 0, '20:00', 8, '10', { o: 'Birthday', nt: 'Cake at 22:00, one guest is vegan' }), v(7, -90, '20:30', 2, '5')]),
      mk('Anna Schmidt', [v(8, 0, '19:00', 2, '2', { nt: 'Gluten allergy' })]),
      mk('Ivan Kolev', [v(9, 0, '20:30', 4, '6'), v(10, -12, '20:00', 2, '6'), v(11, -40, '21:00', 3, '8'), v(12, -75, '20:00', 2, '6', { s: 'ns' })]),
      mk('Maria Todorova', [v(13, 0, '21:00', 2, '1')]),
      mk('Peter Novak', [v(14, 3, '19:30', 6, '9', { in: 'Company dinner, one invoice' }), v(15, -300, '19:30', 2, '2')]),
    ];
    dPack = {}; packIds().forEach((id) => { dPack[id] = {}; });
    gs.forEach((g) => { const id = gidOf(g.e); dPack[packOf(id)][id] = g; });
    return dPack;
  }
  function demoDay() { return dDay && dDay.date === K.day(0) ? dDay : (dDay = dayDoc(K.day(0), demoPack())); }
})();
