// Live check against NetEase Cloud Music. Not part of `bun test`.
//
//   bun packages/source-netease/test/live.smoke.js
//
// Region restrictions apply: outside mainland China many songs report no rights.

import os from "node:os";
import path from "node:path";
import netease from "../index.js";

const source = netease({
  dataDir: path.join(os.tmpdir(), "openkara-netease-smoke"),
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

/** @type {import("../../../types/index.js").Track[]} */
let tracks = [];

await check("search 周杰伦", async () => {
  const page = await source.search?.({ locale: "en", session: null, query: "周杰伦", page: 0 });
  tracks = page?.tracks ?? [];
  if (tracks.length === 0) throw new Error("no tracks");
  const playable = tracks.filter((track) => track.available !== false).length;
  return `${tracks.length} tracks, ${playable} playable, hasMore=${page?.hasMore}, first="${tracks[0].title}" by ${tracks[0].artists.join("/")}`;
});

await check("qr signIn", async () => {
  const step = await source.signIn?.({ locale: "en", method: "qr" });
  if (step?.state !== "pending" || !step.image?.startsWith("data:image/png;base64,")) throw new Error(JSON.stringify(step));
  const poll = await source.pollSignIn?.({ locale: "en", method: "qr", flow: step.flow });
  return `image ${step.image.length} chars, first poll state=${poll?.state}`;
});

await check("resolve anonymously", async () => {
  const free = tracks.find((track) => track.available !== false);
  if (!free) return "skipped: no playable track in the results";
  try {
    const resolved = await source.resolve?.({ locale: "en", session: null, track: free, dir: os.tmpdir() });
    if (!resolved?.url?.startsWith("https://")) throw new Error(JSON.stringify(resolved));
    return `"${free.title}" → ${resolved.ext}, lyrics=${Boolean(resolved.lyrics)}`;
  } catch (error) {
    if (/** @type {any} */ (error)?.code === "refused") return `"${free.title}" refused cleanly: ${/** @type {Error} */ (error).message}`;
    throw error;
  }
});

await check("resolve unavailable track", async () => {
  const blocked = tracks.find((track) => track.available === false);
  if (!blocked) return "skipped: every track is playable";
  try {
    await source.resolve?.({ locale: "en", session: null, track: blocked, dir: os.tmpdir() });
    return `"${blocked.title}" resolved anyway`;
  } catch (error) {
    if (/** @type {any} */ (error)?.code !== "refused") throw error;
    return `"${blocked.title}" refused: ${/** @type {Error} */ (error).message}`;
  }
});

process.exit(failed ? 1 : 0);
