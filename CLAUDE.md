# Zahi Mandi - for the next Claude session

- Owner writes Roman Urdu; is not a developer. Reply in Roman Urdu.
- Read `docs/HALAT.md` first (what is done, what is left), then `README.md`.
- No server dependencies. `npm test` must pass before any push; `node preview/build.mjs && python3 test/ui.py` checks the screens.
- Never edit an applied migration; add a new numbered file. Cloudflare D1 allows few terms in a compound SELECT and short LIKE patterns: try migrations with `wrangler d1 migrations apply DB --local`.
- Never show made-up mandi rates on the live site. No paid service without the owner's yes.
- Every APK is signed with the owner's key (`zahi-mandi.jks`, kept by him, never in this repo) and gets a higher version number.
