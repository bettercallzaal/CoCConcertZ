import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getCookieAuth } from "@/lib/api-auth";
import { cleanArtistInput } from "@/lib/artist-input";

export const dynamic = "force-dynamic";

async function getAdminDb() {
  const { adminDb } = await import("@/lib/firebase-admin");
  return adminDb;
}

// Both `coc-role` and `coc-artist-slug` were plain unsigned cookies, so a
// forged request could not only claim admin but also claim to BE any artist and
// edit their profile. Both now come from the one HMAC-signed session token.
function getAuth(request: NextRequest) {
  const auth = getCookieAuth(request);
  return { role: auth?.role, artistSlug: auth?.artistSlug ?? undefined };
}

export async function PUT(request: NextRequest) {
  const { role, artistSlug } = getAuth(request);

  if (!role || (role !== "admin" && role !== "artist")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const { artistId, ...rest } = body as { artistId: string; [key: string]: unknown };

  if (!artistId) {
    return NextResponse.json({ error: "artistId required" }, { status: 400 });
  }

  const cleaned = cleanArtistInput(rest);
  if ("error" in cleaned) {
    return NextResponse.json({ error: cleaned.error }, { status: 400 });
  }
  if (Object.keys(cleaned.data).length === 0) {
    return NextResponse.json({ error: "No fields to update" }, { status: 400 });
  }

  const adminDb = await getAdminDb();

  // Verify artist can only update their own profile
  if (role === "artist") {
    const doc = await adminDb.collection("artists").doc(artistId).get();
    if (!doc.exists) {
      return NextResponse.json({ error: "Artist not found" }, { status: 404 });
    }
    if (doc.data()?.slug !== artistSlug) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  await adminDb.collection("artists").doc(artistId).update(cleaned.data);
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true });
}

export async function POST(request: NextRequest) {
  const { role, artistSlug } = getAuth(request);

  if (!role || (role !== "admin" && role !== "artist")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const data = await request.json().catch(() => null);
  if (!data || typeof data !== "object") {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Artists can only create their own profile
  if (role === "artist" && data.slug !== artistSlug) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const cleaned = cleanArtistInput(data as Record<string, unknown>);
  if ("error" in cleaned) {
    return NextResponse.json({ error: cleaned.error }, { status: 400 });
  }

  const adminDb = await getAdminDb();
  const ref = adminDb.collection("artists").doc();
  await ref.set({
    ...cleaned.data,
    createdAt: new Date(),
  });
  revalidatePath("/", "layout");

  const created = await ref.get();
  return NextResponse.json({
    ...created.data(),
    id: created.id,
    createdAt: created.data()?.createdAt?.toDate?.() ?? new Date(),
  });
}
