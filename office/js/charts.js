/* The office's figures and charts: stat tiles, columns over time, ranked bars, one whole split into its parts, and
   a meter against a target. All of them are plain HTML, so they scale with the page and read well on a phone.
   Every mark answers to a finger, a mouse and the keyboard with the exact numbers, and every chart can be turned
   into a table. One hue says "how much"; the three part colours always mean food, drinks and the rest. */
(function () {
  'use strict';
  const K = window.K, h = K.h, ui = K.ui;
  const C = (K.chart = {});

  /* ---------- the one tooltip ---------- */
  let tip = null, tipFor = null, tipT = null;
  function showTip(el, lines) {
    if (!tip) { tip = h('div', { class: 'ch-tip', role: 'tooltip', hidden: true }); document.body.append(tip); }
    tip.textContent = '';
    lines.forEach((l, i) => tip.append(h(i ? 'span' : 'b', null, l)));
    tip.hidden = false; tipFor = el;
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, ht = tip.offsetHeight;
    let x = r.left + r.width / 2 - w / 2, y = r.top - ht - 8;
    x = Math.max(8, Math.min(x, window.innerWidth - w - 8));
    if (y < 8) y = Math.min(window.innerHeight - ht - 8, r.bottom + 8);
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
    /* under a finger nothing ever "leaves" the mark, so the tooltip goes away by itself after a few seconds */
    clearTimeout(tipT);
    tipT = setTimeout(() => hideTip(), 3500);
  }
  function hideTip(el) { if (tip && (!el || el === tipFor)) { tip.hidden = true; tipFor = null; } }
  K.chartTipOff = () => hideTip();
  /* another page: whatever was pointed at is gone */
  window.addEventListener('hashchange', () => hideTip());
  window.addEventListener('scroll', () => hideTip(), { passive: true, capture: true });
  /* a tap anywhere else puts it away */
  document.addEventListener('pointerdown', (e) => { if (tipFor && !tipFor.contains(e.target)) hideTip(); }, true);
  /* a mark that tells its numbers: on hover, on a tap, and when the keyboard lands on it */
  function mark(el, lines) {
    el.tabIndex = 0;
    el.setAttribute('aria-label', lines.join(', '));
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') showTip(el, lines); });
    el.addEventListener('pointerleave', () => hideTip(el));
    el.addEventListener('focus', () => { if (el.matches(':focus-visible')) showTip(el, lines); });
    el.addEventListener('blur', () => hideTip(el));
    /* a tap shows it, a second tap on the same mark puts it away */
    let was = false;
    el.addEventListener('pointerdown', () => { was = tipFor === el && !!tip && !tip.hidden; });
    el.addEventListener('click', () => { if (was) hideTip(el); else showTip(el, lines); was = false; });
    return el;
  }

  /* ---------- a number on its own ---------- */
  /* delta: {text: '+12% on a usual Friday', dir: 1 | -1 | 0, good: true | false | null} */
  C.delta = function (d) {
    if (!d) return null;
    const tone = d.good == null || !d.dir ? '' : d.good ? ' good' : ' bad';
    return h('span', { class: 'o-delta' + tone }, d.dir ? h('span', { class: 'o-arrow', 'aria-hidden': 'true' }, d.dir > 0 ? '▲' : '▼') : null, d.text);
  };
  C.tile = (label, value, delta, note) => h('div', { class: 'o-tile' }, h('span', { class: 'o-tile-l' }, label), h('b', { class: 'o-tile-v' }, value), C.delta(delta), note ? h('span', { class: 'o-tile-n' }, note) : null);
  /* how a number moved against another: null when there is nothing to compare with */
  C.versus = function (now, before, what, upGood) {
    if (!before || before <= 0) return null;
    const p = ((now - before) / before) * 100, dir = Math.abs(p) < 0.5 ? 0 : p > 0 ? 1 : -1;
    return { text: (dir ? (p > 0 ? '+' : '−') + Math.abs(p).toFixed(Math.abs(p) < 10 ? 1 : 0).replace(/\.0$/, '') + '% ' : 'the same as ') + what, dir: dir, good: dir ? (dir > 0) === (upGood !== false) : null };
  };

  /* ---------- axis: round numbers a person would pick ---------- */
  function niceMax(v) {
    if (!(v > 0)) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 4 ? 4 : n <= 5 ? 5 : n <= 8 ? 8 : 10) * p;
  }
  const compact = (v, top) => (top >= 10000 ? (v / 1000).toFixed(v % 1000 ? 1 : 0).replace(/\.0$/, '') + 'K' : K.num(v));

  /* ---------- columns: one thing over time, or over the hours of a day ---------- */
  /* data: [{label, value, tip: [title, line, ...]}]; opts: {fmt, every: show every nth label, lead: label under the first of each group} */
  C.columns = function (data, opts) {
    opts = opts || {};
    const max = Math.max.apply(null, data.map((d) => d.value).concat([0])), top = niceMax(max), fmt = opts.fmt || K.num;
    const ticks = [0, top / 2, top];
    const peak = max > 0 ? data.findIndex((d) => d.value === max) : -1;
    const every = opts.every || Math.max(1, Math.ceil(data.length / (opts.labels || 7)));
    const plot = h('div', { class: 'ch-plot', style: '--n:' + data.length },
      data.map((d, i) => {
        const v = Math.max(0, d.value) / top;
        const col = h('div', { class: 'ch-col' + (d.dim ? ' dim' : '') }, h('span', { class: 'ch-bar', style: 'height:' + (v * 100).toFixed(2) + '%' },
          /* only the best one carries its number; the axis, the tooltip and the table have the rest */
          i === peak && data.length > 1 ? h('span', { class: 'ch-cap' + (i > data.length * 0.8 ? ' end' : i < data.length * 0.2 ? ' start' : '') }, fmt(d.value)) : null));
        return mark(col, d.tip || [d.label, fmt(d.value)]);
      }));
    return h('div', { class: 'ch-cols' + (data.length > 40 ? ' dense' : '') },
      h('div', { class: 'ch-frame' },
        h('div', { class: 'ch-grid', 'aria-hidden': 'true' }, ticks.map((t) => h('span', { class: 'ch-tick', style: 'bottom:' + (t / top) * 100 + '%' }, h('i', null, compact(t, top))))),
        plot),
      h('div', { class: 'ch-x', style: '--n:' + data.length, 'aria-hidden': 'true' }, data.map((d, i) => h('span', null, (opts.showLabel ? opts.showLabel(d, i) : i % every === 0) ? d.short || d.label : ''))));
  };

  /* ---------- ranked bars: who or what, most first ---------- */
  /* rows: [{name, value, note, tip, onclick}]; opts: {fmt, max} */
  C.bars = function (rows, opts) {
    opts = opts || {};
    const max = opts.max || Math.max.apply(null, rows.map((r) => r.value).concat([0])) || 1, fmt = opts.fmt || K.num;
    return h('div', { class: 'ch-bars' }, rows.map((r, i) => {
      const row = h(r.onclick ? 'button' : 'div', { class: 'ch-row', type: r.onclick ? 'button' : null, onclick: r.onclick || null },
        h('span', { class: 'ch-rank', 'aria-hidden': 'true' }, String(i + 1)),
        h('span', { class: 'ch-name' }, r.name, r.note ? h('small', null, r.note) : null),
        h('span', { class: 'ch-val' }, fmt(r.value)),
        h('span', { class: 'ch-track' }, h('span', { class: 'ch-fill', style: 'width:' + Math.max(0, (r.value / max) * 100).toFixed(2) + '%' })));
      return mark(row, r.tip || [r.name, fmt(r.value)]);
    }));
  };

  /* ---------- one whole and its parts: food, drinks and the rest ---------- */
  /* parts: [{key: 'food' | 'drink' | 'other' | 'p4', name, value}] */
  C.split = function (parts, opts) {
    opts = opts || {};
    const fmt = opts.fmt || K.eur, total = parts.reduce((s, p) => s + Math.max(0, p.value), 0);
    if (!(total > 0)) return h('p', { class: 'muted' }, 'Nothing to split yet.');
    const live = parts.filter((p) => p.value > 0);
    return h('div', { class: 'ch-split' },
      h('div', { class: 'ch-seg', role: 'img', 'aria-label': live.map((p) => p.name + ' ' + Math.round((p.value / total) * 100) + '%').join(', ') },
        live.map((p) => {
          const share = p.value / total;
          /* the share is printed inside only where it fits with room to spare */
          return mark(h('span', { class: 'ch-part c-' + p.key, style: 'flex-grow:' + share.toFixed(4) }, share >= 0.12 ? h('i', null, Math.round(share * 100) + '%') : null), [p.name, fmt(p.value), K.pct(share * 100) + ' of the total']);
        })),
      h('ul', { class: 'ch-legend' }, parts.map((p) => h('li', null, h('span', { class: 'ch-key c-' + p.key, 'aria-hidden': 'true' }), h('span', { class: 'ch-leg-n' }, p.name), h('b', null, fmt(p.value)), h('span', { class: 'muted' }, total ? K.pct((p.value / total) * 100, 0) : '')))));
  };

  /* ---------- a ratio against its target (a cost: lower is better) ---------- */
  C.meter = function (label, value, target, note) {
    const known = value != null && isFinite(value), over = known ? value - target : 0;
    const state = !known ? 'none' : over <= 0 ? 'good' : over <= 3 ? 'warn' : 'bad';
    const scale = Math.max(target * 2, known ? value * 1.15 : 0, 10);
    const words = !known ? 'Not enough numbers yet' : over <= 0 ? 'On target' : K.pct(over) .replace('%', '') + ' points over target';
    return h('div', { class: 'o-meter m-' + state },
      h('div', { class: 'o-meter-top' }, h('span', { class: 'o-tile-l' }, label), h('b', { class: 'o-meter-v' }, known ? K.pct(value) : '–')),
      h('div', { class: 'o-meter-track', role: 'img', 'aria-label': label + ': ' + (known ? K.pct(value) : 'unknown') + ', target ' + K.pct(target) },
        known ? h('span', { class: 'o-meter-fill', style: 'width:' + Math.min(100, (value / scale) * 100).toFixed(1) + '%' }) : null,
        h('span', { class: 'o-meter-goal', style: 'left:' + ((target / scale) * 100).toFixed(1) + '%' })),
      h('div', { class: 'o-meter-foot' },
        h('span', { class: 'o-state' }, state === 'good' ? K.icon('check') : state === 'none' ? null : K.icon('alert'), words),
        h('span', { class: 'muted' }, 'target ' + K.pct(target))),
      note ? h('p', { class: 'o-meter-n' }, note) : null);
  };

  /* ---------- a card around a chart, with its numbers as a table one tap away ---------- */
  /* table: {head: ['Day', 'Takings'], rows: [[...], ...], num: [1]} (num: the columns set to the right) */
  C.card = function (key, title, sub, body, table, extra) {
    ui.tables = ui.tables || {};
    const on = !!ui.tables[key] && table;
    const num = (table && table.num) || [];
    return h('section', { class: 'o-card' },
      h('div', { class: 'o-card-h' }, h('div', null, h('h2', null, title), sub ? h('p', { class: 'muted' }, sub) : null),
        extra || null,
        table ? h('button', { type: 'button', class: 'o-tbl-btn', 'aria-pressed': on ? 'true' : 'false', 'aria-label': (on ? 'Show the chart: ' : 'Show the numbers as a table: ') + title, onclick: () => { ui.tables[key] = !on; K.render(); } }, K.icon(on ? 'chart' : 'table'), on ? 'Chart' : 'Table') : null),
      on ? h('div', { class: 'o-tbl-wrap' }, h('table', { class: 'o-tbl' },
        h('thead', null, h('tr', null, table.head.map((c, i) => h('th', { scope: 'col', class: num.includes(i) ? 'r' : '' }, c)))),
        h('tbody', null, table.rows.map((r) => h('tr', null, r.map((c, i) => h(i ? 'td' : 'th', { scope: i ? null : 'row', class: num.includes(i) ? 'r' : '' }, c))))))) : body);
  };
  /* a plain table, for the lists that are tables to begin with */
  C.table = function (head, rows, num, onrow) {
    num = num || [];
    return h('div', { class: 'o-tbl-wrap' }, h('table', { class: 'o-tbl' },
      h('thead', null, h('tr', null, head.map((c, i) => h('th', { scope: 'col', class: num.includes(i) ? 'r' : '' }, c)))),
      h('tbody', null, rows.map((r, ri) => h('tr', { class: onrow ? 'tap' : '', onclick: onrow ? () => onrow(ri) : null }, r.map((c, i) => h(i ? 'td' : 'th', { scope: i ? null : 'row', class: num.includes(i) ? 'r' : '' }, c)))))));
  };
})();
