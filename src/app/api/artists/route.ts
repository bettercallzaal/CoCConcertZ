import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getCookieAuth } from "@/lib/api-auth";
import { cleanArtistInput } from "@/lib/artist-input";

export const dynamic = "force-dynamic";

async function getAdminDb() {
  const { adminDb } = await import("@/lib/firebase-admin");
  return adminDb;
}

async function slugTaken(
  adminDb: Awaited<ReturnType<typeof getAdminDb>>,
  slug: unknown,
  ownId?: string,
) {
  if (typeof slug !== "string") return false;
  const found = await adminDb.collection("artists").where("slug", "==", slug).get();
  return found.docs.some((doc) => doc.id !== ownId);
}

const slugTakenResponse = () =>
  NextResponse.json({ error: "slug is already in use" }, { status: 409 });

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

  if (!artistId || typeof artistId !== "string") {
    return NextResponse.json({ error: "artistId required" }, { status: 400 });
  }

  // Only an admin changes these two. The profile form always sends them, so
  // on an artist's own save they are left as stored.
  let dropped = false;
  if (role === "artist") {
    dropped = "slug" in rest || "userId" in rest;
    delete rest.slug;
    delete rest.userId;
  }

  const cleaned = cleanArtistInput(rest);
  if ("error" in cleaned) {
    return NextResponse.json({ error: cleaned.error }, { status: 400 });
  }
  const empty = Object.keys(cleaned.data).length === 0;
  if (empty && !dropped) {
    return NextResponse.json({ error: "No fields to update" }, { status: 400 });
  }

  const adminDb = await getAdminDb();

  const doc = await adminDb.collection("artists").doc(artistId).get();
  if (!doc.exists) {
    return NextResponse.json({ error: "Artist not found" }, { status: 404 });
  }
  // Verify artist can only update their own profile
  if (role === "artist" && doc.data()?.slug !== artistSlug) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (empty) return NextResponse.json({ ok: true });

  const { slug } = cleaned.data;
  if (slug !== doc.data()?.slug && (await slugTaken(adminDb, slug, artistId))) {
    return slugTakenResponse();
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
  const input =
    role === "artist"
      ? { ...data, slug: artistSlug, userId: artistSlug }
      : (data as Record<string, unknown>);

  const cleaned = cleanArtistInput(input);
  if ("error" in cleaned) {
    return NextResponse.json({ error: cleaned.error }, { status: 400 });
  }

  const adminDb = await getAdminDb();
  if (await slugTaken(adminDb, cleaned.data.slug)) return slugTakenResponse();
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
