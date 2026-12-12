import test from "node:test";
import assert from "node:assert/strict";
import { pooledUrl } from "../lib/prisma.js";
import { onRequestError } from "../instrumentation.js";

test("connection budget preserves URL settings and respects explicit limits", () => {
  const raw = "postgresql://localhost/test?sslmode=require";
  const params = limit => new URL(pooledUrl(raw, limit)).searchParams;
  assert.equal(params("invalid").get("connection_limit"), "5");
  assert.equal(params("3").get("connection_limit"), "3");
  assert.equal(params("3").get("sslmode"), "require");
  assert.equal(pooledUrl(raw + "&connection_limit=2", "3"), raw + "&connection_limit=2");
});

test("request error logging excludes customer details and raw request data", t => {
  const log = t.mock.method(console, "error", () => {});
  onRequestError({ code: "P2024", message: "private" }, { path: "/private" }, { routePath: "/api/orders" });
  const [line] = log.mock.calls[0].arguments;
  assert.equal(JSON.parse(line).code, "P2024");
  assert.ok(!line.includes("private"));
});
