import { describe, expect, it } from "vitest";
import { matchApis, parseOpenApi, pathKey, sameJson } from "../../src/features/apis/openapi";

const V3 = `
openapi: 3.1.0
info: { title: Asset API, version: 1.2.0 }
servers: [{ url: https://api.example.com/v1/ }]
paths:
  /assets/{id}:
    parameters: [{ name: id, in: path, schema: { type: string } }]
    get:
      summary: One asset
      responses:
        "200": { content: { application/json: { schema: { $ref: "#/components/schemas/Asset" } } } }
    put:
      requestBody: { content: { application/json: { schema: { $ref: "#/components/schemas/Asset" } } } }
      responses: { "204": { description: Saved } }
components:
  schemas:
    Asset: { type: object, properties: { id: { type: string }, parent: { $ref: "#/components/schemas/Asset" } } }
`;

describe("parseOpenApi", () => {
  it("reads OpenAPI 3 YAML with the server path, parameters and references", () => {
    const s = parseOpenApi(V3);
    expect(s.title).toBe("Asset API");
    expect(s.apis.map((a) => `${a.method} ${a.path}`)).toEqual(["GET /v1/assets/{id}", "PUT /v1/assets/{id}"]);
    expect(s.apis[0]).toMatchObject({ description: "One asset", requestSchema: { parameters: [{ name: "id", in: "path", required: true, type: "string" }] } });
    expect(s.apis[1]).toMatchObject({ requestSchema: { body: { type: "object" } }, responseSchema: null });
  });
  it("stops at recursive references", () => {
    expect(parseOpenApi(V3).apis[0].responseSchema).toEqual({ type: "object", properties: { id: { type: "string" }, parent: { $ref: "#/components/schemas/Asset" } } });
  });
  it("reads Swagger 2 JSON", () => {
    const s = parseOpenApi(JSON.stringify({ swagger: "2.0", info: { title: "Old" }, basePath: "/api", paths: { "/a": { post: { parameters: [{ in: "body", name: "b", schema: { type: "object" } }], responses: { 201: { schema: { type: "string" } } } } } } }));
    expect(s.apis).toEqual([{ method: "POST", path: "/api/a", description: null, requestSchema: { body: { type: "object" } }, responseSchema: { type: "string" } }]);
  });
  it("explains files it can't use", () => {
    expect(() => parseOpenApi("hello: world")).toThrow(/doesn't look like/);
    expect(() => parseOpenApi("{ nope")).toThrow(/couldn't be read/);
    expect(() => parseOpenApi("openapi: 3.0.0\npaths: {}")).toThrow(/no GET/);
  });
});

describe("matching a file with the tracker", () => {
  it("ignores parameter names, colon style and trailing slashes", () => {
    expect(new Set(["/a/{id}", "/a/:id", "/a/{assetId}/"].map((p) => pathKey("get", p))).size).toBe(1);
  });
  it("compares JSON without caring about key order", () => {
    expect(sameJson({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true);
    expect(sameJson({ a: 1 }, { a: 1, b: null })).toBe(false);
  });
  it("marks new, changed and unchanged endpoints", () => {
    const parsed = parseOpenApi(V3).apis;
    const same = { id: "1", code: "X-API-001", ...parsed[0] };
    expect(matchApis(parsed, [same]).map((r) => r.match)).toEqual(["SAME", "NEW"]);
    expect(matchApis(parsed, [{ ...same, responseSchema: null }])[0]).toMatchObject({ match: "CHANGED", changes: ["response"] });
  });
});
