export type DownloadResult =
  | { ok: true }
  | { ok: false; error: string };

export async function downloadSubmissionVersion(
  versionId: string
): Promise<DownloadResult> {
  try {
    const res = await fetch(
      `/api/submissions/download?versionId=${encodeURIComponent(versionId)}`,
      { cache: "no-store" }
    );
    let json: { url?: string; error?: string } = {};
    try {
      json = (await res.json()) as { url?: string; error?: string };
    } catch {
      return {
        ok: false,
        error: "Unexpected server response while requesting download link.",
      };
    }

    if (res.ok && json.url) {
      window.open(json.url, "_blank", "noopener,noreferrer");
      return { ok: true };
    }

    return {
      ok: false,
      error: json.error || "Unable to download file.",
    };
  } catch {
    return {
      ok: false,
      error: "Network error while requesting download link.",
    };
  }
}
