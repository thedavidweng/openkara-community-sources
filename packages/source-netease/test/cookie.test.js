import { describe, expect, test } from "bun:test";
import { parseCookieString, parseSetCookies, rotateSession, serializeCookies, sessionFromCookies, sessionFromInput } from "../lib/cookie.js";

describe("sessionFromInput", () => {
  test("reads a full cookie string", () => {
    expect(sessionFromInput("os=pc; MUSIC_U=00ABC; __csrf=def")).toEqual({ musicU: "00ABC", csrf: "def" });
  });

  test("reads MUSIC_U alone", () => {
    expect(sessionFromInput("MUSIC_U=00ABC")).toEqual({ musicU: "00ABC" });
  });

  test("reads a bare value", () => {
    expect(sessionFromInput("  00ABCdef123  ")).toEqual({ musicU: "00ABCdef123" });
  });

  test("strips a Cookie: prefix and quotes", () => {
    expect(sessionFromInput('Cookie: "MUSIC_U=00ABC; __csrf=x"')).toEqual({ musicU: "00ABC", csrf: "x" });
  });

  test("rejects input without MUSIC_U", () => {
    expect(sessionFromInput("__csrf=abc")).toBeNull();
    expect(sessionFromInput("")).toBeNull();
    expect(sessionFromInput(undefined)).toBeNull();
    expect(sessionFromInput("not a cookie value")).toBeNull();
  });
});

describe("parseSetCookies", () => {
  test("keeps names and values and drops attributes and deletions", () => {
    const cookies = parseSetCookies([
      "MUSIC_U=00ABC; Max-Age=1296000; Expires=Tue, 1 Jan 2030 00:00:00 GMT; Path=/; HTTPOnly",
      "__csrf=def; Max-Age=1296010; Path=/",
      "MUSIC_A_T=1; Max-Age=0; Path=/",
      "NMTID=deleted; Path=/",
    ]);
    expect(cookies).toEqual({ MUSIC_U: "00ABC", __csrf: "def" });
    expect(sessionFromCookies(cookies)).toEqual({ musicU: "00ABC", csrf: "def" });
  });

  test("returns no session without MUSIC_U", () => {
    expect(sessionFromCookies(parseSetCookies(["__csrf=def; Path=/"]))).toBeNull();
  });
});

describe("cookie strings", () => {
  test("keeps = inside values", () => {
    expect(parseCookieString("a=b=c; d=e")).toEqual({ a: "b=c", d: "e" });
  });

  test("serializes and skips empty values", () => {
    expect(serializeCookies({ os: "pc", MUSIC_U: undefined, __csrf: "", a: "x;y" })).toBe("os=pc; a=xy");
  });
});

describe("rotateSession", () => {
  test("returns null when nothing changed", () => {
    expect(rotateSession({ musicU: "a", csrf: "b" }, {})).toBeNull();
    expect(rotateSession({ musicU: "a", csrf: "b" }, { MUSIC_U: "a", __csrf: "b" })).toBeNull();
  });

  test("applies rotated cookies", () => {
    expect(rotateSession({ musicU: "a", csrf: "b" }, { MUSIC_U: "a2" })).toEqual({ musicU: "a2", csrf: "b" });
    expect(rotateSession({ musicU: "a" }, { __csrf: "c" })).toEqual({ musicU: "a", csrf: "c" });
  });
});
