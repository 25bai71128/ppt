import { NextResponse } from "next/server";
import { eraseTeamSchema } from "@/lib/schemas";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { requireAdminApi } from "@/lib/security/require-admin";
import {
  deleteOrphanObjects,
  markStorageCleanupComplete,
} from "@/lib/supabase/service";

export async function POST(request: Request) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireAdminApi({
    superAdminOnly: true,
    requireRecentReauth: true,
  });
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const parsed = eraseTeamSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid erasure payload" },
      { status: 400 }
    );
  }

  const { data: paths, error } = await auth.supabase.rpc("erase_team", {
    p_team_id: parsed.data.team_id,
    p_reason: parsed.data.reason,
  });

  if (error) {
    const status = error.code === "42501" ? 403 : error.code === "P0002" ? 404 : 400;
    return NextResponse.json({ error: error.message }, { status });
  }

  const storagePaths = (paths ?? [])
    .map((r: { storage_path: string }) => r.storage_path)
    .filter(Boolean);

  if (storagePaths.length > 0) {
    const cleanup = await deleteOrphanObjects(storagePaths);
    if (cleanup.failedPaths.length > 0) {
      return NextResponse.json(
        {
          error: "Team data was erased, but some files could not be deleted and remain queued for cleanup.",
          deleted_files: cleanup.deletedCount,
        },
        { status: 502 }
      );
    }
    try {
      await markStorageCleanupComplete(cleanup.successfulPaths);
    } catch (cleanupError) {
      console.error("[admin/erase-team] Could not update cleanup records.", cleanupError);
      return NextResponse.json(
        {
          error: "Team data was erased and files were deleted, but cleanup records could not be updated.",
          deleted_files: cleanup.deletedCount,
        },
        { status: 502 }
      );
    }
    return NextResponse.json({ ok: true, deleted_files: cleanup.deletedCount });
  }

  return NextResponse.json({ ok: true, deleted_files: 0 });
}
