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
      if (response.body) await response.body.cancel();
      throw new Error("Unable to read uploaded file for verification");
    }

    const contentLengthHeader = response.headers.get("content-length");
    if (contentLengthHeader) {
      const declared = Number(contentLengthHeader);
      if (Number.isFinite(declared) && declared > maxBytes) {
        await response.body.cancel();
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
  downloadFilename: string,
  expiresInSeconds = 60
): Promise<string> {
  const client = getServiceClient();
  const { data, error } = await client.storage
    .from(BUCKET_NAME)
    .createSignedUrl(storagePath, expiresInSeconds, {
      download: downloadFilename,
    });

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || "Failed to create download URL");
  }

  return data.signedUrl;
}

export async function confirmSubmissionTrusted(input: {
  userId: string;
  intentId: string;
  size: number;
  sha256: string;
  type: string;
  filename: string;
  scanStatus: string;
}) {
  const client = getServiceClient();
  return client.rpc("confirm_submission_trusted", {
    p_user_id: input.userId,
    p_intent: input.intentId,
    p_size: input.size,
    p_sha256: input.sha256,
    p_type: input.type,
    p_filename: input.filename,
    p_scan_status: input.scanStatus,
  });
}

export async function deleteOrphanObject(storagePath: string): Promise<void> {
  const client = getServiceClient();
  const { error } = await client.storage.from(BUCKET_NAME).remove([storagePath]);
  if (error) throw new Error(`Failed to delete uploaded object: ${error.message}`);
}

export async function deleteOrphanObjects(
  storagePaths: string[]
): Promise<{ deletedCount: number; successfulPaths: string[]; failedPaths: string[] }> {
  if (storagePaths.length === 0) {
    return { deletedCount: 0, successfulPaths: [], failedPaths: [] };
  }
  const client = getServiceClient();
  let deletedCount = 0;
  const successfulPaths: string[] = [];
  const failedPaths: string[] = [];
  for (let i = 0; i < storagePaths.length; i += 100) {
    const batch = storagePaths.slice(i, i + 100);
    const { data, error } = await client.storage.from(BUCKET_NAME).remove(batch);
    if (!error && data) {
      deletedCount += data.length;
      successfulPaths.push(...batch);
    } else {
      failedPaths.push(...batch);
    }
  }
  return { deletedCount, successfulPaths, failedPaths };
}

export async function markStorageCleanupComplete(storagePaths: string[]): Promise<void> {
  if (storagePaths.length === 0) return;
  const { error } = await getServiceClient()
    .from("storage_cleanup_queue")
    .update({ last_successful_cleanup_at: new Date().toISOString() })
    .in("storage_path", storagePaths);
  if (error) throw new Error(`Failed to update storage cleanup records: ${error.message}`);
}

export async function purgeExpiredOrphanUploads(): Promise<{
  expiredIntents: number;
  deletedObjects: number;
  failures: string[];
}> {
  const client = getServiceClient();
  const now = new Date();
  const nowIso = now.toISOString();
  const retentionCutoff = new Date(now.getTime() - 35 * 24 * 60 * 60 * 1000).toISOString();
  let expiredIntents = 0;
  let deletedObjects = 0;
  const failures: string[] = [];
  let cursor: string | null = null;

  while (true) {
    let query = client
      .from("upload_intents")
      .select("id, storage_path, expires_at, cleanup_last_succeeded_at")
      .is("consumed_at", null)
      .lt("expires_at", nowIso)
      .or(
        `expires_at.gte.${retentionCutoff},cleanup_last_succeeded_at.is.null`
      )
      .order("id", { ascending: true })
      .limit(200);
    if (cursor) query = query.gt("id", cursor);
    const { data: intents, error } = await query;
    if (error) throw new Error(`Unable to query expired upload intents: ${error.message}`);
    if (!intents || intents.length === 0) break;

    expiredIntents += intents.length;
    cursor = intents[intents.length - 1].id;
    const paths = intents.map((intent) => intent.storage_path);
    const { data: existingVersions, error: versionsError } = await client
      .from("submission_versions")
      .select("storage_path")
      .in("storage_path", paths);
    if (versionsError) {
      throw new Error(`Unable to check upload references: ${versionsError.message}`);
    }

    const committedSet = new Set((existingVersions ?? []).map((v) => v.storage_path));
    const orphanIntents = intents.filter((intent) => !committedSet.has(intent.storage_path));
    const deletion = await deleteOrphanObjects(
      orphanIntents.map((intent) => intent.storage_path)
    );
    deletedObjects += deletion.deletedCount;
    failures.push(...deletion.failedPaths);

    const cleanedIds = orphanIntents
      .filter((intent) => deletion.successfulPaths.includes(intent.storage_path))
      .map((intent) => intent.id);
    if (cleanedIds.length > 0) {
      const { error: markError } = await client
        .from("upload_intents")
        .update({ cleanup_last_succeeded_at: nowIso })
        .in("id", cleanedIds);
      if (markError) {
        failures.push(
          `Could not mark cleaned upload intents: ${markError.message}`
        );
      }
    }

  }

  const { error: intentRetireError } = await client
    .from("upload_intents")
    .delete()
    .is("consumed_at", null)
    .lt("expires_at", retentionCutoff)
    .not("cleanup_last_succeeded_at", "is", null);
  if (intentRetireError) {
    failures.push(`Could not retire old upload intents: ${intentRetireError.message}`);
  }

  let queueCursor: string | null = null;
  while (true) {
    let queueQuery = client
      .from("storage_cleanup_queue")
      .select("storage_path")
      .or(
        `created_at.gte.${retentionCutoff},last_successful_cleanup_at.is.null`
      )
      .order("storage_path", { ascending: true })
      .limit(200);
    if (queueCursor) queueQuery = queueQuery.gt("storage_path", queueCursor);
    const { data: cleanupRows, error: queueReadError } = await queueQuery;
    if (queueReadError) {
      throw new Error(`Unable to query storage cleanup queue: ${queueReadError.message}`);
    }
    if (!cleanupRows || cleanupRows.length === 0) break;

    queueCursor = cleanupRows[cleanupRows.length - 1].storage_path;
    const queueCleanup = await deleteOrphanObjects(
      cleanupRows.map((row) => row.storage_path)
    );
    deletedObjects += queueCleanup.deletedCount;
    failures.push(...queueCleanup.failedPaths);
    if (queueCleanup.successfulPaths.length > 0) {
      const { error: markQueueError } = await client
        .from("storage_cleanup_queue")
        .update({ last_successful_cleanup_at: nowIso })
        .in("storage_path", queueCleanup.successfulPaths);
      if (markQueueError) {
        failures.push(`Could not update storage cleanup queue: ${markQueueError.message}`);
      }
    }
  }

  const { error: queueRetireError } = await client
    .from("storage_cleanup_queue")
    .delete()
    .lt("created_at", retentionCutoff)
    .not("last_successful_cleanup_at", "is", null);
  if (queueRetireError) {
    failures.push(`Could not retire old storage cleanup records: ${queueRetireError.message}`);
  }

  return { expiredIntents, deletedObjects, failures };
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
