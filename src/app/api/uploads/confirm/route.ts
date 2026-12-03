import { NextResponse } from "next/server";
import { allowUnscannedUploads } from "@/lib/env";
import { uploadConfirmSchema } from "@/lib/schemas";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  confirmSubmissionTrusted,
  deleteOrphanObject,
  downloadObjectForValidation,
} from "@/lib/supabase/service";
import { sanitizeFilename } from "@/lib/uploads/filename";
import { ClamAvScanError, scanUploadedBuffer } from "@/lib/uploads/clamav";
import { validateUploadedFile, type SupportedExt } from "@/lib/uploads/validators";

export const maxDuration = 180;

async function removeOrphanPath(storagePath: string): Promise<boolean> {
  try {
    await deleteOrphanObject(storagePath);
    return true;
  } catch (error) {
    console.error(
      "[uploads/confirm] Storage cleanup failed; expired-intent cleanup will retry.",
      error
    );
    return false;
  }
}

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

  const { data: team, error: teamError } = await supabase
    .from("teams")
    .select("id")
    .eq("leader_user_id", user.id)
    .maybeSingle();

  if (teamError) {
    return NextResponse.json({ error: "Unable to verify team ownership." }, { status: 500 });
  }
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

  if (intentErr) {
    return NextResponse.json({ error: "Unable to verify upload intent." }, { status: 500 });
  }
  if (!intentRows || intentRows.length === 0) {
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
    const { data: retryRows, error: retryErr } = await confirmSubmissionTrusted({
      userId: user.id,
      intentId: intent.intent_id,
      size: intent.declared_size,
      sha256: "0".repeat(64),
      type: intent.declared_ext,
      filename: sanitizeFilename(parsed.data.filename, intent.declared_ext),
      scanStatus: "pending",
    });
    if (retryErr || !retryRows || retryRows.length === 0) {
      return NextResponse.json({ error: "Unable to retrieve confirmation" }, { status: 400 });
    }
    return NextResponse.json({ ok: true, submission: retryRows[0] });
  }

  const { data: settingRow, error: settingError } = await supabase
    .from("site_settings")
    .select("value")
    .eq("key", "max_file_bytes")
    .maybeSingle();
  if (settingError) {
    return NextResponse.json({ error: "Unable to verify upload limits." }, { status: 500 });
  }
  const maxBytes =
    typeof settingRow?.value === "number" ? settingRow.value : 26214400;

  let fileBuffer: Buffer;
  try {
    fileBuffer = await downloadObjectForValidation(intent.storage_path, maxBytes);
  } catch {
    return NextResponse.json(
      { error: "Unable to retrieve the uploaded file for validation. Please retry later." },
      { status: 503 }
    );
  }

  const validation = await validateUploadedFile(
    fileBuffer,
    intent.declared_ext,
    maxBytes
  );
  if (!validation.ok) {
    const cleaned = await removeOrphanPath(intent.storage_path);
    return NextResponse.json(
      {
        error: cleaned
          ? validation.reason
          : "File validation failed and cleanup is pending. Please retry later.",
      },
      { status: cleaned ? 400 : 502 }
    );
  }

  const safeFilename = sanitizeFilename(
    parsed.data.filename,
    validation.detectedType
  );

  let scanStatus: "clean" | "flagged" | "skipped";
  try {
    scanStatus = await scanUploadedBuffer(fileBuffer);
  } catch (error) {
    if (!(error instanceof ClamAvScanError)) throw error;
    return NextResponse.json(
      { error: "Antivirus scanning is unavailable. Please try again later." },
      { status: 503 }
    );
  }

  if (
    scanStatus === "skipped" &&
    (!allowUnscannedUploads() ||
      Boolean(process.env.CLAMAV_HOST?.trim() || process.env.CLAMAV_PORT?.trim()))
  ) {
    return NextResponse.json(
      { error: "Antivirus scanning is unavailable. Please try again later." },
      { status: 503 }
    );
  }

  if (scanStatus === "flagged") {
    const cleaned = await removeOrphanPath(intent.storage_path);
    return NextResponse.json(
      {
        error: cleaned
          ? "The security scan did not approve this file."
          : "The security scan did not approve this file, and cleanup is pending.",
      },
      { status: cleaned ? 400 : 502 }
    );
  }

  const { data: confirmed, error: confirmErr } = await confirmSubmissionTrusted({
    userId: user.id,
    intentId: intent.intent_id,
    size: validation.sizeBytes,
    sha256: validation.sha256,
    type: validation.detectedType,
    filename: safeFilename,
    scanStatus,
  });

  if (confirmErr || !confirmed || confirmed.length === 0) {
    return NextResponse.json(
      { error: confirmErr?.message || "Submission confirmation failed. Retry confirmation." },
      { status: confirmErr?.code === "42501" ? 403 : 503 }
    );
  }

  return NextResponse.json({
    ok: true,
    submission: confirmed[0],
  });
}
