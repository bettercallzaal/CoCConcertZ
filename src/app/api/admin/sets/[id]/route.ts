import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getCookieAuth } from "@/lib/api-auth";
import { cleanSetInput } from "@/lib/set-input";

export const dynamic = "force-dynamic";

async function authorizeForSet(
  req: NextRequest,
  setId: string
): Promise<NextResponse | null> {
  const auth = getCookieAuth(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (auth.role === "admin") return null;

  const { adminDb } = await import("@/lib/firebase-admin");
  const setSnap = await adminDb.collection("sets").doc(setId).get();
  if (!setSnap.exists) {
    return NextResponse.json({ error: "Set not found" }, { status: 404 });
  }
  const artistId = setSnap.data()?.artistId;
  if (!artistId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const artistSnap = await adminDb.collection("artists").doc(artistId).get();
  if (artistSnap.data()?.slug !== auth.artistSlug) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return null;
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const denied = await authorizeForSet(req, id);
  if (denied) return denied;

  const data = await req.json().catch(() => null);
  if (!data || typeof data !== "object") {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  // Only an admin moves a set to another artist. On an artist's own save the
  // stored artistId is kept.
  const { artistId, ...rest } = data as Record<string, unknown>;
  const dropped = artistId !== undefined && getCookieAuth(req)?.role !== "admin";
  const cleaned = cleanSetInput(dropped ? rest : (data as Record<string, unknown>));
  if ("error" in cleaned) {
    return NextResponse.json({ error: cleaned.error }, { status: 400 });
  }
  if (Object.keys(cleaned.data).length === 0) {
    if (dropped) return NextResponse.json({ ok: true });
    return NextResponse.json({ error: "No fields to update" }, { status: 400 });
  }

  const { adminDb } = await import("@/lib/firebase-admin");
  await adminDb.collection("sets").doc(id).update(cleaned.data);
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const denied = await authorizeForSet(req, id);
  if (denied) return denied;

  const { adminDb } = await import("@/lib/firebase-admin");
  await adminDb.collection("sets").doc(id).delete();
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true });
}
