/* Runs inside the reservation tool's page, and inside Hype's. Keeps a copy of the data answers the page itself
   asks for (the same ones that fill its screen), so they can be handed over when a Komat book asks. Nothing
   leaves the page unless tool.js or hype.js asks for it. */
(function () {
  'use strict';
  if (window.__komatHook) return; window.__komatHook = true;
  const kept = [], MAX = 40, BIG = 6000000;
  const keep = (url, text) => { if (!text || text.length > BIG || !/^\s*[[{]/.test(text)) return; kept.push({ url: String(url || ''), text: text, at: Date.now() }); if (kept.length > MAX) kept.shift(); };
  const of = window.fetch;
  if (of) window.fetch = function () {
    const p = of.apply(this, arguments), a = arguments[0], url = a && a.url ? a.url : a;
    p.then((res) => { try { const ct = res.headers.get('content-type') || ''; if (/json|text\/plain/i.test(ct)) res.clone().text().then((t) => keep(url, t), () => {}); } catch (e) { /* not readable */ } }, () => {});
    return p;
  };
  const open = XMLHttpRequest.prototype.open, send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, url) { this.__komatUrl = url; return open.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () {
    this.addEventListener('load', () => { try { const t = this.responseType === '' || this.responseType === 'text' ? this.responseText : this.responseType === 'json' ? JSON.stringify(this.response) : ''; keep(this.__komatUrl, t); } catch (e) { /* not readable */ } });
    return send.apply(this, arguments);
  };
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.type !== 'komat-collect') return;
    window.postMessage({ type: 'komat-captures', id: e.data.id, list: kept.slice() }, location.origin);
  });
})();
