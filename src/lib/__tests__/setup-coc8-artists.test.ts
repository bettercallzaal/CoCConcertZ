import { afterAll, describe, expect, it, vi } from "vitest";

const { writes, exists } = vi.hoisted(() => ({
  writes: [] as Record<string, unknown>[],
  exists: { value: false },
}));

vi.mock("../../../scripts/lib/admin-init", () => ({
  adminDb: () => ({
    collection: (name: string) => ({
      where: () => ({ get: async () => ({ empty: false, docs: [{ id: "event8" }] }) }),
      doc: () => ({
        get: async () => ({ exists: name === "artists" && exists.value, data: () => ({}) }),
        set: async (value: Record<string, unknown>) => void writes.push(value),
      }),
    }),
  }),
}));

async function run(existing: boolean) {
  exists.value = existing;
  writes.length = 0;
  vi.resetModules();
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  let done = () => {};
  const finished = new Promise<void>((resolve) => (done = resolve));
  vi.spyOn(process, "exit").mockImplementation(() => done() as never);
  await import("../../../scripts/setup-coc8-artists");
  await finished;
  const lines = log.mock.calls.map((call) => String(call[0]));
  log.mockRestore();
  const codes = JSON.parse(lines.find((line) => line.startsWith("{"))!) as Record<string, string>;
  return { codes, lines };
}

describe("setup-coc8-artists", () => {
  afterAll(() => vi.restoreAllMocks());

  it.each([false, true])("prints a code without saving it (existing record: %s)", async (existing) => {
    const { codes, lines } = await run(existing);
    // Sign-in reads ARTIST_PASSCODES as code -> slug.
    const [[code, slug]] = Object.entries(codes);
    expect(slug).toBe("dj-zaal");
    expect(code).toMatch(/^[a-z2-9]{6}$/);
    expect(writes.length).toBeGreaterThan(0);
    for (const write of writes) expect(write).not.toHaveProperty("passcode");
    expect(JSON.stringify(writes)).not.toContain(code);
    expect(writes[0].socialLinks).toEqual({
      farcaster: "https://warpcast.com/bettercallzaal",
      twitter: "https://x.com/bettercallzaal",
    });
    expect(lines.filter((line) => line.includes("do not replace it"))).toHaveLength(1);
  });
});
