// Strip control characters, path separators, traversal sequences, and bidi overrides (§8.4, QA-34)
export function sanitizeFilename(raw: string, fallbackExt?: "pdf" | "pptx"): string {
  const withoutBidiAndControls = raw
    .normalize("NFKC")
    // Control chars + C1 controls
    .replace(/[\x00-\x1f\x7f-\x9f]/g, "")
    // Bidi control / override characters (U+200E, U+200F, U+202A..U+202E, U+2066..U+2069)
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    // Path separators
    .replace(/[\\/]+/g, "_");

  // Remove any remaining ".." traversal runs and collapse whitespace
  let cleaned = withoutBidiAndControls
    .replace(/\.\.+/g, ".")
    .replace(/\s+/g, " ")
    .trim();

  // Strip leading dots/spaces
  cleaned = cleaned.replace(/^[.\s]+/, "");

  if (!cleaned) {
    cleaned = fallbackExt ? `submission.${fallbackExt}` : "submission";
  }

  const truncateUtf16 = (value: string, maxUnits: number): string => {
    let result = "";
    for (const codePoint of value) {
      if (result.length + codePoint.length > maxUnits) break;
      result += codePoint;
    }
    return result;
  };

  if (cleaned.length > 150) {
    const lastDot = cleaned.lastIndexOf(".");
    if (lastDot > 0 && cleaned.length - lastDot <= 10) {
      const ext = cleaned.slice(lastDot);
      cleaned = truncateUtf16(cleaned.slice(0, lastDot), 150 - ext.length) + ext;
    } else {
      cleaned = truncateUtf16(cleaned, 150);
    }
  }

  return cleaned;
}
