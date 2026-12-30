// Reads an OpenAPI 3 or Swagger 2 file (JSON or YAML) into the endpoints the API tracker stores.
import { parse } from "yaml";
import { METHODS, type Method } from "./labels";

export type ParsedApi = { method: Method; path: string; description: string | null; requestSchema: Json | null; responseSchema: Json | null };
export type ParsedSpec = { title: string; version: string; apis: ParsedApi[]; notes: string[] };
type Json = string | number | boolean | null | Json[] | { [k: string]: Json };
type Obj = { [k: string]: Json };

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const obj = (v: unknown): Obj => (isObj(v) ? v : {});
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const MAX_NODES = 4000; // per schema, so heavily nested definitions can't balloon

/** /assets/{id}, /assets/:id and /assets/{assetId}/ are the same endpoint. */
export const pathKey = (method: string, path: string) => `${method.toUpperCase()} ${path.replace(/\{[^}]*\}|:[\w-]+/g, "{}").replace(/\/+$/, "") || "/"}`;

export function parseOpenApi(text: string): ParsedSpec {
  let root: unknown;
  try {
    root = parse(text, { maxAliasCount: 100 });
  } catch (e) {
    throw new Error(`This file couldn't be read as JSON or YAML: ${(e instanceof Error ? e.message : "").split("\n")[0]}`);
  }
  const doc = obj(root);
  if (!str(doc.openapi) && !str(doc.swagger) && typeof doc.swagger !== "number") throw new Error("This doesn't look like an OpenAPI or Swagger file. It should start with an “openapi” or “swagger” version.");
  const notes = new Set<string>();

  const lookup = (ref: string): Json | undefined => {
    if (!ref.startsWith("#/")) { notes.add("Some schemas live in other files and were kept as references."); return undefined; }
    let cur: Json | undefined = doc;
    for (const raw of ref.slice(2).split("/")) {
      let part = raw.replace(/~1/g, "/").replace(/~0/g, "~");
      try { part = decodeURIComponent(part); } catch { /* keep as written */ }
      cur = isObj(cur) && Object.hasOwn(cur, part) ? cur[part] : undefined;
    }
    return cur;
  };
  const deref = (v: Json | undefined): Obj => {
    let cur: Json | undefined = v;
    for (let i = 0; i < 10 && isObj(cur) && typeof cur.$ref === "string"; i++) cur = lookup(cur.$ref);
    return obj(cur);
  };
  /** Inlines local references. Recursive ones and very large schemas keep a named placeholder. */
  const inline = (value: Json | undefined): Json | null => {
    let left = MAX_NODES;
    const walk = (v: Json, seen: string[]): Json => {
      if (--left < 0) { notes.add("Some very large schemas were shortened."); return "…"; }
      if (Array.isArray(v)) return v.map((x) => walk(x, seen));
      if (!isObj(v)) return v;
      if (typeof v.$ref === "string") {
        const target = seen.includes(v.$ref) || seen.length > 12 ? undefined : lookup(v.$ref);
        return target === undefined ? { $ref: v.$ref } : walk(target, [...seen, v.$ref]);
      }
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, seen)]));
    };
    return value === undefined ? null : walk(value, []);
  };
  const bodySchema = (content: Json | undefined): Json | undefined => {
    const c = obj(content);
    const type = Object.keys(c).find((k) => /json/i.test(k)) ?? Object.keys(c)[0];
    return type ? obj(c[type]).schema : undefined;
  };

  const v2 = doc.swagger !== undefined;
  let base = "";
  if (v2) base = str(doc.basePath);
  else {
    const url = str(obj(Array.isArray(doc.servers) ? doc.servers[0] : undefined).url);
    try { base = url ? decodeURI(new URL(url, "http://local").pathname) : ""; } catch { /* templated host */ }
  }
  base = base.replace(/\/+$/, "");

  const apis = new Map<string, ParsedApi>();
  for (const [route, rawItem] of Object.entries(obj(doc.paths))) {
    if (!route.startsWith("/")) continue;
    const item = deref(rawItem);
    for (const method of METHODS) {
      const op = item[method.toLowerCase()];
      if (!isObj(op)) continue;
      const params = [...(Array.isArray(item.parameters) ? item.parameters : []), ...(Array.isArray(op.parameters) ? op.parameters : [])].map((p) => deref(p));
      const fields = new Map<string, Obj>(); // the operation's own parameter wins over the path's
      for (const p of params) {
        const where = str(p.in);
        if (!str(p.name) || where === "body" || where === "formData") continue;
        const schema = v2 ? p : deref(p.schema);
        fields.set(`${where}:${str(p.name)}`, { name: str(p.name), in: where, ...((p.required === true || where === "path") && { required: true }), ...(schema.type !== undefined && { type: schema.type }), ...(str(p.description) && { description: str(p.description) }) });
      }
      let body: Json | undefined;
      if (v2) {
        const form = params.filter((p) => str(p.in) === "formData" && str(p.name));
        body = params.find((p) => str(p.in) === "body")?.schema ?? (form.length ? { type: "object", properties: Object.fromEntries(form.map((p) => [str(p.name), { type: p.type ?? "string" }])) } : undefined);
      } else body = bodySchema(deref(op.requestBody).content);
      const responses = obj(op.responses);
      const ok = Object.keys(responses).sort().find((k) => /^2/.test(k)) ?? ("default" in responses ? "default" : undefined);
      const res = ok ? deref(responses[ok]) : {};
      const path = `${base}${route}`.slice(0, 300);
      const request: Obj = { ...(fields.size && { parameters: [...fields.values()] }), ...(body !== undefined && { body: inline(body) }) };
      const api: ParsedApi = {
        method, path, description: (str(op.summary) || str(op.description) || str(op.operationId)).slice(0, 1000) || null,
        requestSchema: Object.keys(request).length ? request : null, responseSchema: inline(v2 ? res.schema : bodySchema(res.content)),
      };
      const key = pathKey(method, path);
      if (apis.has(key)) notes.add("Endpoints that differ only in parameter names were merged.");
      else apis.set(key, api);
    }
  }
  if (!apis.size) throw new Error("This file has no GET, POST, PUT, PATCH or DELETE endpoints.");
  if (apis.size > 1000) throw new Error("This file has more than 1,000 endpoints. Split it and import the parts.");
  const info = obj(doc.info);
  return { title: str(info.title) || "Untitled API", version: String(info.version ?? ""), apis: [...apis.values()], notes: [...notes] };
}

