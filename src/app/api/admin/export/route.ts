import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "@/lib/security/require-admin";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { buildDecisionsCsv, type DecisionExportRow } from "@/lib/security/csv";

const decisionFilterSchema = z.enum(["selected", "rejected", "both"]);

export async function GET(request: Request) {
  const auth = await requireAdminApi({
    requireRecentReauth: true,
    skipDefaultRateLimit: true,
  });
  if (!auth.ok) return auth.response;

  const rl = await enforceRateLimit(
    `admin_export:${auth.ctx.userId}`,
    RATE_LIMITS.adminExport.limit,
    RATE_LIMITS.adminExport.windowSeconds
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Export rate limit exceeded (max 5/hour)." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const url = new URL(request.url);
  const parsed = decisionFilterSchema.safeParse(url.searchParams.get("decision") || "both");
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid export filter" }, { status: 400 });
  }

  const { data: rows, error } = await auth.supabase.rpc("export_decisions", {
    p_decision: parsed.data,
  });

  if (error) {
    return NextResponse.json({ error: error.message || "Export failed" }, { status: 400 });
  }

  const csv = buildDecisionsCsv((rows ?? []) as DecisionExportRow[]);

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="hackathon-${parsed.data}-decisions.csv"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
