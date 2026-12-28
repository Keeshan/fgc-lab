# Releases

Run **release** by hand from `main` under **Actions**, with a version like `v2.0.0`. Merging publishes nothing.

It builds the page with `scripts/site.py`, pushes it to the `gh-pages` branch, which GitHub Pages serves, and records a GitHub release. The build fails if a game file in `src/` holds anyone's marks, results or answers.

A visitor who already has the app gets the new version the next time they open it, sometimes the time after.

To go back, revert the change on `main` and release a new version number.

The Windows app ended with v1.15.0. Old copies get no more updates.
