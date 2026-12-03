import "server-only";
import { createConnection, type Socket } from "node:net";

export type AntivirusScanStatus = "clean" | "flagged" | "skipped";

export interface ClamAvConnection {
  host: string;
  port: number;
  timeoutMs: number;
}

interface ClamAvEnvironment {
  CLAMAV_HOST?: string;
  CLAMAV_PORT?: string;
  CLAMAV_TIMEOUT_MS?: string;
}

const STREAM_CHUNK_BYTES = 64 * 1024;
const MAX_RESPONSE_BYTES = 4096;
const DEFAULT_TIMEOUT_MS = 15_000;

export class ClamAvScanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClamAvScanError";
  }
}

export function getClamAvConnection(
  env: ClamAvEnvironment = {
    CLAMAV_HOST: process.env.CLAMAV_HOST,
    CLAMAV_PORT: process.env.CLAMAV_PORT,
    CLAMAV_TIMEOUT_MS: process.env.CLAMAV_TIMEOUT_MS,
  }
): ClamAvConnection | null {
  const host = env.CLAMAV_HOST?.trim() ?? "";
  const rawPort = env.CLAMAV_PORT?.trim() ?? "";

  if (!host && !rawPort) return null;
  if (!host || !rawPort) {
    throw new ClamAvScanError("CLAMAV_HOST and CLAMAV_PORT must both be configured");
  }

  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ClamAvScanError("CLAMAV_PORT must be a valid TCP port");
  }

  const rawTimeout = env.CLAMAV_TIMEOUT_MS?.trim();
  const timeoutMs = rawTimeout ? Number(rawTimeout) : DEFAULT_TIMEOUT_MS;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000) {
    throw new ClamAvScanError("CLAMAV_TIMEOUT_MS must be between 1 and 120000");
  }

  return { host, port, timeoutMs };
}

export async function scanUploadedBuffer(
  buffer: Buffer,
  connection: ClamAvConnection | null = getClamAvConnection()
): Promise<AntivirusScanStatus> {
  if (!connection) return "skipped";
  if (buffer.length === 0) {
    throw new ClamAvScanError("Cannot scan an empty upload");
  }

  return scanWithConnection(buffer, connection);
}

function scanWithConnection(
  buffer: Buffer,
  connection: ClamAvConnection
): Promise<"clean" | "flagged"> {
  return new Promise((resolve, reject) => {
    let socket: Socket;
    try {
      socket = createConnection({
        host: connection.host,
        port: connection.port,
      });
    } catch {
      reject(new ClamAvScanError("Unable to connect to the ClamAV service"));
      return;
    }

    let settled = false;
    let response = Buffer.alloc(0);
    const timer = setTimeout(() => {
      fail(new ClamAvScanError("ClamAV scan timed out"));
    }, connection.timeoutMs);

    const finish = (status: "clean" | "flagged") => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      resolve(status);
    };

    const fail = (error: ClamAvScanError) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      reject(error);
    };

    socket.setNoDelay(true);
    socket.on("connect", () => {
      void sendInstream(socket, buffer).catch(() => {
        fail(new ClamAvScanError("Failed to send upload to the ClamAV service"));
      });
    });

    socket.on("data", (chunk: Buffer) => {
      response = Buffer.concat([response, chunk]);
      if (response.length > MAX_RESPONSE_BYTES) {
        fail(new ClamAvScanError("ClamAV returned an oversized response"));
        return;
      }

      const terminator = response.indexOf(0);
      if (terminator < 0) return;

      const message = response.subarray(0, terminator).toString("utf8").trim();
      const result = message.replace(/^stream:\s*/i, "");
      if (/^OK$/i.test(result)) {
        finish("clean");
      } else if (/^.+\s+FOUND$/i.test(result)) {
        finish("flagged");
      } else {
        fail(new ClamAvScanError("ClamAV did not return a valid scan result"));
      }
    });

    socket.on("error", () => {
      fail(new ClamAvScanError("Unable to connect to the ClamAV service"));
    });
    socket.on("end", () => {
      fail(new ClamAvScanError("ClamAV closed the connection without a scan result"));
    });
    socket.on("close", () => {
      fail(new ClamAvScanError("ClamAV closed the connection without a scan result"));
    });
  });
}

async function sendInstream(socket: Socket, buffer: Buffer): Promise<void> {
  await writeSocket(socket, Buffer.from("zINSTREAM\0", "ascii"));

  for (let offset = 0; offset < buffer.length; offset += STREAM_CHUNK_BYTES) {
    const chunk = buffer.subarray(offset, offset + STREAM_CHUNK_BYTES);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(chunk.length);
    await writeSocket(socket, length);
    await writeSocket(socket, chunk);
  }

  await writeSocket(socket, Buffer.alloc(4));
}

function writeSocket(socket: Socket, buffer: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.write(buffer, (error?: Error | null) => {
      if (error) reject(error);
      else resolve();
    });
  });
}
