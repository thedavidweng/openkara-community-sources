# OpenKara source

- Read `README.md` first. `node_modules/openkara-source-kit/index.d.ts` has the exact types of every method and of the `openkara` global.
- `src/` runs in a sandbox without `fetch`, `URL`, `Buffer` or timers other than `setTimeout`. Use the kit's helpers.
- Check a change with `npm test` and with `npm run call <method> '<params>'` against the real service.
- Never commit credentials. `credentials.json` is ignored by Git.
- Raise `version` in `manifest.json` for a release, then push the tag `v<version>`.
