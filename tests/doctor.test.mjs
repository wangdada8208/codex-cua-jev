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


function runDoctor(home, args = [], extraEnv = {}) {
  const env = { ...process.env, HOME: home, TYPESAFE_API_KEY: "", ...extraEnv };
  delete env.CODEX_CUA_JEV_ENABLED;
  if (extraEnv.CODEX_CUA_JEV_ENABLED !== undefined) env.CODEX_CUA_JEV_ENABLED = extraEnv.CODEX_CUA_JEV_ENABLED;
  return spawnSync(process.execPath, [DOCTOR, "--json", "--no-probe", ...args], {
    env,
    encoding: "utf8",
  });
}

function parseDoctor(result) {
  assert.ok(result.status === 0 || result.status === 1, `unexpected status ${result.status}: ${result.stderr}`);
  return JSON.parse(result.stdout);
}

test("doctor reports Jev as optional inactive by default without requiring a TypeSafe key", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "doctor-jev-default-"));
  try {
    const report = parseDoctor(runDoctor(home));
    const optional = report.checks.find((check) => check.name === "Jev optional module");
    assert.ok(optional, "missing Jev optional module check");
    assert.equal(optional.status, "unknown");
    assert.match(optional.detail, /not enabled/);
    assert.match(optional.fix, /--with-jev/);
    assert.equal(report.checks.some((check) => check.name === "Jev TypeSafe API key"), false);
    assert.equal(report.checks.some((check) => check.name === "TypeSafe API key"), false);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("doctor checks the TypeSafe key only when Jev is explicitly enabled", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "doctor-jev-enabled-"));
  try {
    const missingKey = parseDoctor(runDoctor(home, ["--with-jev"]));
    const keyCheck = missingKey.checks.find((check) => check.name === "Jev TypeSafe API key");
    assert.ok(keyCheck, "missing enabled Jev key check");
    assert.equal(keyCheck.status, "fail");
    assert.ok(missingKey.checks.some((check) => check.name === "Jev decision files" && check.status === "ok"));

    const withKey = parseDoctor(runDoctor(home, ["--with-jev"], { TYPESAFE_API_KEY: "test-key" }));
    assert.equal(withKey.checks.find((check) => check.name === "Jev TypeSafe API key").status, "ok");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("doctor follows the persisted Jev config when no flag is passed", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "doctor-jev-config-"));
  try {
    const configFile = process.platform === "darwin"
      ? path.join(home, "Library/Application Support/codex-cua-jev/config.json")
      : path.join(home, ".config/codex-cua-jev/config.json");
    fs.mkdirSync(path.dirname(configFile), { recursive: true });
    fs.writeFileSync(configFile, JSON.stringify({ jevEnabled: true }) + "\n");

    const report = parseDoctor(runDoctor(home));
    assert.equal(report.checks.some((check) => check.name === "Jev TypeSafe API key"), true);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("doctor uses a longer screen recording probe timeout for macOS swift cold starts", () => {
  const content = fs.readFileSync(DOCTOR, "utf8");
  assert.equal(content.includes("timeout: 15_000"), true);
  assert.equal(content.includes("timeout: 5_000"), false);
});
