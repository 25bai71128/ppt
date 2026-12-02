import { NextResponse } from "next/server";
import { getAppBaseUrl } from "@/lib/env";

export function verifyCsrfOrigin(request: Request): NextResponse | null {
  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite && secFetchSite.toLowerCase() === "cross-site") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const originHeader = request.headers.get("origin");
  if (!originHeader) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let expectedOrigin: string;
  let actualOrigin: string;
  try {
    expectedOrigin = new URL(getAppBaseUrl()).origin;
    actualOrigin = new URL(originHeader).origin;
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (actualOrigin !== expectedOrigin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return null;
}
