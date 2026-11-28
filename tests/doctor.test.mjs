import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const DOCTOR = path.join(REPO_ROOT, "scripts/doctor.mjs");

test("doctor --json emits parseable structured output even when checks fail", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "doctor-json-"));
  try {
    const result = spawnSync(process.execPath, [DOCTOR, "--json", "--no-probe"], {
      env: { ...process.env, HOME: home, TYPESAFE_API_KEY: "" },
      encoding: "utf8",
    });
    assert.ok(result.status === 0 || result.status === 1, `unexpected status ${result.status}: ${result.stderr}`);
    const report = JSON.parse(result.stdout);
    assert.equal(report.schemaVersion, 1);
    assert.equal(typeof report.summary.total, "number");
    assert.equal(Array.isArray(report.checks), true);
    assert.ok(report.checks.some((check) => check.name === "operating system"));
    assert.ok(report.checks.every((check) => ["ok", "fail", "warn", "unknown"].includes(check.status)));
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("doctor uses a longer screen recording probe timeout for macOS swift cold starts", () => {
  const content = fs.readFileSync(DOCTOR, "utf8");
  assert.equal(content.includes("timeout: 15_000"), true);
  assert.equal(content.includes("timeout: 5_000"), false);
});
