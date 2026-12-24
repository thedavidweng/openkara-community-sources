// Runs the source as OpenKara does, with canned answers in place of the service.
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSource } from "openkara-source-kit/testing";

const recording = {
  pageid: 7,
  title: "File:Air on the G String.ogg",
  index: 1,
  videoinfo: [
    {
      duration: 12.5,
      extmetadata: { Artist: { value: '<a href="/wiki/Bach">J. S. Bach &amp; sons</a>' } },
      url: "https://upload.wikimedia.org/air.ogg",
      mime: "application/ogg",
      derivatives: [{ src: "https://upload.wikimedia.org/air.mp3", type: "audio/mpeg", bandwidth: 128000 }],
    },
  ],
};
const answering = (body) => loadSource(".", { respond: () => ({ body }) });

test("search lists recordings as tracks", async () => {
  const source = await answering({ query: { pages: [recording] } });
  assert.deepEqual(await source.call("search", { query: "bach", cursor: null }), {
    items: [{ id: "7", title: "Air on the G String", artists: ["J. S. Bach & sons"], album: null, duration_ms: 12500, artwork: null, refusal: null }],
    next_cursor: null,
  });
});

test("a busy service is an error, not an empty list", async () => {
  const source = await answering({ error: { code: "cirrussearch-too-busy-error", info: "Search is currently too busy." } });
  await assert.rejects(source.call("search", { query: "bach", cursor: null }), { code: "rate_limited" });
});

test("tracks that are gone are reported as missing", async () => {
  const source = await answering({ query: { pages: [recording, { pageid: 8, missing: true }] } });
  const { items, missing_ids } = await source.call("tracks.get", { track_ids: ["7", "8"] });
  assert.deepEqual([items.map((track) => track.id), missing_ids], [["7"], ["8"]]);
});

test("a recording resolves to its MP3, or says why not", async () => {
  const play = async (page) => (await answering({ query: { pages: [page] } })).call("media.resolve", { track_id: "7", purpose: "preview" });
  const { media } = await play(recording);
  assert.equal(media.url, "https://upload.wikimedia.org/air.mp3");
  assert.match(media.headers["User-Agent"], /^wikimedia-commons/);
  const [info] = recording.videoinfo;
  const upload = { ...info, url: "https://upload.wikimedia.org/air.mp3?original", mime: "audio/mpeg", derivatives: [] };
  assert.equal((await play({ ...recording, videoinfo: [upload] })).media.url, upload.url);
  assert.equal((await play({ ...recording, videoinfo: [{ ...info, derivatives: [] }] })).refusal.reason, "no_media");
});
