import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";

const { createArtist, getArtistBySlug } = vi.hoisted(() => ({
  createArtist: vi.fn(),
  getArtistBySlug: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ createArtist, getArtistBySlug }));
vi.mock("@/components/ui", () => ({ Button: () => null }));
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return { ...react, useState: (value: unknown) => [value, () => {}] };
});

import { SeedArtists } from "../SeedArtists";

async function pressSeed() {
  const root = SeedArtists() as ReactElement<{
    children: [ReactElement<{ onClick: () => Promise<void> }>, unknown];
  }>;
  await root.props.children[0].props.onClick();
}

describe("SeedArtists", () => {
  beforeEach(() => vi.clearAllMocks());

  it("creates nothing when the artists already have pages", async () => {
    const live = ["joseph-goats", "stilo", "fellenz"];
    getArtistBySlug.mockImplementation(async (slug: string) =>
      live.includes(slug) ? { id: slug, slug } : null,
    );
    await pressSeed();
    expect(getArtistBySlug.mock.calls.map(([slug]) => slug)).toEqual(live);
    expect(createArtist).not.toHaveBeenCalled();
  });

  it("creates Tom Fellenz at fellenz when missing", async () => {
    getArtistBySlug.mockImplementation(async (slug: string) =>
      slug === "fellenz" ? null : { id: slug, slug },
    );
    await pressSeed();
    expect(createArtist).toHaveBeenCalledTimes(1);
    expect(createArtist.mock.calls[0][0]).toMatchObject({
      slug: "fellenz",
      userId: "fellenz",
      stageName: "Tom Fellenz",
    });
  });
});
