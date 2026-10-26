import QRCode from "qrcode";
import { WEB_ORIGIN, WEB_USER_AGENT } from "./api.js";
import { rotateSession, sessionFromCookies, sessionFromInput } from "./cookie.js";
import { sourceError } from "./errors.js";
import { httpsUrl, mapPlaylists, mapSong, mapSongs } from "./mapping.js";
import { t } from "./messages.js";

/**
 * @typedef {import("../../../types/index.js").SourcePlugin} SourcePlugin
 * @typedef {import("../../../types/index.js").AuthStep} AuthStep
 * @typedef {import("./api.js").NeteaseSession} NeteaseSession
 * @typedef {ReturnType<typeof import("./api.js").createApi>} Api
 * @typedef {(level: string, message: string) => void} Log
 * @typedef {ReturnType<ReturnType<typeof sessionCaller>>} Caller
 */

export const SEARCH_PAGE_SIZE = 30;
export const COLLECTION_PAGE_SIZE = 100;
const TRACK_IDS_TTL_MS = 5 * 60 * 1000;
const AUDIO_EXTENSIONS = new Set(["mp3", "flac", "m4a", "aac", "ogg", "opus", "wav"]);

/**
 * @param {unknown} session
 * @returns {NeteaseSession | null}
 */
function asSession(session) {
  if (!session || typeof session !== "object") return null;
  const { musicU, csrf } = /** @type {Record<string, unknown>} */ (session);
  if (typeof musicU !== "string" || !musicU) return null;
  return typeof csrf === "string" && csrf ? { musicU, csrf } : { musicU };
}

/**
 * @param {any} item NetEase `player/url` entry
 * @param {string | undefined} url
 */
function extensionOf(item, url) {
  const type = String(item?.type ?? "").toLowerCase();
  if (AUDIO_EXTENSIONS.has(type)) return type;
  const match = url ? /\.([a-z0-9]+)(?:\?|$)/i.exec(new URL(url).pathname) : null;
  const fromPath = match?.[1]?.toLowerCase();
  return fromPath && AUDIO_EXTENSIONS.has(fromPath) ? fromPath : undefined;
}

/**
 * @param {any} item NetEase `player/url` entry without a URL
 * @param {string} [locale]
 */
export function refusalMessage(item, locale) {
  const fee = Number(item?.fee);
  if (fee === 1) return t(locale, "refuseVip");
  if (fee === 4) return t(locale, "refusePaid");
  return t(locale, "refuseNoRights");
}

/**
 * Wraps API calls for one plugin call and follows NetEase cookie rotation, so
 * later requests use the new cookies and the result can hand them to OpenKara.
 * @param {Api} api
 */
function sessionCaller(api) {
  /**
   * @param {NeteaseSession | null} initial
   * @param {string | undefined} locale
   */
  return (initial, locale) => {
    let session = initial;
    let rotated = false;
    return {
      locale,
      get session() {
        return session;
      },
      /**
       * @param {string} path
       * @param {Record<string, unknown>} data
       */
      async call(path, data) {
        const response = await api.call(path, data, { session, locale });
        const next = session ? rotateSession(session, response.cookies) : null;
        if (next) {
          session = next;
          rotated = true;
        }
        return response;
      },
      /**
       * @template {object} T
       * @param {T} result
       * @returns {T & { session?: NeteaseSession }}
       */
      withSession(result) {
        return rotated && session ? { ...result, session } : result;
      },
    };
  };
}

/**
 * @param {{ api: Api, log?: Log, renderQr?: (text: string) => Promise<string> }} options
 * @returns {Required<SourcePlugin>}
 */
