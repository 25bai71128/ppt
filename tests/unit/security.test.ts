import { describe, expect, it } from "vitest";
import { csvCell, buildDecisionsCsv } from "@/lib/security/csv";
import { sanitizeNextPath } from "@/lib/security/redirect";
import { renderSafeMarkdown } from "@/lib/security/markdown";
import { sanitizeFilename } from "@/lib/uploads/filename";
import { validateUploadedFile } from "@/lib/uploads/validators";
import { createTeamSchema, uploadIntentSchema } from "@/lib/schemas";
import { DEFAULT_EVENT_TIME_ZONE, formatEventTime, isSupportedTimeZone } from "@/lib/time";

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// Minimal stored-entry ZIP builder for testing PPTX validation without external fixtures
function buildTestZip(
  entries: Array<{ name: string; content: Buffer; compressedOverride?: Buffer; method?: number }>,
  prefix: Buffer<ArrayBufferLike> = Buffer.alloc(0)
): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = prefix.length;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const crc = crc32(entry.content) >>> 0;
    const method = entry.method ?? 0;
    const payload = entry.compressedOverride ?? entry.content;

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(entry.content.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    localParts.push(local, payload);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(entry.content.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    centralParts.push(central);
    offset += local.length + payload.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([prefix, ...localParts, centralBuf, eocd]);
}

function buildTestPdf(catalogEntries = ""): Buffer {
  const objects = [
    `1 0 obj\n<< /Type /Catalog /Pages 2 0 R ${catalogEntries} >>\nendobj\n`,
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> >>\nendobj\n",
  ];
  let content = "%PDF-1.4\n";
  const offsets = [0];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(content, "latin1"));
    content += object;
  }

  const xrefOffset = Buffer.byteLength(content, "latin1");
  content += "xref\n0 4\n0000000000 65535 f \n";
  for (const offset of offsets.slice(1)) {
    content += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  content += `trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(content, "latin1");
}

function pptxStructureEntries() {
  return [
    {
      name: "[Content_Types].xml",
      content: Buffer.from(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/></Types>'
      ),
    },
    {
      name: "ppt/presentation.xml",
      content: Buffer.from(
        '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldIdLst><p:sldId id="256" r:id="rId1" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/></p:sldIdLst></p:presentation>'
      ),
    },
  ];
}

describe("Event timezone validation", () => {
  it("falls back to the default timezone when a setting is invalid", () => {
    const date = "2026-12-01T00:00:00.000Z";
    expect(isSupportedTimeZone("Asia/Kolkata")).toBe(true);
    expect(isSupportedTimeZone("Not/AZone")).toBe(false);
    expect(isSupportedTimeZone(false)).toBe(false);
    expect(formatEventTime(date, "Not/AZone")).toBe(
      formatEventTime(date, DEFAULT_EVENT_TIME_ZONE)
    );
  });
});

describe("Portable ZIP CRC32 helper", () => {
  it("matches the standard CRC32 value", () => {
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
  });
});

describe("CSV export security (§9.3)", () => {
  it("neutralises spreadsheet formulas including leading whitespace/tabs", () => {
    expect(csvCell("=CMD()")).toBe(`"'=CMD()"`);
    expect(csvCell("  +1+1")).toBe(`"'  +1+1"`);
    expect(csvCell("\t-2+3")).toBe(`"'\t-2+3"`);
    expect(csvCell("@SUM(A1)")).toBe(`"'@SUM(A1)"`);
    expect(csvCell('Team "Alpha"')).toBe(`"Team ""Alpha"""`);
  });

  it("produces UTF-8 BOM, CRLF endings, and fixed 3-column header", () => {
    const csv = buildDecisionsCsv([
      { team_name: "Alpha", leader_email: "a@example.com", decision: "selected" },
    ]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"team_name","leader_email","decision"\r\n');
    expect(csv).toContain('"Alpha","a@example.com","selected"\r\n');
  });
});

describe("Open redirect protection (QA-45)", () => {
  it("allows safe relative paths and rejects external or protocol-relative redirects", () => {
    expect(sanitizeNextPath("/dashboard")).toBe("/dashboard");
    expect(sanitizeNextPath("/problem-statements/ai-1")).toBe("/problem-statements/ai-1");
    expect(sanitizeNextPath("https://evil.com")).toBe("/dashboard");
    expect(sanitizeNextPath("//evil.com")).toBe("/dashboard");
    expect(sanitizeNextPath("/\\evil.com")).toBe("/dashboard");
    expect(sanitizeNextPath("/%2f%2fevil.com")).toBe("/dashboard");
    expect(sanitizeNextPath("javascript:alert(1)")).toBe("/dashboard");
    expect(sanitizeNextPath(undefined)).toBe("/dashboard");
  });
});

describe("Filename sanitization (QA-34)", () => {
  it("strips path traversal, CRLF, and bidi overrides", () => {
    expect(sanitizeFilename("../../etc/passwd")).not.toContain("..");
    expect(sanitizeFilename("deck\r\nEvil: 1.pdf")).toBe("deckEvil: 1.pdf");
    expect(sanitizeFilename("test\u202Egpj.pptx")).toBe("testgpj.pptx");
    const longName = "a".repeat(200) + ".pptx";
    const sanitized = sanitizeFilename(longName);
    expect(sanitized.length).toBeLessThanOrEqual(150);
    expect(sanitized.endsWith(".pptx")).toBe(true);

    expect(sanitizeFilename("😀".repeat(80) + ".pptx")).toBe(
      "😀".repeat(72) + ".pptx"
    );
    expect(sanitizeFilename("😀".repeat(80))).toBe("😀".repeat(75));
  });
});

describe("Markdown XSS sanitization (QA-47)", () => {
  it("neutralises raw scripts, onerror images, and javascript links", () => {
    const html = renderSafeMarkdown(
      `# Title\n\n<script>alert(1)</script>\n\n![img](https://evil.com/x.png)\n\n[bad](javascript:alert(1)) [good](https://example.com)`
    );
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("javascript:");
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('rel="noopener noreferrer"');
  });
});