/** Order-independent, because the database doesn't keep the order of JSON keys. */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b || (a == null && b == null)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => sameJson(x, b[i]));
  if (!isObj(a) || !isObj(b)) return false;
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => Object.hasOwn(b, k) && sameJson(a[k], b[k]));
}

export type ImportRow = ParsedApi & { key: string; match: "NEW" | "CHANGED" | "SAME"; existing: { id: string; code: string; path: string } | null; changes: string[] };

/** Compares a file with the tracker. Status, owner and everything else people maintain by hand is never part of it. */
export function matchApis(parsed: ParsedApi[], existing: { id: string; code: string; method: string; path: string; description: string | null; requestSchema: unknown; responseSchema: unknown }[]): ImportRow[] {
  const byKey = new Map(existing.map((e) => [pathKey(e.method, e.path), e]));
  return parsed.map((p) => {
    const key = pathKey(p.method, p.path), e = byKey.get(key);
    if (!e) return { ...p, key, match: "NEW", existing: null, changes: [] };
    const changes = [
      p.path !== e.path && "path", p.description && p.description !== e.description && "description",
      p.requestSchema && !sameJson(p.requestSchema, e.requestSchema) && "request", p.responseSchema && !sameJson(p.responseSchema, e.responseSchema) && "response",
    ].filter((x): x is string => !!x);
    return { ...p, key, match: changes.length ? "CHANGED" : "SAME", existing: { id: e.id, code: e.code, path: e.path }, changes };
  });
}
