import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  JEV_ENV_VAR,
  resolveJevOption,
  setJevEnabled,
  userJevConfigFile,
} from "../scripts/jev-option.mjs";

function tmpHome(prefix = "jev-option-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("Jev option defaults to disabled without env, flag, or config", () => {
  const home = tmpHome();
  try {
    const option = resolveJevOption({ argv: [], env: {}, home, platform: "linux" });
    assert.equal(option.enabled, false);
    assert.equal(option.source, "default");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("Jev option parses explicit environment values and rejects invalid values", () => {
  const home = tmpHome();
  try {
    for (const value of ["1", "true", "yes", "on"]) {
      assert.equal(resolveJevOption({ argv: [], env: { [JEV_ENV_VAR]: value }, home, platform: "linux" }).enabled, true);
    }
    for (const value of ["0", "false", "no", "off"]) {
      assert.equal(resolveJevOption({ argv: [], env: { [JEV_ENV_VAR]: value }, home, platform: "linux" }).enabled, false);
    }
    assert.throws(
      () => resolveJevOption({ argv: [], env: { [JEV_ENV_VAR]: "sometimes" }, home, platform: "linux" }),
      /CODEX_CUA_JEV_ENABLED/
    );
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("Jev flags override environment and use the last flag when both are present", () => {
  const home = tmpHome();
  try {
    assert.equal(
      resolveJevOption({ argv: ["--with-jev"], env: { [JEV_ENV_VAR]: "0" }, home, platform: "linux" }).enabled,
      true
    );
    assert.equal(
      resolveJevOption({ argv: ["--with-jev", "--without-jev"], env: { [JEV_ENV_VAR]: "1" }, home, platform: "linux" }).enabled,
      false
    );
    assert.equal(
      resolveJevOption({ argv: ["--without-jev", "--with-jev"], env: { [JEV_ENV_VAR]: "0" }, home, platform: "linux" }).enabled,
      true
    );
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("Jev config persists enable and disable choices per platform path", () => {
  for (const platform of ["linux", "darwin"]) {
    const home = tmpHome();
    try {
      const configFile = userJevConfigFile({ home, platform });
      const expected = platform === "darwin"
        ? path.join(home, "Library/Application Support/codex-cua-jev/config.json")
        : path.join(home, ".config/codex-cua-jev/config.json");
      assert.equal(configFile, expected);

      setJevEnabled(true, { home, platform });
      assert.equal(resolveJevOption({ argv: [], env: {}, home, platform }).enabled, true);
      assert.equal(resolveJevOption({ argv: [], env: {}, home, platform }).source, "config");

      setJevEnabled(false, { home, platform });
      const option = resolveJevOption({ argv: [], env: {}, home, platform });
      assert.equal(option.enabled, false);
      assert.equal(option.source, "config");
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
    }
  }
});
