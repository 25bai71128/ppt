import { NextResponse } from "next/server";
import { z } from "zod";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createSignedDownloadUrl } from "@/lib/supabase/service";
import { getAdminContext } from "@/lib/security/admin-session";
import { sanitizeFilename } from "@/lib/uploads/filename";

const versionIdSchema = z.string().uuid();
const MAX_PREVIEW_BYTES = 25 * 1024 * 1024;
const noStoreHeaders = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

async function readBoundedBody(
  response: Response,
  maxBytes: number
): Promise<ArrayBuffer | null> {
  if (!response.body) return null;

  const contentLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    await response.body.cancel();
    return null;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;

    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel();
      return null;
    }

    chunks.push(value);
  }

  const result = new ArrayBuffer(totalBytes);
  const resultView = new Uint8Array(result);
  let offset = 0;
  for (const chunk of chunks) {
    resultView.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

export async function GET(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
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
  const previewMode = url.searchParams.get("preview");
  if (previewMode !== null && previewMode !== "1") {
    return NextResponse.json({ error: "Invalid preview mode" }, { status: 400 });
  }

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
  if (previewMode === "1" && !adminCtx?.isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let expectedPreviewBytes: number | null = null;
  if (previewMode === "1") {
    const { data: version, error: versionError } = await supabase
      .from("submission_versions")
      .select("detected_type, scan_status, size_bytes")
      .eq("id", parsed.data)
      .maybeSingle();

    if (versionError || !version) {
      return NextResponse.json(
        { error: "File not found." },
        { status: 404, headers: noStoreHeaders }
      );
    }
    if (version.detected_type !== "pptx" && version.detected_type !== "pdf") {
      return NextResponse.json(
        { error: "This file type cannot be previewed." },
        { status: 415, headers: noStoreHeaders }
      );
    }
    if (version.scan_status !== "clean") {
      return NextResponse.json(
        { error: "Preview is available only after the security scan is complete." },
        { status: 409, headers: noStoreHeaders }
      );
    }
    if (version.size_bytes > MAX_PREVIEW_BYTES) {
      return NextResponse.json(
        { error: "This presentation is too large to preview in the browser." },
        { status: 413, headers: noStoreHeaders }
      );
    }
    expectedPreviewBytes = version.size_bytes;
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
    scan_status: "clean" | "flagged" | "pending" | "skipped";
  };

  const downloadName = sanitizeFilename(
    target.original_filename,
    target.detected_type
  );

  if (previewMode === "1") {
    const abortController = new AbortController();
    const timeout = setTimeout(() => abortController.abort(), 15000);
    try {
      const signedUrl = await createSignedDownloadUrl(
        target.storage_path,
        downloadName,
        target.scan_status === "skipped" ? 15 : 60
      );
      const storageResponse = await fetch(signedUrl, {
        cache: "no-store",
        signal: abortController.signal,
      });
      if (!storageResponse.ok) {
        await storageResponse.body?.cancel();
        return NextResponse.json(
          { error: "Unable to load file preview." },
          { status: 502, headers: noStoreHeaders }
        );
      }

      const bytes = await readBoundedBody(storageResponse, MAX_PREVIEW_BYTES);
      if (
        !bytes ||
        bytes.byteLength === 0 ||
        bytes.byteLength !== expectedPreviewBytes
      ) {
        return NextResponse.json(
          { error: "Unable to load file preview." },
          { status: 502, headers: noStoreHeaders }
        );
      }

      return new Response(bytes, {
        headers: {
          ...noStoreHeaders,
          "Content-Type":
            target.detected_type === "pdf"
              ? "application/pdf"
              : "application/vnd.openxmlformats-officedocument.presentationml.presentation",
          "Content-Disposition": 'attachment; filename="preview"',
        },
      });
    } catch {
      return NextResponse.json(
        { error: "Unable to load file preview." },
        { status: 502, headers: noStoreHeaders }
      );
    } finally {
      clearTimeout(timeout);
    }
  }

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
