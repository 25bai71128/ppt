import { checkSharedRateLimitFallback } from "@/lib/supabase/service";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export const RATE_LIMITS = {
  login: { limit: 5, windowSeconds: 15 * 60 },
  loginIp: { limit: 25, windowSeconds: 15 * 60 },
  register: { limit: 5, windowSeconds: 60 * 60 },
  resetEmail: { limit: 3, windowSeconds: 60 * 60 },
  resetIp: { limit: 10, windowSeconds: 60 * 60 },
  teamWrite: { limit: 10, windowSeconds: 60 * 60 },
  uploadIntent: { limit: 10, windowSeconds: 60 * 60 },
  uploadConfirm: { limit: 20, windowSeconds: 60 * 60 },
  download: { limit: 30, windowSeconds: 60 * 60 },
  adminExport: { limit: 5, windowSeconds: 60 * 60 },
  adminMutation: { limit: 120, windowSeconds: 60 },
} as const;

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

async function checkUpstashRedis(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    throw new Error("Upstash Redis not configured");
  }

  const namespaced = `rl:${key}`;
  const incrementScript =
    "local count = redis.call('INCR', KEYS[1]); " +
    "local ttl = redis.call('TTL', KEYS[1]); " +
    "if count == 1 or ttl < 0 then redis.call('EXPIRE', KEYS[1], ARGV[1]); ttl = tonumber(ARGV[1]); end; " +
    "return {count, ttl}";
  const res = await fetch(`${url}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([["EVAL", incrementScript, "1", namespaced, String(windowSeconds)]]),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Upstash pipeline failed (${res.status})`);
  }

  const results = (await res.json()) as Array<{
    result?: unknown;
    error?: unknown;
  }>;
  const command = results[0];
  if (command?.error || !Array.isArray(command?.result) || command.result.length !== 2) {
    throw new Error("Upstash rate-limit increment failed");
  }

  const count = Number(command.result[0]);
  const ttl = Number(command.result[1]);
  if (!Number.isSafeInteger(count) || count < 1 || !Number.isInteger(ttl) || ttl < 0) {
    throw new Error("Upstash returned an invalid rate-limit counter or TTL");
  }

  if (count > limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, ttl),
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, limit - count),
    retryAfterSeconds: 0,
  };
}

let warnedLocalLimiter = false;

export async function enforceRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
    return checkUpstashRedis(key, limit, windowSeconds);
  }

  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return checkSharedRateLimitFallback(key, limit, windowSeconds);
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("No shared rate limit store configured in production");
  }

  if (!warnedLocalLimiter) {
    warnedLocalLimiter = true;
    console.warn(
      "[rate-limit] Neither Upstash Redis nor SUPABASE_SERVICE_ROLE_KEY is configured; local dev skipping shared store."
    );
  }

  return { allowed: true, remaining: limit, retryAfterSeconds: 0 };
}
