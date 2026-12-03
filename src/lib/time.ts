export const DEFAULT_EVENT_TIME_ZONE = "Asia/Kolkata";

export function isSupportedTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function formatIst(iso: string | null | undefined): string {
  if (!iso) return "Not configured";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Invalid date";

  return (
    new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(date) + " IST"
  );
}

export function formatEventTime(
  iso: string | null | undefined,
  timeZone: string
): string {
  if (!iso) return "Not configured";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Invalid date";
  const safeTimeZone = isSupportedTimeZone(timeZone)
    ? timeZone
    : DEFAULT_EVENT_TIME_ZONE;

  return new Intl.DateTimeFormat("en-IN", {
    timeZone: safeTimeZone,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}
