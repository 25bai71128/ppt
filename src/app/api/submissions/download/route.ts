import { NextResponse } from "next/server";
import { z } from "zod";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createSignedDownloadUrl } from "@/lib/supabase/service";
import { getAdminContext } from "@/lib/security/admin-session";
import { sanitizeFilename } from "@/lib/uploads/filename";

const versionIdSchema = z.string().uuid();

export async function GET(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const rl = await enforceRateLimit(
    `download:${user.id}`,
    RATE_LIMITS.download.limit,
    RATE_LIMITS.download.windowSeconds
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Download rate limit exceeded. Please wait." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const url = new URL(request.url);
  const versionId = url.searchParams.get("versionId");
  const parsed = versionIdSchema.safeParse(versionId);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid version ID" }, { status: 400 });
  }

  const adminCtx = await getAdminContext(supabase);
  if (adminCtx?.hasAdminAccount && adminCtx.sessionExpired) {
    return NextResponse.json(
      { error: "Admin session expired. Please sign in again." },
      { status: 401 }
    );
  }

  const { data: targets, error } = await supabase.rpc("resolve_download_target", {
    p_version_id: parsed.data,
  });

  if (error || !targets || targets.length === 0) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const target = targets[0] as {
    storage_path: string;
    original_filename: string;
    detected_type: "pdf" | "pptx";
  };

  const downloadName = sanitizeFilename(
    target.original_filename,
    target.detected_type
  );

  try {
    const signedUrl = await createSignedDownloadUrl(
      target.storage_path,
      downloadName
    );

    return NextResponse.json(
      { url: signedUrl },
      {
        headers: {
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to generate download link" },
      { status: 500 }
    );
  }
}
