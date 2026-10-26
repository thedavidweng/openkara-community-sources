// Live check against YouTube. Not part of `bun test`.
//
//   bun packages/source-youtube/test/live.smoke.js
//
// Downloads yt-dlp into a temporary data folder on first run.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import youtube from "../index.js";

const SHORT_PUBLIC_VIDEO = "https://www.youtube.com/watch?v=jNQXAC9IVRw";

const dataDir = path.join(os.tmpdir(), "openkara-youtube-smoke");
const source = youtube({
  dataDir,
  log: (level, message) => console.error(`[${level}] ${message}`),
  version: "smoke",
});

let failed = false;
/**
 * @param {string} name
 * @param {() => Promise<string>} run
 */
async function check(name, run) {
  try {
    console.log(`ok   ${name}: ${await run()}`);
  } catch (error) {
    failed = true;
    console.log(`FAIL ${name}: ${/** @type {any} */ (error)?.code ?? ""} ${error instanceof Error ? error.message : error}`);
  }
}

await check("search", async () => {
  const page = await source.search?.({ locale: "en", session: null, query: "karaoke instrumental", page: 0 });
  if (!page?.tracks.length) throw new Error("no tracks");
  return `${page.tracks.length} tracks, hasMore=${page.hasMore}, first="${page.tracks[0].title}"`;
});

await check("search by link", async () => {
  const page = await source.search?.({ locale: "en", session: null, query: SHORT_PUBLIC_VIDEO, page: 0 });
  const track = page?.tracks[0];
  if (!track) throw new Error("no track");
  return `"${track.title}" by ${track.artists.join("/")}, ${track.durationMs} ms`;
});

await check("resolve", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "openkara-youtube-dl-"));
  try {
    const resolved = await source.resolve?.({
      locale: "en",
      session: null,
      track: { id: "jNQXAC9IVRw", title: "Me at the zoo", artists: ["jawed"] },
      dir,
    });
    if (!resolved?.file) throw new Error(JSON.stringify(resolved));
    return `${path.basename(resolved.file)} (${fs.statSync(resolved.file).size} bytes)`;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

process.exit(failed ? 1 : 0);
