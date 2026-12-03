import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createServerSupabaseClient: vi.fn(),
  enforceRateLimit: vi.fn(),
  scanUploadedBuffer: vi.fn(),
  validateUploadedFile: vi.fn(),
  confirmSubmissionTrusted: vi.fn(),
  downloadObjectForValidation: vi.fn(),
  deleteOrphanObject: vi.fn(),
}));

vi.mock("@/lib/security/csrf", () => ({
  verifyCsrfOrigin: vi.fn(() => null),
}));
vi.mock("@/lib/security/rate-limit", () => ({
  RATE_LIMITS: { uploadConfirm: { limit: 10, windowSeconds: 60 } },
  enforceRateLimit: mocks.enforceRateLimit,
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: mocks.createServerSupabaseClient,
}));
vi.mock("@/lib/supabase/service", () => ({
  confirmSubmissionTrusted: mocks.confirmSubmissionTrusted,
  downloadObjectForValidation: mocks.downloadObjectForValidation,
  deleteOrphanObject: mocks.deleteOrphanObject,
}));
vi.mock("@/lib/uploads/clamav", () => ({
  ClamAvScanError: class ClamAvScanError extends Error {
    constructor(message: string) {
      super(message);
      this.name = "ClamAvScanError";
    }
  },
  scanUploadedBuffer: mocks.scanUploadedBuffer,
}));
vi.mock("@/lib/uploads/validators", () => ({
  validateUploadedFile: mocks.validateUploadedFile,
}));

import { POST } from "@/app/api/uploads/confirm/route";
import { ClamAvScanError } from "@/lib/uploads/clamav";

const ENV_KEYS = [
  "ALLOW_UNSCANNED_UPLOADS",
  "CLAMAV_HOST",
  "CLAMAV_PORT",
] as const;
const originalEnv = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]])
) as Record<(typeof ENV_KEYS)[number], string | undefined>;

const uploadBuffer = Buffer.from("validated upload bytes");
const validConfirmation = {
  intent_id: "00000000-0000-4000-8000-000000000001",
  filename: "deck.pdf",
};

function setEnv(key: (typeof ENV_KEYS)[number], value: string | undefined): void {
  if (value === undefined) {
    delete process.env[key];
  } else {
    process.env[key] = value;
  }
}

function configureMocks(): void {
  const queryResult = (table: string) =>
    table === "teams"
      ? { data: { id: "00000000-0000-4000-8000-000000000002" }, error: null }
      : { data: { value: 1048576 }, error: null };
  const supabase = {
    auth: {
      getUser: async () => ({
        data: { user: { id: "00000000-0000-4000-8000-000000000003" } },
        error: null,
      }),
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => queryResult(table),
        }),
      }),
    }),
    rpc: async () => ({
      data: [
        {
          intent_id: validConfirmation.intent_id,
          storage_path: "private/fixture",
          declared_ext: "pdf",
          declared_size: uploadBuffer.length,
          expires_at: "2030-01-01T00:00:00.000Z",
          consumed_at: null,
        },
      ],
      error: null,
    }),
  };

  mocks.createServerSupabaseClient.mockResolvedValue(supabase);
  mocks.enforceRateLimit.mockResolvedValue({ allowed: true });
  mocks.downloadObjectForValidation.mockResolvedValue(uploadBuffer);
  mocks.validateUploadedFile.mockResolvedValue({
    ok: true,
    detectedType: "pdf",
    sizeBytes: uploadBuffer.length,
    sha256: "a".repeat(64),
  });
  mocks.scanUploadedBuffer.mockResolvedValue("skipped");
  mocks.confirmSubmissionTrusted.mockResolvedValue({
    data: [{ id: "00000000-0000-4000-8000-000000000004" }],
    error: null,
  });
  mocks.deleteOrphanObject.mockResolvedValue(undefined);
}

