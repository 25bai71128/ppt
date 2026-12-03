import { createHash } from "crypto";
import { SaxesParser, type SaxesTagNS } from "saxes";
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
const MAX_PPTX_STRUCTURE_BYTES = 5 * 1024 * 1024;
const MAX_PDF_PAGES = 500;
const RELATIONSHIPS_NAMESPACE =
  "http://schemas.openxmlformats.org/package/2006/relationships";
const CONTENT_TYPES_NAMESPACE =
  "http://schemas.openxmlformats.org/package/2006/content-types";
const PRESENTATION_NAMESPACES = new Set([
  "http://schemas.openxmlformats.org/presentationml/2006/main",
  "http://purl.oclc.org/ooxml/presentationml/main",
]);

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

type PdfInspection =
  | { parseable: false }
  | { parseable: true; reason?: string };

async function inspectPdfBuffer(buf: Buffer): Promise<PdfInspection> {
  type PdfLoadingTask = ReturnType<
    typeof import("pdfjs-dist/legacy/build/pdf.mjs")["getDocument"]
  >;
  let loadingTask: PdfLoadingTask | undefined;
  let document: Awaited<PdfLoadingTask["promise"]> | undefined;

  try {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buf),
      isEvalSupported: false,
      useSystemFonts: false,
    });
    document = await loadingTask.promise;

    if (document.numPages < 1 || document.numPages > MAX_PDF_PAGES) {
      return {
        parseable: true,
        reason: "PDF page count is outside the supported range",
      };
    }

    const [openAction, attachments, jsActions] = await Promise.all([
      document.getOpenAction(),
      document.getAttachments(),
      document.getJSActions(),
    ]);
    if (openAction) {
      return { parseable: true, reason: "PDF contains a forbidden open action" };
    }
    if (attachments && Object.keys(attachments).length > 0) {
      return { parseable: true, reason: "PDF contains an embedded file" };
    }
    if (jsActions && Object.keys(jsActions).length > 0) {
      return { parseable: true, reason: "PDF contains JavaScript" };
    }

    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const annotations = await page.getAnnotations({ intent: "any" });
      if (
        annotations.some(
          (annotation) =>
            typeof annotation === "object" &&
            annotation !== null &&
            "actions" in annotation &&
            typeof annotation.actions === "object" &&
            annotation.actions !== null &&
            Object.keys(annotation.actions).length > 0
        )
      ) {
        return { parseable: true, reason: "PDF contains an active annotation action" };
      }
    }

    return { parseable: true };
  } catch {
    return { parseable: false };
  } finally {
    if (document) {
      await document.destroy();
    } else if (loadingTask) {
      await loadingTask.destroy();
    }
  }
}

async function validatePdfBuffer(
  buf: Buffer,
  requirePdfHeader = true,
  requireFinalEof = requirePdfHeader
): Promise<
  | { ok: true; parseable: true }
  | { ok: false; reason: string; parseable: boolean }
> {
  if (requirePdfHeader && !isPdfMagic(buf)) {
    return {
      ok: false,
      reason: "File does not have a valid %PDF- signature",
      parseable: false,
    };
  }

  const inspection = await inspectPdfBuffer(buf);
  if (!inspection.parseable) {
    return {
      ok: false,
      reason: "File does not contain a complete, parseable PDF document",
      parseable: false,
    };
  }
  if (inspection.reason) {
    return { ok: false, reason: inspection.reason, parseable: true };
  }

  const latin1 = buf.toString("latin1");
  const eofIndex = latin1.lastIndexOf("%%EOF");
  const trailer = eofIndex < 0 ? "" : latin1.slice(0, eofIndex);
  if (
    eofIndex < 0 ||
    !/startxref\s+\d+\s*$/.test(trailer) ||
    (requireFinalEof && !/^[\x00\t\n\f\r ]*$/.test(latin1.slice(eofIndex + 5)))
  ) {
    return {
      ok: false,
      reason: "PDF is missing a complete cross-reference trailer",
      parseable: false,
    };
  }

  const decodedNames = latin1.replace(
    /#([0-9a-f]{2})/gi,
    (_match, hex: string) => String.fromCharCode(Number.parseInt(hex, 16))
  );
  FORBIDDEN_PDF_TOKENS.lastIndex = 0;
  const match = FORBIDDEN_PDF_TOKENS.exec(decodedNames);
  if (match) {
    return {
      ok: false,
      reason: `PDF contains forbidden feature (${match[0]})`,
      parseable: true,
    };
  }

  return { ok: true, parseable: true };
}

