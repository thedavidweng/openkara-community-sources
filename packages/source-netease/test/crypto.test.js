import { describe, expect, test } from "bun:test";
import { eapi, randomSecret, rsaNoPadding, weapi } from "../lib/crypto.js";

// Vectors produced independently with `openssl enc` and Python `pow()`.
const SECRET = "abcdefghijklmnop";
const ENC_SEC_KEY =
  "d15a1683c992095d0c234c19966605c5c5964911268bbeda8cb8d08d834913e59d53b32358903a121b5fca784c1f5ae44951fd02524df58ecc98e52cc7cf8689b42c2e93ddf05b0592512d87f5960467e2f086c018849d76014d323500e30f13ef4cafbb0cf5a66731a3f1776c75ca35d0062dac70a3e33245afabcf47938487";

describe("weapi", () => {
  test("matches the reference vector for a fixed secret", () => {
    const result = weapi({ s: "hello", csrf_token: "" }, SECRET);
    expect(result.params).toBe("/dz94gvgyQU6BdgGAg+d56OwrW+bi9+mPrXOD+vf6/vIZeOsM/8qhw+X8A+nHG7s");
    expect(result.encSecKey).toBe(ENC_SEC_KEY);
  });

  test("encrypts the reversed secret", () => {
    expect(rsaNoPadding("ponmlkjihgfedcba")).toBe(ENC_SEC_KEY);
  });

  test("pads encSecKey to 256 hex characters", () => {
    expect(rsaNoPadding("\u0001")).toHaveLength(256);
    expect(rsaNoPadding("\u0001")).toBe("1".padStart(256, "0"));
  });

  test("random secrets are 16 base62 characters", () => {
    for (let i = 0; i < 20; i++) expect(randomSecret()).toMatch(/^[A-Za-z0-9]{16}$/);
  });
});

describe("eapi", () => {
  test("matches the reference vector", () => {
    expect(eapi("/api/song/lyric", { id: 1 }).params).toBe(
      "9B1595479B79266065903BA79E9883029338432CD7D98D1A3626E997A2C531219B13F34AFEC3DA8E69251F8EB21D1A1159D38E428357226CDD469CCFDC2CC954D27CF6A4C22E1023A03E8FAF9F5182C7BC2BCB0C4A7E53B249894EBF962CD6E6",
    );
  });
});
