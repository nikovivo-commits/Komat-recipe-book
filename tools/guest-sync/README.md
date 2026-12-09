# Guest sync

Keeps the floor book's guests up to date from a computer that stays on in the restaurant. Every 15 minutes it
looks in `~/komat-sync/in` for reservation exports (CSV) and brings in any file that is new or has changed,
the same way "Bring in reservations" does in the app.

Set up (Mac, Node 18 or newer):

    curl -fsSL https://raw.githubusercontent.com/nikovivo-commits/Komat-recipe-book/claude/cookbook-html-recreation-vgn40u/tools/guest-sync/setup.sh | sh

Then save a Firebase service-account key as `~/komat-sync/key.json` (Firebase console, Project settings,
Service accounts, Generate new private key). The key gives full access to the database: it stays on that
computer and is never committed or shared.

- `node ~/komat-sync/sync.js --check` reads the files and says what is in them, writing nothing.
- `~/komat-sync/sync.log` says what each run did.
- A `fetch.js` placed in `~/komat-sync` runs before each sync; it is where that computer's own way of
  saving fresh exports into `in` goes.
