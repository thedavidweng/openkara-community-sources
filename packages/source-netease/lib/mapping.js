import { t } from "./messages.js";

/** @typedef {import("../../../types/index.js").Track} Track */
/** @typedef {import("../../../types/index.js").Collection} Collection */

/**
 * @param {string | undefined | null} url
 * @returns {string | undefined}
 */
export function httpsUrl(url) {
  if (!url) return undefined;
  if (url.startsWith("https://")) return url;
  if (url.startsWith("http://")) return "https://" + url.slice(7);
  if (url.startsWith("//")) return "https:" + url;
  return undefined;
}

/**
 * @param {string | undefined | null} picUrl
 */
export function coverUrl(picUrl) {
  const url = httpsUrl(picUrl);
  return url ? `${url.split("?")[0]}?param=300y300` : undefined;
}

/**
 * NetEase `fee`: 0 free, 1 VIP, 4 paid album, 8 free at low quality.
 * Privilege `st < 0` means no rights here; `pl` is the playable bitrate.
 * @param {any} song
 * @param {any} [privilege]
 * @param {string} [locale]
 * @returns {Track}
 */
export function mapSong(song, privilege = song.privilege, locale) {
  const fee = Number(song.fee ?? privilege?.fee ?? 0);
  const blocked = privilege ? Number(privilege.st) < 0 : false;
  const playable = privilege ? Number(privilege.pl) > 0 : true;
  const available = !blocked && playable;
  /** @type {Track} */
  const track = {
    id: String(song.id),
    title: String(song.name ?? ""),
    artists: (song.ar ?? song.artists ?? []).map((/** @type {any} */ artist) => String(artist.name ?? "")).filter(Boolean),
  };
  const album = song.al?.name ?? song.album?.name;
  if (album) track.album = String(album);
  const duration = Number(song.dt ?? song.duration);
  if (duration > 0) track.durationMs = duration;
  const cover = coverUrl(song.al?.picUrl ?? song.album?.picUrl);
  if (cover) track.coverUrl = cover;
  if (!available) track.available = false;
  if (fee === 1) track.note = t(locale, "noteVip");
  else if (fee === 4) track.note = t(locale, "notePaid");
  else if (blocked) track.note = t(locale, "noteNoRights");
  return track;
}

/**
 * @param {any[]} songs
 * @param {any[]} [privileges]
 * @param {string} [locale]
 * @returns {Track[]}
 */
export function mapSongs(songs, privileges = [], locale) {
  const byId = new Map(privileges.map((privilege) => [String(privilege.id), privilege]));
  return songs.map((song) => mapSong(song, byId.get(String(song.id)) ?? song.privilege, locale));
}

/**
 * @param {any[]} playlists
 * @param {number} userId
 * @param {string} [locale]
 * @returns {Collection[]}
 */
export function mapPlaylists(playlists, userId, locale) {
  const likedIndex = (() => {
    const special = playlists.findIndex((playlist) => playlist.specialType === 5);
    if (special >= 0) return special;
    return playlists.findIndex((playlist) => Number(playlist.userId) === userId);
  })();
  return playlists.map((playlist, index) => {
    const liked = index === likedIndex;
    /** @type {Collection} */
    const collection = {
      id: String(playlist.id),
      name: liked ? t(locale, "likedSongs") : String(playlist.name ?? ""),
      kind: liked ? "liked" : "playlist",
    };
    const count = Number(playlist.trackCount);
    if (Number.isFinite(count)) collection.trackCount = count;
    return collection;
  });
}
