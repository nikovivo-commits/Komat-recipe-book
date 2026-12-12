/* What a sale takes off the shelf. The stock is our own: the count, plus what was booked in (a delivery), minus
   what was sold. Hype's own stock number is not used, so this file works the sold part out from the sales lines:
   a bottle rung up takes one bottle, a glass or a measure takes its part of a bottle, a wine pairing takes a part
   of each of its wines. The rule for an article is guessed from its name until a manager sets it; the sums are
   kept in fohsettings/sold, where the floor book reads them too. */
(function () {
  'use strict';
  const K = window.K, h = K.h, D = K.D, ui = K.ui, R = K.ROW;
  const title = (w) => (w.stockOnly ? w.name : K.wineTitle(w));
  const r3 = (n) => Math.round(n * 1000) / 1000;
  /* the pours the restaurant gave: a pairing pour is an eighth of a bottle, the dessert wine 40 ml of a 375 ml bottle, a spirit measure 50 ml */
  K.PAIR_PART = 0.125;
  K.SWEET_PART = r3(40 / 375);
  K.MEASURE_ML = 50;

  /* ---------- the rule of one article: [[drink, part of a bottle], …]; [] takes nothing ---------- */
  const PAIRING = /pairing|пейринг|пеъринг|секция български вина/i;
  function pairingRule() {
    const t = D.tasting || {}, ids = [];
    const add = (x) => { const id = x && (x.id || (typeof x === 'string' ? x : '')); if (id && K.wine(id) && !ids.includes(id)) ids.push(id); };
    add(t.welcome);
    Object.keys(t.wines || {}).forEach((k) => add(t.wines[k]));
    return ids.map((id) => [id, K.wine(id).colour === 'sweet' ? K.SWEET_PART : K.PAIR_PART]);
  }
  /* how much of the bottle an article is, read off its name: "50 мл", "0.7 л", "чаша"; else a bottle of wine or beer, a measure of a spirit */
  function partOf(w, name) {
    const ml = K.bottleL(w) * 1000, s = String(name).toLowerCase();
    const m = s.match(/(\d{2,4})\s?(?:мл|ml)/), l = s.match(/(\d[.,]\d{1,3})\s?(?:л|l)(?![а-яa-z0-9])/);
    const want = m ? +m[1] : l ? parseFloat(l[1].replace(',', '.')) * 1000 : 0;
    if (want) return Math.abs(want - ml) < 1 ? 1 : r3(want / ml);
    if (/чаша|glass|на чаша/.test(s)) return r3(K.glassMl(w) / ml);
    return ['spirit', 'liqueur'].includes(w.colour) ? r3(K.MEASURE_ML / ml) : 1;
  }
  let memo = {}, memoFor = null;
  function guess(name, cat) {
    if (memoFor !== D.wines) { memo = {}; memoFor = D.wines; }
    if (name in memo) return memo[name];
    let rule = null;
    if (PAIRING.test(name)) { const p = pairingRule(); rule = p.length ? p : null; }
    else if (K.kindOf(name, cat) === 'drink') {
      let best = null, bs = 0;
      K.takeList().forEach((w) => { const s = w.hype === name ? 1.1 : K.hypeTest.fit(w, name); if (s > bs) { bs = s; best = w; } });
      if (best && bs >= 0.7) rule = [[best.id, partOf(best, name)]];
    }
    return (memo[name] = rule);
  }
  K.pourGuess = guess;
  /* the rule in use: the one a manager set, else the guess; null when nothing is known */
  K.pourOf = (name, cat) => (D.pours && D.pours[name] ? D.pours[name].filter((p) => K.wine(p[0])) : guess(name, cat));
  K.pourSet = (name) => !!(D.pours && D.pours[name]);
  K.savePours = function (map) {
    D.pours = map; K.refresh(true); K.pourSoon(true);
    return K.db.doc('bosettings/pours').set({ json: JSON.stringify(map), at: Date.now(), by: K.myName() }).catch(K.writeFailed);
  };

  /* ---------- what was sold since each count ---------- */
  let cache = {}, timer = 0, busy = false, again = false, lastSig = '';
  const stamp = (day, t) => { const p = String(t || '00:00').split(':'); return new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10), +p[0] || 0, +p[1] || 0).getTime(); };
  K.recountSold = async function () {
    const counted = K.takeList().filter((w) => D.cellar[w.id]);
    if (!counted.length) return null;
    /* from the oldest count, three months back at most: the bottles in and out are kept as long */
    const first = Math.max(Math.min.apply(null, counted.map((w) => D.cellar[w.id].at || 0)), Date.now() - 92 * 86400000);
    /* and why: for each drink, the articles that took something off it, with how many were sold and the part of
       a bottle each takes. Kept on this device for the drink's own sheet, so a wrong number can be traced. */
    const sold = {}, why = {};
    let upto = 0;
    for (let d = K.parseYmd(K.ymd(new Date(first))); K.ymd(d) <= K.day(0); d = K.addDays(d, 1)) {
      const day = K.ymd(d), rows = cache[day] || (cache[day] = await K.calRows(day));
      rows.forEach((r) => {
        const q = +r[R.qty] || 0, ts = stamp(day, r[R.t]);
        if (ts > upto) upto = ts;
        if (!q) return;
        const rule = K.pourOf(String(r[R.item] || ''), r[R.cat]);
        if (!rule) return;
        rule.forEach((p) => { const c = D.cellar[p[0]]; if (!c || ts < c.at) return;
          sold[p[0]] = (sold[p[0]] || 0) + q * (+p[1] || 0);
          const a = String(r[R.item] || ''), e = (why[p[0]] = why[p[0]] || {})[a] || (why[p[0]][a] = [0, +p[1] || 0]); e[0] += q; });
      });
    }
    const m = {};
    Object.keys(sold).forEach((id) => { if (Math.abs(sold[id]) > 0.0005) m[id] = [r3(sold[id]), D.cellar[id].at]; });
    const json = JSON.stringify(m);
    K.soldWhy = why; K.soldWhyAt = Date.now(); K.refresh();
    if (D.sold && JSON.stringify(D.sold.m) === json && D.sold.upto === upto) return D.sold;
    const doc = { at: Date.now(), upto: upto, json: json, by: K.myName() };
    K.setSold(doc); K.refresh(true);
    try { await K.db.doc('fohsettings/sold').set(doc); } catch (e) { K.writeFailed(e); }
    return D.sold;
  };
  /* asked for whenever a count, a rule or the sales change; `fresh` when the sales lines themselves may have changed */
  K.pourSoon = function (fresh) {
    if (fresh) { cache = {}; lastSig = ''; }
    if (!D.cellarLoaded || !D.winesLoaded || !D.officeLoaded || !D.settingsLoaded || !K.canEdit()) return;
    const sig = K.takeList().map((w) => (D.cellar[w.id] ? w.id + ':' + D.cellar[w.id].at : '')).join('|');
    if (sig === lastSig && !fresh) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (busy) { again = true; return; }
      busy = true; lastSig = sig;
      K.recountSold().catch(() => { lastSig = ''; }).then(() => { busy = false; if (again) { again = false; K.pourSoon(true); } });
    }, 1200);
  };
  const save0 = K.saveSales;
  K.saveSales = function (byCal) { return save0(byCal).then((x) => { K.pourSoon(true); return x; }); };

  /* ---------- the page of rules ---------- */
  const partText = (w, part) => {
    if (Math.abs(part - 1) < 0.001) return 'one bottle';
    const ml = Math.round(part * K.bottleL(w) * 1000);
    return String(r3(part)).replace(/^0\./, '0.') + ' of a bottle (' + ml + ' ml)';
  };
  const ruleText = (rule) => (!rule ? 'Not matched: takes nothing off' : !rule.length ? 'Takes nothing off the shelf'
    : rule.length > 2 ? rule.length + ' wines, a part of each' : rule.map((p) => title(K.wine(p[0])) + ' · ' + partText(K.wine(p[0]), p[1])).join(' + '));
  /* the drink articles sold in the days on this device, and every article with a rule */
  function articles() {
    const m = {};
    Object.keys(D.days || {}).forEach((ds) => {
      const it = D.days[ds] && D.days[ds].x && D.days[ds].x.items;
      if (!it) return;
      Object.keys(it).forEach((n) => { const a = m[n] || (m[n] = { name: n, qty: 0, cat: it[n][2] || '' }); a.qty += +it[n][0] || 0; });
    });
    Object.keys(D.pours || {}).forEach((n) => { if (!m[n]) m[n] = { name: n, qty: 0, cat: '' }; });
    return Object.keys(m).map((n) => m[n]).filter((a) => K.pourSet(a.name) || PAIRING.test(a.name) || K.kindOf(a.name, a.cat) === 'drink')
      .map((a) => { a.rule = K.pourOf(a.name, a.cat); a.set = K.pourSet(a.name); a.state = a.set ? 'set' : a.rule ? 'guess' : 'none'; return a; });
  }
  K.pourArticles = articles;
  K.SHEETS.pours = function (S) {
    const all = articles(), f = S.f || 'none';
    const n = { none: 0, guess: 0, set: 0 };
    all.forEach((a) => n[a.state]++);
    const list = all.filter((a) => a.state === f && K.matches(a.name + ' ' + (a.rule || []).map((p) => title(K.wine(p[0]))).join(' '), S.q || '')).sort((a, b) => b.qty - a.qty);
    return K.sheet('What a sale takes off', h('div', { class: 'stack' },
      h('p', { class: 'hint' }, 'The stock is your count, plus the bottles booked in, minus what was sold. Each article sold takes its part off a bottle: a bottle takes one, a glass or a measure a part. The app guesses from the name; check the guesses and set the ones it could not match.'),
      K.seg([['none', 'Not matched · ' + n.none], ['guess', 'Guessed · ' + n.guess], ['set', 'Checked · ' + n.set]], f, (v) => { S.f = v; K.render(); }, { class: 'seg', 'aria-label': 'Which articles' }),
      K.searchBox('pq', S.q || '', 'Search an article or a drink', (v) => { S.q = v; K.render(); }),
      list.length ? h('div', { class: 'mg-list' }, list.slice(0, 150).map((a) => h('button', { type: 'button', class: 'mg-row', onclick: () => { ui.sheet = { type: 'pour', name: a.name, cat: a.cat, back: { f: f, q: S.q || '' } }; K.render(); } },
        h('span', { class: 'to-txt' }, h('b', null, a.name), h('span', { class: 'muted' }, ruleText(a.rule) + (a.qty ? ' · sold ' + K.num(a.qty) : ''))), K.icon('next'))))
        : h('div', { class: 'empty' }, h('strong', null, f === 'none' ? 'Every drink article has a rule' : 'Nothing here'), f === 'none' ? 'Articles show here once they are sold and the sales are read.' : '')), { wide: true });
  };
  K.SHEETS.pour = function (S) {
    const drinks = K.takeList().slice().sort((a, b) => title(a).localeCompare(title(b)));
    if (!S.parts) { const r = K.pourOf(S.name, S.cat); S.parts = (r && r.length ? r : [['', 1]]).map((p) => [p[0], String(p[1])]); }
    const back = () => { ui.sheet = Object.assign({ type: 'pours' }, S.back || {}); K.render(); };
    const put = (rule) => { const m = Object.assign({}, D.pours || {}); if (rule) m[S.name] = rule; else delete m[S.name]; K.savePours(m); back(); };
    const save = (e) => {
      e.preventDefault();
      const rule = S.parts.map((p) => [p[0], r3(K.hypeTest.num(p[1]) || 0)]).filter((p) => p[0] && p[1] > 0);
      if (!rule.length) { K.toast('Choose the drink and how much of the bottle one sale takes.', { tone: 'bad' }); return; }
      put(rule); K.toast('Saved. The stock is being summed again.');
    };
    const chip = (i, label, v) => h('button', { type: 'button', class: 'btn small', onclick: () => { S.parts[i][1] = String(v); K.render(); } }, label);
    return K.sheet(S.name, h('form', { class: 'stack', onsubmit: save },
      h('p', { class: 'hint' }, 'What one of these takes off the shelf when it is sold.'),
      S.parts.map((p, i) => {
        const w = K.wine(p[0]), ml = w ? K.bottleL(w) * 1000 : 750;
        return h('div', { class: 'o-card stack' },
          K.field('Drink', h('select', { class: 'input', onchange: (e) => { p[0] = e.target.value; K.render(); } }, h('option', { value: '' }, 'Choose a drink'), drinks.map((d) => h('option', { value: d.id, selected: d.id === p[0] ? true : null }, title(d))))),
          K.field('Part of a bottle', h('input', { class: 'input mono', inputmode: 'decimal', value: p[1], oninput: (e) => { p[1] = e.target.value; } }), w ? 'The bottle holds ' + Math.round(ml) + ' ml. 1 is the whole bottle.' : '1 is the whole bottle.'),
          h('div', { class: 'btns' }, chip(i, 'Bottle', 1), chip(i, 'Glass', r3((w ? K.glassMl(w) : K.GLASS_ML) / ml)), chip(i, '50 ml', r3(50 / ml)), chip(i, 'Pairing pour', K.PAIR_PART),
            S.parts.length > 1 ? h('button', { type: 'button', class: 'btn small', onclick: () => { S.parts.splice(i, 1); K.render(); } }, 'Remove') : null));
      }),
      h('button', { type: 'button', class: 'btn', onclick: () => { S.parts.push(['', '1']); K.render(); } }, 'Add another drink'),
      h('button', { class: 'btn primary wide', type: 'submit' }, 'Save'),
      h('button', { type: 'button', class: 'btn wide', onclick: () => { put([]); K.toast('It takes nothing off the shelf.'); } }, 'It takes nothing off the shelf'),
      K.pourSet(S.name) ? h('button', { type: 'button', class: 'linkish', onclick: () => { put(null); K.toast('Back to the app’s guess.'); } }, 'Back to the app’s guess') : null));
  };
  /* ---------- a count written on paper, brought in as a file ----------
     Lines of "drink;bottles;millilitres": bottles for what is counted in bottles (an open one as its part), millilitres
     for the spirits, turned into bottles by the bottle's own size. The count is saved with the hour it was made, so
     what sold after that hour is taken off it. */
  const plain = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9а-я]+/g, ' ').trim();
  function readCount(text) {
    const by = {}, rows = [], miss = [];
    K.takeList().forEach((w) => { by[plain(title(w))] = w; });
    String(text).replace(/^﻿/, '').split(/\r?\n/).forEach((line, i) => {
      const c = line.split(';').map((x) => x.trim());
      if (!c[0] || (i === 0 && !/\d/.test(c[1] + c[2]))) return;
      const w = by[plain(c[0])], b = K.hypeTest.num(c[1] || ''), ml = K.hypeTest.num(c[2] || '');
      if (!w || (b == null && ml == null)) { miss.push(c[0]); return; }
      rows.push({ w: w, n: Math.round((ml != null && b == null ? ml / (K.bottleL(w) * 1000) : b) * 100) / 100, ml: b == null ? ml : null });
    });
    return { rows: rows, miss: miss };
  }
  const pad = (n) => String(n).padStart(2, '0');
  K.SHEETS.countfile = function (S) {
    if (S.when == null) { const d = new Date(); S.when = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
    const pick = () => K.pickFile('', false, (f) => f[0].text().then((t) => { S.got = readCount(t); if (!S.got.rows.length) K.toast('No drink was found in that file. It must be the count file that ends in .csv, not the Excel one.', { tone: 'bad' }); K.render(); }, () => K.toast('That file could not be read.', { tone: 'bad' })));
    const save = async () => {
      const at = new Date(S.when).getTime();
      if (!at || at > Date.now() + 60000) { K.toast('Set when the count was made. It cannot be later than now.', { tone: 'bad' }); return; }
      S.busy = true; K.render();
      for (const r of S.got.rows) await K.countBottles(r.w, r.n, true, { at: at, paper: true });
      ui.sheet = null; K.refresh(true); K.pourSoon(true); K.toast(S.got.rows.length + ' drinks counted. What sold since is being taken off.');
    };
    const g = S.got;
    return K.sheet('A count from a file', h('div', { class: 'stack' },
      h('p', { class: 'hint' }, 'For a count made on paper. The file has a line for each drink: its name as on the count sheet, the bottles (an open bottle as its part), and for spirits the millilitres. Every drink in the file gets this count, made at the time you set here.'),
      K.field('When the count was made', h('input', { class: 'input', type: 'datetime-local', value: S.when, oninput: (e) => { S.when = e.target.value; } })),
      h('button', { type: 'button', class: 'btn' + (g ? '' : ' primary') + ' wide', onclick: pick }, g ? 'Choose another file' : 'Choose the file'),
      /* a phone that will not hand over the file: the lines can be pasted instead */
      g && g.rows.length ? null : K.field('Or paste the lines of the file here', h('textarea', { class: 'input', rows: 4, placeholder: 'Drink;Bottles;Millilitres', oninput: (e) => { S.paste = e.target.value; } })),
      g && g.rows.length ? null : h('button', { type: 'button', class: 'btn wide', onclick: () => { S.got = readCount(S.paste || ''); if (!S.got.rows.length) K.toast('No drink was found in those lines.', { tone: 'bad' }); K.render(); } }, 'Read the pasted lines'),
      g ? h('p', { class: 'banner' }, h('b', null, g.rows.length + ' drinks found. '), g.miss.length ? g.miss.length + ' lines match no drink and are left out: ' + g.miss.join(', ') + '.' : 'Every line matches a drink.') : null,
      g && g.rows.length ? h('div', { class: 'o-facts' }, g.rows.map((r) => h('div', { class: 'o-fact' }, h('span', { class: 'muted' }, title(r.w)), h('b', null, K.qtyText(r.n) + (r.ml != null ? ' · ' + Math.round(r.ml) + ' ml' : ''))))) : null,
      g && g.rows.length ? h('button', { type: 'button', class: 'btn primary wide', disabled: S.busy ? true : null, onclick: save }, S.busy ? 'Saving…' : 'Save these ' + g.rows.length + ' counts') : null), { wide: true });
  };
})();
