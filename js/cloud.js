/* The kitchen's own shared database (Google Firebase), used by the stand-alone site once
   firebase-config.js holds the project's settings. Without them the site keeps everything on
   the device, as before.
   - Cooks join with their name and the kitchen code; the head chef signs in with email.
   - Records live in Firestore and a copy stays on the phone, so the book opens and ticks save
     without Wi-Fi, then catch up.
   - Photos and videos are kept in the database in pieces, so there is no file storage to set up.
   It offers the same small database API as the Claude version and the device copy (store.js). */
(function () {
  'use strict';
  const K = window.K, F = window.FB, cfg = window.KOMAT_FIREBASE;
  if (!F || !cfg || !cfg.apiKey || !cfg.projectId) return;

  const app = F.initializeApp(cfg);
  const auth = F.initializeAuth(app, { persistence: [F.indexedDBLocalPersistence, F.browserLocalPersistence] });
  let fs;
  try { fs = F.initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); }
  catch (e) { fs = F.initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: F.memoryLocalCache() }); }
  if (cfg.emulators) {
    F.connectAuthEmulator(auth, cfg.emulators.auth, { disableWarnings: true });
    const hp = cfg.emulators.firestore.split(':');
    F.connectFirestoreEmulator(fs, hp[0], +hp[1]);
  }

  /* errors in the words the rest of the app already uses (see writeFailed in data.js) */
  const CODES = { 'permission-denied': 'invalid_argument', 'not-found': 'invalid_argument', 'resource-exhausted': 'quota_exceeded' };
  const err = (e) => ({ code: CODES[e && e.code] || (e && e.code) || 'unknown', message: (e && e.message) || '', fb: e && e.code });

  /* A write resolves when the server has it. With no connection it is queued on the phone and
     sent later, so after a few seconds the app carries on; a late refusal still shows a message. */
  function write(p) {
    return new Promise((res, rej) => {
      let done = false;
      const t = setTimeout(() => { if (!done) { done = true; res(); } }, navigator.onLine === false ? 0 : 4000);
      p.then(() => { if (!done) { done = true; clearTimeout(t); res(); } }, (e) => {
        const x = err(e);
        if (!done) { done = true; clearTimeout(t); rej(x); } else K.writeFailed(x);
      });
    });
  }

  /* ---------- database ---------- */
  const dsnap = (s) => ({ id: s.id, exists: s.exists(), data: () => s.data(), metadata: s.metadata });
  const qsnap = (q) => { const docs = q.docs.map(dsnap); return { docs: docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: q.metadata }; };
  const plain = (v) => !!v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
  /* update() merges nested objects like the other stores do: {marks: {a: {...}}} changes marks.a only */
  function fields(o, pre, out) {
    Object.keys(o).forEach((k) => {
      const v = o[k], p = pre.concat(k);
      if (plain(v)) { if (Object.keys(v).length) fields(v, p, out); }
      else if (v !== undefined) out.push(new F.FieldPath(...p), v);
    });
    return out;
  }
  const viewOnly = (path) => K.me && K.me.viewer && !/^pushsubs\//.test(path) && path !== 'members/' + K.me.id;
  const refuse = () => Promise.reject({ code: 'viewer', message: 'view only' });
  function docRef(path) {
    const r = F.doc(fs, path);
    return {
      id: r.id, path: path,
      get: () => F.getDoc(r).then(dsnap, (e) => Promise.reject(err(e))),
      set: (d) => (viewOnly(path) ? refuse() : write(F.setDoc(r, d))),
      update: (d) => { if (viewOnly(path)) return refuse(); const a = fields(d, [], []); return a.length ? write(F.updateDoc(r, ...a)) : Promise.resolve(); },
      delete: () => (viewOnly(path) ? refuse() : write(F.deleteDoc(r))),
      onSnapshot: (next, bad) => F.onSnapshot(r, (s) => next(dsnap(s)), (e) => { if (bad) bad(err(e)); }),
      collection: (sub) => collRef(path + '/' + sub),
    };
  }
  function collRef(path) {
    const base = F.collection(fs, path);
    function query(cs) {
      const q = () => (cs.length ? F.query(base, ...cs) : base);
      return {
        where: (f, op, v) => query(cs.concat(F.where(f, op, v))),
        orderBy: (f, dir) => query(cs.concat(F.orderBy(f, dir || 'asc'))),
        limit: (n) => query(cs.concat(F.limit(n))),
        get: () => F.getDocs(q()).then(qsnap, (e) => Promise.reject(err(e))),
        onSnapshot: (next, bad) => F.onSnapshot(q(), (s) => next(qsnap(s)), (e) => { if (bad) bad(err(e)); }),
      };
    }
    return Object.assign(query([]), {
      path: path,
      doc: (id) => docRef(path + '/' + (id || K.uid())),
      add: (d) => { const ref = docRef(path + '/' + K.uid()); return ref.set(d).then(() => ref); },
    });
  }
  /* the collections a backup holds (people, the kitchen code and photos stay out) */
  /* the floor book (floor/) sets K.BOOK to its own collections */
  const BOOK = K.BOOK || ['recipes', 'settings', 'schedules', 'events', 'checks', 'prep', 'orders', 'boards', 'bugs'];
  async function commitAll(ops) {
    for (let i = 0; i < ops.length; i += 300) {
      const b = F.writeBatch(fs);
      ops.slice(i, i + 300).forEach((o) => { const r = F.doc(fs, o[0]); if (o[1] === undefined) b.delete(r); else b.set(r, o[1]); });
      await b.commit().catch((e) => Promise.reject(err(e)));
    }
  }
  const db = {
    doc: docRef,
    collection: collRef,
    exportAll() {
      return Promise.all(BOOK.map((c) => F.getDocs(F.collection(fs, c)).then((s) => s.docs.map((x) => [c + '/' + x.id, x.data()]))))
        .then((lists) => { const o = {}; lists.forEach((l) => l.forEach((p) => { o[p[0]] = p[1]; })); return o; }, (e) => Promise.reject(err(e)));
    },
    /* replace the whole book with `docs`; with {keep: true} only add and overwrite */
    async importAll(docs, opts) {
      const ops = Object.keys(docs || {}).filter((p) => BOOK.includes(p.split('/')[0]) && p.split('/').length === 2).map((p) => [p, docs[p]]);
      if (!(opts && opts.keep)) {
        const have = await this.exportAll();
        Object.keys(have).forEach((p) => { if (!(p in docs)) ops.push([p, undefined]); });
      }
      await commitAll(ops);
    },
  };

  /* ---------- photos and videos ---------- */
  const PART = 900 * 1024;
  const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  /* a copy of every photo already seen stays on the phone, so pages open fast and offline */
  const cache = {
    idb: null,
    open() {
      if (this.idb) return Promise.resolve(this.idb);
      return new Promise((res, rej) => {
        let r;
        try { r = indexedDB.open('komat-photos', 1); } catch (e) { rej(e); return; }
        r.onupgradeneeded = () => r.result.createObjectStore('blobs');
        r.onsuccess = () => { this.idb = r.result; res(this.idb); };
        r.onerror = () => rej(r.error);
      });
    },
    tx(mode, fn) {
      return this.open().then((idb) => new Promise((res) => {
        const t = idb.transaction('blobs', mode), out = fn(t.objectStore('blobs'));
        t.oncomplete = () => res(out && out.result);
        t.onerror = () => res(undefined);
      })).catch(() => undefined);
    },
    get(id) { return this.tx('readonly', (s) => s.get(id)); },
    put(id, blob) { return this.tx('readwrite', (s) => s.put(blob, id)); },
    del(id) { return this.tx('readwrite', (s) => s.delete(id)); },
  };
  const assets = {
    urls: {}, loading: {}, missing: {},
    init() { return Promise.resolve(); },
    /* where to show a photo from; the first time it is fetched, then the page redraws */
    url(id) {
      if (this.urls[id]) return this.urls[id];
      if (this.missing[id]) return 'assets/photos/' + id + '.jpg';
      if (!this.loading[id]) this.load(id);
      return BLANK;
    },
    async load(id) {
      this.loading[id] = true;
      try {
        let blob = await cache.get(id);
        if (!blob) {
          const meta = await F.getDoc(F.doc(fs, 'blobs/' + id));
          if (!meta.exists()) { this.missing[id] = true; K.refresh(); return; }
          const parts = await F.getDocs(F.collection(fs, 'blobs/' + id + '/p'));
          const bytes = parts.docs.map((x) => [+x.id, x.data().d.toUint8Array()]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
          blob = new Blob(bytes, { type: meta.data().type || 'image/jpeg' });
          cache.put(id, blob);
        }
        this.urls[id] = URL.createObjectURL(blob);
        K.refresh();
      } catch (e) { /* offline and never seen: try again on the next redraw */ }
      finally { delete this.loading[id]; }
    },
    async put(id, blob) {
      const buf = new Uint8Array(await blob.arrayBuffer()), n = Math.max(1, Math.ceil(buf.length / PART));
      for (let i = 0; i < n; i++) await write(F.setDoc(F.doc(fs, 'blobs/' + id + '/p/' + i), { d: F.Bytes.fromUint8Array(buf.subarray(i * PART, (i + 1) * PART)) }));
      await write(F.setDoc(F.doc(fs, 'blobs/' + id), { type: blob.type || 'application/octet-stream', size: buf.length, n: n, at: Date.now(), by: K.me.id || '' }));
      cache.put(id, blob);
      delete this.missing[id];
      if (this.urls[id]) URL.revokeObjectURL(this.urls[id]);
      this.urls[id] = URL.createObjectURL(blob);
      return this.urls[id];
    },
    upload(blob) {
      if (blob.size > 20 * 1024 * 1024) return Promise.reject({ code: 'too_large' });
      const id = 'f' + K.uid();
      return this.put(id, blob).then((url) => ({ id: id, url: url, sizeBytes: blob.size, contentType: blob.type }), (e) => Promise.reject(e && e.code ? e : err(e)));
    },
    async delete(id) {
      if (/[/:]/.test(id)) return { deleted: false };
      const meta = await F.getDoc(F.doc(fs, 'blobs/' + id)).catch(() => null);
      if (!meta || !meta.exists()) return { deleted: false };
      const n = meta.data().n || 1;
      for (let i = 0; i < n; i++) await write(F.deleteDoc(F.doc(fs, 'blobs/' + id + '/p/' + i)));
      await write(F.deleteDoc(F.doc(fs, 'blobs/' + id)));
      cache.del(id);
      if (this.urls[id]) URL.revokeObjectURL(this.urls[id]);
      delete this.urls[id];
      return { deleted: true };
    },
  };

  /* ---------- people and sign-in ---------- */
  const D = K.D;
  D.members = {};
  const S = {
    db: db, assets: assets, auth: auth,
    ownerUid: '', busy: false, ready: false, uid: '',
  };
  let meUnsub = null;
  function enter() {
    if (S.ready) return;
    S.ready = true;
    F.getDoc(F.doc(fs, 'private/owner')).then((s) => { S.ownerUid = s.exists() ? s.data().uid : ''; K.refresh(); }, () => {});
    F.onSnapshot(F.collection(fs, 'members'), (s) => {
      const m = {};
      s.docs.forEach((x) => { const d = x.data(); m[x.id] = { name: d.name || '', role: d.role || 'cook', at: d.at || 0 }; });
      D.members = m;
      D.names = {};
      K.refresh();
    }, () => {});
    K.user = { profiles: (ids) => Promise.resolve(ids.reduce((o, id) => { if (D.members[id]) o[id] = { name: D.members[id].name }; return o; }, {})) };
    K.subscribe();
    if (K.me.admin && !K.APP) fixRecipes();
  }
  /* one-off recipe corrections for the live book: each only touches a recipe still holding the old wording */
  function fixRecipes() {
    /* recipes added to the app after the book went live: each is put in once, only if it is not there, and never again after that */
    const ADD = [{"allergens": [], "allergensChecked": false, "category": "Sauces & stocks", "components": [], "id": "goma-ponzu", "ingredients": [{"n": "атари гома (тахан)", "q": "750", "u": "g"}, {"n": "понзу", "q": "1", "u": "L"}, {"n": "вода", "q": "100", "u": "ml"}, {"n": "захар", "q": "70", "u": "g"}, {"n": "сусамово олио", "q": "1.25", "u": "tbsp"}], "name": "Гома понзу (тахан понзу за гьозите)", "notes": "Source: Nobu. This is a quarter of the original sheet, which made 3 kg atari goma, 4 L ponzu, 400 ml water, 280 g sugar and 5 tbsp sesame oil. 1.25 tbsp sesame oil is about 19 ml. There is no method on the sheet.", "onMenu": true, "photo": "", "plating": "", "services": ["alacarte"], "station": "hot", "steps": [], "type": "recipe", "updated": 1793462072606, "videos": [], "yieldQty": "", "yieldUnit": ""}, {"aka": "Doli cake", "allergens": [], "allergensChecked": false, "category": "Desserts", "components": [], "id": "cake-cacao", "ingredients": [{"n": "вода", "q": "225", "u": "ml"}, {"n": "какао", "q": "50", "u": "g"}, {"n": "масло (стайна температура)", "q": "195", "u": "g"}, {"n": "меласа", "q": "500", "u": "g"}, {"n": "яйца", "q": "3", "u": "pcs"}, {"n": "бакпулвер", "q": "15", "u": "g"}, {"n": "брашно", "q": "225", "u": "g"}, {"n": "сметана", "q": "265", "u": "g"}], "name": "Какаов кейк 5★", "notes": "From a handwritten sheet titled \"Cake cacao 5★\". Makes 3 containers of 500 each. No white sugar, only muscovado. The sheet gives no separate muscovado amount: check whether the 500 \"molasses\" line is the muscovado.", "onMenu": true, "photo": "", "plating": "", "services": ["alacarte"], "station": "cold", "steps": ["Сварете водата, мускавадото, какаото и сметаната до кипване.", "Изсипете върху брашното и бакпулвера. Разбъркайте бързо.", "Изсипете върху леко разбитите яйца и маслото и разбъркайте.", "Разпределете в 3 съда по 500 г всеки.", "Печете 25 минути на 170 °C."], "type": "recipe", "updated": 1793963948413, "videos": [], "yieldQty": "", "yieldUnit": ""}];
    /* the gyoza group on the hot list gets its sesame sauce row, once */
    try {
      if (!localStorage.getItem('komat-added-gz3')) {
        const cl = K.db.doc('settings/checklists');
        cl.get().then((s) => {
          try { localStorage.setItem('komat-added-gz3', '1'); } catch (e) { /* ignore */ }
          const d = s.exists ? s.data() : null, hot = d && d.stations && d.stations.hot;
          if (!hot) return;
          let hit = false;
          (hot.sections || []).forEach((sec) => (sec.groups || []).forEach((g) => {
            if (g.key !== 'g92' || (g.items || []).some((i) => i.id === 'gz3')) return;
            g.items.push({ id: 'gz3', link: 'goma-ponzu', name: 'сусамов сос (гома понзу)' }); hit = true;
          }));
          if (hit) return cl.update({ stations: d.stations });
        }).catch(() => {});
      }
    } catch (e) { /* ignore */ }
    /* the cocoa cake is also called Doli cake: add it to the copy already in the live book, once */
    try {
      if (!localStorage.getItem('komat-aka-cake-cacao')) {
        const cr = K.db.doc('recipes/cake-cacao');
        cr.get().then((s) => {
          if (!s.exists) return;
          try { localStorage.setItem('komat-aka-cake-cacao', '1'); } catch (e) { /* ignore */ }
          if (!(s.data() || {}).aka) return cr.update({ aka: 'Doli cake' });
        }).catch(() => {});
      }
    } catch (e) { /* ignore */ }
    /* the cocoa cake uses muscovado, not white sugar: fix the boiling step and the note in the live copy, once */
    try {
      if (!localStorage.getItem('komat-cake-muscovado')) {
        const cm = K.db.doc('recipes/cake-cacao');
        cm.get().then((s) => {
          if (!s.exists) return;
          try { localStorage.setItem('komat-cake-muscovado', '1'); } catch (e) { /* ignore */ }
          const d = s.data() || {}, st = (d.steps || []).slice();
          if (st[0] !== ADD.filter((r) => r.id === 'cake-cacao')[0].steps[0]) { st[0] = ADD.filter((r) => r.id === 'cake-cacao')[0].steps[0]; return cm.update({ steps: st, notes: ADD.filter((r) => r.id === 'cake-cacao')[0].notes }); }
        }).catch(() => {});
      }
    } catch (e) { /* ignore */ }
    /* Pass, Sauces: the wild garlic hollandaise row, once */
    try {
      if (!localStorage.getItem('komat-added-pass-hol')) {
        const cl = K.db.doc('settings/checklists');
        cl.get().then((s) => {
          try { localStorage.setItem('komat-added-pass-hol', '1'); } catch (e) { /* ignore */ }
          const d = s.exists ? s.data() : null, pass = d && d.stations && d.stations.pass;
          if (!pass) return;
          let hit = false;
          (pass.sections || []).forEach((sec) => (sec.groups || []).forEach((g) => {
            if (g.key !== 'g115' || (g.items || []).some((i) => i.id === 'i119')) return;
            g.items.push({ id: 'i119', link: 'teleshko-bonfile~1', name: 'холандез с левурда' }); hit = true;
          }));
          if (hit) return cl.update({ stations: d.stations });
        }).catch(() => {});
      }
    } catch (e) { /* ignore */ }
    /* the goma ponzu was first saved in English: put it in the book's Bulgarian so the language switch can translate it */
    try {
      if (!localStorage.getItem('komat-bg-goma')) {
        const gr = K.db.doc('recipes/goma-ponzu');
        gr.get().then((s) => {
          try { localStorage.setItem('komat-bg-goma', '1'); } catch (e) { /* ignore */ }
          const d = s.exists ? s.data() : null;
          if (d && d.name === 'Goma ponzu (tahini ponzu for the gyoza)') return gr.update({ name: ADD[0].name, ingredients: ADD[0].ingredients });
        }).catch(() => {});
      }
    } catch (e) { /* ignore */ }
    ADD.forEach((rec) => {
      const key = 'komat-added-' + rec.id;
      try { if (localStorage.getItem(key)) return; } catch (e) { return; }
      const r = K.db.doc('recipes/' + rec.id);
      r.get().then((s) => {
        try { localStorage.setItem(key, '1'); } catch (e) { /* ignore */ }
        if (!s.exists) return r.set(rec);
      }).catch(() => {});
    });
    const r = K.db.doc('recipes/beluga-lenti');
    r.get().then((s) => {
      const d = s.exists ? s.data() : null, cs = d && d.components;
      if (!Array.isArray(cs)) return;
      let hit = false;
      cs.forEach((c) => {
        if (c.name !== 'Пюре от целина') return;
        (c.ingredients || []).forEach((i) => { if (i.n === 'карамелизиран лук' && i.q === '200') { i.q = '50'; hit = true; } });
        c.steps = (c.steps || []).map((t) => (typeof t === 'string' && t.includes('200 г карамелизиран лук') ? (hit = true, t.replace('200 г карамелизиран лук', '50 г карамелизиран лук')) : t));
      });
      if (hit) return r.update({ components: cs });
    }).catch(() => {});
  }
  function watch(u) {
    if (meUnsub) meUnsub();
    /* only the server's word counts: a join waits until the kitchen code is accepted */
    meUnsub = F.onSnapshot(F.doc(fs, 'members/' + u.uid), { includeMetadataChanges: true }, (s) => {
      if (s.metadata.hasPendingWrites) return;
      if (s.exists()) {
        const m = s.data();
        const vw = S.VIEW.includes(m.role || 'cook');
        K.me = { id: u.uid, admin: S.FULL.includes(m.role), role: m.role || 'cook', viewer: vw, canWrite: !vw, name: m.name || '', ink: m.ink || '', hand: m.hand || '', email: u.email || '', guest: !!u.isAnonymous };
        K.ui.auth = null;
        enter();
        K.subscribeBugs();
        K.refresh(true);
      } else if (s.metadata.fromCache) return;
      else if (S.ready) { K.ui.auth = 'removed'; K.refresh(true); }
      else if (!S.busy) { K.ui.auth = u.isAnonymous ? 'join' : 'nokitchen'; K.refresh(true); }
    }, () => { if (!S.ready && !S.busy) { K.ui.auth = 'join'; K.refresh(true); } });
  }
  S.start = function () {
    F.onAuthStateChanged(auth, (u) => {
      /* someone else signed in on this phone: start clean */
      if (S.ready && (!u || u.uid !== S.uid)) { location.reload(); return; }
      S.uid = u ? u.uid : '';
      if (u) watch(u);
      else if (!S.busy) { K.ui.auth = K.ui.authWant || 'join'; K.refresh(true); }
    });
  };
  const fail = (code) => Object.assign(new Error(code), { code: code });
  /* a cook joins with their name and the kitchen code */
  S.join = async function (name, code) {
    S.busy = true;
    try {
      const u = auth.currentUser || (await F.signInAnonymously(auth)).user;
      const ref = F.doc(fs, 'members/' + u.uid);
      await F.setDoc(ref, { name: name, role: S.JOIN_ROLE, code: code, at: Date.now() }).catch(async (e) => {
        if (!e || e.code !== 'permission-denied') throw e;
        /* turned away: either the code is wrong, or this phone is on the team already (joining twice is a change
           to its record, which is not allowed). The server says which. */
        const have = await F.getDocFromServer(ref).catch(() => null);
        if (!have || !have.exists()) throw fail('bad_code');
      });
    } finally { S.busy = false; }
  };
  S.signIn = function (email, pw) { return F.signInWithEmailAndPassword(auth, email, pw); };
  S.resetPassword = function (email) { return F.sendPasswordResetEmail(auth, email); };
  /* first time only: the head chef's account becomes the owner and sets the kitchen code */
  S.setup = async function (name, email, pw, code) {
    S.busy = true;
    try {
      let u;
      try { u = (await F.createUserWithEmailAndPassword(auth, email, pw)).user; }
      catch (e) { if (e && e.code === 'auth/email-already-in-use') u = (await F.signInWithEmailAndPassword(auth, email, pw)).user; else throw e; }
      const own = await F.getDoc(F.doc(fs, 'private/owner'));
      if (own.exists() && own.data().uid !== u.uid) throw fail('taken');
      if (!own.exists()) await F.setDoc(F.doc(fs, 'private/owner'), { uid: u.uid, at: Date.now() });
      const me = await F.getDoc(F.doc(fs, 'members/' + u.uid));
      if (!me.exists()) await F.setDoc(F.doc(fs, 'members/' + u.uid), { name: name, role: 'admin', at: Date.now() });
      await F.setDoc(F.doc(fs, 'private/join'), { code: code, at: Date.now() });
    } finally { S.busy = false; }
  };
  /* a cook's phone sign-in can't be used again, so leaving also takes them off the people list */
  S.signOut = async function () {
    const u = auth.currentUser;
    if (u && u.isAnonymous) await F.deleteDoc(F.doc(fs, 'members/' + u.uid)).catch(() => {});
    await F.signOut(auth).catch(() => {});
    try { await F.terminate(fs); await F.clearIndexedDbPersistence(fs); } catch (e) { /* other tabs still open */ }
    location.reload();
  };
  S.getCode = () => F.getDoc(F.doc(fs, S.CODE_DOC)).then((s) => (s.exists() ? s.data().code : ''), (e) => Promise.reject(err(e)));
  S.setCode = (code) => write(F.setDoc(F.doc(fs, S.CODE_DOC), { code: code, at: Date.now() }));
  /* who can do what: cooks tick and add tasks; sous chefs, head chefs and devs (whoever builds the app) change everything */
  S.ROLES = [['viewer', 'Viewer (read only)'], ['cook', 'Cook'], ['waiter', 'Waiter'], ['manager', 'Floor manager'], ['sous', 'Sous chef'], ['admin', 'Head chef'], ['owner', 'Owner'], ['dev', 'Dev']];
  /* the floor book (floor/) sets its own: waiters join it with the floor code, and floor managers run it.
     In the kitchen book waiters and floor managers read everything and change nothing. */
  /* the restaurant's owner has the full rights in both books */
  S.FULL = K.FULL_ROLES || ['sous', 'admin', 'owner', 'dev'];
  S.VIEW = K.VIEW_ROLES || ['viewer', 'waiter', 'manager'];
  S.JOIN_ROLE = K.JOIN_ROLE || 'cook';
  S.CODE_DOC = K.CODE_DOC || 'private/join';
  S.roleName = (role) => (S.ROLES.find((r) => r[0] === role) || S.ROLES[0])[1];
  S.setRole = (uid, role) => write(F.updateDoc(F.doc(fs, 'members/' + uid), { role: role }));
  S.rename = (name) => write(F.updateDoc(F.doc(fs, 'members/' + K.me.id), { name: name }));
  S.setInk = (ink) => write(F.updateDoc(F.doc(fs, 'members/' + K.me.id), { ink: ink }));
  S.setHand = (hand) => write(F.updateDoc(F.doc(fs, 'members/' + K.me.id), { hand: hand }));
  S.remove = (uid) => write(F.deleteDoc(F.doc(fs, 'members/' + uid)));
  /* head chef: give someone their name as it is on the rota, so their week finds them */
  S.renameMember = (uid, name) => write(F.updateDoc(F.doc(fs, 'members/' + uid), { name: name }));
  /* friendly words for sign-in problems */
  S.authErr = function (e) {
    const c = (e && e.code) || '';
    if (c === 'bad_code') return 'That kitchen code is not right. Check it with the head chef.';
    if (c === 'taken') return 'This kitchen already has a head chef. Sign in, or ask them to make you head chef.';
    if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(c)) return 'Email or password is not right.';
    if (/invalid-email/.test(c)) return 'That email address does not look right.';
    if (/weak-password/.test(c)) return 'Use a password of at least 6 characters.';
    if (/too-many-requests/.test(c)) return 'Too many tries. Wait a few minutes and try again.';
    if (/network|unavailable/.test(c)) return 'No connection. Check the Wi-Fi and try again.';
    if (/operation-not-allowed|admin-restricted/.test(c)) return 'This sign-in is switched off in the Firebase project. See the setup steps.';
    return 'That did not work. Try again.';
  };
  /* a write nobody waits for and nobody is told about when it fails: the usage numbers (usage.js) */
  S.quiet = (path, d) => F.setDoc(F.doc(fs, path), d);
  K.Fire = S;
})();
