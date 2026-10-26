import fs from "node:fs";
import path from "node:path";
import { sourceError } from "./errors.js";
import { t } from "./messages.js";

const RELEASE_URL = "https://github.com/yt-dlp/yt-dlp/releases/latest/download";
// YouTube changes often and old yt-dlp builds stop working, so refresh weekly.
const REFRESH_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * @param {string} platform
 * @param {string} arch
 * @returns {string}
 */
export function assetName(platform, arch) {
  if (platform === "darwin") return "yt-dlp_macos";
  if (platform === "win32") return "yt-dlp.exe";
  if (platform === "linux") return arch === "arm64" ? "yt-dlp_linux_aarch64" : "yt-dlp_linux";
  throw sourceError("unsupported", `yt-dlp has no standalone build for ${platform}/${arch}`);
}

/**
 * @param {{
 *   dataDir: string,
 *   platform?: string,
 *   arch?: string,
 *   fetch?: typeof fetch,
 *   log?: (level: string, message: string) => void,
 *   now?: () => number,
 * }} options
 * @returns {(locale?: string) => Promise<string>} resolves to the yt-dlp path
 */
export function createBinaryManager({
  dataDir,
  platform = process.platform,
  arch = process.arch,
  fetch: fetchImpl = globalThis.fetch,
  log = () => {},
  now = Date.now,
}) {
  const asset = assetName(platform, arch);
  const binDir = path.join(dataDir, "bin");
  const target = path.join(binDir, platform === "win32" ? "yt-dlp.exe" : "yt-dlp");
  /** @type {Promise<string> | null} */
  let pending = null;

  /** @param {string | undefined} locale */
  async function download(locale) {
    fs.mkdirSync(binDir, { recursive: true });
    const temp = `${target}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    let response;
    try {
      response = await fetchImpl(`${RELEASE_URL}/${asset}`, { redirect: "follow" });
    } catch (error) {
      throw sourceError("network", `${t(locale, "binaryDownloadFailed")} (${error instanceof Error ? error.message : error})`);
    }
    if (!response.ok) throw sourceError("network", `${t(locale, "binaryDownloadFailed")} (HTTP ${response.status})`);
    try {
      await Bun.write(temp, response);
      fs.chmodSync(temp, 0o755);
      fs.renameSync(temp, target);
    } finally {
      fs.rmSync(temp, { force: true });
    }
    log("info", `downloaded yt-dlp (${asset})`);
    return target;
  }

  /** @param {string | undefined} locale */
  async function ensure(locale) {
    const stat = fs.statSync(target, { throwIfNoEntry: false });
    if (!stat) return download(locale);
    if (now() - stat.mtimeMs > REFRESH_AFTER_MS) {
      try {
        return await download(locale);
      } catch (error) {
        log("warn", `yt-dlp refresh failed, using the existing copy: ${error instanceof Error ? error.message : error}`);
      }
    }
    return target;
  }

  return (locale) => {
    pending ??= ensure(locale).finally(() => {
      pending = null;
    });
    return pending;
  };
}
