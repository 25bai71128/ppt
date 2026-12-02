export function sanitizeNextPath(rawNext: string | null | undefined): string {
  if (!rawNext) return "/dashboard";

  const trimmed = rawNext.trim();
  if (!trimmed.startsWith("/")) return "/dashboard";
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return "/dashboard";
  if (trimmed.includes("\\") || /[\x00-\x1f\x7f]/.test(trimmed)) return "/dashboard";

  // Reject decoded double-slash or backslash tricks
  try {
    const decoded = decodeURIComponent(trimmed);
    if (decoded.startsWith("//") || decoded.startsWith("/\\") || decoded.includes("\\")) {
      return "/dashboard";
    }
  } catch {
    return "/dashboard";
  }

  // Reject any URL scheme (e.g. /https://evil.com or https:evil.com)
  const pathWithoutQuery = trimmed.split(/[?#]/, 1)[0] ?? "";
  if (pathWithoutQuery.includes(":")) return "/dashboard";
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return "/dashboard";

  return trimmed;
}
