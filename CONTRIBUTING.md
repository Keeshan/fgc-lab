# How changes are made

This repo is the test subject for **arki**, a Claude Code plugin for design governance. It is a personal project and isn't accepting contributions until the proof of concept is done.

## Today

Nothing blocks a change that skips arki. These rules are written down, and Claude is trusted to follow them.

| In this repo | Does |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Points Claude at the shared rules, and stops it if arki isn't installed |
| [.claude/settings.json](.claude/settings.json) | Enables arki |
| [tests/](tests/) | Run with `npm test` |

The shared rules are in the `Keeshan/claude-plugins` repo. Requirements, designs and decisions are in `Keeshan/designs`, under `products/fgc-lab/`, so one change can span several repos. Those links may not open for you.

Some recent changes skipped the design step, so the designs are behind the app.

## Being built

Not in place yet:

1. Every change has one short write-up in the designs repo, approved once.
2. Code can't be edited until it is approved.
3. A check on each pull request looks for the approval, and the merge is blocked without it.

It won't stop everything: shell commands can get around an edit block, and Claude acts under the owner's GitHub account.

## Code

Layout and tests: [docs/development.md](docs/development.md). Releases: [docs/releases.md](docs/releases.md).
