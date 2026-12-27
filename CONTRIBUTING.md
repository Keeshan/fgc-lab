# How changes are made

This repo is the test subject for **arki**, a Claude Code plugin for design governance. It is a personal project and isn't accepting contributions until the proof of concept is done.

## Today

| In this repo | Does |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Points Claude at the shared rules, and stops it if arki isn't installed |
| [.claude/settings.json](.claude/settings.json) | Enables arki |
| [.arki](.arki) | Turns arki on: Claude's file tools can't edit code until the change is approved |
| [.github/workflows/arki.yml](.github/workflows/arki.yml), [.github/arki/](.github/arki/) | Check each pull request for an approved write-up |
| [tests/](tests/) | Run by hand with `npm test`; nothing runs them on pull requests |

The shared rules are in the `Keeshan/claude-plugins` repo. Requirements, designs and decisions are in `Keeshan/designs`, under `products/fgc-lab/`, so one change can span several repos. Those links may not open for you.

Some changes skipped the design step. They were written up after they were built.

## Being built

Not in place until the owner does both:

1. Save the secret `ARKI_DESIGNS_TOKEN`. Without it the check can't read the designs, and fails any change that isn't Markdown only.
2. Turn on the ruleset for `main` and require the `arki` check. Until then a failed check doesn't block a merge.

It won't stop everything: shell commands can get around an edit block, and Claude acts under the owner's GitHub account.

## Code

Layout and tests: [docs/development.md](docs/development.md). Releases: [docs/releases.md](docs/releases.md).