function inspectRelsXml(xml: string): string | null {
  const parser = new SaxesParser({ xmlns: true });
  let parseFailed = false;
  let rootSeen = false;
  let rootValid = false;
  let violation: string | null = null;

  parser.on("error", () => {
    parseFailed = true;
  });
  parser.on("opentag", (node: SaxesTagNS) => {
    if (!rootSeen) {
      rootSeen = true;
      rootValid =
        node.local === "Relationships" && node.uri === RELATIONSHIPS_NAMESPACE;
    }
    if (
      node.local !== "Relationship" ||
      node.uri !== RELATIONSHIPS_NAMESPACE ||
      violation
    ) {
      return;
    }

    const targetMode = node.attributes.TargetMode?.value.trim().toLowerCase();
    if (targetMode !== "external") {
      return;
    }

    const target = node.attributes.Target?.value.trim() ?? "";
    const lowerTarget = target.toLowerCase();

    if (!target) {
      violation = "PPTX contains an empty external relationship target";
    } else if (lowerTarget.startsWith("file:")) {
      violation = "PPTX contains a forbidden file: external relationship";
    } else if (target.startsWith("\\\\")) {
      violation = "PPTX contains a forbidden UNC path external relationship";
    } else if (!lowerTarget.startsWith("https://")) {
      violation = "PPTX external relationships must use HTTPS URLs only";
    }
  });

  try {
    parser.write(xml).close();
  } catch {
    parseFailed = true;
  }

  if (parseFailed) {
    return "PPTX contains an invalid relationship descriptor";
  }
  if (!rootValid) {
    return "PPTX contains an invalid relationship descriptor";
  }
  return violation;
}

function inspectContentTypesXml(xml: string): string | null {
  const parser = new SaxesParser({ xmlns: true });
  let parseFailed = false;
  let depth = 0;
  let rootValid = false;
  let hasPresentationType = false;

  parser.on("error", () => {
    parseFailed = true;
  });
  parser.on("opentag", (node: SaxesTagNS) => {
    if (depth === 0) {
      rootValid =
        node.local === "Types" && node.uri === CONTENT_TYPES_NAMESPACE;
    } else if (
      depth === 1 &&
      rootValid &&
      node.local === "Override" &&
      node.uri === CONTENT_TYPES_NAMESPACE
    ) {
      const partName = node.attributes.PartName?.value;
      const contentType = node.attributes.ContentType?.value;
      if (
        partName === "/ppt/presentation.xml" &&
        typeof contentType === "string" &&
        contentType.endsWith("presentation.main+xml")
      ) {
        hasPresentationType = true;
      }
    }
    depth += 1;
  });
  parser.on("closetag", () => {
    depth -= 1;
  });

  try {
    parser.write(xml).close();
  } catch {
    parseFailed = true;
  }
  if (parseFailed || !rootValid || !hasPresentationType) {
    return "PPTX contains invalid content-types metadata";
  }
  return null;
}

function inspectPresentationXml(xml: string): string | null {
  const parser = new SaxesParser({ xmlns: true });
  let parseFailed = false;
  let depth = 0;
  let rootNamespace: string | null = null;
  let rootValid = false;
  let hasSlideList = false;
  let hasSlide = false;

  parser.on("error", () => {
    parseFailed = true;
  });
  parser.on("opentag", (node: SaxesTagNS) => {
    if (depth === 0) {
      rootValid =
        node.local === "presentation" &&
        PRESENTATION_NAMESPACES.has(node.uri);
      rootNamespace = node.uri;
    } else if (
      depth === 1 &&
      rootValid &&
      node.local === "sldIdLst" &&
      node.uri === rootNamespace
    ) {
      hasSlideList = true;
    } else if (
      depth === 2 &&
      hasSlideList &&
      node.local === "sldId" &&
      node.uri === rootNamespace
    ) {
      hasSlide = true;
    }
    depth += 1;
  });
  parser.on("closetag", () => {
    depth -= 1;
  });

  try {
    parser.write(xml).close();
  } catch {
    parseFailed = true;
  }
  if (parseFailed || !rootValid || !hasSlideList || !hasSlide) {
    return "PPTX contains an invalid or empty presentation structure";
  }
  return null;
}

