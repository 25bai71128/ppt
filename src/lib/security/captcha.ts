export async function verifyCaptchaToken(
  token: string | null | undefined,
  remoteIp?: string
): Promise<{ ok: boolean; error?: string }> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

  if (!secret || !siteKey) {
    if (process.env.NODE_ENV === "production") {
      return { ok: false, error: "CAPTCHA verification is not configured" };
    }
    return { ok: true };
  }

  if (!token || token.trim().length === 0) {
    return { ok: false, error: "Please complete the CAPTCHA check" };
  }

  const formData = new URLSearchParams();
  formData.set("secret", secret);
  formData.set("response", token.trim());
  if (remoteIp && remoteIp !== "unknown") {
    formData.set("remoteip", remoteIp);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  let json: { success?: boolean };
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: formData,
      cache: "no-store",
      signal: controller.signal,
    });

    if (!res.ok) {
      return { ok: false, error: "CAPTCHA verification unavailable" };
    }

    json = (await res.json()) as { success?: boolean };
  } catch {
    return { ok: false, error: "CAPTCHA verification unavailable" };
  } finally {
    clearTimeout(timeout);
  }

  if (!json.success) {
    return { ok: false, error: "CAPTCHA verification failed" };
  }

  return { ok: true };
}
