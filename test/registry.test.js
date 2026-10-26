import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dir, "..");
const registry = JSON.parse(fs.readFileSync(path.join(root, "registry.json"), "utf8"));
const packages = fs
  .readdirSync(path.join(root, "packages"))
  .map((dir) => JSON.parse(fs.readFileSync(path.join(root, "packages", dir, "package.json"), "utf8")));

const ID = /^[a-z0-9][a-z0-9-]{0,31}$/;
const LANGUAGES = ["en", "zh-CN", "zh-TW", "ja"];

describe("registry.json", () => {
  test("has version 1 and unique ids", () => {
    expect(registry.version).toBe(1);
    const ids = registry.sources.map((/** @type {any} */ source) => source.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const source of registry.sources) {
    test(`${source.id} matches its package`, () => {
      expect(source.id).toMatch(ID);
      const pkg = packages.find((candidate) => candidate.name === source.package);
      expect(pkg).toBeDefined();
      expect(pkg.openkara.id).toBe(source.id);
      for (const language of LANGUAGES) {
        expect(source.name[language]).toBeTruthy();
        expect(source.summary[language]).toBeTruthy();
      }
      if (source.icon) expect(source.icon).toStartWith("data:image/");
      expect(source.homepage).toStartWith("https://");
    });
  }
});

describe("package manifests", () => {
  for (const pkg of packages) {
    test(`${pkg.name} has a valid openkara manifest`, () => {
      const manifest = pkg.openkara;
      expect(pkg.type).toBe("module");
      expect(fs.existsSync(path.join(root, "packages", pkg.name.split("/")[1], pkg.main))).toBe(true);
      expect(manifest.apiVersion).toBe(1);
      expect(manifest.id).toMatch(ID);
      expect(manifest.name.en).toBeTruthy();
      for (const capability of manifest.capabilities) expect(["search", "collections"]).toContain(capability);
      for (const method of manifest.auth?.methods ?? []) {
        expect(["qr", "secret"]).toContain(method.kind);
        expect(method.label.en).toBeTruthy();
      }
      expect(registry.sources.some((/** @type {any} */ source) => source.package === pkg.name)).toBe(true);
    });
  }
});
