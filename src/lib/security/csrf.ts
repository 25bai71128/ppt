import { NextResponse } from "next/server";
import { getTrustedOrigins } from "@/lib/env";

function forbidden() {
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

/** Origin the request was actually sent to, derived from the Host / forwarded headers. */
function getRequestOrigin(request: Request): string | null {
  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host");
  if (!host) return null;
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    new URL(request.url).protocol.replace(":", "");
  try {
    return new URL(`${proto}://${host}`).origin;
  } catch {
    return null;
  }
}

export function verifyCsrfOrigin(request: Request): NextResponse | null {
  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite && secFetchSite.toLowerCase() === "cross-site") {
    return forbidden();
  }

  const originHeader = request.headers.get("origin");
  if (!originHeader) {
    return forbidden();
  }

  let actualOrigin: string;
  try {
    actualOrigin = new URL(originHeader).origin;
  } catch {
    return forbidden();
  }

  const trusted = new Set(getTrustedOrigins());
  const requestOrigin = getRequestOrigin(request);
  if (requestOrigin) trusted.add(requestOrigin);

  if (!trusted.has(actualOrigin)) {
    return forbidden();
  }

  return null;
}
