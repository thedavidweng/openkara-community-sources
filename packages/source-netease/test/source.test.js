import { describe, expect, test } from "bun:test";
import { createApi } from "../lib/api.js";
import { newDevice } from "../lib/device.js";
import { createNeteaseSource } from "../lib/source.js";

/**
 * @param {Record<string, (request: { headers: Headers }) => any>} routes keyed by URL path
 */
function mockFetch(routes) {
  /** @type {{ path: string, headers: Headers }[]} */
  const calls = [];
  /** @type {typeof fetch} */
  const fetchImpl = Object.assign(
    async (/** @type {any} */ input, /** @type {any} */ init) => {
      const url = new URL(String(input));
      const headers = new Headers(init?.headers);
      calls.push({ path: url.pathname, headers });
      const route = routes[url.pathname];
      if (!route) throw new Error(`unexpected request ${url.pathname}`);
      const result = route({ headers });
      if (result instanceof Response) return result;
      return new Response(JSON.stringify(result), { headers: { "Content-Type": "application/json" } });
    },
    { preconnect: () => {} },
  );
  return { fetchImpl, calls };
}

/** @param {Record<string, (request: { headers: Headers }) => any>} routes */
function sourceWith(routes) {
  const { fetchImpl, calls } = mockFetch(routes);
  const source = createNeteaseSource({
    api: createApi({ device: newDevice(), fetch: fetchImpl }),
    renderQr: async (text) => `data:image/png;base64,${Buffer.from(text).toString("base64")}`,
  });
  return { source, calls };
}

const SESSION = { musicU: "00SECRET", csrf: "csrf1" };
const TRACK = { id: "186016", title: "晴天", artists: ["周杰伦"] };

describe("errors", () => {
  test("maps fetch failures to network", async () => {
    const source = createNeteaseSource({
      api: createApi({
        device: newDevice(),
        fetch: Object.assign(async () => Promise.reject(new TypeError("fetch failed")), { preconnect: () => {} }),
      }),
    });
    await expect(source.search({ locale: "en", session: null, query: "x", page: 0 })).rejects.toMatchObject({ code: "network" });
  });

  test("maps code 301 to auth_required without a session", async () => {
    const { source } = sourceWith({ "/weapi/cloudsearch/pc": () => ({ code: 301, msg: "需要登录" }) });
    await expect(source.search({ locale: "en", session: null, query: "x", page: 0 })).rejects.toMatchObject({ code: "auth_required" });
  });

  test("maps code 301 to session_expired with a session", async () => {
    const { source } = sourceWith({ "/weapi/cloudsearch/pc": () => ({ code: 301 }) });
    await expect(source.search({ locale: "en", session: SESSION, query: "x", page: 0 })).rejects.toMatchObject({ code: "session_expired" });
  });

  test("maps HTTP 5xx to network", async () => {
    const { source } = sourceWith({ "/weapi/cloudsearch/pc": () => new Response("bad gateway", { status: 502 }) });
    await expect(source.search({ locale: "en", session: null, query: "x", page: 0 })).rejects.toMatchObject({ code: "network" });
  });
});

describe("search", () => {
  test("maps songs and pagination and sends the session cookie", async () => {
    const { source, calls } = sourceWith({
      "/weapi/cloudsearch/pc": () => ({
        code: 200,
        result: { songCount: 31, songs: [{ id: 1, name: "a", ar: [{ name: "b" }], al: { name: "c" }, dt: 1000, fee: 0, privilege: { pl: 128000, st: 0 } }] },
      }),
    });
    const page = await source.search({ locale: "en", session: SESSION, query: " 晴天 ", page: 0 });
    expect(page).toEqual({ tracks: [{ id: "1", title: "a", artists: ["b"], album: "c", durationMs: 1000 }], hasMore: true });
    expect(calls[0].headers.get("Cookie")).toContain("MUSIC_U=00SECRET");
    expect(calls[0].headers.get("Referer")).toBe("https://music.163.com");
  });

  test("returns nothing for an empty query", async () => {
    const { source, calls } = sourceWith({});
    expect(await source.search({ locale: "en", session: null, query: "  ", page: 0 })).toEqual({ tracks: [], hasMore: false });
    expect(calls).toHaveLength(0);
  });
});

