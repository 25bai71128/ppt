import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getPublicEnv } from "@/lib/env";

const BUCKET_NAME = "submissions";

let cachedClient: SupabaseClient | null = null;

function getServiceClient(): SupabaseClient {
  if (cachedClient) return cachedClient;

  const { supabaseUrl } = getPublicEnv();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured on the server");
  }

  cachedClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  return cachedClient;
}

export async function createSignedUploadUrl(storagePath: string): Promise<{
  signedUrl: string;
  token: string;
  path: string;
}> {
  const client = getServiceClient();
  const { data, error } = await client.storage
    .from(BUCKET_NAME)
    .createSignedUploadUrl(storagePath, { upsert: false });

  if (error || !data) {
    throw new Error(error?.message || "Failed to create signed upload URL");
  }

  return {
    signedUrl: data.signedUrl,
    token: data.token,
    path: data.path,
  };
}

export async function downloadObjectForValidation(
  storagePath: string,
  maxBytes: number
): Promise<Buffer> {
  const client = getServiceClient();
  const { data, error } = await client.storage
    .from(BUCKET_NAME)
    .createSignedUrl(storagePath, 60);

  if (error || !data?.signedUrl) {
    throw new Error("Uploaded object not found");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(data.signedUrl, {
      method: "GET",
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok || !response.body) {
      throw new Error("Unable to read uploaded file for verification");
    }

    const contentLengthHeader = response.headers.get("content-length");
    if (contentLengthHeader) {
      const declared = Number(contentLengthHeader);
      if (Number.isFinite(declared) && declared > maxBytes) {
        throw new Error("Uploaded object exceeds maximum allowed size");
      }
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new Error("Uploaded object exceeds maximum allowed size");
      }
      chunks.push(value);
    }

    return Buffer.concat(chunks, totalBytes);
  } finally {
    clearTimeout(timeout);
  }
}

export async function createSignedDownloadUrl(
  storagePath: string,
  downloadFilename: string
): Promise<string> {
  const client = getServiceClient();
  const { data, error } = await client.storage
    .from(BUCKET_NAME)
    .createSignedUrl(storagePath, 60, {
      download: downloadFilename,
    });

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || "Failed to create download URL");
  }

  return data.signedUrl;
}

export async function deleteOrphanObject(storagePath: string): Promise<void> {
  const client = getServiceClient();
  await client.storage.from(BUCKET_NAME).remove([storagePath]);
}

export async function deleteOrphanObjects(storagePaths: string[]): Promise<number> {
  if (storagePaths.length === 0) return 0;
  const client = getServiceClient();
  let deleted = 0;
  for (let i = 0; i < storagePaths.length; i += 100) {
    const batch = storagePaths.slice(i, i + 100);
    const { data, error } = await client.storage.from(BUCKET_NAME).remove(batch);
    if (!error && data) {
      deleted += data.length;
    }
  }
  return deleted;
}

export async function purgeExpiredOrphanUploads(): Promise<{
  expiredIntents: number;
  deletedObjects: number;
}> {
  const client = getServiceClient();
  const nowIso = new Date().toISOString();

  const { data: intents, error } = await client
    .from("upload_intents")
    .select("id, storage_path")
    .is("consumed_at", null)
    .lt("expires_at", nowIso)
    .limit(200);

  if (error || !intents || intents.length === 0) {
    return { expiredIntents: 0, deletedObjects: 0 };
  }

  const paths = intents.map((i) => i.storage_path);
  const { data: existingVersions } = await client
    .from("submission_versions")
    .select("storage_path")
    .in("storage_path", paths);

  const committedSet = new Set(
    (existingVersions ?? []).map((v) => v.storage_path)
  );
  const orphanPaths = paths.filter((p) => !committedSet.has(p));
  const deletedObjects = await deleteOrphanObjects(orphanPaths);

  return {
    expiredIntents: intents.length,
    deletedObjects,
  };
}

export async function checkSharedRateLimitFallback(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
  const client = getServiceClient();
  const { data, error } = await client.rpc("rate_limit_consume", {
    p_key: key,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });

  if (error || !data || data.length === 0) {
    // Fail closed if shared limiter cannot verify? In dev without service key, callers handle separately.
    throw new Error(error?.message || "Rate limit check failed");
  }

  const row = data[0];
  return {
    allowed: Boolean(row.allowed),
    remaining: Number(row.remaining ?? 0),
    retryAfterSeconds: Number(row.retry_after_seconds ?? 0),
  };
}