async function postConfirmation() {
  return POST(
    new Request("http://localhost/api/uploads/confirm", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(validConfirmation),
    })
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  setEnv("ALLOW_UNSCANNED_UPLOADS", "false");
  setEnv("CLAMAV_HOST", "");
  setEnv("CLAMAV_PORT", "");
  configureMocks();
});

afterAll(() => {
  for (const key of ENV_KEYS) setEnv(key, originalEnv[key]);
});

describe("upload confirmation antivirus policy", () => {
  it("returns 503 when no scanner is configured and the opt-in flag is off", async () => {
    const response = await postConfirmation();

    expect(response.status).toBe(503);
    expect(mocks.confirmSubmissionTrusted).not.toHaveBeenCalled();
    expect(
      mocks.validateUploadedFile.mock.invocationCallOrder[0]
    ).toBeLessThan(mocks.scanUploadedBuffer.mock.invocationCallOrder[0]);
  });

  it("records skipped only when the scanner is absent and the flag is exactly true", async () => {
    setEnv("ALLOW_UNSCANNED_UPLOADS", "true");

    const response = await postConfirmation();

    expect(response.status).toBe(200);
    expect(mocks.confirmSubmissionTrusted).toHaveBeenCalledWith(
      expect.objectContaining({ scanStatus: "skipped" })
    );
    expect(
      mocks.validateUploadedFile.mock.invocationCallOrder[0]
    ).toBeLessThan(mocks.scanUploadedBuffer.mock.invocationCallOrder[0]);
  });

  it.each(["TRUE", "1", "yes"])(
    "treats ALLOW_UNSCANNED_UPLOADS=%s as disabled",
    async (flag) => {
      setEnv("ALLOW_UNSCANNED_UPLOADS", flag);

      const response = await postConfirmation();

      expect(response.status).toBe(503);
      expect(mocks.confirmSubmissionTrusted).not.toHaveBeenCalled();
    }
  );

  it.each(["scanner connection failed", "scan timed out"])(
    "never maps configured scanner failures to skipped (%s)",
    async (message) => {
      setEnv("ALLOW_UNSCANNED_UPLOADS", "true");
      setEnv("CLAMAV_HOST", "127.0.0.1");
      setEnv("CLAMAV_PORT", "3310");
      mocks.scanUploadedBuffer.mockRejectedValue(new ClamAvScanError(message));

      const response = await postConfirmation();

      expect(response.status).toBe(503);
      expect(mocks.confirmSubmissionTrusted).not.toHaveBeenCalled();
    }
  );

  it("rejects partial scanner configuration instead of skipping", async () => {
    setEnv("ALLOW_UNSCANNED_UPLOADS", "true");
    setEnv("CLAMAV_HOST", "127.0.0.1");
    mocks.scanUploadedBuffer.mockRejectedValue(
      new ClamAvScanError("CLAMAV_HOST and CLAMAV_PORT must both be configured")
    );

    const response = await postConfirmation();

    expect(response.status).toBe(503);
    expect(mocks.confirmSubmissionTrusted).not.toHaveBeenCalled();
  });

  it("rejects FOUND results and records OK results as clean", async () => {
    setEnv("ALLOW_UNSCANNED_UPLOADS", "true");
    setEnv("CLAMAV_HOST", "127.0.0.1");
    setEnv("CLAMAV_PORT", "3310");
    mocks.scanUploadedBuffer.mockResolvedValueOnce("flagged");

    const flaggedResponse = await postConfirmation();

    expect(flaggedResponse.status).toBe(400);
    expect(mocks.confirmSubmissionTrusted).not.toHaveBeenCalled();

    mocks.scanUploadedBuffer.mockResolvedValueOnce("clean");
    const cleanResponse = await postConfirmation();

    expect(cleanResponse.status).toBe(200);
    expect(mocks.confirmSubmissionTrusted).toHaveBeenCalledWith(
      expect.objectContaining({ scanStatus: "clean" })
    );
  });
});
