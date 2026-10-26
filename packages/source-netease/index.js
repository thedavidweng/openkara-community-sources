import { createApi } from "./lib/api.js";
import { loadDevice } from "./lib/device.js";
import { createNeteaseSource } from "./lib/source.js";

/**
 * @param {import("../../types/index.js").SourceContext} ctx
 * @returns {import("../../types/index.js").SourcePlugin}
 */
export default function netease(ctx) {
  const api = createApi({ device: loadDevice(ctx?.dataDir) });
  return createNeteaseSource({ api, log: ctx?.log });
}
