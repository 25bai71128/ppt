import { NextResponse } from "next/server";
import { domainUpsertSchema } from "@/lib/schemas";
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

  const parsed = domainUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid domain details" },
      { status: 400 }
    );
  }

  const { id, name, slug, description, display_order, status } = parsed.data;
  if (id) {
    const { data, error, count } = await auth.supabase
      .from("domains")
      .update({ name, slug, description, display_order, status }, { count: "exact" })
      .eq("id", id)
      .select("id")
      .maybeSingle();
    if (error) {
      return NextResponse.json(
        { error: error.code === "23505" ? "Domain slug already exists" : error.message },
        { status: error.code === "23505" ? 409 : 400 }
      );
    }
    if (count === 0 || !data) {
      return NextResponse.json({ error: "Domain not found" }, { status: 404 });
    }
  } else {
    const { error } = await auth.supabase
      .from("domains")
      .insert({ name, slug, description, display_order, status });
    if (error) {
      return NextResponse.json(
        { error: error.code === "23505" ? "Domain slug already exists" : error.message },
        { status: error.code === "23505" ? 409 : 400 }
      );
    }
  }

  return NextResponse.json({ ok: true });
}
