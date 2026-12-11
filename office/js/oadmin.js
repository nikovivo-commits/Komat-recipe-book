/* Signing in, the screen for people the office is not for, and the settings.
   Nobody joins the back office with a code. It opens for the owner, the chefs and the floor managers, with the
   email account they already use in the other two books. */
(function () {
  'use strict';
  const K = window.K, h = K.h, D = K.D, ui = K.ui;
  const lg = () => (ui.lg = ui.lg || { email: '', pw: '' });
  const num = (v) => K.hypeTest.num(v);

  /* ---------- signing in ---------- */
  let waitT = null;
  function run(fn, after, enter) {
    if (ui.authBusy) return;
    const from = ui.auth;
    ui.authBusy = true; ui.authErr = ''; ui.authNote = ''; K.render();
    fn().then(() => {
      ui.authBusy = false;
      if (after) after();
      /* the password is accepted: wait for the book to open instead of showing the idle form again */
      if (enter && ui.auth === from) {
        ui.auth = 'wait';
        clearTimeout(waitT);
        waitT = setTimeout(() => { if (ui.auth === 'wait') { ui.auth = from || 'chef'; ui.authNote = 'This is taking a while. Check the connection and try again.'; K.render(); } }, 15000);
      }
      K.render();
    }, (e) => { ui.authBusy = false; ui.authErr = K.Fire.authErr(e); K.render(); });
  }
  const input = (key, attrs) => h('input', Object.assign({ class: 'input big', id: 'lg-' + key, value: lg()[key], required: true, oninput: (e) => { lg()[key] = e.target.value; }, onchange: (e) => { lg()[key] = e.target.value; } }, attrs));
  /* a password manager can fill a box without the page hearing of it: read the boxes when the form is sent */
  const pull = (e) => { e.target.querySelectorAll('input[id^="lg-"]').forEach((el) => { lg()[el.id.slice(3)] = el.value; }); };
  const msg = () => [ui.authErr ? h('p', { class: 'banner bad', role: 'alert' }, ui.authErr) : null, ui.authNote ? h('p', { class: 'banner', role: 'status' }, ui.authNote) : null];
  function emailForm(lead) {
    const v = lg();
    return h('form', { class: 'login-card card', onsubmit: (e) => {
      e.preventDefault();
      pull(e);
      if (!v.email.trim() || !v.pw) { ui.authErr = 'Write your email and password.'; K.render(); return; }
      run(() => K.Fire.signIn(v.email.trim(), v.pw), () => { lg().pw = ''; }, true);
    } },
      h('h2', { class: 'login-title' }, 'Sign in'),
      h('p', { class: 'muted' }, lead || 'For the owner and the managers. The same account as in the kitchen book and the floor book.'),
      K.field('Email', input('email', { type: 'email', autocomplete: 'username', autocapitalize: 'off', spellcheck: false })),
      K.field('Password', input('pw', { type: 'password', autocomplete: 'current-password' })),
      msg(), h('button', { class: 'btn primary wide', type: 'submit', disabled: !!ui.authBusy }, ui.authBusy ? 'Signing in…' : 'Sign in'),
      h('div', { class: 'login-alt' },
        h('button', { type: 'button', class: 'linkish', onclick: () => {
          if (!v.email.trim()) { ui.authErr = 'Write your email first, then tap Forgot your password.'; K.render(); return; }
          run(() => K.Fire.resetPassword(v.email.trim()), () => { ui.authNote = 'Check your email for a link to set a new password.'; });
        } }, 'Forgot your password?')));
  }
  const others = () => h('div', { class: 'o-doors' },
    h('a', { class: 'btn', href: '../floor/' }, K.icon('glass'), 'The floor book'),
    h('a', { class: 'btn', href: '../' }, K.icon('kitchen'), 'The kitchen book'));
  const frame = (card) => ({ top: h('span', { hidden: true }), tabs: false, body: h('div', { class: 'wrap o-login' },
    h('div', { class: 'o-login-head' }, h('div', { class: 'boot-mark' }, K.brandMark()), h('h1', { class: 'ptitle' }, 'Komat back office'), h('p', { class: 'psub' }, 'Sales, stock, costs and events')),
    card, others()) });

  K.V.login = function () {
    const a = ui.auth, u = K.Fire.auth.currentUser;
    if (a === 'wait') return { top: h('span', { hidden: true }), body: h('div', { class: 'boot' }, h('div', { class: 'boot-mark' }, K.brandMark()), h('p', { class: 'muted' }, 'Opening the back office…')), tabs: false };
    if (a === 'removed') return frame(h('div', { class: 'login-card card' }, h('h2', { class: 'login-title' }, 'This account was taken off the team'),
      h('p', { class: 'muted' }, 'Ask the owner to add you again.'), h('button', { class: 'btn primary wide', type: 'button', onclick: () => K.Fire.signOut() }, 'OK')));
    /* signed in with an email the team does not know */
    if (a === 'nokitchen' && u && !u.isAnonymous) return frame(h('div', { class: 'login-card card' }, h('h2', { class: 'login-title' }, 'Not part of the team yet'),
      h('p', { class: 'muted' }, 'Signed in as ' + u.email + ', but this account has not joined Komat. Join in the kitchen book or the floor book first; then the owner can make you a manager.'),
      h('button', { class: 'btn wide', type: 'button', onclick: () => K.Fire.signOut() }, 'Sign in with another account')));
    return frame(emailForm());
  };

  /* signed in, on the team, but not a manager: the office stays shut and says why */
  K.V.noaccess = function () {
    const u = K.Fire.auth.currentUser, guest = !u || u.isAnonymous;
    const card = ui.officeForm ? emailForm('Sign in with a manager’s or the owner’s account.' + (guest ? ' This phone stops being signed in to the floor book as ' + (K.me.name || 'a waiter') + ': it can join again with the floor code.' : ''))
      : h('div', { class: 'login-card card' },
        h('h2', { class: 'login-title' }, 'The back office is for managers'),
        h('p', { class: 'muted' }, (K.me.name ? K.me.name + ', you' : 'You') + ' are signed in as ' + K.Fire.roleName(K.me.role).toLowerCase() + '. Sales, costs and event money open for the owner, the head chef, the sous chefs and the floor managers. If that should be you, ask the owner to change your role.'),
        guest ? h('button', { class: 'btn wide', type: 'button', onclick: () => { ui.officeForm = true; ui.authErr = ''; K.render(); } }, 'Sign in as a manager')
          : h('button', { class: 'btn wide', type: 'button', onclick: () => K.Fire.signOut() }, 'Sign in with another account'));
    return frame(card);
  };

  /* ---------- settings ---------- */
  const link = (icon, title, sub, onclick, attrs) => h(attrs && attrs.href ? 'a' : 'button', Object.assign({ class: 'set-link', type: attrs && attrs.href ? null : 'button', onclick: onclick }, attrs || {}),
    K.icon(icon), h('span', null, h('b', null, title), sub ? h('span', { class: 'muted' }, sub) : null), K.icon('next'));
  const open = (type, extra) => () => { ui.sheet = Object.assign({ type: type }, extra || {}); K.render(); };
  K.SHEETS.settings = function (S) {
    const fire = K.mode === 'firebase', days = K.daysList();
    if (S.at === 'numbers') return numbers(S);
    if (S.at === 'people') return people();
    const office = Object.keys(D.members || {}).filter((id) => K.OFFICE_ROLES.includes(D.members[id].role));
    return K.sheet('Settings', h('div', { class: 'settings' },
      h('p', { class: 'muted' }, fire ? (K.me.name || 'You') + ' · ' + K.Fire.roleName(K.me.role) + (K.me.email ? ' · ' + K.me.email : '') : K.demo ? 'The demo: made-up numbers, kept in this browser only.' : 'This copy keeps everything on this device.'),
      K.canEdit() ? link('upload', 'Bring in sales from Hype', days.length ? days.length + ' days in the book, the last one ' + K.prettyDate(days[days.length - 1], { day: 'numeric', month: 'long' }) : 'Nothing brought in yet', () => { ui.imp = null; K.go('import'); }) : null,
      K.canEdit() || K.hasStation() ? link('monitor', 'The restaurant computer', K.hasStation() ? 'Answers Refresh: it reads the sales and the stock off Hype when a manager asks' : 'Not set up yet. With it, Refresh on any phone reads the sales and the stock off Hype', open('station')) : null,
      K.canEdit() ? link('sliders', 'VAT, the day’s end, the breakfast hours and the cost targets', 'VAT ' + K.pct(+D.office.vat || 0) + ' · the day turns at ' + String(+D.office.dayStart || 0).padStart(2, '0') + ':00 · hotel breakfast ' + K.bfHours().map((x) => String(x).padStart(2, '0') + ':00').join(' to ') + ' · food ' + K.pct(+D.office.foodTarget || 0) + ', drinks ' + K.pct(+D.office.drinkTarget || 0), open('settings', { at: 'numbers' })) : null,
      /* how the three books are used: a page of its own (usage/), for the chefs and devs */
      K.me && K.me.admin ? link('chart', 'How the apps are used', 'Time on screen, people, pages and hours, for the kitchen book, the floor book and this one', () => { location.href = '../usage/' + (K.demo ? '?demo' : ''); }) : null,
      K.canEdit() ? link('plate', 'Food or drink', 'Which articles count as food, as drinks, or as neither', open('kinds', { q: '' })) : null,
      K.canEdit() ? link('coins', 'Cost prices', Object.keys(D.costs).length + ' drinks have one', open('costedit', { q: '' })) : null,
      fire ? link('team', 'Who can open the back office', office.length ? office.map((id) => D.members[id].name || 'No name').join(', ') : 'The owner and the managers', open('settings', { at: 'people' })) : null,
      K.canEdit() && days.length ? link('refresh', 'Work the days out again', 'From the lines kept from Hype: after the day’s end hour changes', () => rebuild(S)) : null,
      K.canEdit() ? link('download', 'Backup', 'Save the office’s numbers to a file', backup) : null,
      D.denied ? link('lock', 'Publish the new database rules', 'One step left before sales and costs can be saved', open('rules')) : null,
      link('glass', 'The floor book', 'The bibles, the wine list, counting the bar', null, { href: '../floor/' }),
      link('kitchen', 'The kitchen book', 'Recipes, prep lists, the events’ food', null, { href: '../' }),
      S.msg ? h('p', { class: 'banner', role: 'status' }, S.msg) : null,
      fire ? h('button', { class: 'btn wide', type: 'button', onclick: () => K.Fire.signOut() }, 'Sign out') : null));
  };
  function rebuild(S) {
    if (S.busy) return;
    S.busy = true; S.msg = 'Working the days out again…'; K.render();
    K.rebuildDays().then((n) => { S.busy = false; S.msg = n + ' days worked out again.'; K.render(); }, (e) => { S.busy = false; S.msg = ''; K.render(); K.writeFailed(e); });
  }
  function backup() {
    K.db.exportAll().then((docs) => {
      const keep = {};
      Object.keys(docs || {}).forEach((p) => { if (K.BOOK.includes(p.split('/')[0])) keep[p] = docs[p]; });
      const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ komatOffice: 1, at: Date.now(), docs: keep })], { type: 'application/json' })), download: 'komat-office-' + K.day(0) + '.json' });
      document.body.append(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
      K.toast('Backup saved: ' + Object.keys(keep).length + ' records');
    }, K.writeFailed);
  }

  /* VAT, the hour the day turns over, the hours of the hotel's breakfast, the cost targets */
  function numbers(S) {
    if (!S.f) S.f = { vat: String(+D.office.vat || 0), dayStart: String(+D.office.dayStart || 0), foodTarget: String(+D.office.foodTarget || 0), drinkTarget: String(+D.office.drinkTarget || 0), bfFrom: String(K.bfHours()[0]), bfTo: String(K.bfHours()[1]) };
    const f = S.f, back = () => { ui.sheet = S.from ? null : { type: 'settings' }; K.render(); };
    const box = (label, key, hint, attrs) => K.field(label, h('input', Object.assign({ class: 'input mono', id: 'on-' + key, inputmode: 'decimal', value: f[key], oninput: (e) => { f[key] = e.target.value; } }, attrs || {})), hint);
    const save = (e) => {
      e.preventDefault();
      const vat = num(f.vat), ds = num(f.dayStart), ft = num(f.foodTarget), dt = num(f.drinkTarget), b1 = num(f.bfFrom), b2 = num(f.bfTo), was = K.bfHours();
      if (vat == null || vat < 0 || vat > 40) { S.err = 'The VAT is a number between 0 and 40.'; K.render(); return; }
      if (ds == null || ds < 0 || ds > 12 || ds % 1) { S.err = 'The hour the day ends is a whole hour between 0 and 12.'; K.render(); return; }
      if (!(ft > 0 && ft < 100) || !(dt > 0 && dt < 100)) { S.err = 'A target is a number between 1 and 99.'; K.render(); return; }
      if (b1 == null || b2 == null || b1 % 1 || b2 % 1 || b1 < 0 || b2 > 24 || b1 >= b2) { S.err = 'The breakfast hours are two whole hours, the first before the second: 7 and 11.'; K.render(); return; }
      const moved = ds !== (+D.office.dayStart || 0) || b1 !== was[0] || b2 !== was[1];
      K.saveOffice({ vat: vat, dayStart: ds, foodTarget: ft, drinkTarget: dt, bfFrom: b1, bfTo: b2 });
      if (moved && K.daysList().length) {
        /* the same lines now fall into other days: sum them all again */
        ui.sheet = { type: 'settings', msg: 'Working the days out again…', busy: true }; K.render();
        K.rebuildDays().then((n) => { if (ui.sheet && ui.sheet.type === 'settings') { ui.sheet.busy = false; ui.sheet.msg = 'Saved. ' + n + ' days worked out again with the new hours.'; K.render(); } }, K.writeFailed);
        return;
      }
      K.toast('Saved');
      back();
    };
    return K.sheet('The numbers behind the numbers', h('form', { class: 'stack', onsubmit: save },
      box('VAT in Hype’s prices, %', 'vat', 'What is taken off the sales before a cost is worked out. 20 in a restaurant in Bulgaria.'),
      box('The day ends at, hour', 'dayStart', 'A bill rung up after midnight and before this hour belongs to the evening before. 5 means five in the morning.', { inputmode: 'numeric' }),
      h('div', { class: 'two' }, box('Hotel breakfast from, hour', 'bfFrom', null, { inputmode: 'numeric' }), box('to, hour', 'bfTo', null, { inputmode: 'numeric' })),
      h('p', { class: 'hint' }, 'What Hype rings up with no price between these two hours is counted as the hotel guests’ breakfast. 7 and 11 mean from seven to eleven in the morning.'),
      h('div', { class: 'two' }, box('Food cost target, %', 'foodTarget'), box('Beverage cost target, %', 'drinkTarget')),
      h('p', { class: 'hint' }, 'The meters on the Costs page turn orange up to three points over a target, and red beyond that.'),
      S.err ? h('p', { class: 'banner bad', role: 'alert' }, S.err) : null,
      h('div', { class: 'btns' }, h('button', { class: 'btn primary', type: 'submit' }, 'Save'), h('button', { class: 'btn', type: 'button', onclick: back }, 'Back'))));
  }
  function people() {
    const all = Object.keys(D.members || {}).map((id) => Object.assign({ id: id }, D.members[id]));
    const inn = all.filter((p) => K.OFFICE_ROLES.includes(p.role)).sort((a, b) => a.name.localeCompare(b.name));
    return K.sheet('Who can open the back office', h('div', { class: 'stack' },
      h('p', { class: 'muted' }, 'The owner, the head chef, the sous chefs and the floor managers. Everybody else on the team, cooks and waiters, sees a page that says it is for managers, and the database refuses them the numbers.'),
      inn.length ? h('ul', { class: 'people' }, inn.map((p) => h('li', { class: 'person' }, h('span', { class: 'p-name' }, h('b', null, p.name || 'No name'), p.id === K.me.id ? h('span', { class: 'muted' }, ' (you)') : null), h('span', { class: 'codechip' }, K.Fire.roleName(p.role)))))
        : h('p', { class: 'muted' }, 'Nobody else yet.'),
      h('p', { class: 'hint' }, 'To let someone in, make them a floor manager (in the floor book: Settings, People and floor code) or a sous chef (in the kitchen book: Settings, People). To take someone out, change their role there to waiter or cook.'),
      h('div', { class: 'btns' }, h('a', { class: 'btn', href: '../floor/' }, K.icon('glass'), 'Open the floor book'), h('button', { class: 'btn', type: 'button', onclick: open('settings') }, 'Back'))));
  }

  /* ---------- the one step that needs the Firebase console ---------- */
  K.SHEETS.rules = function () {
    const step = (n, kids) => h('li', null, kids);
    return K.sheet('Publish the new database rules', h('div', { class: 'stack' },
      h('p', { class: 'muted' }, 'The back office keeps its numbers in new parts of the database. The database only opens them once its rules say who may read them: managers and the owner, nobody else. That is set once, in the Firebase console.'),
      h('ol', { class: 'o-steps' },
        step(1, ['Open the file ', h('b', { class: 'sel' }, 'firebase/firestore.rules'), ' in the project on GitHub and copy everything in it.']),
        step(2, ['Go to ', h('a', { class: 'linkish', href: 'https://console.firebase.google.com/', target: '_blank', rel: 'noopener' }, 'console.firebase.google.com'), ', open the project ', h('b', null, 'komat-kitchen'), ', then Firestore Database, then the Rules tab.']),
        step(3, 'Select all the text there, paste the copied rules over it, and press Publish.'),
        step(4, 'Come back here and reload the page. This note goes away by itself.')),
      h('p', { class: 'hint' }, 'Nothing in the kitchen book or the floor book changes: the new rules only add the office’s parts and let managers add events.'),
      h('button', { class: 'btn primary wide', type: 'button', onclick: () => location.reload() }, 'I have published them: reload')));
  };
})();
