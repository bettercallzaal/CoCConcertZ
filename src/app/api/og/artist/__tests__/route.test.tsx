import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { get, rendered } = vi.hoisted(() => ({ get: vi.fn(), rendered: vi.fn() }));

vi.mock("next/og", () => ({
  ImageResponse: class {
    constructor(element: unknown) {
      rendered(element);
    }
  },
}));
vi.mock("@/lib/firebase-admin", () => ({
  adminDb: { collection: () => ({ where: () => ({ limit: () => ({ get }) }) }) },
}));

import { GET } from "../route";

async function render(data: object) {
  get.mockResolvedValue({ empty: false, docs: [{ data: () => data }] });
  await GET(new NextRequest("https://cocconcertz.com/api/og/artist?slug=stilo"));
  return JSON.stringify(rendered.mock.lastCall?.[0]);
}

describe("artist share picture", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows a stored name and colour", async () => {
    const out = await render({ stageName: "Stilo", cardCustomization: { primaryColor: "#123abc" } });
    expect(out).toContain('"children":"Stilo"');
    expect(out).toContain("#123abc");
  });

  it("uses the default name when the stored one is not text", async () => {
    const out = await render({ stageName: { text: "a.co" } });
    expect(out).not.toContain("a.co");
    expect(out).toContain('"children":"ARTIST"');
  });

  it.each(["red", "#fff", "a.co", 5, { a: 1 }])(
    "uses the default colour for %j",
    async (primaryColor) => {
      const out = await render({ stageName: "Stilo", cardCustomization: { primaryColor } });
      expect(out).toContain('"color":"#FFD600"');
      expect(out).not.toContain("a.co");
    },
  );
});
