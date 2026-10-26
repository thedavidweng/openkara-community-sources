import { eapi, weapi } from "./crypto.js";
import { parseSetCookies, serializeCookies } from "./cookie.js";
import { sourceError } from "./errors.js";
import { t } from "./messages.js";

/**
 * @typedef {{ musicU: string, csrf?: string }} NeteaseSession
 * @typedef {{ nuid: string, deviceId: string, nmtid: string }} Device
 * @typedef {{ body: any, cookies: Record<string, string> }} ApiResponse
 * @typedef {{ session?: NeteaseSession | null, crypto?: "weapi" | "eapi", locale?: string }} CallOptions
 */

export const WEB_ORIGIN = "https://music.163.com";
const EAPI_ORIGIN = "https://interfacepc.music.163.com";
export const WEB_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const PC_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Safari/537.36 Chrome/91.0.4472.164 NeteaseMusicDesktop/3.1.29.205117";
const PC_CLIENT = {
  os: "pc",
  appver: "3.1.17.204416",
  osver: "Microsoft-Windows-10-Professional-build-19045-64bit",
  channel: "netease",
};
const LOGIN_REQUIRED_CODES = new Set([301, 50000005]);

/**
 * @param {Device} device
 * @param {NeteaseSession | null | undefined} session
 */
function webCookies(device, session) {
  return {
    ...PC_CLIENT,
    __remember_me: "true",
    _ntes_nuid: device.nuid,
    _ntes_nnid: `${device.nuid},${Date.now()}`,
    NMTID: device.nmtid,
    deviceId: device.deviceId,
    MUSIC_U: session?.musicU,
    __csrf: session?.csrf,
  };
}

/**
 * @param {Device} device
 * @param {NeteaseSession | null | undefined} session
 */
function clientHeader(device, session) {
  return {
    ...PC_CLIENT,
    deviceId: device.deviceId,
    versioncode: "140",
    mobilename: "",
    buildver: String(Math.floor(Date.now() / 1000)),
    resolution: "1920x1080",
    __csrf: session?.csrf ?? "",
    requestId: `${Date.now()}_${String(Math.floor(Math.random() * 1000)).padStart(4, "0")}`,
    ...(session?.musicU ? { MUSIC_U: session.musicU } : {}),
  };
}

/**
 * @param {any} body
 * @param {NeteaseSession | null | undefined} session
 * @param {string} [locale]
 */
export function checkBody(body, session, locale) {
  const code = Number(body?.code);
  const message = String(body?.message ?? body?.msg ?? "");
  if (LOGIN_REQUIRED_CODES.has(code) || /需要登录|未登录/.test(message)) {
    throw session
      ? sourceError("session_expired", t(locale, "sessionExpired"))
      : sourceError("auth_required", t(locale, "signInRequired"));
  }
  if (code === -460 || code === -462) {
    throw sourceError("upstream", t(locale, "blocked"));
  }
  return body;
}

/**
 * @param {{ device: Device, fetch?: typeof fetch }} options
 */
export function createApi({ device, fetch: fetchImpl = globalThis.fetch }) {
  /**
   * @param {string} url
   * @param {Record<string, string>} headers
   * @param {Record<string, string>} form
   * @param {string | undefined} locale
   * @returns {Promise<{ body: any, setCookies: string[] }>}
   */
  async function post(url, headers, form, locale) {
    let response;
    try {
      response = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", ...headers },
        body: new URLSearchParams(form).toString(),
      });
    } catch (error) {
      throw sourceError("network", `${t(locale, "unreachable")} (${error instanceof Error ? error.message : error})`);
    }
    if (response.status >= 500) throw sourceError("network", `${t(locale, "unreachable")} (HTTP ${response.status})`);
    const text = await response.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      throw sourceError("upstream", `${t(locale, "unexpected")} (HTTP ${response.status})`);
    }
    const setCookies =
      typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
    return { body, setCookies };
  }

  /**
   * @param {string} path API path that starts with `/api/`
   * @param {Record<string, unknown>} data
   * @param {CallOptions} [options]
   * @returns {Promise<ApiResponse>}
   */
  async function call(path, data, { session = null, crypto = "weapi", locale } = {}) {
    let result;
    if (crypto === "eapi") {
      const header = clientHeader(device, session);
      result = await post(
        `${EAPI_ORIGIN}/eapi/${path.slice(5)}`,
        { "User-Agent": PC_USER_AGENT, Cookie: serializeCookies(header) },
        eapi(path, { ...data, header, e_r: false }),
        locale,
      );
    } else {
      result = await post(
        `${WEB_ORIGIN}/weapi/${path.slice(5)}`,
        {
          Referer: WEB_ORIGIN,
          Origin: WEB_ORIGIN,
          "User-Agent": WEB_USER_AGENT,
          Cookie: serializeCookies(webCookies(device, session)),
        },
        weapi({ ...data, csrf_token: session?.csrf ?? "" }),
        locale,
      );
    }
    return { body: checkBody(result.body, session, locale), cookies: parseSetCookies(result.setCookies) };
  }

  return { call };
}
