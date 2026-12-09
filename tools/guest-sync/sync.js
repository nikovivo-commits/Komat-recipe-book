#!/usr/bin/env node
/* Guest sync: keeps the floor book's guests up to date from a computer in the restaurant.
   Every run it looks in its `in` folder for reservation exports (CSV files). A file that is new or has
   changed is brought into the database exactly as "Bring in reservations" does in the app: the same code
   (floor/js/guests.js) reads the file, matches each reservation to a guest by email, phone or name, and
   rewrites the briefings for the coming days. Run it every 15 minutes (setup.sh does that).

   It needs Node 18 or newer and nothing else. The database key (key.json) and the exports stay on that
   computer; neither belongs in this repository. If a fetch.js sits beside it, that runs first: it is
   that computer's own script for saving fresh exports into `in`.

     node sync.js            bring in what changed
     node sync.js --all      bring in every file again
     node sync.js --check    read the files and say what is in them; write nothing */
'use strict';
process.env.TZ = process.env.KOMAT_TZ || 'Europe/Sofia';
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const HOME = process.env.KOMAT_SYNC_HOME || __dirname;
const IN = path.join(HOME, 'in'), STATE = path.join(HOME, 'state.json'), KEY = path.join(HOME, 'key.json');
const EMU = process.env.FIRESTORE_EMULATOR_HOST || '';
const args = process.argv.slice(2), ALL = args.includes('--all'), CHECK = args.includes('--check');
const log = (...a) => console.log(new Date().toISOString().slice(0, 19).replace('T', ' '), ...a);

/* ---------- the database, over its REST address ---------- */
const enc = (v) => (v === null || v === undefined ? { nullValue: null } : typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: encMap(v) } });
const encMap = (o) => { const f = {}; Object.keys(o).forEach((k) => { if (o[k] !== undefined) f[k] = enc(o[k]); }); return f; };
const dec = (v) => ('stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'booleanValue' in v ? v.booleanValue
  : 'arrayValue' in v ? (v.arrayValue.values || []).map(dec) : 'mapValue' in v ? decMap(v.mapValue.fields) : null);
