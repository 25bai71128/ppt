import { createHash } from "crypto";
import yauzl from "yauzl";

export type SupportedExt = "pdf" | "pptx";

export type FileValidationResult =
  | {
      ok: true;
      detectedType: SupportedExt;
      sizeBytes: number;
      sha256: string;
    }
  | {
      ok: false;
      reason: string;
    };

const MAX_PPTX_ENTRIES = 2000;
const MAX_PPTX_UNCOMPRESSED_BYTES = 300 * 1024 * 1024; // 300 MB (§8.3)
const MAX_PPTX_COMPRESSION_RATIO = 100;
const MAX_RELS_ENTRY_BYTES = 2 * 1024 * 1024; // 2 MB cap per .rels XML

const FORBIDDEN_PDF_TOKENS =
  /\/(Encrypt|JavaScript|JS|Launch|EmbeddedFile|OpenAction)(?![A-Za-z0-9])/g;

const FORBIDDEN_PPTX_EXT_RE = /\.(exe|dll|js)$/i;

function isPdfMagic(buf: Buffer): boolean {
  return buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-";
}

function isZipMagic(buf: Buffer): boolean {
  return (
    buf.length >= 4 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    buf[2] === 0x03 &&
    buf[3] === 0x04
  );
}

function validatePdfBuffer(buf: Buffer): { ok: true } | { ok: false; reason: string } {
  if (!isPdfMagic(buf)) {
    return { ok: false, reason: "File does not have a valid %PDF- signature" };
  }

  // Scan Latin-1 representation for forbidden active/encrypted PDF dictionary keys
  const latin1 = buf.toString("latin1");
  FORBIDDEN_PDF_TOKENS.lastIndex = 0;
  const match = FORBIDDEN_PDF_TOKENS.exec(latin1);
  if (match) {
    return {
      ok: false,
      reason: `PDF contains forbidden feature (${match[0]})`,
    };
  }

  return { ok: true };
}

function inspectRelsXml(xml: string): string | null {
  const relTagRe = /<Relationship\b([^>]*)\/?>/gi;
  let tagMatch: RegExpExecArray | null;

  while ((tagMatch = relTagRe.exec(xml)) !== null) {
    const attrs = tagMatch[1] ?? "";
    const targetModeMatch = /\bTargetMode\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
    const targetMode = (targetModeMatch?.[1] ?? targetModeMatch?.[2] ?? "").trim();

    if (targetMode.toLowerCase() !== "external") {
      continue;
    }

    const targetMatch = /\bTarget\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
    const target = (targetMatch?.[1] ?? targetMatch?.[2] ?? "").trim();
    const lowerTarget = target.toLowerCase();

    if (!target) {
      return "PPTX contains an empty external relationship target";
    }
    if (lowerTarget.startsWith("file:")) {
      return "PPTX contains a forbidden file: external relationship";
    }
    if (target.startsWith("\\\\")) {
      return "PPTX contains a forbidden UNC path external relationship";
    }
    if (!lowerTarget.startsWith("https://")) {
      return "PPTX external relationships must use HTTPS URLs only";
    }
  }

  return null;
}

