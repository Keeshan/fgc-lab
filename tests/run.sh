#!/usr/bin/env bash
set -e
cd "$(dirname "$0")/.."
# The tests run on a copy without the matchup files committed to src/: those are someone's own notes and practice,
# and change whenever they do. The app is tested as it comes.
copy=$(mktemp -d)
trap 'rm -rf "$copy"' EXIT
git ls-files -z -co --exclude-standard | tar --null -T - -cf - | tar -xf - -C "$copy"
cd "$copy"
rm -rf src/js/packs/*/matchups
node -e 'const fs = require("fs"), Split = require("./src/js/core/split.js"), at = "src/js/packs/files.js";
  const text = fs.readFileSync(at, "utf8"), named = text.indexOf("PackFiles.named(");
  fs.writeFileSync(at, Split.list(Split.listed(text).filter((n) => !n.includes("/matchups/"))) + (named < 0 ? "" : text.slice(named)));'
node --test tests/unit/unit.js tests/unit/partial.js
node tests/browser/browser.js
node tests/browser/review.js
node tests/browser/editing.js
node tests/browser/web.js
node tests/browser/loading.js