describe("resolve", () => {
  test("returns an https url, extension, headers, and lyrics", async () => {
    const { source } = sourceWith({
      "/weapi/song/enhance/player/url/v1": () => ({
        code: 200,
        data: [{ id: 186016, url: "http://m701.music.126.net/a/b.flac?x=1", type: "FLAC", freeTrialInfo: null, code: 200 }],
      }),
      "/weapi/song/lyric": () => ({ code: 200, lrc: { lyric: "[00:01.00]hello\n" } }),
    });
    const resolved = await source.resolve({ locale: "en", session: SESSION, track: TRACK, dir: "/tmp" });
    expect(resolved.url).toBe("https://m701.music.126.net/a/b.flac?x=1");
    expect(resolved.ext).toBe("flac");
    expect(resolved.headers?.Referer).toBe("https://music.163.com/");
    expect(resolved.lyrics).toBe("[00:01.00]hello");
  });

  test("refuses trial clips", async () => {
    const { source } = sourceWith({
      "/weapi/song/enhance/player/url/v1": () => ({
        code: 200,
        data: [{ id: 1, url: "http://m701.music.126.net/a.mp3", type: "mp3", freeTrialInfo: { start: 0, end: 30 } }],
      }),
    });
    await expect(source.resolve({ locale: "en", session: null, track: TRACK, dir: "/tmp" })).rejects.toMatchObject({
      code: "refused",
      message: expect.stringContaining("30-second preview"),
    });
  });

  test("tries lower levels, then refuses with the VIP reason", async () => {
    const { source, calls } = sourceWith({
      "/weapi/song/enhance/player/url/v1": () => ({ code: 200, data: [{ id: 1, url: null, fee: 1, code: 404 }] }),
    });
    await expect(source.resolve({ locale: "en", session: SESSION, track: TRACK, dir: "/tmp" })).rejects.toMatchObject({
      code: "refused",
      message: expect.stringContaining("VIP"),
    });
    expect(calls).toHaveLength(3);
  });

  test("keeps the url when lyrics fail", async () => {
    const { source } = sourceWith({
      "/weapi/song/enhance/player/url/v1": () => ({ code: 200, data: [{ id: 1, url: "https://m701.music.126.net/a.mp3", type: "mp3" }] }),
      "/weapi/song/lyric": () => new Response("oops", { status: 503 }),
    });
    const resolved = await source.resolve({ locale: "en", session: null, track: TRACK, dir: "/tmp" });
    expect(resolved).toMatchObject({ url: "https://m701.music.126.net/a.mp3", ext: "mp3" });
    expect(resolved.lyrics).toBeUndefined();
  });
});

