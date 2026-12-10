/* The go-between. A Komat book's page asks; this finds the tab that has the answer and passes the question on. */
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

/* ---------- the reservations ---------- */
/* Asked by the floor book's page: reload the open reservation tool tab so it loads its data afresh, wait
   for it, and collect what it loaded. */
async function run() {
  const tabs = await chrome.tabs.query({ url: 'https://*.reservation.tools/*' });
  if (!tabs.length) return { rows: [], error: 'No reservation tool tab is open on the restaurant computer.' };
  const tab = tabs.find((t) => /app\./.test(t.url)) || tabs[0];
  await chrome.tabs.reload(tab.id);
  for (let i = 0; i < 60; i++) { await wait(500); const t = await chrome.tabs.get(tab.id); if (t.status === 'complete' && i > 2) break; }
  await wait(7000);
  try { return await chrome.tabs.sendMessage(tab.id, { type: 'collect' }); }
  catch (e) { return { rows: [], error: 'The reservation tool tab could not be read. Reload it once by hand.' }; }
}

/* ---------- Hype ---------- */
/* Asked by the back office's page: reload the open Hype tab so its lists are fresh, and tell it to read them
   (hype.js does the reading). That takes minutes, longer than Chrome lets this go-between wait for one answer, so
   the Hype tab is only told to start. It sends word as it goes and when it is done, and each of those messages is
   passed on to the back office's page. Hype's address is the one manifest.json names for hype.js: Hype's own
   servers, whichever of them the restaurant's is. */
const scriptsFor = (file) => ((chrome.runtime.getManifest().content_scripts || []).find((c) => (c.js || []).includes(file)) || {}).matches || [];
const HYPE = scriptsFor('hype.js'), BOOKS = scriptsFor('app.js');
async function startHype(msg) {
  const tabs = await chrome.tabs.query({ url: HYPE });
  if (!tabs.length) return { error: 'No Hype tab is open on the restaurant computer.' };
  const tab = tabs.find((t) => /back-office/.test(t.url || '')) || tabs[0];
  await chrome.tabs.reload(tab.id);
  for (let i = 0; i < 60; i++) { await wait(500); const t = await chrome.tabs.get(tab.id); if (t.status === 'complete' && i > 1) break; }
  await wait(1500);
  try { return (await chrome.tabs.sendMessage(tab.id, { type: 'hype-collect', id: msg.id, want: msg.want })) || { error: 'The Hype tab did not answer. Reload it once by hand.' }; }
  catch (e) { return { error: 'The Hype tab could not be read. Reload it once by hand.' }; }
}
async function toBooks(msg) {
  const tabs = await chrome.tabs.query({ url: BOOKS });
  tabs.forEach((t) => { chrome.tabs.sendMessage(t.id, msg).catch(() => { /* a tab without the page script */ }); });
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg) return;
  if (msg.type === 'fetch') {
    run().then(reply, (e) => reply({ rows: [], error: 'The station extension failed: ' + (e && e.message) }));
    return true;
  }
  if (msg.type === 'hype') {
    startHype(msg).then(reply, (e) => reply({ error: 'The station extension failed: ' + (e && e.message) }));
    return true;
  }
  if (msg.type === 'hype-progress' || msg.type === 'hype-done') toBooks(msg);
  /* the Hype tab asks for a pause: this go-between keeps the time, because Chrome slows the clocks of a tab
     nobody is looking at */
  if (msg.type === 'hype-wait') { setTimeout(() => reply(true), Math.max(0, Math.min(+msg.ms || 0, 20000))); return true; }
});
