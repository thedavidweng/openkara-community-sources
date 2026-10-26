import { createBinaryManager } from "./lib/binary.js";
import { createYoutubeSource } from "./lib/source.js";
import { spawnRunner } from "./lib/ytdlp.js";

/**
 * @param {import("../../types/index.js").SourceContext} ctx
 * @returns {import("../../types/index.js").SourcePlugin}
 */
export default function youtube(ctx) {
  const override = process.env.OPENKARA_YTDLP;
  const binary = override ? async () => override : createBinaryManager({ dataDir: ctx.dataDir, log: ctx.log });
  return createYoutubeSource({ binary, run: spawnRunner });
}
