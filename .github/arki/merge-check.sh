#!/usr/bin/env bash
# Is there an approved record for this change? The edit gate uses it, and each opted-in code
# repo keeps a copy as .github/arki/merge-check.sh for its required check, so it stands alone.
# It never prints anything from the designs repo.
# usage: merge-check.sh lookup <designs repo> <ref> <code repo name> <branch>   exit 0 approved, 1 not
#        merge-check.sh      the check: reads the environment set by templates/arki-check.yml

# The status in a document's header, from stdin.
status() {
  awk 'NR == 1 { if ($0 !~ /^---[ \t\r]*$/) exit; next }
    /^---[ \t\r]*$/ { exit }
    /^[ \t]*status:/ { sub(/^[ \t]*status:[ \t]*/, ""); sub(/[ \t]+#.*$/, ""); gsub(/[\r"\047 \t]/, ""); print; exit }'
}

# names REPO HEADING: does the table under "## HEADING" on stdin have REPO in its Repo column?
names() {
  awk -F'|' -v want="$1" -v head="## $2" '
    { sub(/\r$/, "") }
    /^## / { on = ($0 == head); col = 0; next }
    !on || !/^\|/ { next }
    !col { for (i = 2; i < NF; i++) if ($i ~ /^[ \t]*Repo[ \t]*$/) col = i; next }
    { c = $col; gsub(/^[ \t]+|[ \t]+$/, "", c); gsub(/`/, "", c)
      if (c ~ /^\[[^]]*\]\(/) { sub(/^\[/, "", c); sub(/\].*/, "", c) }
      sub(/\/+$/, "", c); sub(/.*\//, "", c)
      if (tolower(c) == tolower(want)) found = 1 }
    END { exit !found }'
}

lookup() { # DESIGNS REF REPO BRANCH
  local at=$1 ref=$2 repo=$3 name files folder
  case $4 in feature/*) name=${4#feature/} ;; *) return 1 ;; esac
  case $name in '' | .* | *[!A-Za-z0-9._-]*) return 1 ;; esac
  files=$(git -C "$at" ls-tree -r --full-tree --name-only "$ref" 2>/dev/null) || return 1
  show() { git -C "$at" show "$ref:$1" 2>/dev/null; }
  has() { printf '%s\n' "$files" | grep -qxF -- "$1"; }
  while IFS= read -r folder; do
    [ -n "$folder" ] || continue
    # Requirements and design, with the build not yet recorded as approved.
    has "$folder/design/design.md" || continue
    has "$folder/requirements/requirements.md" || has "$folder/requirements/references/waiver.md" || continue
    case $(show "$folder/design/design.md" | status) in rejected | deprecated | superseded) continue ;; esac
    [ "$(show "$folder/build/build.md" | status)" != accepted ] || continue
    show "$folder/design/design.md" | names "$repo" "Code changes" && return 0
  done < <(printf '%s\n' "$files" | awk -F/ -v n="$name" '{
    for (i = 1; i + 1 < NF; i++) if ($i == "features" && $(i + 1) == n) {
      p = $1; for (j = 2; j <= i + 1; j++) p = p "/" $j
      print p; break } }' | sort -u)
  return 1
}

if [ "$1" = lookup ]; then
  lookup "$2" "$3" "$4" "$5"
  exit $?
fi

pass() { echo "arki: pass"; exit 0; }
fail() { echo "arki: fail${1:+ ($1)}"; exit 1; }
[ -n "$GITHUB_REPOSITORY" ] && [ -n "$HEAD_REF" ] && [ -n "$PR" ] && [ -n "$ARKI_DESIGNS_URL" ] ||
  fail "setup: the workflow did not give the check what it needs"
[ "$HEAD_REPO" = "$GITHUB_REPOSITORY" ] || fail "pull requests from forks are not checked"

# A change to Markdown only needs no record, as with the edit gate.
files=$(gh api --paginate "repos/$GITHUB_REPOSITORY/pulls/$PR/files" \
  --jq '.[] | .filename, (.previous_filename // empty)' 2>/dev/null) || files=
if [ -n "$files" ] && [ "$(printf '%s\n' "$files" | wc -l)" -lt 3000 ] &&
  ! printf '%s\n' "$files" | grep -qv '\.md$'; then pass; fi

case $ARKI_DESIGNS_URL in
  https://*)
    [ -n "$ARKI_DESIGNS_TOKEN" ] || fail "setup: the ARKI_DESIGNS_TOKEN secret is not set"
    auth=$(printf 'x-access-token:%s' "$ARKI_DESIGNS_TOKEN" | base64 | tr -d '\r\n')
    [ -z "$GITHUB_ACTIONS" ] || echo "::add-mask::$auth"
    # In the environment, so the token is not on a command line or written to disk.
    export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.extraheader GIT_CONFIG_VALUE_0="AUTHORIZATION: basic $auth" ;;
esac
tmp=$(mktemp -d) || fail "setup: no temporary folder"
trap 'rm -rf "$tmp"' EXIT
GIT_TERMINAL_PROMPT=0 git clone -q --depth 1 --branch main "$ARKI_DESIGNS_URL" "$tmp/designs" >/dev/null 2>&1 ||
  fail "setup: cannot read the designs repo"
lookup "$tmp/designs" refs/remotes/origin/main "${GITHUB_REPOSITORY#*/}" "$HEAD_REF" && pass
fail
