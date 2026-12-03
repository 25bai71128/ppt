import { NextResponse } from "next/server";
import { problemStatementUpsertSchema } from "@/lib/schemas";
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

  const parsed = problemStatementUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid problem statement details" },
      { status: 400 }
    );
  }

  const { id, domain_id, ps_number, slug, title, short_description, body_markdown, status } =
    parsed.data;

  if (id) {
    const { data, error } = await auth.supabase
      .from("problem_statements")
      .update({
        domain_id,
        ps_number,
        slug,
        title,
        short_description,
        body_markdown,
        status,
      })
      .eq("id", id)
      .select("id")
      .maybeSingle();
    if (error) {
      return NextResponse.json(
        { error: error.code === "23505" ? "Slug or PS number already exists" : error.message },
        { status: error.code === "23505" ? 409 : 400 }
      );
    }
    if (!data) {
      return NextResponse.json({ error: "Problem statement not found" }, { status: 404 });
    }
  } else {
    const { error } = await auth.supabase.from("problem_statements").insert({
      domain_id,
      ps_number,
      slug,
      title,
      short_description,
      body_markdown,
      status,
    });
    if (error) {
      return NextResponse.json(
        { error: error.code === "23505" ? "Slug or PS number already exists" : error.message },
        { status: error.code === "23505" ? 409 : 400 }
      );
    }
  }

  return NextResponse.json({ ok: true });
}