const decMap = (f) => { const o = {}; Object.keys(f || {}).forEach((k) => { o[k] = dec(f[k]); }); return o; };
let token = null, project = process.env.KOMAT_PROJECT || 'komat-kitchen';
async function auth() {
  if (EMU) return 'owner';
  if (token) return token;
  const key = JSON.parse(fs.readFileSync(KEY, 'utf8'));
  project = key.project_id || project;
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: key.token_uri, iat: now, exp: now + 3000 });
  const jwt = head + '.' + crypto.createSign('RSA-SHA256').update(head).sign(key.private_key).toString('base64url');
  const r = await fetch(key.token_uri, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + jwt });
  if (!r.ok) throw new Error('The database key was refused (' + r.status + '). Is key.json the right file?');
  token = (await r.json()).access_token; return token;
}
const base = () => (EMU ? 'http://' + EMU : 'https://firestore.googleapis.com') + '/v1/projects/' + project + '/databases/(default)/documents/';
async function call(method, p, body) {
  for (let i = 0; ; i++) {
    const r = await fetch(base() + p, { method: method, headers: { authorization: 'Bearer ' + (await auth()), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (r.ok) return r.json();
    if (r.status === 404 && method === 'GET') return null;
    if ((r.status === 429 || r.status >= 500) && i < 4) { await new Promise((ok) => setTimeout(ok, 2000 * (i + 1))); continue; }
    throw new Error(method + ' ' + p + ' failed: ' + r.status + ' ' + (await r.text()).slice(0, 200));
  }
}
const db = { doc: (p) => ({
  get: () => call('GET', p).then((d) => ({ exists: !!d, data: () => (d ? decMap(d.fields) : undefined) })),
  set: (data) => (CHECK ? Promise.resolve() : call('PATCH', p, { fields: encMap(data) })),
}) };

/* ---------- the app's own guest code, run here ---------- */
function book() {
  const src = [path.join(HOME, 'guests.js'), path.join(__dirname, '../../floor/js/guests.js')].find((f) => fs.existsSync(f));
  if (!src) throw new Error('guests.js is missing next to sync.js. Run setup.sh again.');
  const pad = (n) => String(n).padStart(2, '0'), ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const K = { D: {}, ui: {}, V: {}, SHEETS: {}, h: () => null, db: db, demo: false, mode: 'firebase', refresh: () => {}, writeFailed: (e) => { throw e; },
    clone: (o) => (o == null ? o : JSON.parse(JSON.stringify(o))), ymd: ymd,
    day: (n) => { const d = new Date(); d.setDate(d.getDate() + (n || 0)); return ymd(d); },
    normName: (x) => String(x || '').toLowerCase().replace(/[^a-z0-9а-яё ]/g, ' ').replace(/\s+/g, ' ').trim() };
  vm.runInNewContext(fs.readFileSync(src, 'utf8'), { window: { K: K, addEventListener: () => {} }, location: { origin: '' }, console: console, Date: Date, JSON: JSON, Math: Math, Promise: Promise, Set: Set, setTimeout: setTimeout }, { filename: src });
  return K;
}
/* a file saved by Excel may not be UTF-8: read Bulgarian Windows text too */
function read(f) {
  const buf = fs.readFileSync(f), utf = buf.toString('utf8');
  return utf.includes('�') ? new TextDecoder('windows-1251').decode(buf) : utf;
}

(async () => {
  if (!fs.existsSync(IN)) fs.mkdirSync(IN, { recursive: true });
  if (!EMU && !CHECK && !fs.existsSync(KEY)) { log('No key.json in ' + HOME + ' yet: nothing can be saved. See the README.'); process.exit(2); }
  /* a fetch step, if this computer has one: its own script that saves fresh exports into `in` */
  const fetcher = path.join(HOME, 'fetch.js');
  if (fs.existsSync(fetcher) && !CHECK) {
    const r = require('child_process').spawnSync(process.execPath, [fetcher], { cwd: HOME, encoding: 'utf8', timeout: 240000 });
    if (r.status !== 0) log('fetch.js failed: ' + String(r.stderr || r.error || '').trim().split('\n').pop());
  }
  const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : {};
  const files = fs.readdirSync(IN).filter((f) => /\.(csv|txt|tsv)$/i.test(f)).sort();
  if (!files.length) { log('Nothing in ' + IN); return; }
  const K = book();
  let did = 0;
  for (const f of files) {
    const text = read(path.join(IN, f)), sum = crypto.createHash('sha1').update(text).digest('hex');
    if (!ALL && !CHECK && state[f] === sum) continue;
    const P = K.parseReservations(text);
    if (P.missing.length) { log(f + ': cannot be read, no column for the ' + P.missing.join(' and the ')); continue; }
    const today = K.day(0), dates = P.list.map((r) => r.d).sort();
    if (CHECK) { log(f + ': ' + P.list.length + ' reservations, ' + new Set(P.list.map((r) => r.key)).size + ' guests, ' + (dates[0] || '-') + ' to ' + (dates[dates.length - 1] || '-') + ', ' + P.list.filter((r) => r.d === today && r.s !== 'cx').length + ' tonight'); continue; }
    if (!P.list.length) { log(f + ': no reservations in it'); state[f] = sum; continue; }
    const r = await K.importReservations(P.list);
    log(f + ': brought in ' + P.list.length + ' reservations; ' + r.guests + ' guests in the book');
    state[f] = sum; did++;
    fs.writeFileSync(STATE, JSON.stringify(state, null, 1));
  }
  if (!did && !CHECK) log('Nothing changed');
})().catch((e) => { log('FAILED: ' + (e && e.message ? e.message : e)); process.exit(1); });
