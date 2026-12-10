/* On a Komat book's page (the floor book or the back office): passes a Refresh request on to the extension and
   the answer back to the book. */
(function () {
  'use strict';
  const say = (m) => window.postMessage(m, location.origin);
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data) return;
    const id = e.data.id;
    /* the floor book asks for the reservations: the answer comes back in one piece */
    if (e.data.type === 'komat-fetch') {
      try { chrome.runtime.sendMessage({ type: 'fetch' }, (res) => { say(Object.assign({ type: 'komat-reservations', station: true, id: id }, res || { rows: [], error: 'The station extension did not answer. Reload this page.' })); }); }
      catch (x) { say({ type: 'komat-reservations', station: true, id: id, rows: [], error: 'The station extension was updated. Reload this page.' }); }
    }
    /* the back office asks for Hype's sales or stock. Reading Hype takes minutes, so this only starts it: what was
       read arrives later, through the listener below. A refusal comes back at once. */
    if (e.data.type === 'komat-hype-fetch') {
      try { chrome.runtime.sendMessage({ type: 'hype', id: id, want: e.data.want }, (res) => { if (chrome.runtime.lastError || !res || res.error) say({ type: 'komat-hype', station: true, id: id, error: (res && res.error) || 'The station extension did not answer. Reload this page.' }); }); }
      catch (x) { say({ type: 'komat-hype', station: true, id: id, error: 'The station extension was updated. Reload this page.' }); }
    }
  });
  try {
    chrome.runtime.onMessage.addListener((msg) => {
      if (!msg) return;
      if (msg.type === 'hype-progress') say({ type: 'komat-hype-progress', id: msg.id, text: msg.text });
      if (msg.type === 'hype-done') say(Object.assign({ type: 'komat-hype', station: true, id: msg.id }, msg.result || {}));
    });
  } catch (x) { /* the extension was updated under this page: a reload brings it back */ }
  const hello = () => say({ type: 'komat-station-ext', v: 2, hype: true });
  hello();
  setInterval(hello, 20000);
})();
