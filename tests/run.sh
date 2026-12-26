#!/usr/bin/env bash
set -e
cd "$(dirname "$0")/.."
node --test tests/unit.js
node tests/browser.js
node tests/review.js
