import { describe, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../src/app.js";
import { config } from "../src/config/env.js";

// supertest calls the Express app directly, so no real server or port is needed.
const app = createApp();

describe("System endpoints", () => {
  test("GET /api/health returns the success envelope", async () => {
    const res = await request(app).get("/api/health");
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.status, "ok");
  });

  test("GET /api/health reports the database state (disconnected in offline tests)", async () => {
    const res = await request(app).get("/api/health");
    // Tests build the app without connecting to MongoDB (decision D31).
    assert.equal(res.body.data.database, "disconnected");
  });

  test("GET /api/config exposes the upload limit and allowed types", async () => {
    const res = await request(app).get("/api/config");
    assert.equal(res.status, 200);
    assert.equal(res.body.data.maxUploadMb, config.maxUploadMb);
    assert.deepEqual(res.body.data.allowedExtensions, [".csv", ".xlsx"]);
  });

  test("unknown routes return a NOT_FOUND error envelope", async () => {
    const res = await request(app).get("/api/does-not-exist");
    assert.equal(res.status, 404);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, "NOT_FOUND");
  });

  test("malformed JSON returns INVALID_JSON, not a stack trace", async () => {
    const res = await request(app)
      .post("/api/health")
      .set("Content-Type", "application/json")
      .send("{bad json");
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "INVALID_JSON");
  });
});

// NOTE: CORS is a browser policy, NOT authentication. These tests only prove that
// browsers get CORS permission for our own frontend and not for other websites.
// Non-browser clients (curl, scripts) are not affected by CORS at all.
describe("CORS (browser policy, not authentication)", () => {
  test("allows the configured client origin", async () => {
    const res = await request(app)
      .get("/api/health")
      .set("Origin", config.clientOrigin);
    assert.equal(
      res.headers["access-control-allow-origin"],
      config.clientOrigin,
    );
  });

  test("does not grant browser access to other origins", async () => {
    const res = await request(app)
      .get("/api/health")
      .set("Origin", "http://evil.example");
    assert.equal(res.headers["access-control-allow-origin"], undefined);
  });
});
