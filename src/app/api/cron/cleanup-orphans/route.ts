import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { purgeExpiredOrphanUploads } from "@/lib/supabase/service";

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }

  const authHeader = request.headers.get("authorization") || "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(authHeader, "utf8");
  const b = Buffer.from(expected, "utf8");

  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await purgeExpiredOrphanUploads();
  return NextResponse.json(
    { ok: result.failures.length === 0, ...result },
    { status: result.failures.length === 0 ? 200 : 502 }
  );
}
