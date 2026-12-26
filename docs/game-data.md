# Game data

## Tekken 8

Moves, frame values and punisher lists come from [Wavu Wiki](https://wavu.wiki), whose content other than game material is CC0. Game content belongs to Bandai Namco. No images or videos are copied. Every text field Wavu has for a move shows when you open it; Moves can search, filter and sort by them.

Wavu gives no game version for its moves, so the app shows the date they were read and the newest patch the wiki listed then. To refresh, run `python3 scripts/frames.py` (needs internet). It prints any command the new data no longer has. A character you changed is left as it is and named; `--overwrite` replaces it.

## Street Fighter 6

The advice is **unconfirmed**: no one who plays it has checked it. It offers a punish when their move is minus, and under **More** options for Drive Impact, jumps, Drive Rush, strings and knockdowns, each only where the move's data supports it. Distance isn't judged, so a punish may not reach.

Moves come from [SuperCombo Wiki](https://wiki.supercombo.gg), shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). We removed markup and reshaped values; the files in `src/js/packs/sf6/` are shared under the same licence. Game content belongs to Capcom. No images or videos are copied. To refresh, run `python3 scripts/sf6.py`. A character you changed is left as it is and named; `--overwrite` replaces it.
