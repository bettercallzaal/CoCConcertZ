import { hasOtherScheme, isObject, pick } from "./artist-input";

// The fields /api/admin/sets writes. Anything else in a request is dropped.
const FIELDS = ["artistId", "eventId", "songs", "videos", "notes", "order"];

const LISTS: Record<string, string[]> = {
  songs: ["title", "platform", "url", "videoId"],
  videos: ["title", "platform", "url"],
};

const MAX: Record<string, number> = { notes: 5000, url: 2000 };
const TEXT_MAX = 200;

function textError(field: string, value: unknown): string | null {
  if (typeof value !== "string") return `${field} must be text`;
  const max = MAX[field] ?? TEXT_MAX;
  if (value.length > max) return `${field} must be at most ${max} characters`;
  if (field === "url" && hasOtherScheme(value)) return "url must be an http or https address";
  return null;
}

export function cleanSetInput(
  input: Record<string, unknown>,
): { data: Record<string, unknown> } | { error: string } {
  const data = pick(input, FIELDS);

  if ("order" in data && !Number.isFinite(data.order)) return { error: "order must be a number" };

  const texts = Object.entries(data).filter(([field]) => !(field in LISTS) && field !== "order");
  for (const [field, keys] of Object.entries(LISTS)) {
    if (!(field in data)) continue;
    const list = data[field];
    if (!Array.isArray(list) || !list.every(isObject)) {
      return { error: `${field} must be a list of entries` };
    }
    const entries = list.map((entry) => pick(entry, keys));
    data[field] = entries;
    texts.push(...entries.flatMap((entry) => Object.entries(entry)));
  }
  for (const [field, value] of texts) {
    const error = textError(field, value);
    if (error) return { error };
  }

  return { data };
}
