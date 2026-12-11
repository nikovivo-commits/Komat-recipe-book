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
  /* an answer that never comes must not leave the book waiting in silence */
  const late = new Promise((ok) => setTimeout(() => ok({ rows: [], error: 'The reservation tool tab was reloaded but did not hand over its data within 25 seconds (station ' + chrome.runtime.getManifest().version + ').' }), 25000));
  try { return await Promise.race([chrome.tabs.sendMessage(tab.id, { type: 'collect' }), late]); }
  catch (e) { return { rows: [], error: 'The reservation tool tab could not be read (' + (e && e.message) + '). Reload it once by hand.' }; }
}

/* ---------- Hype ---------- */
/* Asked by the back office's page: reload the open Hype tab so its lists are fresh, and tell it to read them
   (hype.js does the reading). That takes minutes, longer than Chrome lets this go-between wait for one answer, so
   the Hype tab is only told to start. It sends word as it goes and when it is done, and each of those messages is
   passed on to the back office's page. Hype's address is one of Hype's own servers, or the till's
   address on the restaurant's local network (isHype below). */
const scriptsFor = (file) => ((chrome.runtime.getManifest().content_scripts || []).find((c) => (c.js || []).includes(file)) || {}).matches || [];
const HYPE = scriptsFor('hype.js'), BOOKS = scriptsFor('app.js');
/* Which Hype tab. Hype may be open in several: one left for this job, others where somebody works, and a tab that
   is loaded afresh under somebody's hands loses what they were typing. So the go-between keeps to one tab for as
   long as it is open: the one it read last time, and to begin with the one that was opened first. That tab shows
   a small mark (hype.js), with a button that sends the station to another tab. */
const kept = () => new Promise((ok) => chrome.storage.local.get('hype', (v) => ok((v && v.hype) || {})));
const keep = (v) => new Promise((ok) => chrome.storage.local.set({ hype: v }, ok));
async function hypeTab() {
  /* Hype's own servers, or the till's address on the restaurant's local network (there, only a page with Hype's kind of address) */
  const isHype = (u) => { try { const x = new URL(u); return /(^|\.)athype\.net$/.test(x.hostname) || (/^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\.\d/.test(x.hostname) && x.hash.indexOf('#/') === 0); } catch (e) { return false; } };
  const tabs = (await chrome.tabs.query({ url: HYPE })).filter((t) => isHype(t.url));
  if (!tabs.length) return { error: 'No Hype tab is open on the restaurant computer.' };
  const st = await kept(), not = (st.not || []).filter((id) => tabs.some((t) => t.id === id));
  const same = tabs.find((t) => t.id === st.tab);
  if (same) return { tab: same };
  const free = tabs.filter((t) => !not.includes(t.id)).sort((a, b) => a.id - b.id);
  /* Every open Hype tab was refused. With nothing else to read, a refusal would only block Refresh for good (and
     somebody who pressed "Not this tab" on the only tab has no way to take it back), so the refusals are
     forgotten and the oldest tab is read again. */
  if (!free.length) { const first = tabs.slice().sort((x, y) => x.id - y.id)[0]; await keep({ tab: first.id, not: [] }); return { tab: first }; }
  await keep({ tab: free[0].id, not: not });
  return { tab: free[0] };
}
/* Chrome numbers its tabs anew each time it starts, so a number remembered from yesterday may belong to another
   tab today, and a new Hype tab could look like one that was refused. What was remembered is dropped at start. */
chrome.runtime.onStartup.addListener(() => { chrome.storage.local.remove('hype'); });
async function startHype(msg) {
  const pick = await hypeTab();
  if (pick.error) return { error: pick.error };
  const tab = pick.tab;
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
  /* a Hype tab asks whether it is the one the station reads, to show its mark */
  if (msg.type === 'hype-mine') { kept().then((st) => reply({ mine: !!(sender.tab && sender.tab.id === st.tab) }), () => reply({ mine: false })); return true; }
  /* "Not this tab", pressed on the mark: the station reads another Hype tab from now on */
  if (msg.type === 'hype-not-this') {
    kept().then((st) => { const id = sender.tab && sender.tab.id, not = (st.not || []).filter((x) => x !== id); if (id != null) not.push(id); return keep({ tab: st.tab === id ? null : st.tab, not: not.slice(-40) }); }).then(() => reply(true), () => reply(false));
    return true;
  }
  /* the Hype tab asks for a pause: this go-between keeps the time, because Chrome slows the clocks of a tab
     nobody is looking at */
  if (msg.type === 'hype-wait') { setTimeout(() => reply(true), Math.max(0, Math.min(+msg.ms || 0, 20000))); return true; }
});
