import "server-only";

const MAX_CHARS = 200_000;

/** Plain text from an uploaded file, for search and the AI assistant. Never throws. */
export async function extractText(buffer: Buffer, mimeType: string): Promise<string | null> {
  try {
    let text: string | null = null;
    if (mimeType === "application/pdf") {
      const { extractText: pdf, getDocumentProxy } = await import("unpdf");
      const doc = await getDocumentProxy(new Uint8Array(buffer));
      const { text: pages } = await pdf(doc, { mergePages: true });
      text = pages as unknown as string;
    } else if (mimeType.endsWith("wordprocessingml.document")) {
      const mammoth = await import("mammoth");
      text = (await mammoth.extractRawText({ buffer })).value;
    } else if (mimeType.endsWith("spreadsheetml.sheet")) {
      const { default: ExcelJS } = await import("exceljs");
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buffer as unknown as ArrayBuffer);
      const out: string[] = [];
      wb.eachSheet((ws) => {
        out.push(`# ${ws.name}`);
        ws.eachRow((row) => out.push((row.values as unknown[]).slice(1).map((v) => (v == null ? "" : typeof v === "object" && "text" in (v as object) ? (v as { text: string }).text : String(v))).join("\t")));
      });
      text = out.join("\n");
    } else if (mimeType.endsWith("presentationml.presentation")) {
      const { default: JSZip } = await import("jszip");
      const zip = await JSZip.loadAsync(buffer);
      const slides = Object.keys(zip.files)
        .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
        .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
      const out: string[] = [];
      for (const [i, n] of slides.entries()) {
        const xml = await zip.files[n].async("string");
        const runs = [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]);
        out.push(`Slide ${i + 1}: ${decodeXml(runs.join(" "))}`);
      }
      text = out.join("\n");
    } else if (mimeType.startsWith("text/")) {
      text = buffer.toString("utf8");
    }
    if (!text) return null;
    text = text.replace(/\u0000/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    return text.slice(0, MAX_CHARS) || null;
  } catch (e) {
    console.warn("Text extraction failed:", e instanceof Error ? e.message : e);
    return null;
  }
}

function decodeXml(s: string) {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}
