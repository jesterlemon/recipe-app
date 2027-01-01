# What's for Tea?
A recipe book, dinner planner and shared shopping list for two phones. Plain web app, no build step, served by GitHub Pages from `main`.

This repo is public and holds **only the empty app**. Recipes, plans, lists and anything personal live in the private `recipe-data` repo; its README has the "check recipes" steps. Never put an access key or anything about the household in here.

- `js/store.js` syncs with GitHub; `js/merge.js` settles clashes (newest change to each thing wins).
- `js/planner.js` picks dinners; `js/shopping.js` adds up ingredients.
- `sw.js` keeps a copy for when there's no signal. A new file must be added to its list.
- Look: a British country-kitchen (Aga green, rose wallpaper from tests/floral.py, chunky plates, paper order ticket).
- Tests: `npm test`, then `python3 tests/phones.py [folder for pictures]` (two pretend phones, pretend GitHub).
- Updates: push to `main`, bump `VERSION` in `js/config.js`. Phones get it next time the app is opened.
