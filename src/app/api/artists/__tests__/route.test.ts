import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { revalidatePath, getCookieAuth, get, set, update, query } = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  getCookieAuth: vi.fn(),
  get: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
  query: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/lib/api-auth", () => ({ getCookieAuth }));
vi.mock("@/lib/firebase-admin", () => ({
  adminDb: {
    collection: () => ({
      doc: () => ({ id: "a1", get, set, update }),
      where: (field: string, _op: string, value: unknown) => ({ get: () => query(field, value) }),
    }),
  },
}));

import { POST, PUT } from "../route";

const req = (method: string, body: unknown) =>
  new NextRequest("https://cocconcertz.com/api/artists", {
    method,
    body: JSON.stringify(body),
  });

// The shape ProfileForm sends.
const profile = {
  userId: "stilo",
  stageName: "Stilo World",
  slug: "stilo",
  bio: "",
  profilePhoto: "https://example.com/p.jpg",
  socialLinks: {
    twitter: "a",
    farcaster: "b",
    audius: "c",
    spotify: "d",
    youtube: "e",
    website: "f",
  },
  cardCustomization: {
    primaryColor: "#FFD600",
    backgroundColor: "#0a0a0a",
    backgroundImage: "https://example.com/b.jpg",
    featuredMedia: "https://example.com/m.mp4",
  },
  linkedEvents: ["e1"],
  walletAddress: "0xabc",
};

beforeEach(() => {
  vi.clearAllMocks();
  getCookieAuth.mockReturnValue({ role: "admin" });
  get.mockResolvedValue({ id: "a1", exists: true, data: () => ({ slug: "stilo" }) });
  query.mockResolvedValue({ docs: [] });
});