describe("sign-in", () => {
  test("qr returns a pending step with an image", async () => {
    const { source } = sourceWith({ "/eapi/login/qrcode/unikey": () => ({ code: 200, unikey: "key-1" }) });
    const step = await source.signIn({ locale: "en", method: "qr" });
    expect(step).toMatchObject({ state: "pending", flow: "key-1", pollMs: 2000 });
    const image = step.state === "pending" ? step.image ?? "" : "";
    expect(Buffer.from(image.split(",")[1], "base64").toString()).toBe("https://music.163.com/login?codekey=key-1");
  });

  test("qr reports risk control when creating the code", async () => {
    const { source } = sourceWith({ "/eapi/login/qrcode/unikey": () => ({ code: 8821, message: "需要行为验证码验证" }) });
    await expect(source.signIn({ locale: "en", method: "qr" })).rejects.toThrow("8821");
  });

  test.each([
    [800, { state: "expired" }],
    [801, { state: "pending", flow: "k" }],
    [802, { state: "pending", flow: "k", scanned: true }],
    [8821, { state: "expired" }],
  ])("poll maps code %d", async (code, expected) => {
    const { source } = sourceWith({ "/eapi/login/qrcode/client/login": () => ({ code }) });
    expect(await source.pollSignIn({ locale: "en", method: "qr", flow: "k" })).toMatchObject(expected);
  });

  test("poll 803 captures cookies and loads the account", async () => {
    const { source, calls } = sourceWith({
      "/eapi/login/qrcode/client/login": () => {
        const headers = new Headers();
        headers.append("Set-Cookie", "MUSIC_U=00NEW; Max-Age=1296000; Path=/");
        headers.append("Set-Cookie", "__csrf=c2; Path=/");
        return new Response(JSON.stringify({ code: 803 }), { headers });
      },
      "/weapi/w/nuser/account/get": () => ({ code: 200, profile: { userId: 7, nickname: "Kara" } }),
    });
    expect(await source.pollSignIn({ locale: "en", method: "qr", flow: "k" })).toEqual({
      state: "done",
      session: { musicU: "00NEW", csrf: "c2" },
      account: { name: "Kara" },
    });
    expect(calls[1].headers.get("Cookie")).toContain("MUSIC_U=00NEW");
  });

  test("cookie sign-in validates the session", async () => {
    const { source } = sourceWith({ "/weapi/w/nuser/account/get": () => ({ code: 200, profile: { userId: 7, nickname: "Kara" } }) });
    expect(await source.signIn({ locale: "en", method: "cookie", input: "MUSIC_U=00ABC" })).toEqual({
      state: "done",
      session: { musicU: "00ABC" },
      account: { name: "Kara" },
    });
  });

  test("cookie sign-in rejects a cookie NetEase does not accept", async () => {
    const { source } = sourceWith({ "/weapi/w/nuser/account/get": () => ({ code: 200, account: null, profile: null }) });
    await expect(source.signIn({ locale: "en", method: "cookie", input: "00ABC" })).rejects.toMatchObject({ code: "auth_required" });
  });

  test("account without a profile is session_expired", async () => {
    const { source } = sourceWith({ "/weapi/w/nuser/account/get": () => ({ code: 200, profile: null }) });
    await expect(source.account({ locale: "en", session: SESSION })).rejects.toMatchObject({ code: "session_expired" });
  });
});

