import { NextResponse } from "next/server";
import { uploadIntentSchema } from "@/lib/schemas";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createSignedUploadUrl } from "@/lib/supabase/service";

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

  const parsed = uploadIntentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid upload request" },
      { status: 400 }
    );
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
    return NextResponse.json({ error: "Create your team first." }, { status: 404 });
  }

  const rl = await enforceRateLimit(
    `upload_intent:${team.id}`,
    RATE_LIMITS.uploadIntent.limit,
    RATE_LIMITS.uploadIntent.windowSeconds
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many upload attempts. Please wait before retrying." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const { data: intentRows, error: intentErr } = await supabase.rpc(
    "request_upload_intent",
    {
      p_size: parsed.data.size_bytes,
      p_ext: parsed.data.ext,
    }
  );

  if (intentErr || !intentRows || intentRows.length === 0) {
    const status =
      intentErr?.code === "42901"
        ? 429
        : intentErr?.code === "42501"
          ? 403
          : intentErr?.code === "P0002"
            ? 404
            : 400;
    return NextResponse.json(
      { error: intentErr?.message || "Unable to start upload" },
      { status }
    );
  }

  const intent = intentRows[0] as {
    intent_id: string;
    storage_path: string;
    expires_at: string;
  };

  try {
    const signed = await createSignedUploadUrl(intent.storage_path);
    return NextResponse.json(
      {
        intent_id: intent.intent_id,
        signed_url: signed.signedUrl,
        token: signed.token,
        expires_at: intent.expires_at,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { error: "Upload service unavailable. Please try again." },
      { status: 503 }
    );
  }
}
