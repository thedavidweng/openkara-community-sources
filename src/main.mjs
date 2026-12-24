import { defineSource, fail, mediaUrls, numberFrom, query, refuse, request } from "openkara-source-kit";
import manifest from "../manifest.json" with { type: "json" };

const API = "https://commons.wikimedia.org/w/api.php";
// Wikimedia wants every request, downloads included, to name its client and a contact.
const HEADERS = { "User-Agent": `${manifest.source_id}/${manifest.version} (https://github.com/thedavidweng/openkara-source-template)` };
const PAGE_SIZE = 20;
const TRACK_ID = /^[1-9][0-9]{0,9}$/;

// Every method goes through one function that knows how to ask the service.
async function files(params) {
  const body = await request(
    `${API}?${query({
      action: "query",
      format: "json",
      formatversion: 2,
      prop: "videoinfo", // the API's name for it, also for audio
      viprop: "url|mime|size|extmetadata|derivatives",
      viextmetadatafilter: "Artist",
      ...params,
    })}`,
    { headers: HEADERS },
  );
  // Many services answer 200 for errors too. Say so, or it looks like an empty list.
  if (body.error) fail(/busy|limit/.test(body.error.code) ? "rate_limited" : "internal", body.error.info);
  return body.query?.pages.filter((page) => page.videoinfo) ?? [];
}

const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#039;": "'" };
const plain = (html) => html.replace(/<[^>]*>/g, "").replace(/&(amp|lt|gt|quot|#039);/g, (entity) => ENTITIES[entity]).trim();

// One place turns what the service answers into a track.
function toTrack({ pageid, title, videoinfo: [info] }) {
  const artist = plain(info.extmetadata.Artist?.value ?? "");
  return {
    id: String(pageid),
    title: title.replace(/^File:/, "").replace(/\.\w+$/, ""),
    artists: artist ? [artist] : [],
    album: null,
    duration_ms: Math.round(info.duration * 1000),
    artwork: null,
    refusal: null,
  };
}

export default defineSource(manifest, {
  async search({ query: words, cursor }) {
    const offset = numberFrom(cursor, 0);
    const found = await files({
      generator: "search",
      gsrsearch: `filetype:audio ${words}`,
      gsrnamespace: 6,
      gsrlimit: PAGE_SIZE,
      gsroffset: offset,
    });
    return {
      items: found.sort((a, b) => a.index - b.index).map(toTrack),
      next_cursor: found.length === PAGE_SIZE ? String(offset + PAGE_SIZE) : null,
    };
  },

  async "tracks.get"({ track_ids: ids }) {
    if (!ids.every((id) => TRACK_ID.test(id))) fail("invalid_request");
    const items = [];
    for (let start = 0; start < ids.length; start += 50) {
      items.push(...(await files({ pageids: ids.slice(start, start + 50).join("|") })).map(toTrack));
    }
    return { items, missing_ids: ids.filter((id) => !items.some((track) => track.id === id)) };
  },

  async "media.resolve"({ track_id: id }) {
    if (!TRACK_ID.test(id)) fail("invalid_request");
    const [file] = await files({ pageids: id });
    if (!file) fail("not_found");
    const [info] = file.videoinfo;
    // Either the upload itself or a copy that Commons made of it.
    const copies = [{ src: info.url, type: info.mime }, ...info.derivatives];
    const mp3 = copies.find((copy) => copy.type === "audio/mpeg");
    const [url] = mediaUrls([mp3?.src]);
    if (!url) return refuse("no_media", "Wikimedia Commons has no MP3 of this recording.");
    return {
      kind: "media",
      media: {
        url,
        headers: HEADERS, // OpenKara sends these when it downloads the URL.
        expires_at: null,
        content_type: "audio/mpeg",
        file_extension: "mp3",
        size_bytes: null,
        duration_ms: Math.round(info.duration * 1000),
        bit_rate: mp3.bandwidth ?? null,
      },
    };
  },
});
