import { createServerSupabaseClient } from "@/lib/supabase/server";
import { DEFAULT_EVENT_TIME_ZONE, isSupportedTimeZone } from "@/lib/time";

export const PORTAL_BRAND_NAME = "CHAKRAVYUH-27";

const LEGACY_EVENT_NAME = "CU × IDC Innovation Hackathon";

export interface PublicSiteSettings {
  event_name: string;
  event_timezone: string;
  event_tagline: string;
  registration_opens_at: string;
  registration_closes_at: string;
  submission_closes_at: string;
  max_file_bytes: number;
}

const DEFAULT_SETTINGS: PublicSiteSettings = {
  event_name: PORTAL_BRAND_NAME,
  event_timezone: DEFAULT_EVENT_TIME_ZONE,
  event_tagline:
    "Register your 2–4 member team, choose a problem statement, and submit your solution deck.",
  registration_opens_at: "2026-12-01T00:00:00Z",
  registration_closes_at: "2026-12-20T18:29:59Z",
  submission_closes_at: "2026-12-25T18:29:59Z",
  max_file_bytes: 26214400,
};

export async function getPublicSettings(): Promise<PublicSiteSettings> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("site_settings")
    .select("key, value")
    .eq("is_public", true);

  if (error) {
    throw new Error(`Unable to load public settings: ${error.message}`);
  }

  const map = new Map<string, unknown>();
  for (const row of data ?? []) {
    map.set(row.key, row.value);
  }

  const configuredEventName = map.get("event_name");
  const configuredTimeZone = map.get("event_timezone");

  return {
    event_name:
      typeof configuredEventName === "string" &&
      configuredEventName !== LEGACY_EVENT_NAME
        ? configuredEventName
        : DEFAULT_SETTINGS.event_name,
    event_timezone: isSupportedTimeZone(configuredTimeZone)
      ? configuredTimeZone
      : DEFAULT_SETTINGS.event_timezone,
    event_tagline:
      typeof map.get("event_tagline") === "string"
        ? (map.get("event_tagline") as string)
        : DEFAULT_SETTINGS.event_tagline,
    registration_opens_at:
      typeof map.get("registration_opens_at") === "string"
        ? (map.get("registration_opens_at") as string)
        : DEFAULT_SETTINGS.registration_opens_at,
    registration_closes_at:
      typeof map.get("registration_closes_at") === "string"
        ? (map.get("registration_closes_at") as string)
        : DEFAULT_SETTINGS.registration_closes_at,
    submission_closes_at:
      typeof map.get("submission_closes_at") === "string"
        ? (map.get("submission_closes_at") as string)
        : DEFAULT_SETTINGS.submission_closes_at,
    max_file_bytes:
      typeof map.get("max_file_bytes") === "number"
        ? (map.get("max_file_bytes") as number)
        : DEFAULT_SETTINGS.max_file_bytes,
  };
}

export async function getWindowStates(): Promise<{
  registrationOpen: boolean;
  submissionOpen: boolean;
}> {
  const supabase = await createServerSupabaseClient();
  const [registrationResult, submissionResult] = await Promise.all([
    supabase.rpc("window_open", { p_kind: "registration" }),
    supabase.rpc("window_open", { p_kind: "submission" }),
  ]);

  if (registrationResult.error || submissionResult.error) {
    throw new Error(
      registrationResult.error?.message ||
        submissionResult.error?.message ||
        "Unable to determine event window state"
    );
  }

  return {
    registrationOpen: Boolean(registrationResult.data),
    submissionOpen: Boolean(submissionResult.data),
  };
}