export function createNeteaseSource({ api, log = () => {}, renderQr = (text) => QRCode.toDataURL(text, { margin: 1, width: 320 }) }) {
  /** @type {Map<string, { ids: number[], at: number }>} */
  const trackIdCache = new Map();
  const caller = sessionCaller(api);

  /**
   * @param {Caller} c
   * @returns {Promise<{ userId: number, name: string }>}
   */
  async function fetchAccount(c) {
    if (!c.session) throw sourceError("auth_required", t(c.locale, "signInRequired"));
    const { body } = await c.call("/api/w/nuser/account/get", {});
    const profile = body?.profile;
    if (!profile) throw sourceError("session_expired", t(c.locale, "sessionExpired"));
    return { userId: Number(profile.userId), name: String(profile.nickname ?? "") };
  }

  /**
   * @param {NeteaseSession} session
   * @param {string | undefined} locale
   * @returns {Promise<AuthStep>}
   */
  async function finishSignIn(session, locale) {
    const c = caller(session, locale);
    const account = await fetchAccount(c);
    return { state: "done", session: /** @type {NeteaseSession} */ (c.session), account: { name: account.name } };
  }

  /**
   * @param {string} collectionId
   * @param {Caller} c
   * @returns {Promise<number[]>}
   */
  async function playlistTrackIds(collectionId, c) {
    const cached = trackIdCache.get(collectionId);
    if (cached && Date.now() - cached.at < TRACK_IDS_TTL_MS) return cached.ids;
    const { body } = await c.call("/api/v6/playlist/detail", { id: collectionId, n: 100000, s: 8 });
    const playlist = body?.playlist;
    if (!playlist) throw sourceError("upstream", t(c.locale, "noPlaylist"));
    const ids = (playlist.trackIds ?? []).map((/** @type {any} */ entry) => Number(entry.id));
    trackIdCache.set(collectionId, { ids, at: Date.now() });
    return ids;
  }

  /**
   * @param {string} id
   * @param {Caller} c
   */
  async function lyricsFor(id, c) {
    try {
      const { body } = await c.call("/api/song/lyric", { id, lv: -1, kv: -1, tv: -1 });
      const lyric = String(body?.lrc?.lyric ?? "").trim();
      return lyric || undefined;
    } catch (error) {
      log("warn", `lyrics unavailable for ${id}: ${error instanceof Error ? error.message : error}`);
      return undefined;
    }
  }

  return {
    async signIn({ method, input, locale }) {
      if (method === "qr") {
        const { body } = await api.call("/api/login/qrcode/unikey", { type: 3 }, { crypto: "eapi", locale });
        const key = body?.unikey;
        if (Number(body?.code) === 8821) throw sourceError("upstream", t(locale, "riskControl"));
        if (!key) throw sourceError("upstream", t(locale, "qrNoCode"));
        const image = await renderQr(`${WEB_ORIGIN}/login?codekey=${encodeURIComponent(key)}`);
        return { state: "pending", flow: key, image, message: t(locale, "qrScan"), pollMs: 2000 };
      }
      if (method === "cookie") {
        const session = sessionFromInput(input);
        if (!session) throw sourceError("auth_required", t(locale, "cookieMissing"));
        try {
          return await finishSignIn(session, locale);
        } catch (error) {
          if (/** @type {any} */ (error)?.code === "session_expired") {
            throw sourceError("auth_required", t(locale, "cookieRejected"));
          }
          throw error;
        }
      }
      throw sourceError("unsupported", `Unknown sign-in method ${method}`);
    },

    async pollSignIn({ method, flow, locale }) {
      if (method !== "qr") throw sourceError("unsupported", `Sign-in method ${method} does not poll`);
      const { body, cookies } = await api.call(
        "/api/login/qrcode/client/login",
        { key: flow, type: 3 },
        { crypto: "eapi", locale },
      );
      const code = Number(body?.code);
      if (code === 800) return { state: "expired", message: t(locale, "qrExpired") };
      if (code === 801) return { state: "pending", flow, message: t(locale, "qrScan"), pollMs: 2000 };
      if (code === 802) return { state: "pending", flow, scanned: true, message: t(locale, "qrConfirm"), pollMs: 2000 };
      if (code === 8821) return { state: "expired", message: t(locale, "riskControl") };
      if (code === 803) {
        const session = sessionFromCookies(cookies);
        if (!session) throw sourceError("upstream", t(locale, "qrNoSession"));
        return finishSignIn(session, locale);
      }
      const detail = body?.message ? `${code}: ${body.message}` : String(code);
      throw sourceError("upstream", t(locale, "qrFailed", { detail }));
    },

    async account({ session, locale }) {
      const account = await fetchAccount(caller(asSession(session), locale));
      return { name: account.name };
    },

    async search({ session, query, page, locale }) {
      const text = String(query ?? "").trim();
      if (!text) return { tracks: [], hasMore: false };
      const c = caller(asSession(session), locale);
      const offset = Math.max(0, Number(page) || 0) * SEARCH_PAGE_SIZE;
      const { body } = await c.call("/api/cloudsearch/pc", { s: text, type: 1, limit: SEARCH_PAGE_SIZE, offset, total: true });
      const songs = body?.result?.songs ?? [];
      const total = Number(body?.result?.songCount ?? 0);
      return c.withSession({
        tracks: songs.map((/** @type {any} */ song) => mapSong(song, undefined, locale)),
        hasMore: songs.length > 0 && offset + songs.length < total,
      });
    },

    async collections({ session, locale }) {
      const current = asSession(session);
      if (!current) return [];
      const c = caller(current, locale);
      const { userId } = await fetchAccount(c);
      const { body } = await c.call("/api/user/playlist", { uid: userId, limit: 1000, offset: 0, includeVideo: true });
      // The result is an array, so a rotated session cannot travel with it.
      return mapPlaylists(body?.playlist ?? [], userId, locale);
    },

    async collectionTracks({ session, collectionId, page, locale }) {
      const c = caller(asSession(session), locale);
      const ids = await playlistTrackIds(String(collectionId), c);
      const start = Math.max(0, Number(page) || 0) * COLLECTION_PAGE_SIZE;
      const slice = ids.slice(start, start + COLLECTION_PAGE_SIZE);
      if (slice.length === 0) return c.withSession({ tracks: [], hasMore: false });
      const { body } = await c.call("/api/v3/song/detail", { c: JSON.stringify(slice.map((id) => ({ id }))) });
      const byId = new Map((body?.songs ?? []).map((/** @type {any} */ song) => [Number(song.id), song]));
      const ordered = slice.map((id) => byId.get(id)).filter(Boolean);
      return c.withSession({
        tracks: mapSongs(ordered, body?.privileges ?? [], locale),
        hasMore: start + slice.length < ids.length,
      });
    },

    async resolve({ session, track, locale }) {
      const c = caller(asSession(session), locale);
      const id = String(track?.id ?? "");
      if (!/^\d+$/.test(id)) throw sourceError("internal", `Invalid NetEase track id ${id}`);
      const levels = c.session ? ["lossless", "exhigh", "standard"] : ["exhigh", "standard"];
      let item;
      for (const level of levels) {
        const { body } = await c.call("/api/song/enhance/player/url/v1", { ids: `[${id}]`, level, encodeType: "flac" });
        item = body?.data?.[0];
        if (item?.freeTrialInfo) throw sourceError("refused", t(locale, "refuseTrial"));
        if (item?.url) break;
      }
      const url = httpsUrl(item?.url);
      if (!url) throw sourceError("refused", refusalMessage(item, locale));
      const ext = extensionOf(item, url);
      if (!ext) throw sourceError("refused", t(locale, "refuseFormat", { format: String(item?.type ?? "?") }));
      /** @type {import("../../../types/index.js").Resolved} */
      const resolved = { url, ext, headers: { Referer: `${WEB_ORIGIN}/`, "User-Agent": WEB_USER_AGENT } };
      const lyrics = await lyricsFor(id, c);
      if (lyrics) resolved.lyrics = lyrics;
      return c.withSession(resolved);
    },
  };
}
