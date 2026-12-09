/* On the floor book's page: passes a Refresh request on to the extension and the answer back to the book. */
(function () {
  'use strict';
  const say = (m) => window.postMessage(m, location.origin);
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.type !== 'komat-fetch') return;
    const id = e.data.id;
    try { chrome.runtime.sendMessage({ type: 'fetch' }, (res) => { say(Object.assign({ type: 'komat-reservations', station: true, id: id }, res || { rows: [], error: 'The station extension did not answer. Reload this page.' })); }); }
    catch (x) { say({ type: 'komat-reservations', station: true, id: id, rows: [], error: 'The station extension was updated. Reload this page.' }); }
  });
  say({ type: 'komat-station-ext', v: 1 });
  setInterval(() => say({ type: 'komat-station-ext', v: 1 }), 20000);
})();
