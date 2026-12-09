/* Asked by the floor book's page: reload the open reservation tool tab so it loads its data afresh, wait
   for it, and collect what it loaded. */
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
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
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || msg.type !== 'fetch') return;
  run().then(reply, (e) => reply({ rows: [], error: 'The station extension failed: ' + (e && e.message) }));
  return true;
});