describe("collections", () => {
  test("returns nothing without a session", async () => {
    const { source, calls } = sourceWith({});
    expect(await source.collections({ locale: "en", session: null })).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  test("lists playlists with liked songs first", async () => {
    const { source } = sourceWith({
      "/weapi/w/nuser/account/get": () => ({ code: 200, profile: { userId: 7, nickname: "Kara" } }),
      "/weapi/user/playlist": () => ({
        code: 200,
        playlist: [
          { id: 1, name: "Kara喜欢的音乐", userId: 7, specialType: 5, trackCount: 2 },
          { id: 2, name: "Party", userId: 7, trackCount: 5 },
        ],
      }),
    });
    expect(await source.collections({ locale: "en", session: SESSION })).toEqual([
      { id: "1", name: "Liked Songs", kind: "liked", trackCount: 2 },
      { id: "2", name: "Party", kind: "playlist", trackCount: 5 },
    ]);
  });

  test("pages collection tracks in playlist order", async () => {
    const ids = Array.from({ length: 150 }, (_, i) => ({ id: i + 1 }));
    const { source, calls } = sourceWith({
      "/weapi/v6/playlist/detail": () => ({ code: 200, playlist: { trackIds: ids } }),
      "/weapi/v3/song/detail": () => ({
        code: 200,
        songs: [{ id: 102, name: "b" }, { id: 101, name: "a" }],
        privileges: [{ id: 101, pl: 0, st: -100 }, { id: 102, pl: 128000, st: 0 }],
      }),
    });
    const page = await source.collectionTracks({ locale: "en", session: SESSION, collectionId: "9", page: 1 });
    expect(page.hasMore).toBe(false);
    expect(page.tracks.map((t) => [t.id, t.available])).toEqual([
      ["101", false],
      ["102", undefined],
    ]);
    await source.collectionTracks({ locale: "en", session: SESSION, collectionId: "9", page: 0 });
    expect(calls.filter((c) => c.path === "/weapi/v6/playlist/detail")).toHaveLength(1);
  });
});

describe("locale", () => {
  test("localizes refusals", async () => {
    const { source } = sourceWith({
      "/weapi/song/enhance/player/url/v1": () => ({ code: 200, data: [{ id: 1, url: "https://x/a.mp3", type: "mp3", freeTrialInfo: { start: 0 } }] }),
    });
    await expect(source.resolve({ locale: "zh-CN", session: null, track: TRACK, dir: "/tmp" })).rejects.toMatchObject({
      code: "refused",
      message: "网易云音乐只提供这首歌的 30 秒试听片段。",
    });
  });

  test("localizes the no-rights refusal and falls back to en", async () => {
    const { source } = sourceWith({ "/weapi/song/enhance/player/url/v1": () => ({ code: 200, data: [{ id: 1, url: null, code: 404 }] }) });
    await expect(source.resolve({ locale: "zh-TW", session: null, track: TRACK, dir: "/tmp" })).rejects.toThrow("無版權或地區限制");
    await expect(source.resolve({ locale: "de", session: null, track: TRACK, dir: "/tmp" })).rejects.toThrow("no rights or a region restriction");
  });

  test("localizes QR messages and session errors", async () => {
    const { source } = sourceWith({
      "/eapi/login/qrcode/unikey": () => ({ code: 200, unikey: "k" }),
      "/eapi/login/qrcode/client/login": () => ({ code: 8821 }),
      "/weapi/cloudsearch/pc": () => ({ code: 301 }),
    });
    expect(await source.signIn({ locale: "ja", method: "qr" })).toMatchObject({ message: expect.stringContaining("スキャン") });
    expect(await source.pollSignIn({ locale: "zh-CN", method: "qr", flow: "k" })).toMatchObject({
      state: "expired",
      message: expect.stringContaining("8821"),
    });
    await expect(source.search({ locale: "zh-CN", session: SESSION, query: "x", page: 0 })).rejects.toMatchObject({
      code: "session_expired",
      message: "网易云音乐登录已失效，请重新登录。",
    });
  });

  test("localizes cookie sign-in failures", async () => {
    const { source } = sourceWith({});
    await expect(source.signIn({ locale: "zh-CN", method: "cookie", input: "" })).rejects.toThrow("MUSIC_U");
    await expect(source.signIn({ locale: "zh-CN", method: "cookie", input: "" })).rejects.toThrow("请粘贴");
  });
});

describe("session rotation", () => {
  /** @param {string} cookie */
  const rotating = (cookie) => () => {
    const headers = new Headers();
    if (cookie) headers.append("Set-Cookie", `${cookie}; Max-Age=1296000; Path=/`);
    return new Response(JSON.stringify({ code: 200, result: { songCount: 0, songs: [] } }), { headers });
  };

  test("returns the rotated session", async () => {
    const { source } = sourceWith({ "/weapi/cloudsearch/pc": rotating("MUSIC_U=00ROTATED") });
    const page = await source.search({ locale: "en", session: SESSION, query: "x", page: 0 });
    expect(page.session).toEqual({ musicU: "00ROTATED", csrf: "csrf1" });
  });

  test("omits the session when the cookie did not change", async () => {
    const { source } = sourceWith({ "/weapi/cloudsearch/pc": rotating("MUSIC_U=00SECRET") });
    const page = await source.search({ locale: "en", session: SESSION, query: "x", page: 0 });
    expect(page).not.toHaveProperty("session");
  });

  test("ignores cookies on anonymous calls", async () => {
    const { source } = sourceWith({ "/weapi/cloudsearch/pc": rotating("MUSIC_U=00ANON") });
    const page = await source.search({ locale: "en", session: null, query: "x", page: 0 });
    expect(page).not.toHaveProperty("session");
  });

  test("uses the rotated cookie for later requests in the same call", async () => {
    const { source, calls } = sourceWith({
      "/weapi/song/enhance/player/url/v1": () => {
        const headers = new Headers();
        headers.append("Set-Cookie", "__csrf=csrf2; Path=/");
        return new Response(JSON.stringify({ code: 200, data: [{ id: 1, url: "https://m701.music.126.net/a.mp3", type: "mp3" }] }), { headers });
      },
      "/weapi/song/lyric": () => ({ code: 200, lrc: { lyric: "" } }),
    });
    const resolved = await source.resolve({ locale: "en", session: SESSION, track: TRACK, dir: "/tmp" });
    expect(resolved.session).toEqual({ musicU: "00SECRET", csrf: "csrf2" });
    expect(calls[1].headers.get("Cookie")).toContain("__csrf=csrf2");
  });
});
