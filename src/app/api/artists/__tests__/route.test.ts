import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { revalidatePath, getCookieAuth, get, set, update } = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  getCookieAuth: vi.fn(),
  get: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/lib/api-auth", () => ({ getCookieAuth }));
vi.mock("@/lib/firebase-admin", () => ({
  adminDb: { collection: () => ({ doc: () => ({ id: "a1", get, set, update }) }) },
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
