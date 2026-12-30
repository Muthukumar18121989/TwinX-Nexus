const HOSTS = new Set(["viewer.diagrams.net", "app.diagrams.net", "embed.diagrams.net", "www.draw.io", "draw.io"]);

/** Only draw.io's own pages can be framed. */
export function isDrawioUrl(v: string) {
  try { const u = new URL(v); return u.protocol === "https:" && !u.username && !u.port && HOSTS.has(u.hostname); } catch { return false; }
}
