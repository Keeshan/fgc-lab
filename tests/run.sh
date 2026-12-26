#!/usr/bin/env bash
set -e
cd "$(dirname "$0")/.."
# The tests run on a copy without the matchup files committed to app/: those are someone's own notes and practice,
# and change whenever they do. The app is tested as it comes.
copy=$(mktemp -d)
trap 'rm -rf "$copy"' EXIT
git ls-files -z -co --exclude-standard | tar --null -T - -cf - | tar -xf - -C "$copy"
cd "$copy"
rm -rf app/js/packs/*/matchups
node -e 'const fs = require("fs"), Split = require("./app/js/split.js"), at = "app/js/packs/files.js";
  fs.writeFileSync(at, Split.list(Split.listed(fs.readFileSync(at, "utf8")).filter((n) => !n.includes("/matchups/"))));'
node --test tests/unit.js
node tests/browser.js
node tests/review.js
