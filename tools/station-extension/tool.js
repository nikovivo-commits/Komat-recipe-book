/* On the reservation tool's page: when the background asks, takes what hook.js kept, finds the list that
   looks like reservations, and answers with its rows. Also says, in field names only, what it saw. */
(function () {
  'use strict';
  const prim = (v) => v == null || typeof v !== 'object';
  function flat(o, pre, out, depth) {
    Object.keys(o).forEach((k) => {
      const v = o[k], key = pre + k;
      if (prim(v)) { if (v != null && v !== '') out[key] = v; }
      else if (Array.isArray(v)) {
        if (v.every(prim)) out[key] = v.join(', ');
        else out[key] = v.map((x) => (x && (x.name || x.title || x.number || x.label || x.id)) || '').filter(Boolean).join(', ');
      } else if (depth < 3) flat(v, key + '_', out, depth + 1);
    });
    return out;
  }
  function arrays(v, path, out, depth) {
    if (!v || typeof v !== 'object' || depth > 5) return;
    if (Array.isArray(v)) { if (v.length && v.every((x) => x && typeof x === 'object' && !Array.isArray(x))) out.push({ path: path || '(top)', arr: v }); v.slice(0, 2).forEach((x) => arrays(x, path + '[]', out, depth + 1)); }
    else Object.keys(v).forEach((k) => arrays(v[k], path ? path + '.' + k : k, out, depth + 1));
  }
  const score = (keys) => { const s = keys.join(' ').toLowerCase(); let n = 0;
    if (/date|start|time|day|when/.test(s)) n += 2; if (/name|guest|customer|client/.test(s)) n += 2;
    if (/phone|tel|mobile/.test(s)) n += 2; if (/mail/.test(s)) n += 1; if (/pax|people|party|covers|persons|guests|size/.test(s)) n += 2; if (/table/.test(s)) n += 1; if (/status|state/.test(s)) n += 1; if (/note|comment|request/.test(s)) n += 1;
    return n; };
  const kind = (v) => (typeof v === 'number' ? 'number' : typeof v === 'boolean' ? 'yes/no' : /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/.test(v) ? 'date+time' : /^\d{4}-\d\d-\d\d$/.test(v) ? 'date' : /^\d{1,2}:\d\d/.test(v) ? 'time' : /^\d{10,13}$/.test(v) ? 'digits' : 'text');
  function pick(list) {
    const found = [];
    list.forEach((c) => { let j; try { j = JSON.parse(c.text); } catch (e) { return; }
      const out = []; arrays(j, '', out, 0);
      out.forEach((a) => { const rows = a.arr.slice(0, 50000).map((x) => flat(x, '', {}, 0)), keys = Object.keys(rows[0] || {}); found.push({ url: c.url, path: a.path, rows: rows, keys: keys, score: score(keys), at: c.at }); }); });
    found.sort((a, b) => b.score - a.score || b.rows.length - a.rows.length || b.at - a.at);
    const where = (u) => { try { const x = new URL(u, location.href); return x.pathname + (x.search ? '?' + Array.from(x.searchParams.keys()).join('&') : ''); } catch (e) { return String(u).slice(0, 80); } };
    const diag = ['Page: ' + location.pathname, 'Data answers kept: ' + list.length].concat(found.slice(0, 8).map((f) => where(f.url) + ' → ' + f.path + ' × ' + f.rows.length + ' (score ' + f.score + '): ' + f.keys.slice(0, 40).map((k) => k + ':' + kind(f.rows[0][k])).join(', ')));
    const best = found[0];
    if (!best || best.score < 4) return { rows: [], diag: diag };
    /* the tool loads the day in several lists (approved, new, finished): every list shaped like the best one
       is taken, and a booking that sits in two of them is taken once */
    try { return together(found, best, diag); }
    catch (e) { diag.push('Putting the lists together failed (' + (e && e.message) + '): only the best list was taken'); return { rows: best.rows.slice(0, 5000), diag: diag }; }
  }
  function together(found, best, diag) {
    const like = (f) => f.score >= 4 && f.keys.filter((k) => best.keys.includes(k)).length >= Math.min(f.keys.length, best.keys.length) * 0.7;
    const rows = [], seen = {};
    const lists = found.filter(like);
    /* the newest answer first, so a booking the page asked for twice is taken as it stands now */
    lists.sort((a, b) => b.at - a.at).forEach((f) => f.rows.forEach((r) => { if (rows.length >= 5000) return; const k = r.id != null ? 'id' + r.id : JSON.stringify(r); if (seen[k]) return; seen[k] = true; rows.push(r); }));
    diag.push('Lists put together: ' + lists.length + ', rows: ' + rows.length);
    return { rows: rows, diag: diag, whole: rows.length < 5000 };
  }
  /* no data answers kept: read a table off the page itself */
  function fromTable() {
    const t = Array.from(document.querySelectorAll('table')).sort((a, b) => b.rows.length - a.rows.length)[0];
    if (!t || t.rows.length < 2) return [];
    const head = Array.from(t.rows[0].cells).map((c) => c.innerText.trim());
    return Array.from(t.rows).slice(1).map((r) => { const o = {}; Array.from(r.cells).forEach((c, i) => { if (head[i]) o[head[i]] = c.innerText.trim(); }); return o; });
  }
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (!msg || msg.type !== 'collect') return;
    const id = String(Date.now());
    let said = false;
    const done = (list) => { if (said) return; said = true; window.removeEventListener('message', on); clearTimeout(t);
      try { answer(list); } catch (e) { try { reply({ rows: [], error: 'The reservation tool page was read, but sorting it failed: ' + (e && e.message), diag: ['Data answers kept: ' + (list || []).length + ', letters: ' + (list || []).reduce((n, c) => n + ((c && c.text) || '').length, 0)] }); } catch (x) { /* the asker is gone */ } } };
    const answer = (list) => {
      const r = pick(list || []);
      if (!r.rows.length) { const rows = fromTable(); if (rows.length) { r.rows = rows; r.diag.push('Read from a table on the page: ' + Object.keys(rows[0]).join(', ')); } }
      if (/login|signin|sign-in|auth/i.test(location.pathname)) r.error = 'The reservation tool is asking to sign in on the restaurant computer.';
      reply(r); };
    const on = (e) => { if (e.source === window && e.data && e.data.type === 'komat-captures' && e.data.id === id) done(e.data.list); };
    const t = setTimeout(() => done([]), 3000);
    window.addEventListener('message', on);
    window.postMessage({ type: 'komat-collect', id: id }, location.origin);
    return true;
  });
})();
