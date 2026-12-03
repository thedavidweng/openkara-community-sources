// Calls one source function through the real OpenKara host, exactly as the
// app does.
//
//   bun scripts/try.mjs <packageDir> <fn> '<json args>'
//
// OPENKARA_HOST overrides the host script path. OPENKARA_DATA_DIR overrides
// the source data folder (default: .data/<source id> in this repository).
// Like OpenKara, the harness adds `locale` to the arguments: the args value
// wins, then OPENKARA_LOCALE, then "en".

import fs from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dir, "..");
const DEFAULT_HOST = path.resolve(repoRoot, "../OpenKara/src-tauri/src/sources/host.mjs");
const [packageArg, fn, argsJson = "{}"] = process.argv.slice(2);

if (!packageArg || !fn) {
  console.error("usage: bun scripts/try.mjs <packageDir> <fn> '<json args>'");
  process.exit(2);
}

const hostPath = path.resolve(process.env.OPENKARA_HOST ?? DEFAULT_HOST);
if (!fs.existsSync(hostPath)) {
  console.error(`host not found: ${hostPath}. Set OPENKARA_HOST to OpenKara's src-tauri/src/sources/host.mjs.`);
  process.exit(2);
}

const entry = path.resolve(packageArg);
const manifest = JSON.parse(fs.readFileSync(path.join(entry, "package.json"), "utf8")).openkara;
if (manifest?.apiVersion !== 1 || !manifest.id) {
  console.error(`${entry}/package.json has no valid "openkara" manifest`);
  process.exit(2);
}

const dataDir = path.resolve(process.env.OPENKARA_DATA_DIR ?? path.join(repoRoot, ".data", manifest.id));
const args = { locale: process.env.OPENKARA_LOCALE ?? "en", ...JSON.parse(argsJson) };

const host = Bun.spawn([process.execPath, hostPath], {
  stdin: "pipe",
  stdout: "pipe",
  stderr: "inherit",
});

const request = { id: 1, method: "call", params: { source: { id: manifest.id, entry, dataDir }, fn, args } };
host.stdin.write(JSON.stringify(request) + "\n");
host.stdin.flush();

let exitCode = 1;
let buffer = "";
const decoder = new TextDecoder();
outer: for await (const chunk of host.stdout) {
  buffer += decoder.decode(chunk, { stream: true });
  let newline;
  while ((newline = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, newline);
    buffer = buffer.slice(newline + 1);
    if (!line.trim()) continue;
    const message = JSON.parse(line);
    if (message.event === "log") {
      console.error(`[${message.source}] ${message.level}: ${message.message}`);
      continue;
    }
    if (message.id !== 1) continue;
    if (message.error) {
      console.error(JSON.stringify(message.error, null, 2));
    } else {
      console.log(JSON.stringify(message.result, null, 2));
      exitCode = 0;
    }
    break outer;
  }
}

host.stdin.end();
host.kill();
process.exit(exitCode);
