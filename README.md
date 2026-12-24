# OpenKara source template

A working Streaming Source for [OpenKara](https://github.com/thedavidweng/openkara) to start your own from. It searches and plays the recordings on Wikimedia Commons, in about 100 lines and without an account.

To see it run, open **Settings > Online Sources > Discover > Source registries** in OpenKara 0.29 or later, choose **Add registry**, enter `thedavidweng/openkara-source-template` and install **Wikimedia Commons**.

## Start

1. Choose **Use this template** on GitHub and clone your new repository. You need Node 24 or later.
2. Change `manifest.json`:

   | Field | What to write |
   | --- | --- |
   | `package_id` | `io.github.<you>.<service>`. It identifies your source for good, so choose it before the first release. |
   | `source_id` | A short id for the service, such as `example-music` |
   | `name`, `description` | What listeners see |
   | `resource_origins` | Where the source sends requests and gets artwork, such as `https://api.example.com` |
   | `media_origins` | Where the audio is |

   OpenKara blocks every other origin and shows these to listeners before they install.
3. Replace what is in `src/main.mjs`, and try it:

   ```sh
   npm install
   npm run call search '{"query": "bach"}'                                # the real service
   npm run call media.resolve '{"track_id": "123", "purpose": "preview"}'
   npm test                                                               # canned answers, no network
   ```

   The example often gets `rate_limited` from Wikimedia, whose search is busy at times. Run it again.

## What a source can do

Write the methods your service has, and list their capabilities in `manifest.json`. The build tells you when the two do not match.

| Capability | Method | Returns |
| --- | --- | --- |
| `search` | `search({ query, cursor })` | a page of tracks |
| `track_details` | `tracks.get({ track_ids })` | tracks, and the ids that are gone |
| `preview`, `import` | `media.resolve({ track_id, purpose })` | the audio URL, or why there is none |
| `lyrics` | `lyrics.get({ track_id })` | LRC or word-timed TTML, or null |
| `playlists` | `playlists({ cursor })` | a page of playlists |
| `playlist_tracks` | `playlist.tracks({ playlist_id, cursor })` | a playlist and a page of its tracks |
| `liked_tracks` | `liked_tracks({ cursor })` | a page of tracks |
| `like_tracks` | `tracks.like({ track_id, liked })` | the new state |
| `similar_tracks` | `similar_tracks({ track_id, cursor })` | a page of tracks |

Your editor shows the exact shapes, from [the kit's types](https://github.com/thedavidweng/openkara-sources/blob/main/kit/index.d.ts). A source runs in a sandbox: there is no `fetch`, `URL` or `Buffer`, only the language, the helpers of `openkara-source-kit` and the `openkara` global with requests, crypto, encodings and storage. npm packages work if they need nothing else. You can split `src/` into as many files as you like.

When something goes wrong, say so instead of returning an empty list. `fail("rate_limited")`, `fail("not_found")` and the like tell OpenKara what to do next. When a track cannot be played in full, return `refuse("no_play_rights", "…")` with a sentence for the listener.

OpenKara downloads the audio itself. If the service checks the `User-Agent`, `Referer` or `Cookie` there, return them in `media.headers`.

## Sign-in

For a service with accounts, name the methods that need one and add `signIn`. The kit handles the rest: the challenge, its expiry, the session and signing out. OpenKara keeps the credentials in the system keychain.

**On the service's website.** OpenKara opens the page and hands you the cookies you name.

```json
"authentication": {
  "flow": "web",
  "sign_in_url": "https://www.example.com/login",
  "navigation_origins": ["https://www.example.com"],
  "cookie_names": ["session"]
},
"requires_authentication": ["playlists", "media.resolve"]
```

```js
export default defineSource(manifest, {
  signIn: {
    // Runs after a sign-in and each time OpenKara starts the source.
    async verify(credentials) {
      const me = await request(`${API}/me`, { headers: { cookie: `session=${credentials.session}` } });
      if (!me.id) fail("session_expired");
      return { account: { id: me.id, display_name: me.name } };
    },
  },

  async playlists() {
    const headers = { cookie: `session=${session.credentials.session}` }; // `session` is from the kit
    // …
  },
});
```

**With a QR code or a text code.** Write `"authentication": { "flow": "plugin", "presentations": ["qr"] }` and add two functions next to `verify`:

```js
async start() {
  const { url, key } = await request(`${API}/qr`);
  return { presentation: { kind: "qr", content: url, text: "Scan the code with the Example app." }, expires_in_ms: 180_000, state: key };
},
// Asked every two seconds. Returns "pending", "expired" or the credentials.
async poll(key) {
  const answer = await request(`${API}/qr/${key}`);
  return answer.confirmed ? { session: answer.session } : "pending";
},
```

To call a method as a signed-in listener, put the credentials in `credentials.json`, which Git ignores: `npm run call playlists -- --credentials credentials.json`.

The [official sources](https://github.com/thedavidweng/openkara-sources/tree/main/packages) are written the same way. QQ Music signs in on a website, Bilibili with a QR code.

## Try it in OpenKara

```sh
npm run dev
```

Add the address it prints, `http://127.0.0.1:43110/registry.json`, as a registry and install your source. After a change, choose **Check for updates** in **Discover** and update it. Play a song too: a URL that resolves can still refuse the download.

## Release

1. Set `version` in `manifest.json` and commit it.
2. Push a tag with that version:

   ```sh
   git tag v1.0.0
   git push origin main v1.0.0
   ```

GitHub Actions tests the source and creates the release, with the archive and the `registry.json` that OpenKara reads. Listeners add your source as `owner/repo`, or with a link:

```
openkara://add-registry?url=https%3A%2F%2Fgithub.com%2Fowner%2Frepo
```

Add the topic [`openkara-source`](https://github.com/topics/openkara-source) to your repository so that others find it. A released version cannot change, so every change needs a new one. When a version asks for more origins or capabilities, OpenKara asks the listener first.

## License

MIT, like the kit that is bundled into your source. You may release your own source under another license: name it in `manifest.json`.
