import JSZip from "jszip";
import mammoth from "mammoth";

const MAX_TEXT_LENGTH = 100_000;

export type SupportedExt = "pdf" | "docx" | "pptx";

export function getSupportedExtension(filename: string): SupportedExt | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".docx")) return "docx";
  if (lower.endsWith(".pptx")) return "pptx";
  return null;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

async function extractPdf(buffer: Buffer): Promise<string> {
  const mod = (await import("pdf-parse")) as unknown as {
    PDFParse?: new (opts: { data: Buffer }) => {
      getText: () => Promise<{ text?: string }>;
      destroy?: () => Promise<void>;
    };
    default?: (data: Buffer) => Promise<{ text?: string }>;
  };

  if (typeof mod.PDFParse === "function") {
    const parser = new mod.PDFParse({ data: buffer });
    const result = await parser.getText();
    if (typeof parser.destroy === "function") {
      await parser.destroy();
    }
    return (result.text ?? "").trim();
  }

  if (typeof mod.default === "function") {
    const result = await mod.default(buffer);
    return (result.text ?? "").trim();
  }

  return "";
}


async function extractDocx(buffer: Buffer): Promise<string> {
  const result = await mammoth.extractRawText({ buffer });
  return (result.value ?? "").trim();
}

async function extractPptx(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => {
      const numA = Number(a.match(/slide(\d+)\.xml/)?.[1] ?? 0);
      const numB = Number(b.match(/slide(\d+)\.xml/)?.[1] ?? 0);
      return numA - numB;
    });

  const parts: string[] = [];

  for (const slidePath of slideFiles) {
    const xml = await zip.files[slidePath].async("string");
    const matches = xml.match(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g) ?? [];
    const slideText = matches
      .map((m) => decodeXmlEntities(m.replace(/<\/?a:t[^>]*>/g, "")))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    if (slideText) {
      const slideNum = slidePath.match(/slide(\d+)\.xml/)?.[1] ?? "?";
      parts.push(`[Slide ${slideNum}]\n${slideText}`);
    }
  }

  return parts.join("\n\n").trim();
}

export async function extractTextFromBuffer(
  buffer: Buffer,
  ext: SupportedExt
): Promise<string> {
  let raw = "";
  if (ext === "pdf") raw = await extractPdf(buffer);
  if (ext === "docx") raw = await extractDocx(buffer);
  if (ext === "pptx") raw = await extractPptx(buffer);

  return raw.slice(0, MAX_TEXT_LENGTH).trim();
}
