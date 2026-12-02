import { NextResponse } from "next/server";
import { reviewSubmissionSchema } from "@/lib/schemas";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { requireAdminApi } from "@/lib/security/require-admin";

export async function POST(request: Request) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const parsed = reviewSubmissionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid review payload" },
      { status: 400 }
    );
  }

  const { error } = await auth.supabase.rpc("review_submission", {
    p_submission: parsed.data.submission_id,
    p_decision: parsed.data.decision,
    p_note: parsed.data.internal_note,
    p_expected_version: parsed.data.expected_version,
  });

  if (error) {
    if (error.code === "40001") {
      return NextResponse.json(
        { error: "This submission was updated by another reviewer. Reloading latest state." },
        { status: 409 }
      );
    }
    if (error.code === "42501") {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    if (error.code === "P0002") {
      return NextResponse.json({ error: "Submission not found" }, { status: 404 });
    }
    return NextResponse.json({ error: error.message || "Review update failed" }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
