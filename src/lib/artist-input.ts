// The fields /api/artists writes. Anything else in a request is dropped.
const FIELDS = [
  "userId",
  "stageName",
  "slug",
  "bio",
  "profilePhoto",
  "socialLinks",
  "cardCustomization",
  "linkedEvents",
  "walletAddress",
];

const NESTED: Record<string, string[]> = {
  socialLinks: ["twitter", "farcaster", "audius", "spotify", "youtube", "website"],
  cardCustomization: ["primaryColor", "backgroundColor", "backgroundImage", "featuredMedia"],
};

const COLOR_FIELDS = ["primaryColor", "backgroundColor"];
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pick(source: Record<string, unknown>, keys: string[]) {
  return Object.fromEntries(
    keys.filter((key) => Object.hasOwn(source, key)).map((key) => [key, source[key]]),
  );
}

export function cleanArtistInput(
  input: Record<string, unknown>,
): { data: Record<string, unknown> } | { error: string } {
  const data = pick(input, FIELDS);

  for (const [field, keys] of Object.entries(NESTED)) {
    if (!(field in data)) continue;
    const value = data[field];
    if (!isObject(value)) return { error: `${field} must be an object` };
    data[field] = pick(value, keys);
  }

  const card = (data.cardCustomization ?? {}) as Record<string, unknown>;
  for (const key of COLOR_FIELDS) {
    if (!(key in card)) continue;
    const color = card[key];
    if (typeof color !== "string" || !HEX_COLOR.test(color)) {
      return { error: `${key} must be a colour like #FFD600` };
    }
  }

  return { data };
}
