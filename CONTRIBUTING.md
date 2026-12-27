# How changes are made

This repo is the test subject for **arki**, a Claude Code plugin for design governance. It is a personal project and isn't accepting contributions until the proof of concept is done.

## Today

| In this repo | Does |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Points Claude at the shared rules, and stops it if arki isn't installed |
| [.claude/settings.json](.claude/settings.json) | Enables arki |
| [.arki](.arki) | Turns arki on: Claude's file tools can't edit code until the change is approved |
| [tests/](tests/) | Run by hand with `npm test`; nothing runs them on pull requests |

The shared rules are in the `Keeshan/claude-plugins` repo. Requirements, designs and decisions are in `Keeshan/designs`, under `products/fgc-lab/`, so one change can span several repos. Those links may not open for you.

Some changes skipped the design step. They were written up after they were built.

## Not enforced at merge

Nothing on GitHub stops a merge without an approved write-up, and shell commands can get around the edit block. arki has an optional check for this, not used here: [how to set it up](https://github.com/Keeshan/claude-plugins/blob/main/plugins/arki/README.md#optional-block-the-merge-on-github) (private link).

## Code

Layout and tests: [docs/development.md](docs/development.md). Releases: [docs/releases.md](docs/releases.md).
