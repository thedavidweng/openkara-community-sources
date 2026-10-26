import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { assetName, createBinaryManager } from "../lib/binary.js";
import { mapEntry, videoIdFromUrl } from "../lib/mapping.js";
import { createYoutubeSource } from "../lib/source.js";
import { failureFromStderr } from "../lib/ytdlp.js";

/** @type {string} */
let temp;
beforeEach(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), "openkara-youtube-test-"));
});
afterEach(() => {
  fs.rmSync(temp, { recursive: true, force: true });
});

/**
 * @param {(command: string[]) => { exitCode?: number, stdout?: string, stderr?: string }} handler
 */
function sourceWith(handler) {
  /** @type {string[][]} */
  const commands = [];
  const source = createYoutubeSource({
    binary: async () => "/bin/yt-dlp",
    run: async (command) => {
      commands.push(command);
      const result = handler(command);
      return { exitCode: result.exitCode ?? 0, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
    },
  });
  return { source, commands };
}

/** @param {number} index */
const entry = (index) => ({
  id: `video${String(index).padStart(6, "0")}`,
  title: `Song ${index}`,
  channel: "Artist - Topic",
  duration: 201.5,
  thumbnails: [
    { url: "https://i.ytimg.com/vi/x/default.jpg", width: 120, height: 90 },
    { url: "https://i.ytimg.com/vi/x/hq720.jpg", width: 1280, height: 720 },
    { url: "http://insecure/x.jpg", width: 4000, height: 4000 },
  ],
});

describe("videoIdFromUrl", () => {
  test.each([
    ["https://www.youtube.com/watch?v=jNQXAC9IVRw&t=3", "jNQXAC9IVRw"],
    ["https://youtu.be/jNQXAC9IVRw?si=x", "jNQXAC9IVRw"],
    ["https://music.youtube.com/watch?v=jNQXAC9IVRw&list=RD", "jNQXAC9IVRw"],
    ["https://www.youtube.com/shorts/jNQXAC9IVRw", "jNQXAC9IVRw"],
    ["  https://m.youtube.com/watch?v=jNQXAC9IVRw  ", "jNQXAC9IVRw"],
  ])("reads %s", (url, id) => {
    expect(videoIdFromUrl(url)).toBe(id);
  });

  test.each(["晴天", "https://example.com/watch?v=jNQXAC9IVRw", "https://www.youtube.com/playlist?list=PL1", "javascript:alert(1)"])(
    "ignores %s",
    (text) => {
      expect(videoIdFromUrl(text)).toBeNull();
    },
  );
});

describe("mapEntry", () => {
  test("maps a flat search entry", () => {
    expect(mapEntry(entry(1))).toEqual({
      id: "video000001",
      title: "Song 1",
      artists: ["Artist"],
      coverUrl: "https://i.ytimg.com/vi/x/hq720.jpg",
      durationMs: 201500,
    });
  });

  test("prefers JPEG thumbnails over WebP", () => {
    const track = mapEntry({
      id: "jNQXAC9IVRw",
      thumbnails: [
        { url: "https://i.ytimg.com/vi/a/hq.jpg", width: 480, height: 360 },
        { url: "https://i.ytimg.com/vi_webp/a/maxres.webp", width: 1920, height: 1080 },
      ],
    });
    expect(track?.coverUrl).toBe("https://i.ytimg.com/vi/a/hq.jpg");
  });

  test("falls back to the standard thumbnail", () => {
    expect(mapEntry({ id: "jNQXAC9IVRw", title: "Me at the zoo", uploader: "jawed" })).toMatchObject({
      artists: ["jawed"],
      coverUrl: "https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg",
    });
  });

  test("marks live streams unavailable and drops non-videos", () => {
    expect(mapEntry({ id: "jNQXAC9IVRw", live_status: "is_live" })).toMatchObject({ available: false, note: "Live" });
    expect(mapEntry({ id: "UCchannel-id-that-is-long" })).toBeNull();
  });
});

describe("search", () => {
  test("searches 20 results and reports more", async () => {
    const { source, commands } = sourceWith(() => ({
      stdout: JSON.stringify({ entries: Array.from({ length: 20 }, (_, i) => entry(i)) }),
    }));
    const page = await source.search?.({ locale: "en", session: null, query: "晴天", page: 0 });
    expect(page?.tracks).toHaveLength(20);
    expect(page?.hasMore).toBe(true);
    expect(commands[0]).toContain("ytsearch20:晴天");
    expect(commands[0]).toContain("--flat-playlist");
  });

  test("pages by widening the search and slicing", async () => {
    const { source, commands } = sourceWith(() => ({
      stdout: JSON.stringify({ entries: Array.from({ length: 35 }, (_, i) => entry(i)) }),
    }));
    const page = await source.search?.({ locale: "en", session: null, query: "x", page: 1 });
    expect(commands[0]).toContain("ytsearch40:x");
    expect(page?.tracks.map((t) => t.title)[0]).toBe("Song 20");
    expect(page?.tracks).toHaveLength(15);
    expect(page?.hasMore).toBe(false);
  });

  test("loads one video for a link", async () => {
    const { source, commands } = sourceWith(() => ({
      stdout: JSON.stringify({ id: "jNQXAC9IVRw", title: "Me at the zoo", uploader: "jawed", duration: 19 }),
    }));
    const page = await source.search?.({ locale: "en", session: null, query: "https://youtu.be/jNQXAC9IVRw", page: 0 });
    expect(page).toMatchObject({ hasMore: false, tracks: [{ id: "jNQXAC9IVRw", durationMs: 19000 }] });
    expect(commands[0]).toEqual(expect.arrayContaining(["-J", "--no-playlist", "https://www.youtube.com/watch?v=jNQXAC9IVRw"]));
  });

  test("maps network failures", async () => {
    const { source } = sourceWith(() => ({
      exitCode: 1,
      stderr: "ERROR: [youtube:search] Unable to download API page: <urlopen error [Errno 8] nodename nor servname provided>",
    }));
    await expect(source.search?.({ locale: "en", session: null, query: "x", page: 0 })).rejects.toMatchObject({ code: "network" });
  });
});

describe("resolve", () => {
  test("downloads into dir and returns the printed file", async () => {
    const { source, commands } = sourceWith((command) => {
      const output = command[command.indexOf("-o") + 1];
      const file = output.replace("%(ext)s", "m4a");
      fs.writeFileSync(file, "audio");
      return { stdout: `${file}\n` };
    });
    const resolved = await source.resolve?.({ locale: "en", session: null, track: { id: "jNQXAC9IVRw", title: "x", artists: [] }, dir: temp });
    expect(resolved).toEqual({ file: path.join(temp, "jNQXAC9IVRw.m4a") });
    expect(commands[0]).toEqual(
      expect.arrayContaining(["-f", "bestaudio[ext=m4a]/bestaudio", "--print", "after_move:filepath", "--no-playlist"]),
    );
  });

  test("refuses formats OpenKara cannot import", async () => {
    const file = path.join(temp, "jNQXAC9IVRw.webm");
    const { source } = sourceWith(() => {
      fs.writeFileSync(file, "audio");
      return { stdout: file };
    });
    await expect(
      source.resolve?.({ locale: "en", session: null, track: { id: "jNQXAC9IVRw", title: "x", artists: [] }, dir: temp }),
    ).rejects.toMatchObject({ code: "refused" });
    expect(fs.existsSync(file)).toBe(false);
  });

  test("rejects invalid ids before spawning", async () => {
    const { source, commands } = sourceWith(() => ({}));
    await expect(source.resolve?.({ locale: "en", session: null, track: { id: "--exec=x", title: "x", artists: [] }, dir: temp })).rejects.toThrow();
    expect(commands).toHaveLength(0);
  });
});

describe("failureFromStderr", () => {
  test.each([
    ["ERROR: [youtube] abc: Sign in to confirm you’re not a bot.", "refused", "sign in"],
    ["ERROR: [youtube] abc: Sign in to confirm your age.", "refused", "sign in"],
    ["ERROR: [youtube] abc: Private video. Sign in if you've been granted access", "refused", "private"],
    ["ERROR: [youtube] abc: Video unavailable", "refused", "unavailable"],
    ["ERROR: [youtube] abc: The uploader has not made this video available in your country", "refused", "region"],
    ["ERROR: unable to download video data: <urlopen error timed out>", "network", "unreachable"],
  ])("maps %s", (stderr, code, text) => {
    const error = failureFromStderr(stderr);
    expect(error.code).toBe(code);
    expect(error.message.toLowerCase()).toContain(text);
  });

  test("keeps the last yt-dlp error line otherwise", () => {
    expect(failureFromStderr("WARNING: x\nERROR: something odd\n")).toMatchObject({ code: "ytdlp_failed", message: "ERROR: something odd" });
  });
});

describe("binary manager", () => {
  test("picks the right asset", () => {
    expect(assetName("darwin", "arm64")).toBe("yt-dlp_macos");
    expect(assetName("win32", "x64")).toBe("yt-dlp.exe");
    expect(assetName("linux", "x64")).toBe("yt-dlp_linux");
    expect(assetName("linux", "arm64")).toBe("yt-dlp_linux_aarch64");
    expect(() => assetName("freebsd", "x64")).toThrow();
  });

  test("downloads once, atomically, and reuses the binary", async () => {
    /** @type {string[]} */
    const urls = [];
    const binary = createBinaryManager({
      dataDir: temp,
      platform: "linux",
      arch: "x64",
      fetch: Object.assign(
        async (/** @type {any} */ url) => {
          urls.push(String(url));
          return new Response("#!/bin/sh\n");
        },
        { preconnect: () => {} },
      ),
    });
    const [first, second] = await Promise.all([binary(), binary()]);
    expect(first).toBe(path.join(temp, "bin", "yt-dlp"));
    expect(second).toBe(first);
    expect(await binary()).toBe(first);
    expect(urls).toEqual(["https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux"]);
    expect(fs.statSync(first).mode & 0o777).toBe(0o755);
    expect(fs.readdirSync(path.join(temp, "bin"))).toEqual(["yt-dlp"]);
  });

  test("maps download failures to network and leaves no partial file", async () => {
    const binary = createBinaryManager({
      dataDir: temp,
      platform: "linux",
      arch: "x64",
      fetch: Object.assign(async () => new Response("nope", { status: 503 }), { preconnect: () => {} }),
    });
    await expect(binary()).rejects.toMatchObject({ code: "network" });
    expect(fs.readdirSync(path.join(temp, "bin"))).toEqual([]);
  });
});

describe("locale", () => {
  test("localizes refusals", () => {
    expect(failureFromStderr("ERROR: [youtube] abc: Private video", "zh-TW").message).toBe("這是私人影片。");
    expect(failureFromStderr("ERROR: [youtube] abc: Video unavailable", "ja").message).toBe("この動画は利用できません。");
    expect(failureFromStderr("ERROR: [youtube] abc: Video unavailable", "de").message).toBe("This video is unavailable.");
  });

  test("localizes notes", () => {
    expect(mapEntry({ id: "jNQXAC9IVRw", live_status: "is_live" }, "zh-CN")?.note).toBe("直播");
  });

  test("localizes the format refusal", async () => {
    const file = path.join(temp, "jNQXAC9IVRw.webm");
    const { source } = sourceWith(() => {
      fs.writeFileSync(file, "audio");
      return { stdout: file };
    });
    await expect(
      source.resolve?.({ locale: "zh-CN", session: null, track: { id: "jNQXAC9IVRw", title: "x", artists: [] }, dir: temp }),
    ).rejects.toThrow("webm 格式");
  });
});
