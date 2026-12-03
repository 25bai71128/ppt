import { createServer, type AddressInfo, type Socket } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  ClamAvScanError,
  getClamAvConnection,
  scanUploadedBuffer,
  type ClamAvConnection,
} from "@/lib/uploads/clamav";

const servers: ReturnType<typeof createServer>[] = [];
const socketsByServer = new WeakMap<ReturnType<typeof createServer>, Set<Socket>>();

async function closeServer(server: ReturnType<typeof createServer>): Promise<void> {
  for (const socket of socketsByServer.get(server) ?? []) {
    socket.destroy();
  }
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map(closeServer));
});

function closesWithin(closePromise: Promise<void>, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), timeoutMs);
    closePromise.then(() => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

function parseInstreamRequest(buffer: Buffer): Buffer | null {
  const commandEnd = buffer.indexOf(0);
  if (commandEnd < 0 || buffer.subarray(0, commandEnd).toString("ascii") !== "zINSTREAM") {
    return null;
  }

  const chunks: Buffer[] = [];
  let offset = commandEnd + 1;
  while (offset + 4 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    offset += 4;
    if (length === 0) return Buffer.concat(chunks);
    if (offset + length > buffer.length) return null;
    chunks.push(buffer.subarray(offset, offset + length));
    offset += length;
  }
  return null;
}

async function startFakeClamAv(
  reply: string | null,
  timeoutMs = 500
): Promise<{
  connection: ClamAvConnection;
  uploaded: () => Buffer | null;
  acceptedSocket: () => Socket | null;
  peerClosed: () => Promise<void>;
  close: () => Promise<void>;
}> {
  let uploaded: Buffer | null = null;
  let acceptedSocket: Socket | null = null;
  let resolvePeerClosed: () => void = () => {};
  const peerClosed = new Promise<void>((resolve) => {
    resolvePeerClosed = resolve;
  });
  const sockets = new Set<Socket>();
  const server = createServer((socket) => {
    acceptedSocket = socket;
    sockets.add(socket);
    socket.once("close", () => {
      sockets.delete(socket);
      resolvePeerClosed();
    });

    let request = Buffer.alloc(0);
    socket.on("data", (chunk) => {
      request = Buffer.concat([request, chunk]);
      uploaded = parseInstreamRequest(request);
      if (uploaded && reply) socket.end(`${reply}\0`);
    });
  });
  servers.push(server);
  socketsByServer.set(server, sockets);

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address() as AddressInfo;

  return {
    connection: {
      host: "127.0.0.1",
      port: address.port,
      timeoutMs,
    },
    uploaded: () => uploaded,
    acceptedSocket: () => acceptedSocket,
    peerClosed: () => peerClosed,
    close: async () => {
      const index = servers.indexOf(server);
      if (index >= 0) servers.splice(index, 1);
      await closeServer(server);
    },
  };
}

describe("ClamAV upload scanning", () => {
  it("skips only when scanner configuration is absent and rejects partial configuration", async () => {
    expect(getClamAvConnection({})).toBeNull();
    await expect(
      scanUploadedBuffer(Buffer.from("sample"), null)
    ).resolves.toBe("skipped");
    expect(() =>
      getClamAvConnection({ CLAMAV_HOST: "127.0.0.1" })
    ).toThrow(ClamAvScanError);
    expect(() =>
      getClamAvConnection({
        CLAMAV_HOST: "127.0.0.1",
        CLAMAV_PORT: "3310",
        CLAMAV_TIMEOUT_MS: "0",
      })
    ).toThrow(ClamAvScanError);
  });

  it("sends a framed INSTREAM buffer and maps an OK result to clean", async () => {
    const daemon = await startFakeClamAv("stream: OK");
    const buffer = Buffer.from("test upload payload");

    await expect(scanUploadedBuffer(buffer, daemon.connection)).resolves.toBe("clean");
    expect(daemon.uploaded()).toEqual(buffer);
  });

  it("maps a malware FOUND response to flagged", async () => {
    const daemon = await startFakeClamAv("stream: Eicar-Test-Signature FOUND");

    await expect(
      scanUploadedBuffer(Buffer.from("infected sample"), daemon.connection)
    ).resolves.toBe("flagged");
  });

  it("fails closed on daemon errors and timeouts", async () => {
    const errorDaemon = await startFakeClamAv("stream: INSTREAM size limit exceeded. ERROR");
    await expect(
      scanUploadedBuffer(Buffer.from("sample"), errorDaemon.connection)
    ).rejects.toBeInstanceOf(ClamAvScanError);

    const timeoutDaemon = await startFakeClamAv(null, 100);
    await expect(
      scanUploadedBuffer(Buffer.from("sample"), timeoutDaemon.connection)
    ).rejects.toThrow("timed out");
    expect(timeoutDaemon.acceptedSocket()).not.toBeNull();
    await expect(closesWithin(timeoutDaemon.peerClosed(), 500)).resolves.toBe(true);
  });

  it("fails closed when the ClamAV connection is refused", async () => {
    const daemon = await startFakeClamAv(null);
    await daemon.close();

    await expect(
      scanUploadedBuffer(Buffer.from("sample"), daemon.connection)
    ).rejects.toBeInstanceOf(ClamAvScanError);
  });
});
