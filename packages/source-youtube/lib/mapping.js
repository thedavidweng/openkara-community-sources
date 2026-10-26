import { t } from "./messages.js";

/** @typedef {import("../../../types/index.js").Track} Track */

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be", "www.youtu.be"]);

/**
 * Returns the video id when `text` is a YouTube video link.
 * @param {string} text
 * @returns {string | null}
 */
export function videoIdFromUrl(text) {
  let url;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol) || !HOSTS.has(url.hostname.toLowerCase())) return null;
  /** @type {string | null | undefined} */
  let id;
  if (url.hostname.toLowerCase().endsWith("youtu.be")) id = url.pathname.split("/")[1];
  else if (url.pathname === "/watch") id = url.searchParams.get("v");
  else id = /^\/(?:shorts|live|embed)\/([^/]+)/.exec(url.pathname)?.[1];
  return id && VIDEO_ID.test(id) ? id : null;
}

/** @param {string} id */
export function watchUrl(id) {
  return `https://www.youtube.com/watch?v=${id}`;
}

/**
 * @param {any} entry yt-dlp info dict or flat-playlist entry
 * @returns {string | undefined}
 */
function thumbnail(entry) {
  const https = (entry.thumbnails ?? []).filter(
    (/** @type {any} */ thumb) => typeof thumb?.url === "string" && thumb.url.startsWith("https://"),
  );
  // Audio tags take JPEG or PNG covers, not WebP.
  const jpeg = https.filter((/** @type {any} */ thumb) => !/\.webp(?:\?|$)|\/vi_webp\//.test(thumb.url));
  const candidates = [...(jpeg.length ? jpeg : https)]
    .sort((a, b) => (Number(b.width) || 0) * (Number(b.height) || 0) - (Number(a.width) || 0) * (Number(a.height) || 0));
  const best = candidates[0]?.url ?? (typeof entry.thumbnail === "string" && entry.thumbnail.startsWith("https://") ? entry.thumbnail : undefined);
  return best ?? `https://i.ytimg.com/vi/${entry.id}/hqdefault.jpg`;
}

/**
 * @param {any} entry yt-dlp info dict or flat-playlist entry
 * @param {string} [locale]
 * @returns {Track | null}
 */
export function mapEntry(entry, locale) {
  const id = String(entry?.id ?? "");
  if (!VIDEO_ID.test(id)) return null;
  const artist = String(entry.artist ?? entry.channel ?? entry.uploader ?? "").replace(/ - Topic$/, "").trim();
  /** @type {Track} */
  const track = {
    id,
    title: String(entry.track ?? entry.title ?? id),
    artists: artist ? [artist] : [],
    coverUrl: thumbnail(entry),
  };
  if (entry.album) track.album = String(entry.album);
  const seconds = Number(entry.duration);
  if (seconds > 0) track.durationMs = Math.round(seconds * 1000);
  if (entry.live_status === "is_live" || entry.live_status === "is_upcoming") {
    track.available = false;
    track.note = t(locale, entry.live_status === "is_live" ? "noteLive" : "noteUpcoming");
  }
  return track;
}
