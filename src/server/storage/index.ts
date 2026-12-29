import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { prisma } from "@/server/db";

/**
 * File storage. Uses an S3-compatible bucket when S3_BUCKET is set; otherwise keeps the bytes in
 * Postgres (DocumentVersion.data), which works on Vercel with no extra service.
 */
export const MAX_UPLOAD_BYTES = Number(process.env.MAX_UPLOAD_MB ?? 4) * 1024 * 1024;

export const ALLOWED_TYPES: Record<string, string> = {
  "application/pdf": "PDF",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "XLSX",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PPTX",
  "image/png": "PNG",
  "image/jpeg": "JPG",
  "image/webp": "WEBP",
  "image/gif": "GIF",
  "text/plain": "TXT",
  "text/markdown": "MD",
  "text/csv": "CSV",
};

const EXT_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif",
  txt: "text/plain", md: "text/markdown", csv: "text/csv",
};

/** Magic-byte check so a renamed executable can't pass as a PDF or image. */
function sniff(buf: Buffer): string | null {
  const h = buf.subarray(0, 8);
  if (h.subarray(0, 5).toString() === "%PDF-") return "pdf";
  if (h[0] === 0x89 && h.subarray(1, 4).toString() === "PNG") return "png";
  if (h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff) return "jpeg";
  if (h.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return "webp";
  if (h.subarray(0, 3).toString() === "GIF") return "gif";
  if (h[0] === 0x50 && h[1] === 0x4b && h[2] === 0x03 && h[3] === 0x04) return "zip"; // docx/xlsx/pptx
  return null;
}

export type CheckedFile = { buffer: Buffer; mimeType: string; label: string; checksum: string };

export function checkFile(name: string, declared: string, buffer: Buffer): CheckedFile {
  if (buffer.length === 0) throw new Error(`${name} is empty.`);
  if (buffer.length > MAX_UPLOAD_BYTES) throw new Error(`${name} is larger than ${Math.round(MAX_UPLOAD_BYTES / 1048576)} MB.`);
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const mimeType = EXT_TYPES[ext] ?? declared;
  const label = ALLOWED_TYPES[mimeType];
  if (!label) throw new Error(`${name}: this file type isn't supported.`);
  const kind = sniff(buffer);
  const textual = mimeType.startsWith("text/");
  const ok =
    textual ? kind === null && !buffer.subarray(0, 4096).includes(0) :
    mimeType === "application/pdf" ? kind === "pdf" :
    mimeType.startsWith("image/") ? kind !== null && kind !== "zip" && kind !== "pdf" :
    kind === "zip";
  if (!ok) throw new Error(`${name} doesn't look like a real ${label} file.`);
  return { buffer, mimeType, label, checksum: createHash("sha256").update(buffer).digest("hex") };
}

let s3: S3Client | null = null;
function client() {
  if (!process.env.S3_BUCKET) return null;
  s3 ??= new S3Client({
    region: process.env.S3_REGION ?? "auto",
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: !!process.env.S3_ENDPOINT,
    credentials: process.env.S3_ACCESS_KEY ? { accessKeyId: process.env.S3_ACCESS_KEY, secretAccessKey: process.env.S3_SECRET_KEY ?? "" } : undefined,
  });
  return s3;
}

/** Stores bytes and returns the storage key plus, for the DB backend, the bytes to save on the row. */
export async function putFile(projectId: string, fileName: string, file: CheckedFile) {
  const c = client();
  if (!c) return { storageKey: `db:${randomUUID()}`, data: file.buffer };
  const key = `projects/${projectId}/${randomUUID()}/${fileName.replace(/[^\w.\- ]+/g, "_")}`;
  await c.send(new PutObjectCommand({ Bucket: process.env.S3_BUCKET!, Key: key, Body: file.buffer, ContentType: file.mimeType }));
  return { storageKey: key, data: null };
}

export async function getFileBytes(versionId: string): Promise<Buffer> {
  return readStored(await prisma.documentVersion.findUniqueOrThrow({ where: { id: versionId }, select: { storageKey: true, data: true } }));
}

/** Bytes for any row saved with putFile, wherever they live. */
export async function readStored(v: { storageKey: string; data: Uint8Array | null }): Promise<Buffer> {
  if (v.storageKey.startsWith("db:")) return Buffer.from(v.data ?? []);
  const c = client();
  if (!c) throw new Error("File storage is not configured.");
  const res = await c.send(new GetObjectCommand({ Bucket: process.env.S3_BUCKET!, Key: v.storageKey }));
  return Buffer.from(await res.Body!.transformToByteArray());
}
