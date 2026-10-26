import { sourceError } from "./errors.js";
import { t } from "./messages.js";

/**
 * @typedef {{ exitCode: number, stdout: string, stderr: string }} RunResult
 * @typedef {(command: string[]) => Promise<RunResult>} Runner
 */

/** @type {Runner} */
export async function spawnRunner(command) {
  const child = Bun.spawn(command, { stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { exitCode, stdout, stderr };
}

/** @type {[RegExp, import("./messages.js").MessageKey][]} */
const REFUSALS = [
  [/sign in to confirm (your age|you.?re not a bot)/i, "refuseSignIn"],
  [/private video/i, "refusePrivate"],
  [/members.only|join this channel/i, "refuseMembers"],
  [/available in your country|blocked it in your country|geo.?restrict/i, "refuseRegion"],
  [/copyright/i, "refuseCopyright"],
  [/premieres? in|live event will begin|is upcoming/i, "refuseNotStarted"],
  [/video (is )?unavailable|has been removed|no longer available|account .* terminated/i, "refuseUnavailable"],
  [/requested format is not available/i, "refuseNoAudio"],
];

const NETWORK = /unable to download (webpage|api|json)|getaddrinfo|name or service not known|nodename nor servname|network is unreachable|timed? ?out|connection (refused|reset)|urlopen error|ssl: |temporary failure in name resolution/i;

/**
 * @param {string} stderr
 * @param {string} [locale]
 * @returns {Error & { code: string }}
 */
export function failureFromStderr(stderr, locale) {
  for (const [pattern, key] of REFUSALS) {
    if (pattern.test(stderr)) return sourceError("refused", t(locale, key));
  }
  if (NETWORK.test(stderr)) return sourceError("network", t(locale, "unreachable"));
  const line = stderr
    .split("\n")
    .map((entry) => entry.trim())
    .filter((entry) => entry.startsWith("ERROR:"))
    .pop();
  return sourceError("ytdlp_failed", (line ?? stderr.trim().split("\n").pop() ?? "yt-dlp failed").slice(0, 300));
}
