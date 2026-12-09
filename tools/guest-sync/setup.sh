#!/bin/sh
# Sets up the guest sync on a Mac: puts it in ~/komat-sync and runs it every 15 minutes, also after a restart.
# Run it again any time to update to the newest version.
set -e
D="$HOME/komat-sync"
RAW="https://raw.githubusercontent.com/nikovivo-commits/Komat-recipe-book/claude/cookbook-html-recreation-vgn40u"
NODE="$(command -v node || true)"
[ -z "$NODE" ] && [ -x /usr/local/bin/node ] && NODE=/usr/local/bin/node
if [ -z "$NODE" ]; then echo "Node is not installed. Install the LTS version from https://nodejs.org and run this again."; exit 1; fi
V="$("$NODE" -p 'process.versions.node.split(".")[0]')"
if [ "$V" -lt 18 ]; then echo "Node $V is too old: version 18 or newer is needed. Install the LTS version from https://nodejs.org and run this again."; exit 1; fi
mkdir -p "$D/in" "$HOME/Library/LaunchAgents"
curl -fsSL "$RAW/tools/guest-sync/sync.js" -o "$D/sync.js"
curl -fsSL "$RAW/floor/js/guests.js" -o "$D/guests.js"
P="$HOME/Library/LaunchAgents/bg.komat.guestsync.plist"
cat > "$P" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>bg.komat.guestsync</string>
  <key>ProgramArguments</key><array><string>$NODE</string><string>$D/sync.js</string></array>
  <key>StartInterval</key><integer>900</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$D/sync.log</string>
  <key>StandardErrorPath</key><string>$D/sync.log</string>
</dict></plist>
PLIST
launchctl unload "$P" 2>/dev/null || true
launchctl load "$P"
echo "Done. The sync runs every 15 minutes from $D."
[ -f "$D/key.json" ] || echo "Next: save the database key as $D/key.json"
echo "Exports go into $D/in. What it did is in $D/sync.log."
