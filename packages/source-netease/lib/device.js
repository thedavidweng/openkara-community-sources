import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** @typedef {import("./api.js").Device} Device */

/** @returns {Device} */
export function newDevice() {
  return {
    nuid: randomBytes(16).toString("hex"),
    deviceId: randomBytes(26).toString("hex").toUpperCase(),
    nmtid: "00O" + randomBytes(10).toString("hex").slice(0, 19),
  };
}

/**
 * Keeps one stable device identity per install. NetEase risk control treats
 * a new device on every request as suspicious.
 * @param {string | undefined} dataDir
 * @returns {Device}
 */
export function loadDevice(dataDir) {
  if (!dataDir) return newDevice();
  const file = path.join(dataDir, "device.json");
  try {
    const stored = JSON.parse(fs.readFileSync(file, "utf8"));
    if (stored?.nuid && stored?.deviceId && stored?.nmtid) return stored;
  } catch {}
  const device = newDevice();
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(device));
  } catch {}
  return device;
}
