/* Runs inside the reservation tool's page, and inside Hype's. Keeps a copy of the data answers the page itself
   asks for (the same ones that fill its screen), so they can be handed over when a Komat book asks. Nothing
   leaves the page unless tool.js or hype.js asks for it. */
(function () {
  'use strict';
  /* Hype is reached at its own servers, or, inside the restaurant, at the till's address on the local network.
     The manifest cannot name "any local address", so it names every plain-http page and this line leaves all
     others alone at once. */
  if (location.protocol === 'http:' && !/(^|\.)athype\.net$|^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\.\d/.test(location.hostname)) return;
  if (window.__komatHook) return; window.__komatHook = true;
  const kept = [], MAX = 40, BIG = 6000000;
  const keep = (url, text) => { if (!text || text.length > BIG || !/^\s*[[{]/.test(text)) return; kept.push({ url: String(url || ''), text: text, at: Date.now() }); if (kept.length > MAX) kept.shift(); };
  /* How many of the page's requests are still out and how many have come back, so that a reader can tell when a
     list has finished loading. Said to the page's window only once a reader (hype.js) has asked for it. */
  let out = 0, back = 0, tell = false;
  const net = () => { if (tell) window.postMessage({ type: 'komat-net', out: out, back: back }, location.origin); };
  const sent = () => { out++; }, came = () => { out = Math.max(0, out - 1); back++; net(); };
  const of = window.fetch;
  if (of) window.fetch = function () {
    const p = of.apply(this, arguments), a = arguments[0], url = a && a.url ? a.url : a;
    sent(); p.then(came, came);
    p.then((res) => { try { const ct = res.headers.get('content-type') || ''; if (/json|text\/plain/i.test(ct)) res.clone().text().then((t) => keep(url, t), () => {}); } catch (e) { /* not readable */ } }, () => {});
    return p;
  };
  const open = XMLHttpRequest.prototype.open, send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, url) { this.__komatUrl = url; return open.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () {
    this.addEventListener('load', () => { try { const t = this.responseType === '' || this.responseType === 'text' ? this.responseText : this.responseType === 'json' ? JSON.stringify(this.response) : ''; keep(this.__komatUrl, t); } catch (e) { /* not readable */ } });
    const fin = () => came();
    sent(); this.addEventListener('loadend', fin, { once: true });
    try { return send.apply(this, arguments); } catch (e) { this.removeEventListener('loadend', fin); came(); throw e; }
  };
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data && e.data.type === 'komat-net-watch') { tell = true; net(); return; }
    if (e.source !== window || !e.data || e.data.type !== 'komat-collect') return;
    window.postMessage({ type: 'komat-captures', id: e.data.id, list: kept.slice() }, location.origin);
  });
})();
