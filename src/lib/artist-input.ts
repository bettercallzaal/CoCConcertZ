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
export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

const BIO_MAX = 5000;
const TEXT_MAX = 200;
const ADDRESS_MAX = 2000;
const ADDRESS_FIELDS = ["profilePhoto", "backgroundImage", "featuredMedia", ...NESTED.socialLinks];

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function pick(source: Record<string, unknown>, keys: string[]) {
  return Object.fromEntries(
    keys.filter((key) => Object.hasOwn(source, key)).map((key) => [key, source[key]]),
  );
}

// An address is either a plain handle or path, or a full http(s) address.
// Spaces and control characters are ignored when looking for the scheme.
export function hasOtherScheme(value: string) {
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value.replace(/[\u0000-\u0020]/g, ""));
  return scheme !== null && !/^https?$/i.test(scheme[1]);
}

function textError(field: string, value: unknown): string | null {
  if (typeof value !== "string") return `${field} must be text`;
  const isAddress = ADDRESS_FIELDS.includes(field);
  const max = field === "bio" ? BIO_MAX : isAddress ? ADDRESS_MAX : TEXT_MAX;
  if (value.length > max) return `${field} must be at most ${max} characters`;
  if (isAddress && hasOtherScheme(value)) return `${field} must be an http or https address`;
  return null;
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

  const texts: [string, unknown][] = Object.entries(data).filter(
    ([field]) => !(field in NESTED) && field !== "linkedEvents",
  );
  texts.push(...Object.entries((data.socialLinks ?? {}) as Record<string, unknown>));
  texts.push(...Object.entries(card).filter(([key]) => !COLOR_FIELDS.includes(key)));
  if ("linkedEvents" in data) {
    const events = data.linkedEvents;
    if (!Array.isArray(events)) return { error: "linkedEvents must be a list" };
    texts.push(...events.map((event): [string, unknown] => ["linkedEvents", event]));
  }
  for (const [field, value] of texts) {
    const error = textError(field, value);
    if (error) return { error };
  }

  return { data };
}
