import "server-only";
import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";

function key() {
  const raw = process.env.ENCRYPTION_KEY || process.env.AUTH_SECRET;
  if (!raw) throw new Error("ENCRYPTION_KEY is not set");
  return createHash("sha256").update(raw).digest(); // 32 bytes
}

/** AES-256-GCM; output is iv.tag.ciphertext in base64url. */
export function encrypt(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64url")).join(".");
}

export function decrypt(payload: string) {
  const [iv, tag, enc] = payload.split(".").map((p) => Buffer.from(p, "base64url"));
  const d = createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}

export function mask(token: string) {
  return token.length <= 8 ? "••••" : `${token.slice(0, 4)}••••${token.slice(-4)}`;
}
