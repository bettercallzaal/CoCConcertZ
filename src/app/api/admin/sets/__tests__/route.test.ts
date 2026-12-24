import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { getCookieAuth, records, set, update } = vi.hoisted(() => ({
  getCookieAuth: vi.fn(),
  records: {} as Record<string, Record<string, unknown>>,
  set: vi.fn(),
  update: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/api-auth", () => ({ getCookieAuth }));
vi.mock("@/lib/firebase-admin", () => ({
  adminDb: {
    collection: (name: string) => ({
      doc: (id = "new") => ({
        get: async () => {
          const data = records[`${name}/${id}`];
          return { id, exists: data !== undefined, data: () => data };
        },
        set,
        update,
      }),
    }),
  },
}));

import { POST } from "../route";
import { PATCH } from "../[id]/route";

const req = (method: string, body: unknown) =>
  new NextRequest("https://cocconcertz.com/api/admin/sets", {
    method,
    body: JSON.stringify(body),
  });
const post = (body: unknown) => POST(req("POST", body));
const patch = (body: unknown, id = "s1") =>
  PATCH(req("PATCH", body), { params: Promise.resolve({ id }) });

// The shapes SetlistEditor sends.
const edit = {
  songs: [{ title: "One", platform: "youtube", url: "https://youtu.be/1", videoId: "1" }],
  videos: [{ title: "Live", platform: "twitch", url: "" }],
  notes: "",
};
const created = { artistId: "a1", eventId: "e1", order: 0, ...edit };

const asAdmin = () => getCookieAuth.mockReturnValue({ role: "admin" });
const asArtist = (artistSlug = "stilo") =>
  getCookieAuth.mockReturnValue({ role: "artist", artistSlug });

beforeEach(() => {
  vi.clearAllMocks();
  records["artists/a1"] = { slug: "stilo" };
  records["artists/a2"] = { slug: "other" };
  records["sets/s1"] = { artistId: "a1" };
  asArtist();
});

describe.each([
  ["artist", asArtist],
  ["admin", asAdmin],
])("sets saved by an %s", (_role, signIn) => {
  beforeEach(() => void signIn());

  it("POST writes every field the form sends", async () => {
    expect((await post(created)).status).toBe(200);
    expect(set).toHaveBeenCalledWith(created);
  });

  it("PATCH writes every field the form sends", async () => {
    expect((await patch(edit)).status).toBe(200);
    expect(update).toHaveBeenCalledWith(edit);
  });

  it("drops fields that are not on the list, nested ones too", async () => {
    const extra = {
      extra: 1,
      "songs.title": "x",
      songs: [{ ...edit.songs[0], extra: { a: 1 } }],
      videos: [{ ...edit.videos[0], extra: 1 }],
    };
    expect((await post({ ...created, ...extra, id: "x" })).status).toBe(200);
    expect(set).toHaveBeenCalledWith(created);
    expect((await patch({ ...edit, ...extra, id: "x" })).status).toBe(200);
    expect(update).toHaveBeenCalledWith(edit);
  });
});

describe("artistId on an update", () => {
  it("is kept as stored on an artist's save", async () => {
    expect((await patch({ ...edit, artistId: "a2" })).status).toBe(200);
    expect(update).toHaveBeenCalledWith(edit);
  });

  it("on its own from an artist succeeds and writes nothing", async () => {
    expect((await patch({ artistId: "a2" })).status).toBe(200);
    expect(update).not.toHaveBeenCalled();
  });

  it("may be changed by an admin", async () => {
    asAdmin();
    expect((await patch({ artistId: "a2" })).status).toBe(200);
    expect(update).toHaveBeenCalledWith({ artistId: "a2" });
  });
});

describe("who may save", () => {
  it("an artist cannot save for another artist", async () => {
    asArtist("other");
    expect((await post(created)).status).toBe(403);
    expect((await patch(edit)).status).toBe(403);
    expect(set).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it("a signed-out request gets a 401", async () => {
    getCookieAuth.mockReturnValue(null);
    expect((await post(created)).status).toBe(401);
    expect((await patch(edit)).status).toBe(401);
  });
});

describe("value checks", () => {
  const song = (key: string) => (v: unknown) => ({ songs: [{ ...edit.songs[0], [key]: v }] });
  const video = (key: string) => (v: unknown) => ({ videos: [{ ...edit.videos[0], [key]: v }] });
  const top = (key: string) => (v: unknown) => ({ [key]: v });
  const TEXT: [string, (v: unknown) => object, number][] = [
    ["eventId", top("eventId"), 200],
    ["notes", top("notes"), 5000],
    ["song title", song("title"), 200],
    ["song platform", song("platform"), 200],
    ["song videoId", song("videoId"), 200],
    ["song url", song("url"), 2000],
    ["video title", video("title"), 200],
    ["video platform", video("platform"), 200],
    ["video url", video("url"), 2000],
  ];

  async function refused(body: object) {
    expect((await post({ ...created, ...body })).status, JSON.stringify(body)).toBe(400);
    expect((await patch(body)).status, JSON.stringify(body)).toBe(400);
    expect(set).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  }

  it.each(TEXT)("%s is text with a length limit", async (_name, body, max) => {
    for (const value of [5, null, ["a"], { a: 1 }, "a".repeat(max + 1)]) await refused(body(value));
    expect((await patch(body("a".repeat(max)))).status).toBe(200);
  });

  it.each([song("url"), video("url")])("url is http, https or a plain address", async (body) => {
    for (const value of ["javascript:x", "java\tscript:x", "data:text/html,x"]) {
      await refused(body(value));
    }
    for (const value of ["", "youtu.be/1?t=1:2", "http://a.co", "HTTPS://a.co"]) {
      expect((await patch(body(value))).status, value).toBe(200);
    }
  });

  it("songs and videos are lists of entries, order is a number", async () => {
    for (const key of ["songs", "videos"]) {
      for (const value of ["x", null, { 0: {} }, ["x"], [null]]) await refused({ [key]: value });
    }
    for (const value of ["1", null]) await refused({ order: value });
  });

  it("artistId is text", async () => {
    asAdmin();
    expect((await post({ ...created, artistId: { a: 1 } })).status).toBe(400);
    expect((await patch({ artistId: { a: 1 } })).status).toBe(400);
  });

  it("an update with no listed field gets a 400", async () => {
    expect((await patch({ extra: 1 })).status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });
});
