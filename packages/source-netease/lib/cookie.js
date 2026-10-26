/** @typedef {import("./api.js").NeteaseSession} NeteaseSession */

/**
 * Splits `a=1; b=2` into a map. Values may contain `=`.
 * @param {string} text
 * @returns {Record<string, string>}
 */
export function parseCookieString(text) {
  /** @type {Record<string, string>} */
  const cookies = {};
  for (const part of text.split(";")) {
    const index = part.indexOf("=");
    if (index <= 0) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (name) cookies[name] = value;
  }
  return cookies;
}

/**
 * Reads the name and value of each `Set-Cookie` header and skips deletions.
 * @param {string[]} headers
 * @returns {Record<string, string>}
 */
export function parseSetCookies(headers) {
  /** @type {Record<string, string>} */
  const cookies = {};
  for (const header of headers) {
    const [pair] = header.split(";");
    const index = pair.indexOf("=");
    if (index <= 0) continue;
    const value = pair.slice(index + 1).trim();
    if (!value || value === "deleted" || /max-age=0(?:;|$)/i.test(header)) continue;
    cookies[pair.slice(0, index).trim()] = value;
  }
  return cookies;
}

/**
 * Accepts a full cookie header, `MUSIC_U=…`, or a bare MUSIC_U value.
 * @param {string | undefined | null} input
 * @returns {NeteaseSession | null}
 */
export function sessionFromInput(input) {
  const text = String(input ?? "")
    .trim()
    .replace(/^cookie:\s*/i, "")
    .replace(/^["']|["']$/g, "");
  if (!text) return null;
  if (!text.includes("=")) return /^[\w%.+/-]+$/.test(text) ? { musicU: text } : null;
  const cookies = parseCookieString(text);
  if (!cookies.MUSIC_U) return null;
  return cookies.__csrf ? { musicU: cookies.MUSIC_U, csrf: cookies.__csrf } : { musicU: cookies.MUSIC_U };
}

/**
 * @param {Record<string, string>} cookies
 * @returns {NeteaseSession | null}
 */
export function sessionFromCookies(cookies) {
  if (!cookies.MUSIC_U) return null;
  return cookies.__csrf ? { musicU: cookies.MUSIC_U, csrf: cookies.__csrf } : { musicU: cookies.MUSIC_U };
}

/**
 * Returns the session with rotated cookies applied, or null when nothing changed.
 * @param {NeteaseSession} session
 * @param {Record<string, string>} cookies from `Set-Cookie`
 * @returns {NeteaseSession | null}
 */
export function rotateSession(session, cookies) {
  const musicU = cookies.MUSIC_U || session.musicU;
  const csrf = cookies.__csrf || session.csrf;
  if (musicU === session.musicU && csrf === session.csrf) return null;
  return csrf ? { musicU, csrf } : { musicU };
}

/**
 * @param {Record<string, string | undefined>} cookies
 */
export function serializeCookies(cookies) {
  return Object.entries(cookies)
    .filter(([, value]) => value !== undefined && value !== "")
    .map(([name, value]) => `${name}=${String(value).replace(/[;\r\n]/g, "")}`)
    .join("; ");
}
