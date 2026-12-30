import "server-only";
import sharp from "sharp";
import { AccessError } from "@/server/rbac/access";
import { checkFile, MAX_UPLOAD_BYTES } from "@/server/storage";

/** Checks an uploaded image (type, size, that it really decodes) and measures it. */
export async function readImage(f: FormDataEntryValue | null) {
  if (!(f instanceof File)) throw new Error("Choose an image.");
  if (f.size > MAX_UPLOAD_BYTES) throw new Error(`${f.name} is larger than ${Math.round(MAX_UPLOAD_BYTES / 1048576)} MB.`);
  const checked = checkFile(f.name, f.type, Buffer.from(await f.arrayBuffer()));
  if (!checked.mimeType.startsWith("image/")) throw new Error("Use a PNG, JPG, WebP or GIF image.");
  const img = sharp(checked.buffer, { limitInputPixels: 80_000_000 });
  try {
    const m = await img.metadata();
    const thumb = await img.resize({ width: 640, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
    return { name: f.name, checked, width: m.width, height: m.height, thumb };
  } catch {
    throw new Error(`${f.name} couldn't be read as an image.`);
  }
}

/** A stored image. Its bytes never change once saved, so browsers can keep it. */
export function imageResponse(bytes: Uint8Array, mimeType: string) {
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": mimeType, "Content-Length": String(bytes.length), "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox; default-src 'none'",
    },
  });
}

export const imageError = (e: unknown) => new Response(e instanceof AccessError ? "Forbidden" : "Not found", { status: e instanceof AccessError ? 403 : 404 });
