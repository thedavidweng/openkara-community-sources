import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { createTranslator, pick } from "../packages/source-netease/lib/i18n.js";

const root = path.resolve(import.meta.dir, "..");
const table = { en: "en", "zh-CN": "zh-CN", "zh-TW": "zh-TW", ja: "ja" };

describe("pick", () => {
  test.each([
    ["zh-CN", "zh-CN"],
    ["zh_cn", "zh-CN"],
    ["zh-TW", "zh-TW"],
    ["zh-HK", "zh-TW"],
    ["zh-Hant-HK", "zh-TW"],
    ["zh-Hans-SG", "zh-CN"],
    ["zh", "zh-CN"],
    ["ja-JP", "ja"],
    ["en-GB", "en"],
    ["de", "en"],
    ["", "en"],
    [undefined, "en"],
  ])("%s → %s", (locale, expected) => {
    expect(pick(table, locale)).toBe(expected);
  });

  test("uses the base language before en", () => {
    expect(pick({ en: "en", pt: "pt" }, "pt-BR")).toBe("pt");
  });

  test("falls back to the first value without en", () => {
    expect(pick({ fr: "fr" }, "de")).toBe("fr");
  });
});

describe("createTranslator", () => {
  const t = createTranslator({ en: { hello: "Hello {name}", only: "en only" }, ja: { hello: "こんにちは {name}" } });

  test("fills values", () => {
    expect(t("ja", "hello", { name: "Kara" })).toBe("こんにちは Kara");
    expect(t("de", "hello", { name: "Kara" })).toBe("Hello Kara");
  });

  test("falls back to en for a missing key", () => {
    expect(t("ja", "only")).toBe("en only");
  });
});

test("every package ships the same i18n helper", () => {
  const files = fs
    .readdirSync(path.join(root, "packages"))
    .map((dir) => fs.readFileSync(path.join(root, "packages", dir, "lib", "i18n.js"), "utf8"));
  expect(new Set(files).size).toBe(1);
});

test.each(["source-netease", "source-youtube"])("%s has every message in en, zh-CN, zh-TW, and ja", async (dir) => {
  const { messages } = await import(path.join(root, "packages", dir, "lib", "messages.js"));
  const keys = Object.keys(messages.en).sort();
  for (const locale of ["zh-CN", "zh-TW", "ja"]) {
    expect(Object.keys(messages[locale]).sort()).toEqual(keys);
    for (const key of keys) expect(messages[locale][key]).toBeTruthy();
  }
});