describe("artists PUT", () => {
  it("writes every field the profile form sends", async () => {
    const res = await PUT(req("PUT", { artistId: "a1", ...profile }));
    expect(res.status).toBe(200);
    expect(update).toHaveBeenCalledWith(profile);
  });

  it("writes a card-only save", async () => {
    const cardCustomization = { primaryColor: "#ffffff" };
    const res = await PUT(req("PUT", { artistId: "a1", cardCustomization }));
    expect(res.status).toBe(200);
    expect(update).toHaveBeenCalledWith({ cardCustomization });
  });

  it("drops fields that are not on the list, nested ones too", async () => {
    const res = await PUT(
      req("PUT", {
        artistId: "a1",
        bio: "hi",
        createdAt: "2020-01-01",
        extra: 1,
        "cardCustomization.primaryColor": "red",
        socialLinks: { twitter: "a", extra: "x" },
        cardCustomization: { primaryColor: "#000000", extra: "x" },
      }),
    );
    expect(res.status).toBe(200);
    expect(update).toHaveBeenCalledWith({
      bio: "hi",
      socialLinks: { twitter: "a" },
      cardCustomization: { primaryColor: "#000000" },
    });
  });

  it("refuses a body with no listed field", async () => {
    const res = await PUT(req("PUT", { artistId: "a1", extra: 1 }));
    expect(res.status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });

  it.each(["primaryColor", "backgroundColor"])("refuses a %s that is not #RRGGBB", async (key) => {
    for (const value of ["red", "#fff", "#12345g", "#FFD600;x", "#FFD600\n", "", null, 5]) {
      const res = await PUT(req("PUT", { artistId: "a1", cardCustomization: { [key]: value } }));
      expect(res.status, JSON.stringify(value)).toBe(400);
    }
    expect(update).not.toHaveBeenCalled();
  });

  it.each(["cardCustomization", "socialLinks"])("refuses a %s that is not an object", async (key) => {
    for (const value of ["x", null, ["a"]]) {
      const res = await PUT(req("PUT", { artistId: "a1", [key]: value }));
      expect(res.status, JSON.stringify(value)).toBe(400);
    }
    expect(update).not.toHaveBeenCalled();
  });
});

describe("artists POST", () => {
  it("stores the listed fields and drops the rest", async () => {
    const res = await POST(req("POST", { ...profile, id: "other", extra: 1 }));
    expect(res.status).toBe(200);
    expect(set).toHaveBeenCalledWith({ ...profile, createdAt: expect.any(Date) });
  });

  it("refuses a bad card colour", async () => {
    const res = await POST(
      req("POST", { ...profile, cardCustomization: { primaryColor: "blue" } }),
    );
    expect(res.status).toBe(400);
    expect(set).not.toHaveBeenCalled();
  });
});

const LINKS = ["twitter", "farcaster", "audius", "spotify", "youtube", "website"];
const link = (key: string) => (v: unknown) => ({ socialLinks: { [key]: v } });
const card = (key: string) => (v: unknown) => ({ cardCustomization: { [key]: v } });
const top = (key: string) => (v: unknown) => ({ [key]: v });

const SHORT = ["userId", "stageName", "slug", "walletAddress"].map((k) => [k, top(k)] as const);
const ADDRESSES = [
  ["profilePhoto", top("profilePhoto")] as const,
  ...LINKS.map((k) => [k, link(k)] as const),
  ...["backgroundImage", "featuredMedia"].map((k) => [k, card(k)] as const),
];
const TEXT = [
  ["bio", top("bio")] as const,
  ...SHORT,
  ...ADDRESSES,
  ["linkedEvents entry", (v: unknown) => ({ linkedEvents: ["e1", v] })] as const,
];

const put = (body: object) => PUT(req("PUT", { artistId: "a1", ...body }));

describe("text values", () => {
  it.each(TEXT)("%s must be a string", async (_name, body) => {
    for (const value of [5, true, null, ["a"], { a: 1 }]) {
      expect((await put(body(value))).status, JSON.stringify(value)).toBe(400);
      expect((await POST(req("POST", body(value)))).status, JSON.stringify(value)).toBe(400);
    }
    expect(update).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  });

  it("linkedEvents must be a list", async () => {
    for (const value of ["e1", null, { 0: "e1" }]) {
      expect((await put({ linkedEvents: value })).status, JSON.stringify(value)).toBe(400);
    }
    expect(update).not.toHaveBeenCalled();
  });

  it("artistId must be a string", async () => {
    expect((await PUT(req("PUT", { artistId: { a: 1 }, bio: "x" }))).status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });
});

describe("length limits", () => {
  const cases = [
    ["bio", top("bio"), 5000] as const,
    ...SHORT.map(([n, b]) => [n, b, 200] as const),
    ["linkedEvents entry", (v: unknown) => ({ linkedEvents: [v] }), 200] as const,
    ...ADDRESSES.map(([n, b]) => [n, b, 2000] as const),
  ];
  it.each(cases)("%s", async (_name, body, max) => {
    expect((await put(body("a".repeat(max)))).status).toBe(200);
    update.mockClear();
    expect((await put(body("a".repeat(max + 1)))).status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });
});

describe("addresses", () => {
  it.each(ADDRESSES)("%s takes http, https and plain handles", async (_name, body) => {
    for (const value of ["", "zaal", "@zaal", "stilo.eth", "www.stilo.world/a", "/images/a.png", "http://a.co", "HTTPS://a.co/x?y=1:2"]) {
      expect((await put(body(value))).status, JSON.stringify(value)).toBe(200);
    }
  });

  it.each(ADDRESSES)("%s refuses other schemes", async (_name, body) => {
    for (const value of ["javascript:x", " JavaScript:x", "java\tscript:x", "\u0001javascript:x", "data:text/html,x", "vbscript:x", "file:///a", "mailto:a@b.co"]) {
      expect((await put(body(value))).status, JSON.stringify(value)).toBe(400);
    }
    expect(update).not.toHaveBeenCalled();
  });
});

describe("artist saving their own profile", () => {
  beforeEach(() => getCookieAuth.mockReturnValue({ role: "artist", artistSlug: "stilo" }));

  it("PUT keeps the stored slug and userId", async () => {
    const res = await put({ ...profile, slug: "stilo-world", userId: "someone" });
    expect(res.status).toBe(200);
    const kept: Record<string, unknown> = { ...profile };
    delete kept.slug;
    delete kept.userId;
    expect(update).toHaveBeenCalledWith(kept);
  });

  it("PUT with only slug and userId succeeds and writes nothing", async () => {
    const res = await put({ slug: "other", userId: 5 });
    expect(res.status).toBe(200);
    expect(update).not.toHaveBeenCalled();
  });

  it("PUT on another artist is still forbidden", async () => {
    getCookieAuth.mockReturnValue({ role: "artist", artistSlug: "other" });
    expect((await put({ slug: "stilo" })).status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });

  it("POST takes slug and userId from the session", async () => {
    const res = await POST(req("POST", { ...profile, slug: "taken", userId: "someone" }));
    expect(res.status).toBe(200);
    expect(set).toHaveBeenCalledWith({ ...profile, slug: "stilo", userId: "stilo", createdAt: expect.any(Date) });
  });

  it("POST is refused when a profile already has that slug", async () => {
    query.mockResolvedValue({ docs: [{ id: "a1" }] });
    expect((await POST(req("POST", profile))).status).toBe(409);
    expect(set).not.toHaveBeenCalled();
  });
});

describe("admin and slugs", () => {
  it("may change slug and userId", async () => {
    const res = await put({ slug: "new-slug", userId: "u2" });
    expect(res.status).toBe(200);
    expect(query).toHaveBeenCalledWith("slug", "new-slug");
    expect(update).toHaveBeenCalledWith({ slug: "new-slug", userId: "u2" });
  });

  it("PUT refuses a slug another artist has", async () => {
    query.mockResolvedValue({ docs: [{ id: "a2" }] });
    expect((await put({ slug: "taken" })).status).toBe(409);
    expect(update).not.toHaveBeenCalled();
  });

  it("PUT saves an unchanged slug even if it is already shared", async () => {
    query.mockResolvedValue({ docs: [{ id: "a1" }, { id: "a2" }] });
    expect((await put({ slug: "stilo", bio: "x" })).status).toBe(200);
  });

  it("PUT on a missing artist is a 404", async () => {
    get.mockResolvedValue({ exists: false, data: () => undefined });
    expect((await put({ bio: "x" })).status).toBe(404);
    expect(update).not.toHaveBeenCalled();
  });

  it("POST refuses a slug that is taken", async () => {
    query.mockResolvedValue({ docs: [{ id: "a2" }] });
    expect((await POST(req("POST", profile))).status).toBe(409);
    expect(set).not.toHaveBeenCalled();
  });
});
