import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

function loadConfigWith(name, value) {
  return spawnSync(
    process.execPath,
    ["--input-type=module", "-e", "import './src/config/env.js'"],
    {
      cwd: fileURLToPath(new URL("..", import.meta.url)),
      env: {
        ...process.env,
        [name]: value,
      },
      encoding: "utf8",
    },
  );
}

describe("server configuration validation", () => {
  test("rejects invalid port numbers", () => {
    for (const value of ["70000", "3000.5"]) {
      const result = loadConfigWith("PORT", value);

      assert.notEqual(result.status, 0, `PORT=${value} should be rejected`);
      assert.match(result.stderr, /Invalid environment variable PORT/);
    }
  });

  test("rejects fractional dataset limits", () => {
    for (const [name, value] of [
      ["MAX_ROWS", "2.5"],
      ["MAX_COLUMNS", "0.5"],
    ]) {
      const result = loadConfigWith(name, value);

      assert.notEqual(result.status, 0, `${name}=${value} should be rejected`);
      assert.match(
        result.stderr,
        new RegExp(`Invalid environment variable ${name}`),
      );
    }
  });

  test("accepts valid integer settings", () => {
    const result = loadConfigWith("PORT", "3000");

    assert.equal(result.status, 0, result.stderr);
  });
});
