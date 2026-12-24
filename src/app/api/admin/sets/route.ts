import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getCookieAuth } from "@/lib/api-auth";
import { cleanSetInput } from "@/lib/set-input";

export const dynamic = "force-dynamic";

// Sets are written by both admins and the artist who owns the set.
// For artist callers we verify the artistId on the body matches their cookie.
async function authorizeArtist(
  auth: NonNullable<ReturnType<typeof getCookieAuth>>,
  artistId: string
): Promise<NextResponse | null> {
  if (auth.role === "admin") return null;

  const { adminDb } = await import("@/lib/firebase-admin");
  const snap = await adminDb.collection("artists").doc(artistId).get();
  if (!snap.exists) {
    return NextResponse.json({ error: "Artist not found" }, { status: 404 });
  }
  if (snap.data()?.slug !== auth.artistSlug) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return null;
}

export async function POST(req: NextRequest) {
  // Auth before body: an anonymous request should get 401, not a 400 that
  // reveals what a valid body looks like before we even know who is asking.
  const auth = getCookieAuth(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const data = await req.json().catch(() => null);
  if (!data || typeof data !== "object") {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!data.artistId || typeof data.artistId !== "string") {
    return NextResponse.json({ error: "artistId required" }, { status: 400 });
  }
  const cleaned = cleanSetInput(data);
  if ("error" in cleaned) {
    return NextResponse.json({ error: cleaned.error }, { status: 400 });
  }
  const denied = await authorizeArtist(auth, data.artistId);
  if (denied) return denied;

  const { adminDb } = await import("@/lib/firebase-admin");
  const ref = adminDb.collection("sets").doc();
  await ref.set(cleaned.data);
  revalidatePath("/", "layout");
  const snap = await ref.get();
  return NextResponse.json({ ...snap.data(), id: snap.id });
}
