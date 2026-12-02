import { NextResponse } from "next/server";
import { uploadConfirmSchema } from "@/lib/schemas";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  deleteOrphanObject,
  downloadObjectForValidation,
} from "@/lib/supabase/service";
import { sanitizeFilename } from "@/lib/uploads/filename";
import { validateUploadedFile, type SupportedExt } from "@/lib/uploads/validators";

export async function POST(request: Request) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const parsed = uploadConfirmSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid confirmation payload" }, { status: 400 });
  }

  const { data: team } = await supabase
    .from("teams")
    .select("id")
    .eq("leader_user_id", user.id)
    .maybeSingle();

  if (!team) {
    return NextResponse.json({ error: "Team not found" }, { status: 404 });
  }

  const rl = await enforceRateLimit(
    `upload_confirm:${team.id}`,
    RATE_LIMITS.uploadConfirm.limit,
    RATE_LIMITS.uploadConfirm.windowSeconds
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many confirmation attempts. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const { data: intentRows, error: intentErr } = await supabase.rpc(
    "get_my_upload_intent",
    { p_intent: parsed.data.intent_id }
  );

  if (intentErr || !intentRows || intentRows.length === 0) {
    return NextResponse.json({ error: "Upload intent not found" }, { status: 404 });
  }

  const intent = intentRows[0] as {
    intent_id: string;
    storage_path: string;
    declared_ext: SupportedExt;
    declared_size: number;
    expires_at: string;
    consumed_at: string | null;
  };

  // Idempotent retry if already confirmed (§7.6, §8.2)
  if (intent.consumed_at) {
    const { data: retryRows, error: retryErr } = await supabase.rpc(
      "confirm_submission",
      {
        p_intent: intent.intent_id,
        p_size: intent.declared_size,
        p_sha256: "0".repeat(64),
        p_type: intent.declared_ext,
        p_filename: sanitizeFilename(parsed.data.filename, intent.declared_ext),
        p_scan_status: "skipped",
      }
    );
    if (retryErr || !retryRows || retryRows.length === 0) {
      return NextResponse.json({ error: "Unable to retrieve confirmation" }, { status: 400 });
    }
    return NextResponse.json({ ok: true, submission: retryRows[0] });
  }

  const { data: settingRow } = await supabase
    .from("site_settings")
    .select("value")
    .eq("key", "max_file_bytes")
    .maybeSingle();
  const maxBytes =
    typeof settingRow?.value === "number" ? settingRow.value : 26214400;

  let fileBuffer: Buffer;
  try {
    fileBuffer = await downloadObjectForValidation(intent.storage_path, maxBytes);
  } catch (err) {
    await deleteOrphanObject(intent.storage_path).catch(() => undefined);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Uploaded file could not be retrieved for validation",
      },
      { status: 400 }
    );
  }

  const validation = await validateUploadedFile(
    fileBuffer,
    intent.declared_ext,
    maxBytes
  );
  if (!validation.ok) {
    await deleteOrphanObject(intent.storage_path).catch(() => undefined);
    return NextResponse.json({ error: validation.reason }, { status: 400 });
  }

  const safeFilename = sanitizeFilename(
    parsed.data.filename,
    validation.detectedType
  );

  // No external ClamAV sidecar is configured in this deployment -> mark 'skipped' (§8.3)
  const { data: confirmed, error: confirmErr } = await supabase.rpc(
    "confirm_submission",
    {
      p_intent: intent.intent_id,
      p_size: validation.sizeBytes,
      p_sha256: validation.sha256,
      p_type: validation.detectedType,
      p_filename: safeFilename,
      p_scan_status: "skipped",
    }
  );

  if (confirmErr || !confirmed || confirmed.length === 0) {
    await deleteOrphanObject(intent.storage_path).catch(() => undefined);
    const status = confirmErr?.code === "42501" ? 403 : 400;
    return NextResponse.json(
      { error: confirmErr?.message || "Submission confirmation failed" },
      { status }
    );
  }

  return NextResponse.json({
    ok: true,
    submission: confirmed[0],
  });
}
