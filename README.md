# OpenKara Community Sources

Status: local Bun-host prototype for source API v1. The current published
OpenKara source ecosystem uses a Node host and a different contract. The
examples and integration harness below describe this prototype's Bun
contract; they require a compatible historical host supplied through
`OPENKARA_HOST`. They do not establish compatibility with current OpenKara.
Unit tests and JSDoc type checks run locally; live service access and
integration with a compatible host still require separate validation.

Music-source plugins for [OpenKara](https://github.com/thedavidweng/OpenKara).
OpenKara core contains no code for any music service. Each service is a
**Community Source**: a small npm package that OpenKara installs and runs
under Bun when the user turns the source on in Settings.

This repository holds:

| Path                       | Purpose                                                        |
| -------------------------- | -------------------------------------------------------------- |
| `registry.json`            | The list of sources that OpenKara shows in Settings            |
| `packages/source-netease/` | `@openkara-community/source-netease`: NetEase Cloud Music      |
| `packages/source-youtube/` | `@openkara-community/source-youtube`: YouTube, through yt-dlp  |
| `types/index.d.ts`         | Types for plugin authors (`SourcePlugin`, `Track`, and others) |
| `scripts/try.mjs`          | Calls a plugin through the real OpenKara host                  |

The binding specification is OpenKara's
[`docs/references/contracts/sources.md`](https://github.com/thedavidweng/OpenKara/blob/main/docs/references/contracts/sources.md).
If this README and the contract disagree, the contract is correct.

## Requirements

- [Bun](https://bun.sh) 1.1 or later. OpenKara runs plugins under its own
  pinned Bun, so do not depend on Node-only APIs.
- An OpenKara checkout, for `scripts/try.mjs`.

```sh
bun install
bun test            # unit tests, no network
bun run typecheck   # JSDoc types against types/index.d.ts
bun run check       # both
```

## How a source works

A source is an ES module package. `package.json` has an `openkara` manifest:

```json
{
  "name": "@openkara-community/source-example",
  "version": "0.1.0",
  "type": "module",
  "main": "index.js",
  "openkara": {
    "apiVersion": 1,
    "id": "example",
    "name": { "en": "Example" },
    "capabilities": ["search"]
  }
}
```

The default export is a plugin object, or a function that takes a
`SourceContext` and returns one:

```js
/** @param {import("../../types/index.js").SourceContext} ctx */
export default function example(ctx) {
  return {
    async search({ session, query, page, locale }) {
      return { tracks: [], hasMore: false };
    },
    async resolve({ session, track, dir, locale }) {
      return { url: "https://…/song.mp3", ext: "mp3" };
    },
  };
}
```

Rules that every source must follow:

- Every method is async and takes one object argument. Every call also
  receives `locale`, the OpenKara UI language (for example `zh-CN`).
- Localize every message and badge that the user sees: `note`, sign-in
  messages, and error messages. Each package has a small `lib/i18n.js`
  (exact locale, then base language, then `en`) and a `lib/messages.js`
  table with at least `en`, `zh-CN`, `zh-TW`, and `ja`.
- A result of `search`, `collectionTracks`, or `resolve` may include
  `session` when the service rotated a cookie. OpenKara then replaces the
  saved session. `collections` returns an array, so it cannot carry one.
- Throw an `Error` with a `code`: `auth_required`, `session_expired`,
  `refused` (with a message that tells the user why), or `network`. Any
  other code is an internal failure.
- Never return a trial or preview clip. Throw `refused` instead.
- `coverUrl` and `url` must be `https`. `ext` is one of mp3, flac, m4a, aac,
  ogg, opus, or wav.
- Never log cookies, tokens, or other secrets. Use `ctx.log` only for
  diagnostics.
- Write files only in `ctx.dataDir` (persistent) or the `dir` that
  `resolve` receives (one download).
- Do not write to stdout. The host redirects `console` to stderr.

## Add a source

1. Copy `packages/source-youtube/` to `packages/source-<id>/` and change the
   package name to `@openkara-community/source-<id>`.
2. Edit the `openkara` manifest. `id` must match
   `^[a-z0-9][a-z0-9-]{0,31}$`.
3. Implement the methods that your capabilities need. Keep the code in small
   modules under `lib/` and inject `fetch` or the process runner so tests can
   mock them.
4. Add unit tests under `test/*.test.js`. Put checks that need the network
   in `test/live.smoke.js`; `bun test` does not run them.
5. Add an entry to `registry.json` with `name` and `summary` in at least
   `en`, `zh-CN`, `zh-TW`, and `ja`. An icon is optional and must be a
   `data:image/` URI. Use a simple original glyph, not a service logo.
6. Run `bun run check` and try the source through the host (next section).

## Test locally

`scripts/try.mjs` starts OpenKara's `host.mjs`, sends one call over the
JSON-lines protocol, and prints the result. Your plugin runs exactly as it
runs inside OpenKara.

```sh
bun scripts/try.mjs <packageDir> <fn> '<json args>'

bun scripts/try.mjs packages/source-netease search '{"session":null,"query":"晴天","page":0}'
bun scripts/try.mjs packages/source-netease search '{"session":null,"query":"晴天","page":0,"locale":"zh-CN"}'
bun scripts/try.mjs packages/source-netease signIn '{"method":"qr"}'
bun scripts/try.mjs packages/source-youtube search '{"session":null,"query":"karaoke","page":0}'
bun scripts/try.mjs packages/source-youtube resolve \
  '{"session":null,"track":{"id":"jNQXAC9IVRw","title":"Me at the zoo","artists":["jawed"]},"dir":"/tmp"}'
```

| Variable            | Default                                                      |
| ------------------- | ------------------------------------------------------------ |
| `OPENKARA_HOST`     | `/Users/david/Development/OpenKara/src-tauri/src/sources/host.mjs` |
| `OPENKARA_DATA_DIR` | `.data/<source id>` in this repository                       |
| `OPENKARA_LOCALE`   | `en`; used when the JSON args have no `locale`               |

The live smoke checks call the real services:

```sh
bun run smoke:netease
bun run smoke:youtube
```

## Install into OpenKara

In OpenKara, open Settings and install a source by one of these specs:

- A registry id, for example `netease`. OpenKara looks up the package in
  `registry.json`.
- An npm package name, for example `@openkara-community/source-netease`.
- An absolute folder path, for example
  `/path/to/openkara-community-sources/packages/source-netease`. Use this
  while you develop a source. Run `bun install` in this repository first so
  that dependencies such as `qrcode` resolve from the folder.

## Sources

### NetEase Cloud Music (`netease`)

- Search, liked songs, and playlists.
- Sign in with a QR code from the NetEase Cloud Music app, or paste a
  `MUSIC_U` cookie. The session holds `musicU` and `csrf` only. When
  NetEase sends a new `MUSIC_U` or `__csrf` during a signed-in call, the
  result returns the updated `session`.
- Downloads the best quality that the account may play (lossless for signed
  in users when available, otherwise 320 kbps or standard). VIP-only songs,
  paid albums, and 30-second trial clips are refused, not imported.
- Region restrictions apply. Outside mainland China many songs report no
  rights; they are shown with `available: false`.

### YouTube (`youtube`)

- Search, or paste a `youtube.com`, `youtu.be`, or `music.youtube.com` link.
- Downloads the standalone yt-dlp build from the yt-dlp GitHub releases into
  `ctx.dataDir/bin/` on first use and refreshes it weekly. Set
  `OPENKARA_YTDLP` to use an existing binary instead.
- Downloads the best audio-only stream (M4A when available) without ffmpeg.

## Publish (maintainers)

1. Bump `version` in the package's `package.json`.
2. Run `bun run check`, then the live smoke for the package.
3. Commit with a Conventional Commit message, for example
   `feat(netease): support album collections`.
4. Publish from the package folder:

   ```sh
   cd packages/source-netease
   npm publish --access public
   ```

5. If you added or renamed a source, update `registry.json` and ask the
   OpenKara maintainers to refresh the fallback copy that the app embeds.

## License

Apache-2.0. See [LICENSE](LICENSE). Each source talks to a third-party
service; users are responsible for following that service's terms.
