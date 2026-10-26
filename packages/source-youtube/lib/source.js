import fs from "node:fs";
import path from "node:path";
import { sourceError } from "./errors.js";
import { mapEntry, videoIdFromUrl, watchUrl } from "./mapping.js";
import { t } from "./messages.js";
import { failureFromStderr } from "./ytdlp.js";

/**
 * @typedef {import("../../../types/index.js").SourcePlugin} SourcePlugin
 * @typedef {import("../../../types/index.js").Track} Track
 * @typedef {import("./ytdlp.js").Runner} Runner
 */

export const PAGE_SIZE = 20;
const IMPORTABLE = new Set(["mp3", "flac", "m4a", "aac", "ogg", "opus", "wav"]);
const COMMON_ARGS = ["--ignore-config", "--no-warnings", "--no-progress"];

/**
 * @param {string} stdout
 */
function parseJson(stdout) {
  try {
    return JSON.parse(stdout);
  } catch {
    throw sourceError("ytdlp_failed", "yt-dlp returned output that is not JSON.");
  }
}

/**
 * @param {{ binary: (locale?: string) => Promise<string>, run: Runner }} options
 * @returns {SourcePlugin}
 */
export function createYoutubeSource({ binary, run }) {
  /**
   * @param {string[]} args
   * @param {string | undefined} locale
   */
  async function ytdlp(args, locale) {
    const command = [await binary(locale), ...COMMON_ARGS, ...args];
    const result = await run(command);
    if (result.exitCode !== 0) throw failureFromStderr(result.stderr, locale);
    return result.stdout;
  }

  return {
    async search({ query, page, locale }) {
      const text = String(query ?? "").trim();
      if (!text) return { tracks: [], hasMore: false };
      const pageIndex = Math.max(0, Number(page) || 0);
      const videoId = videoIdFromUrl(text);
      if (videoId) {
        if (pageIndex > 0) return { tracks: [], hasMore: false };
        const info = parseJson(await ytdlp(["-J", "--no-playlist", watchUrl(videoId)], locale));
        const track = mapEntry(info, locale);
        return { tracks: track ? [track] : [], hasMore: false };
      }
      const count = PAGE_SIZE * (pageIndex + 1);
      const info = parseJson(await ytdlp(["--flat-playlist", "-J", `ytsearch${count}:${text}`], locale));
      const entries = (info?.entries ?? []).slice(pageIndex * PAGE_SIZE, count);
      const tracks = entries.map((/** @type {any} */ entry) => mapEntry(entry, locale)).filter((/** @type {Track | null} */ track) => track !== null);
      return { tracks, hasMore: entries.length === PAGE_SIZE };
    },

    async resolve({ track, dir, locale }) {
      const id = String(track?.id ?? "");
      if (!videoIdFromUrl(watchUrl(id))) throw sourceError("internal", `Invalid YouTube video id ${id}`);
      if (!dir || !path.isAbsolute(dir)) throw sourceError("internal", "resolve needs an absolute download folder");
      const stdout = await ytdlp([
        "-f",
        "bestaudio[ext=m4a]/bestaudio",
        "--no-playlist",
        "--no-part",
        "--no-mtime",
        "-o",
        path.join(dir, `${id}.%(ext)s`),
        "--print",
        "after_move:filepath",
        watchUrl(id),
      ], locale);
      const file = stdout.trim().split("\n").pop()?.trim();
      if (!file || !fs.existsSync(file)) throw sourceError("ytdlp_failed", "yt-dlp did not report the downloaded file.");
      const ext = path.extname(file).slice(1).toLowerCase();
      if (!IMPORTABLE.has(ext)) {
        fs.rmSync(file, { force: true });
        throw sourceError("refused", t(locale, "refuseFormat", { format: ext || "?" }));
      }
      return { file };
    },
  };
}