function isZipArchive(buf: Buffer): Promise<boolean> {
  return new Promise((resolve) => {
    yauzl.fromBuffer(buf, { lazyEntries: true, autoClose: true }, (openErr, zipfile) => {
      if (openErr || !zipfile) {
        resolve(false);
        return;
      }

      let entryCount = 0;
      let finished = false;
      const finish = (isValid: boolean) => {
        if (finished) return;
        finished = true;
        try {
          zipfile.close();
        } catch {
          // Ignore close errors after the archive result is known.
        }
        resolve(isValid);
      };

      zipfile.on("error", () => finish(false));
      zipfile.on("end", () => finish(true));
      zipfile.on("entry", () => {
        entryCount += 1;
        if (entryCount > MAX_PPTX_ENTRIES) {
          finish(false);
          return;
        }
        zipfile.readEntry();
      });
      zipfile.readEntry();
    });
  });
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

        if (
          lowerName.endsWith("/vbaproject.bin") ||
          lowerName === "vbaproject.bin" ||
          FORBIDDEN_PPTX_EXT_RE.test(lowerName)
        ) {
          fail(`PPTX contains forbidden file (${normalizedName})`);
          return;
        }

        const isRelsEntry = lowerName.endsWith(".rels");
        const isContentTypesEntry = lowerName === "[content_types].xml";
        const isPresentationEntry = lowerName === "ppt/presentation.xml";
        if (isRelsEntry || isContentTypesEntry || isPresentationEntry) {
          const entryLimit = isRelsEntry
            ? MAX_RELS_ENTRY_BYTES
            : MAX_PPTX_STRUCTURE_BYTES;
          if (entry.uncompressedSize > entryLimit) {
            fail(
              isRelsEntry
                ? "PPTX relationship descriptor exceeds size limit"
                : "PPTX structure descriptor exceeds size limit"
            );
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
              if (streamedBytes > entryLimit) {
                readStream.destroy();
                fail(
                  isRelsEntry
                    ? "PPTX relationship descriptor exceeds size limit"
                    : "PPTX structure descriptor exceeds size limit"
                );
                return;
              }
              chunks.push(chunk);
            });

            readStream.on("error", () => fail("Error reading PPTX relationship descriptor"));
            readStream.on("end", () => {
              if (finished) return;
              const xml = Buffer.concat(chunks, streamedBytes).toString("utf8");
              const violation = isRelsEntry
                ? inspectRelsXml(xml)
                : isContentTypesEntry
                  ? inspectContentTypesXml(xml)
                  : inspectPresentationXml(xml);
              if (violation) {
                fail(violation);
                return;
              }
              if (isContentTypesEntry) hasContentTypes = true;
              if (isPresentationEntry) hasPresentationXml = true;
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
    const pdfCheck = await validatePdfBuffer(buffer);
    if (!pdfCheck.ok) {
      return { ok: false, reason: pdfCheck.reason };
    }
    if (await isZipArchive(buffer)) {
      return {
        ok: false,
        reason: "PDF also contains a valid ZIP interpretation",
      };
    }
  } else if (expectedExt === "pptx") {
    if (isPdfMagic(buffer)) {
      return { ok: false, reason: "PDF content uploaded with .pptx extension" };
    }
    const pptxCheck = await validatePptxBuffer(buffer);
    if (!pptxCheck.ok) {
      return pptxCheck;
    }
    const pdfCheck = await validatePdfBuffer(buffer, false, false);
    if (pdfCheck.ok || ("parseable" in pdfCheck && pdfCheck.parseable)) {
      return {
        ok: false,
        reason: "PPTX also contains a valid PDF interpretation",
      };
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