function validatePptxBuffer(buf: Buffer): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!isZipMagic(buf)) {
    return Promise.resolve({
      ok: false,
      reason: "File does not have a valid PPTX/ZIP signature",
    });
  }

  return new Promise((resolve) => {
    yauzl.fromBuffer(buf, { lazyEntries: true, autoClose: true }, (openErr, zipfile) => {
      if (openErr || !zipfile) {
        resolve({ ok: false, reason: "Invalid or corrupted PPTX archive" });
        return;
      }

      let finished = false;
      const fail = (reason: string) => {
        if (finished) return;
        finished = true;
        try {
          zipfile.close();
        } catch {
          // ignore
        }
        resolve({ ok: false, reason });
      };

      const succeed = () => {
        if (finished) return;
        finished = true;
        resolve({ ok: true });
      };

      let entryCount = 0;
      let totalUncompressed = 0;
      let hasContentTypes = false;
      let hasPresentationXml = false;

      zipfile.on("error", () => fail("Corrupted PPTX archive"));

      zipfile.on("entry", (entry) => {
        if (finished) return;
        entryCount += 1;
        if (entryCount > MAX_PPTX_ENTRIES) {
          fail("PPTX exceeds maximum allowed archive entries");
          return;
        }

        totalUncompressed += entry.uncompressedSize;
        if (totalUncompressed > MAX_PPTX_UNCOMPRESSED_BYTES) {
          fail("PPTX uncompressed size exceeds 300 MB limit");
          return;
        }

        if (entry.uncompressedSize > 1024) {
          const ratio =
            entry.compressedSize > 0
              ? entry.uncompressedSize / entry.compressedSize
              : Infinity;
          if (ratio > MAX_PPTX_COMPRESSION_RATIO) {
            fail("PPTX entry exceeds safe compression ratio");
            return;
          }
        }

        const totalRatio = totalUncompressed / Math.max(1, buf.length);
        if (totalUncompressed > 1024 * 1024 && totalRatio > MAX_PPTX_COMPRESSION_RATIO) {
          fail("PPTX archive exceeds safe compression ratio");
          return;
        }

        const normalizedName = entry.fileName.replace(/\\/g, "/");
        const lowerName = normalizedName.toLowerCase();

        if (lowerName === "[content_types].xml") {
          hasContentTypes = true;
        } else if (lowerName === "ppt/presentation.xml") {
          hasPresentationXml = true;
        }

        if (
          lowerName.endsWith("/vbaproject.bin") ||
          lowerName === "vbaproject.bin" ||
          FORBIDDEN_PPTX_EXT_RE.test(lowerName)
        ) {
          fail(`PPTX contains forbidden file (${normalizedName})`);
          return;
        }

        if (lowerName.endsWith(".rels")) {
          if (entry.uncompressedSize > MAX_RELS_ENTRY_BYTES) {
            fail("PPTX relationship descriptor exceeds size limit");
            return;
          }

          zipfile.openReadStream(entry, (streamErr, readStream) => {
            if (streamErr || !readStream) {
              fail("Unable to inspect PPTX relationship descriptor");
              return;
            }
            const chunks: Buffer[] = [];
            let streamedBytes = 0;

            readStream.on("data", (chunk: Buffer) => {
              streamedBytes += chunk.length;
              if (streamedBytes > MAX_RELS_ENTRY_BYTES) {
                readStream.destroy();
                fail("PPTX relationship descriptor exceeds size limit");
                return;
              }
              chunks.push(chunk);
            });

            readStream.on("error", () => fail("Error reading PPTX relationship descriptor"));
            readStream.on("end", () => {
              if (finished) return;
              const xml = Buffer.concat(chunks, streamedBytes).toString("utf8");
              const relViolation = inspectRelsXml(xml);
              if (relViolation) {
                fail(relViolation);
                return;
              }
              zipfile.readEntry();
            });
          });
          return;
        }

        zipfile.readEntry();
      });

      zipfile.on("end", () => {
        if (finished) return;
        if (!hasContentTypes || !hasPresentationXml) {
          fail("File is not a valid PPTX presentation");
          return;
        }
        succeed();
      });

      zipfile.readEntry();
    });
  });
}

export async function validateUploadedFile(
  buffer: Buffer,
  expectedExt: SupportedExt,
  maxBytes: number
): Promise<FileValidationResult> {
  if (buffer.length <= 0) {
    return { ok: false, reason: "Uploaded file is empty" };
  }
  if (buffer.length > maxBytes) {
    return { ok: false, reason: "Uploaded file exceeds maximum allowed size" };
  }

  // Reject extension/content mismatches and polyglot files explicitly (QA-33)
  if (expectedExt === "pdf") {
    if (isZipMagic(buffer)) {
      return { ok: false, reason: "ZIP/PPTX content uploaded with .pdf extension" };
    }
    const pdfCheck = validatePdfBuffer(buffer);
    if (!pdfCheck.ok) {
      return pdfCheck;
    }
  } else if (expectedExt === "pptx") {
    if (isPdfMagic(buffer)) {
      return { ok: false, reason: "PDF content uploaded with .pptx extension" };
    }
    const pptxCheck = await validatePptxBuffer(buffer);
    if (!pptxCheck.ok) {
      return pptxCheck;
    }
  } else {
    return { ok: false, reason: "Unsupported file type" };
  }

  const sha256 = createHash("sha256").update(buffer).digest("hex");
  return {
    ok: true,
    detectedType: expectedExt,
    sizeBytes: buffer.length,
    sha256,
  };
}
