const KINDS = ["design", "file", "proto", "board", "slides", "deck"];

/** Parses a Figma link. Returns null for anything that isn't an https figma.com file URL. */
function parse(raw: string | null | undefined): URL | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || !["figma.com", "www.figma.com", "embed.figma.com"].includes(u.hostname)) return null;
    const [, kind, key] = u.pathname.split("/");
    return KINDS.includes(kind) && key ? u : null;
  } catch {
    return null;
  }
}

export const isFigmaUrl = (raw: string) => parse(raw) !== null;

/** Embed Kit 2.0 address for a Figma link (www → embed, plus the required embed-host). */
export function figmaEmbedUrl(raw: string | null | undefined): string | null {
  const u = parse(raw);
  if (!u) return null;
  u.hostname = "embed.figma.com";
  u.pathname = u.pathname.replace(/^\/file\//, "/design/");
  u.searchParams.set("embed-host", "twinx-nexus");
  return u.toString();
}