describe("Strict Zod schemas (§10)", () => {
  it("rejects unknown fields such as client-injected role", () => {
    const parsed = uploadIntentSchema.safeParse({
      size_bytes: 1024,
      ext: "pdf",
      team_id: "00000000-0000-0000-0000-000000000000",
    });
    expect(parsed.success).toBe(false);

    const teamParsed = createTeamSchema.safeParse({
      team_name: "Alpha",
      consent_confirmed: true,
      role: "admin",
      members: [
        {
          full_name: "Alice",
          email: "a@example.com",
          is_leader: true,
          declares_girl: true,
        },
        {
          full_name: "Bob",
          email: "b@example.com",
          is_leader: false,
          declares_girl: false,
        },
      ],
    });
    expect(teamParsed.success).toBe(false);
  });
});

describe("File structural validators (QA-30..QA-33)", () => {
  it("accepts a clean PDF and rejects active/encrypted PDFs", async () => {
    const cleanPdf = buildTestPdf();
    const okRes = await validateUploadedFile(cleanPdf, "pdf", 26214400);
    expect(okRes.ok).toBe(true);

    for (const token of ["/JavaScript", "/JS", "/Launch", "/EmbeddedFile", "/OpenAction", "/Encrypt"]) {
      const badPdf = buildTestPdf(`${token} true`);
      const res = await validateUploadedFile(badPdf, "pdf", 26214400);
      expect(res.ok).toBe(false);
    }

    expect(
      (await validateUploadedFile(Buffer.from("%PDF-1.4\nnot a PDF document"), "pdf", 26214400)).ok
    ).toBe(false);
    expect(
      (await validateUploadedFile(cleanPdf.subarray(0, cleanPdf.length - 20), "pdf", 26214400)).ok
    ).toBe(false);

    const pdfZipPolyglot = buildTestZip(
      [{ name: "payload.bin", content: Buffer.from("payload") }],
      cleanPdf
    );
    expect((await validateUploadedFile(pdfZipPolyglot, "pdf", 26214400)).ok).toBe(false);
  });

  it("rejects extension/content mismatch (QA-33)", async () => {
    const pdfBytes = buildTestPdf();
    const res1 = await validateUploadedFile(pdfBytes, "pptx", 26214400);
    expect(res1.ok).toBe(false);

    const zipBytes = buildTestZip([
      { name: "[Content_Types].xml", content: Buffer.from("<Types/>") },
      { name: "ppt/presentation.xml", content: Buffer.from("<p:presentation/>") },
    ]);
    const res2 = await validateUploadedFile(zipBytes, "pdf", 26214400);
    expect(res2.ok).toBe(false);
  });

  it("accepts a valid PPTX and rejects macros, executables, and unsafe external rels (QA-31)", async () => {
    const validPptx = buildTestZip([
      ...pptxStructureEntries(),
      {
        name: "ppt/_rels/presentation.xml.rels",
        content: Buffer.from(
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship TargetMode="External" Target="https://example.com"/></Relationships>'
        ),
      },
    ]);
    expect((await validateUploadedFile(validPptx, "pptx", 26214400)).ok).toBe(true);

    const pptxPdfPolyglot = buildTestZip([
      ...pptxStructureEntries(),
      { name: "ppt/media/payload.bin", content: buildTestPdf() },
    ]);
    expect((await validateUploadedFile(pptxPdfPolyglot, "pptx", 26214400)).ok).toBe(false);

    const macroPptx = buildTestZip([
      ...pptxStructureEntries(),
      { name: "ppt/vbaProject.bin", content: Buffer.from("VBA") },
    ]);
    expect((await validateUploadedFile(macroPptx, "pptx", 26214400)).ok).toBe(false);

    const uncRelPptx = buildTestZip([
      ...pptxStructureEntries(),
      {
        name: "ppt/_rels/presentation.xml.rels",
        content: Buffer.from(
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship TargetMode="External" Target="\\\\attacker\\share\\leak.pptx"/></Relationships>'
        ),
      },
    ]);
    expect((await validateUploadedFile(uncRelPptx, "pptx", 26214400)).ok).toBe(false);

    const fileRelPptx = buildTestZip([
      ...pptxStructureEntries(),
      {
        name: "ppt/_rels/presentation.xml.rels",
        content: Buffer.from(
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship TargetMode="External" Target="file:///etc/passwd"/></Relationships>'
        ),
      },
    ]);
    expect((await validateUploadedFile(fileRelPptx, "pptx", 26214400)).ok).toBe(false);

    const encodedTargetModePptx = buildTestZip([
      ...pptxStructureEntries(),
      {
        name: "ppt/_rels/presentation.xml.rels",
        content: Buffer.from(
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship TargetMode="&#x45;xternal" Target="file:///etc/passwd"/></Relationships>'
        ),
      },
    ]);
    expect((await validateUploadedFile(encodedTargetModePptx, "pptx", 26214400)).ok).toBe(false);

    const malformedRelsPptx = buildTestZip([
      ...pptxStructureEntries(),
      {
        name: "ppt/_rels/presentation.xml.rels",
        content: Buffer.from(
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship TargetMode="External" Target="https://example.com"></Relationships>'
        ),
      },
    ]);
    expect((await validateUploadedFile(malformedRelsPptx, "pptx", 26214400)).ok).toBe(false);

    const malformedStructure = buildTestZip([
      {
        name: "[Content_Types].xml",
        content: Buffer.from("<Types/>"),
      },
      {
        name: "ppt/presentation.xml",
        content: Buffer.from("<p:presentation/>"),
      },
    ]);
    expect((await validateUploadedFile(malformedStructure, "pptx", 26214400)).ok).toBe(false);
  });

  it("rejects PPTX exceeding 2000 entries (QA-30)", async () => {
    const entries = [
      { name: "[Content_Types].xml", content: Buffer.from("<Types/>") },
      { name: "ppt/presentation.xml", content: Buffer.from("<p:presentation/>") },
    ];
    for (let i = 0; i < 2005; i++) {
      entries.push({ name: `ppt/slides/slide${i}.xml`, content: Buffer.from("<s/>") });
    }
    const hugeEntriesZip = buildTestZip(entries);
    const res = await validateUploadedFile(hugeEntriesZip, "pptx", 26214400);
    expect(res.ok).toBe(false);
  });
});
