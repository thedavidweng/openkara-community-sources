import { describe, expect, test } from "bun:test";
import { coverUrl, mapPlaylists, mapSong, mapSongs } from "../lib/mapping.js";

const song = {
  id: 186016,
  name: "晴天",
  ar: [{ name: "周杰伦" }],
  al: { name: "叶惠美", picUrl: "http://p1.music.126.net/abc==/1.jpg" },
  dt: 269000,
  fee: 8,
};

describe("mapSong", () => {
  test("maps a playable song", () => {
    expect(mapSong(song, { id: 186016, pl: 320000, st: 0, fee: 8 })).toEqual({
      id: "186016",
      title: "晴天",
      artists: ["周杰伦"],
      album: "叶惠美",
      durationMs: 269000,
      coverUrl: "https://p1.music.126.net/abc==/1.jpg?param=300y300",
    });
  });

  test("marks VIP songs without playable rights", () => {
    const track = mapSong({ ...song, fee: 1 }, { pl: 0, st: 0 });
    expect(track.available).toBe(false);
    expect(track.note).toBe("VIP");
  });

  test("keeps the VIP badge when the account can play the song", () => {
    const track = mapSong({ ...song, fee: 1 }, { pl: 999000, st: 0 });
    expect(track.available).toBeUndefined();
    expect(track.note).toBe("VIP");
  });

  test("marks songs without rights", () => {
    const track = mapSong(song, { pl: 0, st: -100 });
    expect(track.available).toBe(false);
    expect(track.note).toBe("No rights");
  });

  test("marks paid albums", () => {
    expect(mapSong({ ...song, fee: 4 }, { pl: 0, st: 0 }).note).toBe("Paid");
  });

  test("reads the inline privilege from search results", () => {
    expect(mapSong({ ...song, privilege: { pl: 0, st: -200 } }).available).toBe(false);
  });

  test("omits missing optional fields", () => {
    expect(mapSong({ id: 1, name: "x" })).toEqual({ id: "1", title: "x", artists: [] });
  });
});

describe("mapSongs", () => {
  test("joins privileges by id", () => {
    const tracks = mapSongs([song, { ...song, id: 2 }], [{ id: 2, pl: 0, st: -1 }, { id: 186016, pl: 128000, st: 0 }]);
    expect(tracks[0].available).toBeUndefined();
    expect(tracks[1].available).toBe(false);
  });
});

describe("coverUrl", () => {
  test("forces https and replaces existing query parameters", () => {
    expect(coverUrl("http://p2.music.126.net/x.jpg?param=40y40")).toBe("https://p2.music.126.net/x.jpg?param=300y300");
    expect(coverUrl("")).toBeUndefined();
    expect(coverUrl("ftp://host/x.jpg")).toBeUndefined();
  });
});

describe("mapPlaylists", () => {
  test("uses specialType 5 as liked songs", () => {
    const collections = mapPlaylists(
      [
        { id: 10, name: "Other", userId: 7, trackCount: 3 },
        { id: 11, name: "某某喜欢的音乐", userId: 7, specialType: 5, trackCount: 120 },
      ],
      7,
    );
    expect(collections).toEqual([
      { id: "10", name: "Other", kind: "playlist", trackCount: 3 },
      { id: "11", name: "Liked Songs", kind: "liked", trackCount: 120 },
    ]);
  });

  test("falls back to the first own playlist", () => {
    const collections = mapPlaylists(
      [
        { id: 1, name: "Subscribed", userId: 99, subscribed: true },
        { id: 2, name: "Mine", userId: 7 },
      ],
      7,
    );
    expect(collections.map((c) => c.kind)).toEqual(["playlist", "liked"]);
  });
});

describe("localized mapping", () => {
  test("localizes note badges", () => {
    expect(mapSong({ ...song, fee: 4 }, { pl: 0, st: 0 }, "zh-CN").note).toBe("付费");
    expect(mapSong(song, { pl: 0, st: -100 }, "zh-TW").note).toBe("無版權");
    expect(mapSong(song, { pl: 0, st: -100 }, "ja").note).toBe("配信なし");
    expect(mapSong(song, { pl: 0, st: -100 }, "de").note).toBe("No rights");
  });

  test("localizes the liked collection", () => {
    const [liked] = mapPlaylists([{ id: 1, name: "x", userId: 7, specialType: 5 }], 7, "zh-CN");
    expect(liked).toMatchObject({ kind: "liked", name: "我喜欢的音乐" });
  });
});
